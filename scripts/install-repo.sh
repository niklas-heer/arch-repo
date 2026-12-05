#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="nheer"
GITHUB_REPO="niklas-heer/arch-repo"
EXPECTED_FPR="29F568AE95EC90318408C9EAC6720BECE8A51E58"
KEY_URL="https://raw.githubusercontent.com/${GITHUB_REPO}/main/public-key.asc"
SERVER_URL="https://github.com/${GITHUB_REPO}/releases/download/\$arch"

if [[ $EUID -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

tmp_key=$(mktemp)
trap 'rm -f "$tmp_key"' EXIT

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if [[ -f "$script_dir/../public-key.asc" ]]; then
  cp "$script_dir/../public-key.asc" "$tmp_key"
else
  echo "==> Downloading signing key from ${KEY_URL}"
  curl -fsSL "$KEY_URL" -o "$tmp_key"
fi

actual_fpr=$(gpg --show-keys --with-colons "$tmp_key" | awk -F: '/^fpr:/ {print $10; exit}')
if [[ "$actual_fpr" != "$EXPECTED_FPR" ]]; then
  echo "Error: GPG key fingerprint mismatch!" >&2
  echo "  Expected: $EXPECTED_FPR" >&2
  echo "  Got:      $actual_fpr" >&2
  exit 1
fi

echo "==> Importing and locally signing key ${EXPECTED_FPR}"
pacman-key --add "$tmp_key"
pacman-key --lsign-key "$EXPECTED_FPR"
# Ensure non-root pacman queries (pacman -Si, omarchy pkg install) can read
# pubring.gpg when verifying signed repo databases (private keys remain 0700/0600).
chmod 755 /etc/pacman.d/gnupg
chmod 644 /etc/pacman.d/gnupg/pubring.gpg /etc/pacman.d/gnupg/trustdb.gpg 2>/dev/null || true

if grep -qE "^\[${REPO_NAME}\]$" /etc/pacman.conf; then
  echo "==> [${REPO_NAME}] is already configured in /etc/pacman.conf"
else
  backup="/etc/pacman.conf.bak.$(date +%s)"
  cp /etc/pacman.conf "$backup"
  echo "==> Backed up /etc/pacman.conf to ${backup}"
  cat >> /etc/pacman.conf <<EOF

[${REPO_NAME}]
SigLevel = Required DatabaseRequired
Server = ${SERVER_URL}
EOF
  echo "==> Added [${REPO_NAME}] repository to /etc/pacman.conf"
fi

echo "==> Syncing pacman databases"
pacman -Sy

echo ""
echo "Done! You can now install packages with:"
echo "  omarchy pkg add repot"
