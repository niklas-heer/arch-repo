# Arch Linux and Omarchy Package Repository (`[nheer]`)

GPG-signed binary pacman repository for CLI tools maintained by Niklas Heer (`x86_64`).

## Install on Omarchy or Arch Linux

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
   sudo chmod 755 /etc/pacman.d/gnupg
   ```

2. Add the repository to `/etc/pacman.conf`:

   ```ini
   [nheer]
   SigLevel = Required DatabaseRequired
   Server = https://github.com/niklas-heer/arch-repo/releases/download/$arch
   ```

3. Sync pacman and install any package:

   ```bash
   sudo pacman -Sy
   omarchy pkg add repot       # Omarchy
   sudo pacman -S repot        # Arch Linux
   ```

## Packages

| Package | Upstream | Description |
|---------|----------|-------------|
| `kipferl` | [`niklas-heer/kipferl`](https://github.com/niklas-heer/kipferl) | Bake Python CLI apps into fast standalone binaries |
| `latchrun` | [`niklas-heer/latchrun`](https://github.com/niklas-heer/latchrun) | Local command sessions with scoped credential access |
| `quirl` | [`niklas-heer/quirl`](https://github.com/niklas-heer/quirl) | A well-stirred shell with typed data pipelines and a Lua extension SDK |
| `repot` | [`niklas-heer/repot`](https://github.com/niklas-heer/repot) | Keep every Git repository on a machine organised, current and portable |
| `sceno` | [`niklas-heer/sceno`](https://github.com/niklas-heer/sceno) | Declarative architecture diagrams and slide decks from KDL |
| `sideporch` | [`niklas-heer/sideporch`](https://github.com/niklas-heer/sideporch) | Small, self-hosted team chat that ships as one static binary |
| `tdx` | [`niklas-heer/tdx`](https://github.com/niklas-heer/tdx) | Your todos, in markdown, at terminal speed |
| `vrdx` | [`niklas-heer/vrdx`](https://github.com/niklas-heer/vrdx) | Engineering decisions in portable Markdown |

## Security model

- Every package (`.pkg.tar.zst`) and repository database (`nheer.db`, `nheer.files`) is signed with a dedicated Ed25519 GPG key (`29F568AE95EC90318408C9EAC6720BECE8A51E58`).
- `pacman` enforces `SigLevel = Required DatabaseRequired`, rejecting unsigned or modified packages and databases.
- No untrusted `PKGBUILD` scripts run on your machine during installation.
- Upstream release binaries are checked against their published SHA256 checksums before packaging.

## Adding another package

1. Create `pkgbuilds/<name>/PKGBUILD` and add an entry to `scripts/update-packages.py` (and the smoke test in `.github/workflows/publish.yml`).
2. Push or merge to `main`. GitHub Actions builds inside `archlinux:base-devel`, signs the packages and database, and updates the `x86_64` release.
3. Install with `omarchy pkg add <name>`.

## Local signing and secret sync with 1Password

The signing key lives in 1Password (`Private` -> `Arch Repo GPG Signing Key`). You can build and sign locally without keeping a private key on disk:

```bash
SIGN=1 op run --env-file=.env.op -- ./scripts/build-repo.sh
```

To sync rotated secrets from 1Password to GitHub Actions:

```bash
./scripts/sync-gh-secrets.sh
```
