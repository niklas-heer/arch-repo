#!/usr/bin/env bash
set -euo pipefail

# Sync the GPG signing key and passphrase directly from 1Password to GitHub Actions secrets.
GITHUB_REPO="${GITHUB_REPO:-niklas-heer/arch-repo}"
OP_ITEM="${OP_ITEM:-op://Private/Arch Repo GPG Signing Key}"

op read "${OP_ITEM}/private_key" | gh secret set GPG_PRIVATE_KEY --repo "$GITHUB_REPO"
op read "${OP_ITEM}/passphrase" | gh secret set GPG_PASSPHRASE --repo "$GITHUB_REPO"
echo "Synced GPG_PRIVATE_KEY and GPG_PASSPHRASE from 1Password to ${GITHUB_REPO}."
