#!/usr/bin/env python3
"""Sync built Arch repository files to Cloudflare R2 over S3 SigV4.

Upload order keeps clients consistent during updates:
1. Package archives and their signatures (immutable cache, skipped if MD5 matches). A published
   package is never replaced, because caches keep serving the old bytes under the same name.
2. Repository databases and file lists (no-cache so edge revalidates immediately).
3. Removal of stale objects no longer present in the local dist directory.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import hmac
import os
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

AWS_REGION = "auto"
AWS_SERVICE = "s3"
S3_NS = {"s3": "http://s3.amazonaws.com/doc/2006-03-01/"}
PACKAGE_CACHE_CONTROL = "public, max-age=31536000, immutable"
METADATA_CACHE_CONTROL = "no-cache"


def _quote(value: str, safe: str = "-_.~") -> str:
    return urllib.parse.quote(value, safe=safe)


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _signing_key(secret_key: str, date_stamp: str) -> bytes:
    k_date = _hmac_sha256(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, AWS_REGION)
    k_service = _hmac_sha256(k_region, AWS_SERVICE)
    return _hmac_sha256(k_service, "aws4_request")


def is_metadata_file(filename: str) -> bool:
    return any(
        filename.endswith(suffix)
        for suffix in (
            ".db",
            ".db.sig",
            ".db.tar.zst",
            ".db.tar.zst.sig",
            ".files",
            ".files.sig",
            ".files.tar.zst",
            ".files.tar.zst.sig",
        )
    )


def content_type_for(filename: str) -> str:
    if filename.endswith(".sig"):
        return "application/pgp-signature"
    if filename.endswith(".zst"):
        return "application/zstd"
    return "application/octet-stream"


class R2Client:
    def __init__(self, endpoint: str, bucket: str, access_key: str, secret_key: str) -> None:
        parsed = urllib.parse.urlparse(endpoint.rstrip("/"))
        if parsed.scheme not in ("https", "http") or not parsed.netloc:
            raise ValueError(f"Invalid R2 endpoint: {endpoint}")
        self.scheme = parsed.scheme
        self.host = parsed.netloc
        self.bucket = bucket
        self.access_key = access_key
        self.secret_key = secret_key

    def _request(
        self,
        method: str,
        key: str = "",
        query: dict[str, str] | None = None,
        body: bytes = b"",
        extra_headers: dict[str, str] | None = None,
        timeout: int = 120,
    ) -> bytes:
        path_parts = [self.bucket] + ([part for part in key.split("/") if part] if key else [])
        canonical_uri = "/" + "/".join(_quote(part) for part in path_parts)

        query_items = sorted((query or {}).items())
        canonical_querystring = "&".join(f"{_quote(k)}={_quote(v)}" for k, v in query_items)

        payload_hash = hashlib.sha256(body).hexdigest()

        last_error: Exception | None = None
        for attempt in range(1, 4):
            now = dt.datetime.now(dt.timezone.utc)
            amz_date = now.strftime("%Y%m%dT%H%M%SZ")
            date_stamp = now.strftime("%Y%m%d")

            headers: dict[str, str] = {
                "host": self.host,
                "x-amz-content-sha256": payload_hash,
                "x-amz-date": amz_date,
            }
            if extra_headers:
                for k, v in extra_headers.items():
                    headers[k.lower()] = v.strip()

            sorted_header_keys = sorted(headers.keys())
            canonical_headers = "".join(f"{k}:{headers[k]}\n" for k in sorted_header_keys)
            signed_headers = ";".join(sorted_header_keys)

            canonical_request = "\n".join(
                [
                    method,
                    canonical_uri,
                    canonical_querystring,
                    canonical_headers,
                    signed_headers,
                    payload_hash,
                ]
            )
            credential_scope = f"{date_stamp}/{AWS_REGION}/{AWS_SERVICE}/aws4_request"
            string_to_sign = "\n".join(
                [
                    "AWS4-HMAC-SHA256",
                    amz_date,
                    credential_scope,
                    hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
                ]
            )
            signature = hmac.new(
                _signing_key(self.secret_key, date_stamp),
                string_to_sign.encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()

            auth_header = (
                f"AWS4-HMAC-SHA256 Credential={self.access_key}/{credential_scope}, "
                f"SignedHeaders={signed_headers}, Signature={signature}"
            )

            url = f"{self.scheme}://{self.host}{canonical_uri}"
            if canonical_querystring:
                url = f"{url}?{canonical_querystring}"

            req_headers = {k: v for k, v in headers.items() if k != "host"}
            req_headers["Authorization"] = auth_header

            req = urllib.request.Request(
                url,
                data=body if method in ("PUT", "POST") else None,
                headers=req_headers,
                method=method,
            )
            try:
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    return resp.read()
            except urllib.error.HTTPError as exc:
                err_body = exc.read().decode("utf-8", errors="replace")
                if exc.code >= 500 and attempt < 3:
                    last_error = exc
                    time.sleep(attempt * 2)
                    continue
                raise RuntimeError(
                    f"R2 {method} {canonical_uri} failed with HTTP {exc.code}: {err_body[:400]}"
                ) from exc
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last_error = exc
                if attempt < 3:
                    time.sleep(attempt * 2)
                    continue
                raise RuntimeError(f"R2 {method} {canonical_uri} failed: {exc}") from exc

        raise RuntimeError(f"R2 {method} {canonical_uri} failed after retries: {last_error}")

    def list_objects(self, prefix: str) -> dict[str, str]:
        """Return {object_key: etag_without_quotes} for all objects under prefix."""
        objects: dict[str, str] = {}
        continuation: str | None = None
        while True:
            query = {"list-type": "2", "prefix": prefix}
            if continuation:
                query["continuation-token"] = continuation
            raw = self._request("GET", query=query)
            root = ET.fromstring(raw)
            for item in root.findall("s3:Contents", S3_NS):
                key_el = item.find("s3:Key", S3_NS)
                etag_el = item.find("s3:ETag", S3_NS)
                if key_el is not None and key_el.text:
                    etag = (etag_el.text or "").strip('"') if etag_el is not None else ""
                    objects[key_el.text] = etag
            truncated = root.find("s3:IsTruncated", S3_NS)
            if truncated is not None and truncated.text == "true":
                next_token = root.find("s3:NextContinuationToken", S3_NS)
                if next_token is None or not next_token.text:
                    break
                continuation = next_token.text
            else:
                break
        return objects

    def put_file(self, key: str, path: pathlib.Path, cache_control: str) -> None:
        data = path.read_bytes()
        self._request(
            "PUT",
            key=key,
            body=data,
            extra_headers={
                "cache-control": cache_control,
                "content-type": content_type_for(path.name),
            },
        )

    def delete_object(self, key: str) -> None:
        self._request("DELETE", key=key)


def sync_directory(
    client: R2Client,
    dist_dir: pathlib.Path,
    prefix: str,
    dry_run: bool = False,
) -> tuple[int, int, int]:
    norm_prefix = prefix.strip("/")
    prefix_slash = f"{norm_prefix}/" if norm_prefix else ""

    files = sorted(p for p in dist_dir.iterdir() if p.is_file())
    if not files:
        raise RuntimeError(f"No files found in {dist_dir}")

    packages = [p for p in files if not is_metadata_file(p.name)]
    metadata = [p for p in files if is_metadata_file(p.name)]
    expected_keys = {f"{prefix_slash}{p.name}" for p in files}

    existing = client.list_objects(prefix_slash)
    uploaded = 0
    skipped = 0
    deleted = 0

    local_md5s = {p: hashlib.md5(p.read_bytes()).hexdigest() for p in packages}
    changed = [
        p.name
        for p in packages
        if existing.get(f"{prefix_slash}{p.name}", local_md5s[p]) != local_md5s[p]
    ]
    if changed:
        raise RuntimeError(
            f"Already published with other contents: {', '.join(changed)}. "
            "Re-run the failed publish job with its original build, or raise pkgrel."
        )

    for path in packages:
        key = f"{prefix_slash}{path.name}"
        if existing.get(key) == local_md5s[path]:
            print(f"skip   {key} (unchanged)")
            skipped += 1
            continue
        print(f"upload {key} ({path.stat().st_size} bytes, immutable)")
        if not dry_run:
            client.put_file(key, path, PACKAGE_CACHE_CONTROL)
        uploaded += 1

    for path in metadata:
        key = f"{prefix_slash}{path.name}"
        print(f"upload {key} ({path.stat().st_size} bytes, no-cache)")
        if not dry_run:
            client.put_file(key, path, METADATA_CACHE_CONTROL)
        uploaded += 1

    for key in sorted(existing.keys()):
        if key not in expected_keys:
            print(f"delete {key} (stale)")
            if not dry_run:
                client.delete_object(key)
            deleted += 1

    return uploaded, skipped, deleted


def main() -> int:
    parser = argparse.ArgumentParser(description="Publish Arch repo dist/ files to Cloudflare R2.")
    parser.add_argument("--dist-dir", type=pathlib.Path, default=pathlib.Path("dist"))
    parser.add_argument("--bucket", default=os.environ.get("R2_BUCKET", "nheer-arch-repo"))
    parser.add_argument("--prefix", default="x86_64")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    endpoint = os.environ.get("R2_ENDPOINT", "").strip()
    access_key = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
    secret_key = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
    if not endpoint or not access_key or not secret_key:
        print(
            "Error: R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY must be set",
            file=sys.stderr,
        )
        return 1

    client = R2Client(endpoint, args.bucket, access_key, secret_key)
    uploaded, skipped, deleted = sync_directory(client, args.dist_dir, args.prefix, args.dry_run)
    print(f"Done: uploaded={uploaded}, skipped={skipped}, deleted={deleted}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
