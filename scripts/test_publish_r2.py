#!/usr/bin/env python3
"""Unit tests for scripts/publish-r2.py."""

from __future__ import annotations

import hashlib
import importlib.util
import pathlib
import tempfile
import unittest

SCRIPT_PATH = pathlib.Path(__file__).with_name("publish-r2.py")
SPEC = importlib.util.spec_from_file_location("publish_r2", SCRIPT_PATH)
assert SPEC and SPEC.loader
publish_r2 = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(publish_r2)


class FakeR2Client:
    def __init__(self, existing: dict[str, str]) -> None:
        self.existing = dict(existing)
        self.ops: list[tuple[str, str, str | None]] = []

    def list_objects(self, prefix: str) -> dict[str, str]:
        return {k: v for k, v in self.existing.items() if k.startswith(prefix)}

    def put_file(self, key: str, path: pathlib.Path, cache_control: str) -> None:
        self.ops.append(("put", key, cache_control))

    def delete_object(self, key: str) -> None:
        self.ops.append(("delete", key, None))


class PublishR2Tests(unittest.TestCase):
    def test_uploads_packages_before_metadata_and_deletes_stale_last(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = pathlib.Path(tmp)
            unchanged_data = b"unchanged-package"
            changed_data = b"new-package-bytes"
            (dist / "keep-1.0.0-1-x86_64.pkg.tar.zst").write_bytes(unchanged_data)
            (dist / "new-2.0.0-1-x86_64.pkg.tar.zst").write_bytes(changed_data)
            (dist / "new-2.0.0-1-x86_64.pkg.tar.zst.sig").write_bytes(b"sig")
            (dist / "nheer.db").write_bytes(b"db")
            (dist / "nheer.db.sig").write_bytes(b"dbsig")
            (dist / "nheer.files.tar.zst").write_bytes(b"files")

            client = FakeR2Client(
                {
                    "x86_64/keep-1.0.0-1-x86_64.pkg.tar.zst": hashlib.md5(unchanged_data).hexdigest(),
                    "x86_64/old-0.1.0-1-x86_64.pkg.tar.zst": "deadbeef",
                    "x86_64/nheer.db": hashlib.md5(b"db").hexdigest(),
                }
            )

            uploaded, skipped, deleted = publish_r2.sync_directory(client, dist, "x86_64")

            self.assertEqual((uploaded, skipped, deleted), (5, 1, 1))
            self.assertEqual(
                client.ops,
                [
                    ("put", "x86_64/new-2.0.0-1-x86_64.pkg.tar.zst", publish_r2.PACKAGE_CACHE_CONTROL),
                    ("put", "x86_64/new-2.0.0-1-x86_64.pkg.tar.zst.sig", publish_r2.PACKAGE_CACHE_CONTROL),
                    ("put", "x86_64/nheer.db", publish_r2.METADATA_CACHE_CONTROL),
                    ("put", "x86_64/nheer.db.sig", publish_r2.METADATA_CACHE_CONTROL),
                    ("put", "x86_64/nheer.files.tar.zst", publish_r2.METADATA_CACHE_CONTROL),
                    ("delete", "x86_64/old-0.1.0-1-x86_64.pkg.tar.zst", None),
                ],
            )

    def test_refuses_to_replace_a_published_package(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = pathlib.Path(tmp)
            (dist / "new-1-1-x86_64.pkg.tar.zst").write_bytes(b"new")
            (dist / "pkg-1-1-x86_64.pkg.tar.zst").write_bytes(b"rebuilt")
            (dist / "nheer.db").write_bytes(b"db")
            client = FakeR2Client({"x86_64/pkg-1-1-x86_64.pkg.tar.zst": "0ld"})

            with self.assertRaisesRegex(RuntimeError, "pkg-1-1-x86_64"):
                publish_r2.sync_directory(client, dist, "x86_64")
            self.assertEqual(client.ops, [])

    def test_dry_run_performs_no_mutations(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = pathlib.Path(tmp)
            (dist / "pkg-1-x86_64.pkg.tar.zst").write_bytes(b"pkg")
            (dist / "nheer.db").write_bytes(b"db")
            client = FakeR2Client({"x86_64/stale.pkg.tar.zst": "abc"})

            uploaded, skipped, deleted = publish_r2.sync_directory(
                client, dist, "x86_64", dry_run=True
            )
            self.assertEqual((uploaded, skipped, deleted), (2, 0, 1))
            self.assertEqual(client.ops, [])

    def test_metadata_classification_and_content_types(self) -> None:
        self.assertTrue(publish_r2.is_metadata_file("nheer.db"))
        self.assertTrue(publish_r2.is_metadata_file("nheer.db.sig"))
        self.assertTrue(publish_r2.is_metadata_file("nheer.files.tar.zst.sig"))
        self.assertFalse(publish_r2.is_metadata_file("quirl-0.9.0-1-x86_64.pkg.tar.zst"))
        self.assertFalse(publish_r2.is_metadata_file("quirl-0.9.0-1-x86_64.pkg.tar.zst.sig"))
        self.assertEqual(publish_r2.content_type_for("a.pkg.tar.zst"), "application/zstd")
        self.assertEqual(publish_r2.content_type_for("a.pkg.tar.zst.sig"), "application/pgp-signature")
        self.assertEqual(publish_r2.content_type_for("nheer.db"), "application/octet-stream")


if __name__ == "__main__":
    unittest.main()
