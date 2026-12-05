#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="${REPO_NAME:-nheer}"
OUT_DIR="${OUT_DIR:-$(pwd)/dist}"
SIGN="${SIGN:-0}"
GPG_KEY_FPR="${GPG_KEY_FPR:-29F568AE95EC90318408C9EAC6720BECE8A51E58}"
export PACKAGER="${PACKAGER:-Niklas Heer <me@nheer.io>}"

TMP_GNUPGHOME=""
cleanup() {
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

for pkgdir in pkgbuilds/*; do
  [[ -f "$pkgdir/PKGBUILD" ]] || continue
  pkg=$(basename "$pkgdir")
  echo "==> Building $pkg"

  work=$(mktemp -d)
  cp -a "$pkgdir/." "$work/"

  if [[ $EUID -eq 0 ]]; then
    chown -R builder:builder "$work"
    su -s /bin/bash builder -c "cd '$work' && makepkg -fsc --noconfirm"
  else
    (cd "$work" && makepkg -fc --noconfirm)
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
