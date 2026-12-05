#!/usr/bin/env python3
"""Update pkgbuilds/repot/PKGBUILD from a GitHub release JSON and SHA256SUMS."""

from __future__ import annotations

import json
import pathlib
import re
import sys


def parse_checksums(text: str) -> dict[str, str]:
    checksums: dict[str, str] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) != 2:
            raise ValueError(f"Malformed SHA256SUMS line: {line!r}")
        digest, filename = parts
        if not re.fullmatch(r"[0-9a-fA-F]{64}", digest):
            raise ValueError(f"Invalid SHA256 digest for {filename}: {digest!r}")
        checksums[filename] = digest.lower()
    return checksums


def update_pkgbuild(pkgbuild_text: str, version: str, sha_x86_64: str, sha_aarch64: str) -> str:
    current_ver_match = re.search(r"^pkgver=(.+)$", pkgbuild_text, re.MULTILINE)
    if not current_ver_match:
        raise ValueError("Could not locate pkgver in PKGBUILD")
    current_ver = current_ver_match.group(1).strip().strip("'\"")

    updated = re.sub(r"^pkgver=.*$", f"pkgver={version}", pkgbuild_text, count=1, flags=re.MULTILINE)
    if current_ver != version:
        updated = re.sub(r"^pkgrel=.*$", "pkgrel=1", updated, count=1, flags=re.MULTILINE)
    updated = re.sub(
        r"^sha256sums_x86_64=.*$",
        f"sha256sums_x86_64=('{sha_x86_64}')",
        updated,
        count=1,
        flags=re.MULTILINE,
    )
    updated = re.sub(
        r"^sha256sums_aarch64=.*$",
        f"sha256sums_aarch64=('{sha_aarch64}')",
        updated,
        count=1,
        flags=re.MULTILINE,
    )
    return updated


def main(argv: list[str]) -> int:
    if len(argv) != 4:
        print(f"Usage: {argv[0]} <release.json> <SHA256SUMS> <PKGBUILD>", file=sys.stderr)
        return 2

    release_path, sums_path, pkgbuild_path = map(pathlib.Path, argv[1:4])
    release = json.loads(release_path.read_text(encoding="utf-8"))
    tag = release["tag_name"]
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
        raise ValueError(f"Unexpected release tag: {tag!r}")
    version = tag.removeprefix("v")

    sums = parse_checksums(sums_path.read_text(encoding="utf-8"))
    x86_file = f"repot-{version}-x86_64-unknown-linux-gnu.tar.gz"
    arm_file = f"repot-{version}-aarch64-unknown-linux-gnu.tar.gz"
    for name in (x86_file, arm_file):
        if name not in sums:
            raise KeyError(f"Missing {name} in SHA256SUMS")

    original = pkgbuild_path.read_text(encoding="utf-8")
    updated = update_pkgbuild(original, version, sums[x86_file], sums[arm_file])
    if updated != original:
        pkgbuild_path.write_text(updated, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
