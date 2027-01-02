#!/usr/bin/env python3
"""Unit tests for scripts/update-packages.py."""

from __future__ import annotations

import importlib.util
import pathlib
import sys
import unittest

SCRIPT_PATH = pathlib.Path(__file__).with_name("update-packages.py")
SPEC = importlib.util.spec_from_file_location("update_packages", SCRIPT_PATH)
assert SPEC and SPEC.loader
update_packages = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = update_packages
SPEC.loader.exec_module(update_packages)

PKGBUILD = "pkgver=1.0.0\npkgrel=2\nsha256sums=('aaa')\n"


class PkgrelTests(unittest.TestCase):
    def update(self, version: str, sha: str) -> str:
        return update_packages.update_pkgbuild_text(PKGBUILD, version, sha, None)

    def test_new_version_starts_at_release_one(self) -> None:
        self.assertEqual(
            self.update("1.1.0", "bbb"), "pkgver=1.1.0\npkgrel=1\nsha256sums=('bbb')\n"
        )

    def test_changed_checksum_raises_the_release(self) -> None:
        self.assertEqual(
            self.update("1.0.0", "bbb"), "pkgver=1.0.0\npkgrel=3\nsha256sums=('bbb')\n"
        )

    def test_no_change_keeps_the_release(self) -> None:
        self.assertEqual(self.update("1.0.0", "aaa"), PKGBUILD)


if __name__ == "__main__":
    unittest.main()
