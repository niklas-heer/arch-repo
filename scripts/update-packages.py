#!/usr/bin/env python3
"""Check upstream GitHub releases and update pkgbuilds/*/PKGBUILD checksums."""

from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass


@dataclass(frozen=True)
class PackageSpec:
    name: str
    repo: str
    x86_64_asset: str  # format string with {version}
    aarch64_asset: str | None = None  # format string with {version}, or None for x86_64-only
    checksum_mode: str = "sha256sums"  # "sha256sums" or "per_asset_sha256"


PACKAGES: list[PackageSpec] = [
    PackageSpec(
        name="besuch",
        repo="morrow-lang/besuch",
        x86_64_asset="besuch-{version}-x86_64-unknown-linux-musl.tar.gz",
        aarch64_asset="besuch-{version}-aarch64-unknown-linux-musl.tar.gz",
    ),
    PackageSpec(
        name="kipferl",
        repo="niklas-heer/kipferl",
        x86_64_asset="kipferl-linux-x86_64",
        aarch64_asset="kipferl-linux-aarch64",
        checksum_mode="per_asset_sha256",
    ),
    PackageSpec(
        name="latchrun",
        repo="niklas-heer/latchrun",
        x86_64_asset="latchrun-v{version}-x86_64-unknown-linux-gnu.tar.gz",
        aarch64_asset="latchrun-v{version}-aarch64-unknown-linux-gnu.tar.gz",
    ),
    PackageSpec(
        name="morrow",
        repo="morrow-lang/morrow",
        x86_64_asset="morrow-{version}-x86_64-unknown-linux-gnu.tar.gz",
        aarch64_asset="morrow-{version}-aarch64-unknown-linux-gnu.tar.gz",
    ),
    PackageSpec(
        name="quirl",
        repo="niklas-heer/quirl",
        x86_64_asset="quirl-v{version}-x86_64-unknown-linux-gnu.tar",
        aarch64_asset="quirl-v{version}-aarch64-unknown-linux-gnu.tar",
    ),
    PackageSpec(
        name="repot",
        repo="niklas-heer/repot",
        x86_64_asset="repot-{version}-x86_64-unknown-linux-gnu.tar.gz",
        aarch64_asset="repot-{version}-aarch64-unknown-linux-gnu.tar.gz",
    ),
    PackageSpec(
        name="sceno",
        repo="niklas-heer/sceno",
        x86_64_asset="sceno_linux_amd64.tar.gz",
        aarch64_asset="sceno_linux_arm64.tar.gz",
    ),
    PackageSpec(
        name="sideporch",
        repo="niklas-heer/sideporch",
        x86_64_asset="sideporch-{version}-x86_64-unknown-linux-musl.tar.gz",
        aarch64_asset="sideporch-{version}-aarch64-unknown-linux-musl.tar.gz",
    ),
    PackageSpec(
        name="tdx",
        repo="niklas-heer/tdx",
        x86_64_asset="tdx-linux-amd64",
        aarch64_asset="tdx-linux-arm64",
    ),
    PackageSpec(
        name="vrdx",
        repo="niklas-heer/vrdx",
        x86_64_asset="vrdx-v{version}-x86_64-unknown-linux-gnu.tar.gz",
        aarch64_asset="vrdx-v{version}-aarch64-unknown-linux-gnu.tar.gz",
    ),
    PackageSpec(
        name="yearwood",
        repo="niklas-heer/yearwood",
        x86_64_asset="yearwood-v{version}-x86_64-unknown-linux-gnu.tar.gz",
    ),
    PackageSpec(
        name="zdeck",
        repo="niklas-heer/zdeck",
        x86_64_asset="zdeck-v{version}-x86_64-unknown-linux-gnu.tar.gz",
        aarch64_asset="zdeck-v{version}-aarch64-unknown-linux-gnu.tar.gz",
    ),
    PackageSpec(
        name="zeile",
        repo="niklas-heer/zeile",
        x86_64_asset="zeile-v{version}-x86_64-unknown-linux-gnu.tar.gz",
        aarch64_asset=None,
    ),
]


