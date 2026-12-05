#!/usr/bin/env bash
set -euo pipefail

run_root() {
  if [[ $EUID -eq 0 ]]; then
    "$@"
  else
    sudo "$@"
  fi
}

main() {
  local repo_name="nheer"
  local github_repo="niklas-heer/arch-repo"
  local expected_fpr="29F568AE95EC90318408C9EAC6720BECE8A51E58"
  local key_url="https://raw.githubusercontent.com/${github_repo}/main/public-key.asc"
  local server_url="https://github.com/${github_repo}/releases/download/\$arch"
  local pacman_conf="${PACMAN_CONF:-/etc/pacman.conf}"

  local tmp_key
  tmp_key=$(mktemp)
  trap 'rm -f -- "${tmp_key:-}"' EXIT

  local script_path="${BASH_SOURCE[0]:-}"
  local local_key=""
  if [[ -n "$script_path" && -f "$script_path" ]]; then
    local script_dir
    script_dir=$(cd -- "$(dirname -- "$script_path")" && pwd)
    if [[ -f "$script_dir/../public-key.asc" ]]; then
      local_key="$script_dir/../public-key.asc"
    fi
  fi

  if [[ -n "$local_key" ]]; then
    cp "$local_key" "$tmp_key"
  else
    echo "==> Downloading signing key from ${key_url}"
    curl -fsSL "$key_url" -o "$tmp_key"
  fi

  local actual_fpr
  actual_fpr=$(gpg --show-keys --with-colons "$tmp_key" | awk -F: '/^fpr:/ {print $10; exit}')
  if [[ "$actual_fpr" != "$expected_fpr" ]]; then
    echo "Error: GPG key fingerprint mismatch!" >&2
    echo "  Expected: $expected_fpr" >&2
    echo "  Got:      $actual_fpr" >&2
    exit 1
  fi

  echo "==> Importing and locally signing key ${expected_fpr}"
  run_root pacman-key --add "$tmp_key"
  run_root pacman-key --lsign-key "$expected_fpr"
  # Ensure non-root pacman queries (pacman -Si, omarchy pkg install) can read
  # pubring.gpg when verifying signed repo databases (private keys remain 0700/0600).
  run_root chmod 755 /etc/pacman.d/gnupg
  run_root bash -c 'chmod 644 /etc/pacman.d/gnupg/pubring.gpg /etc/pacman.d/gnupg/trustdb.gpg 2>/dev/null || true'

  if grep -qE "^\[${repo_name}\]$" "$pacman_conf"; then
    echo "==> [${repo_name}] is already configured in ${pacman_conf}"
  else
    local backup="${pacman_conf}.bak.$(date +%s)"
    run_root cp "$pacman_conf" "$backup"
    echo "==> Backed up ${pacman_conf} to ${backup}"
    run_root tee -a "$pacman_conf" >/dev/null <<EOF

[${repo_name}]
SigLevel = Required DatabaseRequired
Server = ${server_url}
EOF
    echo "==> Added [${repo_name}] repository to ${pacman_conf}"
  fi

  echo "==> Syncing pacman databases"
  run_root pacman -Sy

  echo ""
  echo "Done! Install your first package with a full upgrade:"
  echo "  sudo pacman -Syu nheer/repot"
  echo "Or on Omarchy (after upgrading):"
  echo "  omarchy pkg add repot"
}

main "$@"
