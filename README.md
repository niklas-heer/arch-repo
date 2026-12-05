# Personal Arch Linux / Omarchy Package Repository (`[nheer]`)

GPG-signed binary pacman repository for packages maintained by Niklas Heer.

## Install on Omarchy / Arch Linux

### One-command setup

```bash
curl -fsSL https://raw.githubusercontent.com/niklas-heer/arch-repo/main/scripts/install-repo.sh | bash
```

### Manual setup

1. Import and locally sign the repository GPG key (fingerprint `29F5 68AE 95EC 9031 8408 C9EA C672 0BEC E8A5 1E58`):

   ```bash
   curl -fsSL https://raw.githubusercontent.com/niklas-heer/arch-repo/main/public-key.asc \
     | sudo pacman-key --add -
   sudo pacman-key --lsign-key 29F568AE95EC90318408C9EAC6720BECE8A51E58
   ```

2. Add the repository to `/etc/pacman.conf`:

   ```ini
   [nheer]
   SigLevel = Required DatabaseRequired
   Server = https://github.com/niklas-heer/arch-repo/releases/download/$arch
   ```

3. Sync and install packages via Omarchy:

   ```bash
   sudo pacman -Sy
   omarchy pkg add repot
   ```

## Packages

| Package | Upstream | Description |
|---------|----------|-------------|
| `ardia-bin` | [`ardia-browser/ardia`](https://github.com/ardia-browser/ardia) | Chromium-based browser with Arc's sidebar and Dia's polish |
| `repot` | [`niklas-heer/repot`](https://github.com/niklas-heer/repot) | Keep every Git repository on a machine organised, current and portable |

## Security model

- Every package (`.pkg.tar.zst`) and repository database (`nheer.db`, `nheer.files`) is signed with a dedicated Ed25519 GPG key (`29F568AE95EC90318408C9EAC6720BECE8A51E58`).
- `pacman` enforces `SigLevel = Required DatabaseRequired`, rejecting unsigned or tampered packages/databases.
- No untrusted `PKGBUILD` scripts execute on your workstation at install time.
- Upstream release tarballs are verified against their published `SHA256SUMS` before packaging.

## Adding another package

1. Create `pkgbuilds/<name>/PKGBUILD`.
2. Push or merge to `main` — `.github/workflows/publish.yml` builds inside `archlinux:base-devel`, GPG-signs the package and database, and publishes to the `x86_64` GitHub Release.
3. Install with `omarchy pkg add <name>`.

## Local signing & secret sync with 1Password

The signing key lives in 1Password (`Private` → `Arch Repo GPG Signing Key`). You can build and sign locally without keeping a private key on disk:

```bash
SIGN=1 op run --env-file=.env.op -- ./scripts/build-repo.sh
```

To sync rotated secrets from 1Password to GitHub Actions:

```bash
./scripts/sync-gh-secrets.sh
```