def parse_checksums(text: str) -> dict[str, str]:
    checksums: dict[str, str] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        digest = parts[0]
        filename = pathlib.PurePosixPath(parts[-1].lstrip("*")).name
        if re.fullmatch(r"[0-9a-fA-F]{64}", digest):
            checksums[filename] = digest.lower()
    return checksums


def parse_single_sha256(text: str) -> str:
    token = text.strip().split()[0]
    if not re.fullmatch(r"[0-9a-fA-F]{64}", token):
        raise ValueError(f"Invalid sha256 file content: {text!r}")
    return token.lower()


def replace_once(pattern: str, repl: str, text: str, label: str) -> str:
    updated, count = re.subn(pattern, repl, text, count=1, flags=re.MULTILINE)
    if count != 1:
        raise ValueError(f"Could not locate {label} in PKGBUILD")
    return updated


def update_pkgbuild_text(
    pkgbuild_text: str, version: str, sha_x86_64: str, sha_aarch64: str | None
) -> str:
    current_ver_match = re.search(r"^pkgver=(.+)$", pkgbuild_text, re.MULTILINE)
    if not current_ver_match:
        raise ValueError("Could not locate pkgver in PKGBUILD")
    current_ver = current_ver_match.group(1).strip().strip("'\"")

    updated = replace_once(r"^pkgver=.*$", f"pkgver={version}", pkgbuild_text, "pkgver")
    if current_ver != version:
        updated = replace_once(r"^pkgrel=.*$", "pkgrel=1", updated, "pkgrel")
    if sha_aarch64 is None:
        updated = replace_once(
            r"^sha256sums=.*$",
            f"sha256sums=('{sha_x86_64}')",
            updated,
            "sha256sums",
        )
    else:
        updated = replace_once(
            r"^sha256sums_x86_64=.*$",
            f"sha256sums_x86_64=('{sha_x86_64}')",
            updated,
            "sha256sums_x86_64",
        )
        updated = replace_once(
            r"^sha256sums_aarch64=.*$",
            f"sha256sums_aarch64=('{sha_aarch64}')",
            updated,
            "sha256sums_aarch64",
        )
    if current_ver == version and updated != pkgbuild_text:
        # Upstream replaced its files. The published package keeps its name, so this needs a new one.
        rel = re.search(r"^pkgrel=(\d+)$", updated, re.MULTILINE)
        if not rel:
            raise ValueError("Could not locate pkgrel in PKGBUILD")
        updated = replace_once(r"^pkgrel=.*$", f"pkgrel={int(rel.group(1)) + 1}", updated, "pkgrel")
    return updated


def gh_json(endpoint: str) -> dict:
    raw = subprocess.check_output(["gh", "api", endpoint], text=True)
    return json.loads(raw)


def required_checksum_assets(spec: PackageSpec, version: str) -> list[str]:
    if spec.checksum_mode == "sha256sums":
        return ["SHA256SUMS"]
    if spec.checksum_mode == "per_asset_sha256":
        assets = [f"{spec.x86_64_asset.format(version=version)}.sha256"]
        if spec.aarch64_asset is not None:
            assets.append(f"{spec.aarch64_asset.format(version=version)}.sha256")
        return assets
    raise ValueError(f"Unknown checksum mode: {spec.checksum_mode}")


