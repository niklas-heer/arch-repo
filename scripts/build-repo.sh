#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="${REPO_NAME:-nheer}"
OUT_DIR="${OUT_DIR:-$(pwd)/dist}"
SIGN="${SIGN:-0}"
GPG_KEY_FPR="${GPG_KEY_FPR:-29F568AE95EC90318408C9EAC6720BECE8A51E58}"
PUBLISHED_URL="${PUBLISHED_URL:-https://arch.nheer.io/x86_64}"
export PACKAGER="${PACKAGER:-Niklas Heer <me@nheer.io>}"

TMP_GNUPGHOME=""
PUBLISHED_DIR=$(mktemp -d)
cleanup() {
  rm -rf "$PUBLISHED_DIR"
  if [[ -n "$TMP_GNUPGHOME" && -d "$TMP_GNUPGHOME" ]]; then
    rm -rf "$TMP_GNUPGHOME"
  fi
}
trap cleanup EXIT

if [[ "$SIGN" == "1" && -n "${GPG_PRIVATE_KEY:-}" ]]; then
  TMP_GNUPGHOME=$(mktemp -d)
  chmod 700 "$TMP_GNUPGHOME"
  export GNUPGHOME="$TMP_GNUPGHOME"
  gpg --batch --pinentry-mode loopback --passphrase-fd 3 --import \
    3<<<"$GPG_PASSPHRASE" <<<"$GPG_PRIVATE_KEY"
fi

mkdir -p "$OUT_DIR"

sign_file() {
  local target="$1"
  gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 \
    --local-user "$GPG_KEY_FPR" --detach-sign --output "${target}.sig" "$target" \
    3<<<"$GPG_PASSPHRASE"
  gpg --verify "${target}.sig" "$target"
}

run_makepkg() {
  local dir="$1"
  shift
  if [[ $EUID -eq 0 ]]; then
    su -s /bin/bash builder -c "cd '$dir' && makepkg $*"
  else
    (cd "$dir" && makepkg "$@")
  fi
}

# Download a published file. Returns 1 if it does not exist and stops on any other failure, so
# that a network problem never leads to a rebuild of a published package.
fetch_published() {
  local name="$1" status
  # The query makes Cloudflare read the bucket instead of answering from its cache.
  status=$(curl -sSL --retry 3 -o "$PUBLISHED_DIR/$name" -w '%{http_code}' \
    "$PUBLISHED_URL/$name?build=$(date +%s%N)") || status="failed"
  case "$status" in
    200) return 0 ;;
    404) return 1 ;;
    *)
      echo "Error: could not check for published $name (HTTP $status)" >&2
      exit 1
      ;;
  esac
}

# Mirrors and clients cache a package file by its name, and a rebuild gives different bytes.
# So a published package is kept as it is, and a changed PKGBUILD needs a new pkgrel or pkgver.
reuse_published() {
  local name="$1" pkgbuild="$2" built_from
  fetch_published "$name" || return 1
  fetch_published "$name.sig" || return 1
  if ! gpgv --keyring "$PUBLISHED_DIR/key.gpg" "$PUBLISHED_DIR/$name.sig" "$PUBLISHED_DIR/$name"; then
    echo "Error: published $name has no valid signature" >&2
    exit 1
  fi
  built_from=$(bsdtar -xOf "$PUBLISHED_DIR/$name" .BUILDINFO | sed -n 's/^pkgbuild_sha256sum = //p')
  if [[ "$built_from" != "$(sha256sum "$pkgbuild" | cut -d' ' -f1)" ]]; then
    echo "Error: $name is already published from a different PKGBUILD. Raise pkgrel in $pkgbuild." >&2
    exit 1
  fi
  mv "$PUBLISHED_DIR/$name" "$OUT_DIR/$name" || exit 1
  if [[ "$SIGN" == "1" ]]; then
    mv "$PUBLISHED_DIR/$name.sig" "$OUT_DIR/$name.sig" || exit 1
  fi
}

gpg --dearmor < public-key.asc > "$PUBLISHED_DIR/key.gpg"

for pkgdir in pkgbuilds/*; do
  [[ -f "$pkgdir/PKGBUILD" ]] || continue
  pkg=$(basename "$pkgdir")

  work=$(mktemp -d)
  cp -a "$pkgdir/." "$work/"
  if [[ $EUID -eq 0 ]]; then
    chown -R builder:builder "$work"
  fi

  name=$(basename "$(run_makepkg "$work" --packagelist)")
  if reuse_published "$name" "$pkgdir/PKGBUILD"; then
    echo "==> Keeping published $name"
    rm -rf "$work"
    continue
  fi

  echo "==> Building $pkg"
  if [[ $EUID -eq 0 ]]; then
    run_makepkg "$work" -fsc --noconfirm
  else
    run_makepkg "$work" -fc --noconfirm
  fi

  shopt -s nullglob
  pkgs=("$work"/*.pkg.tar.zst)
  shopt -u nullglob
  if (( ${#pkgs[@]} == 0 )); then
    echo "Error: no package produced for $pkg" >&2
    exit 1
  fi

  for built in "${pkgs[@]}"; do
    dest="$OUT_DIR/$(basename "$built")"
    cp -f "$built" "$dest"
    if [[ "$SIGN" == "1" ]]; then
      sign_file "$dest"
    fi
  done

  rm -rf "$work"
done

echo "==> Building repository database ($REPO_NAME)"
cd "$OUT_DIR"
rm -f "${REPO_NAME}.db"* "${REPO_NAME}.files"*
repo-add --remove "${REPO_NAME}.db.tar.zst" ./*.pkg.tar.zst

# GitHub Releases does not preserve symlinks, so publish real copies for .db and .files.
rm -f "${REPO_NAME}.db" "${REPO_NAME}.files"
cp -f "${REPO_NAME}.db.tar.zst" "${REPO_NAME}.db"
cp -f "${REPO_NAME}.files.tar.zst" "${REPO_NAME}.files"

if [[ "$SIGN" == "1" ]]; then
  sign_file "${REPO_NAME}.db.tar.zst"
  cp -f "${REPO_NAME}.db.tar.zst.sig" "${REPO_NAME}.db.sig"
  sign_file "${REPO_NAME}.files.tar.zst"
  cp -f "${REPO_NAME}.files.tar.zst.sig" "${REPO_NAME}.files.sig"
fi

ls -la "$OUT_DIR"