def fetch_checksums(spec: PackageSpec, tag: str, version: str) -> tuple[str, str | None]:
    x86_asset = spec.x86_64_asset.format(version=version)
    arm_asset = (
        spec.aarch64_asset.format(version=version)
        if spec.aarch64_asset is not None
        else None
    )
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = pathlib.Path(tmp)
        if spec.checksum_mode == "sha256sums":
            subprocess.check_call(
                [
                    "gh",
                    "release",
                    "download",
                    tag,
                    "--repo",
                    spec.repo,
                    "--pattern",
                    "SHA256SUMS",
                    "--dir",
                    tmp,
                    "--clobber",
                ]
            )
            sums = parse_checksums((tmp_path / "SHA256SUMS").read_text(encoding="utf-8"))
            if x86_asset not in sums:
                raise KeyError(f"{spec.name} {tag}: missing {x86_asset} in SHA256SUMS")
            if arm_asset is not None and arm_asset not in sums:
                raise KeyError(f"{spec.name} {tag}: missing {arm_asset} in SHA256SUMS")
            return sums[x86_asset], sums[arm_asset] if arm_asset is not None else None

        if spec.checksum_mode == "per_asset_sha256":
            assets = [x86_asset] + ([arm_asset] if arm_asset is not None else [])
            digests = []
            for asset in assets:
                sha_name = f"{asset}.sha256"
                subprocess.check_call(
                    [
                        "gh",
                        "release",
                        "download",
                        tag,
                        "--repo",
                        spec.repo,
                        "--pattern",
                        sha_name,
                        "--dir",
                        tmp,
                        "--clobber",
                    ]
                )
                digests.append(
                    parse_single_sha256((tmp_path / sha_name).read_text(encoding="utf-8"))
                )
            return digests[0], digests[1] if len(digests) > 1 else None

        raise ValueError(f"Unknown checksum mode: {spec.checksum_mode}")


def main(argv: list[str]) -> int:
    repo_root = pathlib.Path(__file__).resolve().parent.parent
    selected = set(argv[1:]) if len(argv) > 1 else None
    updated_packages: list[tuple[str, str]] = []

    for spec in PACKAGES:
        # Zeile publishes independently of the batch PR.
        if spec.name == "zeile" and selected is None:
            continue
        if selected and spec.name not in selected:
            continue
        pkgbuild_path = repo_root / "pkgbuilds" / spec.name / "PKGBUILD"
        if not pkgbuild_path.exists():
            continue

        release = gh_json(f"repos/{spec.repo}/releases/latest")
        tag = release["tag_name"]
        if not re.fullmatch(r"v?\d+\.\d+\.\d+", tag):
            print(f"Skipping {spec.name}: non-semver tag {tag!r}", file=sys.stderr)
            continue
        version = tag.lstrip("v")

        release_assets = {asset["name"] for asset in release.get("assets", [])}
        missing_assets = [
            name
            for name in required_checksum_assets(spec, version)
            if name not in release_assets
        ]
        if missing_assets:
            print(
                f"Skipping {spec.name} ({tag}): missing release assets {', '.join(missing_assets)}",
                file=sys.stderr,
            )
            continue

        sha_x86, sha_arm = fetch_checksums(spec, tag, version)
        original = pkgbuild_path.read_text(encoding="utf-8")
        if spec.name == "zeile":
            asset = spec.x86_64_asset.format(version=version)
            digest = next((a.get("digest") for a in release["assets"] if a["name"] == asset), None)
            if digest != f"sha256:{sha_x86}":
                raise ValueError(f"{asset} digest differs from SHA256SUMS")
            old = re.search(r"^pkgver=([0-9.]+)$", original, re.MULTILINE).group(1)
            if tuple(map(int, version.split("."))) < tuple(map(int, old.split("."))):
                raise ValueError("Refusing to downgrade Zeile")
            if version == old and f"sha256sums=('{sha_x86}')" not in original:
                raise ValueError("Zeile archive changed without a version bump")
        updated = update_pkgbuild_text(original, version, sha_x86, sha_arm)
        if updated != original:
            pkgbuild_path.write_text(updated, encoding="utf-8")
            updated_packages.append((spec.name, version))
            print(f"Updated {spec.name} -> {version}")
        else:
            print(f"Up to date: {spec.name} ({version})")

    if updated_packages:
        summary = ", ".join(f"{name} {ver}" for name, ver in updated_packages)
        print(f"UPDATED={summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
