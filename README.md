# nheer: Arch Linux and Omarchy package repository

This is my package repository for Arch Linux and Omarchy on `x86_64` (64-bit Intel and AMD). Add it once, and you can install my command-line tools and the Ardia browser with `pacman`, and they update with the rest of your system.

- **Prebuilt.** You download ready-made packages. Nothing compiles on your machine.
- **Signed.** Every package and the package list carry a GPG signature. `pacman` refuses anything that fails the check.
- **`x86_64` only.** There are no ARM builds yet.

`pacman` calls the repository `[nheer]`, the name of its section in `/etc/pacman.conf`. You can also use it when installing a package, for example `nheer/repot`. On macOS, the same tools are in my [Homebrew tap](https://github.com/niklas-heer/homebrew-tap).

## Packages

### Tools by Niklas Heer

| Package | What it does | Upstream |
| --- | --- | --- |
| `kipferl` | Turns Python command-line apps into standalone binaries. | [niklas-heer/kipferl](https://github.com/niklas-heer/kipferl) |
| `latchrun` | Runs local command sessions with scoped credential access. | [niklas-heer/latchrun](https://github.com/niklas-heer/latchrun) |
| `quirl` | A well-stirred shell with typed data pipelines and a Lua extension SDK. | [niklas-heer/quirl](https://github.com/niklas-heer/quirl) |
| `repot` | Organizes and updates Git repositories across your machine. | [niklas-heer/repot](https://github.com/niklas-heer/repot) |
| `sceno` | Creates architecture diagrams and slide decks from KDL text files. | [niklas-heer/sceno](https://github.com/niklas-heer/sceno) |
| `sideporch` | Runs self-hosted team chat from a single static binary. | [niklas-heer/sideporch](https://github.com/niklas-heer/sideporch) |
| `tdx` | Manages Markdown to-do lists from the terminal. | [niklas-heer/tdx](https://github.com/niklas-heer/tdx) |
| `vrdx` | Records engineering decisions in Markdown. | [niklas-heer/vrdx](https://github.com/niklas-heer/vrdx) |

### Third-party packages

| Package | What it does | Upstream |
| --- | --- | --- |
| `ardia-bin` | Repacks the official Linux release of Ardia, a Chromium-based browser with Arc's sidebar and Dia's polish. Installs the `ardia` command. | [ardia.dev](https://ardia.dev), [ardia-browser/ardia](https://github.com/ardia-browser/ardia) |

## Install

### Quick setup

The [installer script](scripts/install-repo.sh) asks for your `sudo` password and makes these changes:

1. It downloads the repository's public signing key and stops if the fingerprint does not match `29F5 68AE 95EC 9031 8408 C9EA C672 0BEC E8A5 1E58`.
2. It imports the key into pacman's keyring and marks it as trusted on this machine (`pacman-key --lsign-key`).
3. It sets `/etc/pacman.d/gnupg` to mode `755` and its public keyring files (`pubring.gpg`, `trustdb.gpg`) to `644`. Non-root commands such as `pacman -Si` and `omarchy pkg install` need that to verify signed package lists. Private keys stay private.
4. It backs up `/etc/pacman.conf` to `/etc/pacman.conf.bak.<timestamp>`, then appends the `[nheer]` section if it is not already there.
5. It refreshes pacman's package lists with `pacman -Sy`.

It installs no packages, and running it again is safe.

```bash
curl -fsSL https://raw.githubusercontent.com/niklas-heer/arch-repo/main/scripts/install-repo.sh | bash
```

To read the script before running it:

```bash
curl -fsSLO https://raw.githubusercontent.com/niklas-heer/arch-repo/main/scripts/install-repo.sh
less install-repo.sh
bash install-repo.sh
```

### Manual setup

These steps do the same thing by hand.

1. Download the signing key and check its fingerprint:

   ```bash
   curl -fsSLO https://raw.githubusercontent.com/niklas-heer/arch-repo/main/public-key.asc
   gpg --show-keys --with-fingerprint public-key.asc
   ```

   Continue only if the output shows `29F5 68AE 95EC 9031 8408 C9EA C672 0BEC E8A5 1E58`.

2. Import the key, trust it locally, and make pacman's public keyring readable for non-root queries:

   ```bash
   sudo pacman-key --add public-key.asc
   sudo pacman-key --lsign-key 29F568AE95EC90318408C9EAC6720BECE8A51E58
   sudo chmod 755 /etc/pacman.d/gnupg
   sudo chmod 644 /etc/pacman.d/gnupg/pubring.gpg /etc/pacman.d/gnupg/trustdb.gpg
   ```

3. Back up `/etc/pacman.conf`, then append this section at the end. `pacman` expands `$arch` automatically.

   ```ini
   [nheer]
   SigLevel = Required DatabaseRequired
   Server = https://github.com/niklas-heer/arch-repo/releases/download/$arch
   ```

### Install a package

After setup, install your first package together with a full system upgrade so Arch stays in sync:

```bash
sudo pacman -Syu nheer/repot
```

Once your system is up to date, you can browse or install packages directly:

```bash
pacman -Sl nheer
omarchy pkg add repot       # Omarchy
sudo pacman -S nheer/repot  # Arch Linux
```

## Updates

Packages from `[nheer]` update with the rest of your system. Run `omarchy update` on Omarchy or `sudo pacman -Syu` on Arch Linux.

An hourly workflow checks my tools for new releases and opens a pull request here. Merging it builds, signs, and publishes the update. I update `ardia-bin` by hand.

## Remove the repository

1. List and uninstall any packages you installed from `[nheer]`:

   ```bash
   pacman -Sl nheer | grep '\[installed'
   sudo pacman -Rns repot
   ```

2. Remove the `[nheer]` section from `/etc/pacman.conf` in an editor (the `[nheer]` header, `SigLevel`, and `Server` lines).

3. Remove the signing key and cached package lists:

   ```bash
   sudo pacman-key --delete 29F568AE95EC90318408C9EAC6720BECE8A51E58
   sudo rm -f /var/lib/pacman/sync/nheer.*
   ```

The setup script leaves a backup at `/etc/pacman.conf.bak.<timestamp>`. Delete it once you no longer need it.

## Trust and verification

Adding a third-party repository means trusting its maintainer, since `pacman` installs packages as root. This section explains what the signatures verify and what they do not.

**What the signatures cover.** One dedicated Ed25519 GPG key signs every package and package list (`nheer.db` and `nheer.files`):

```text
Niklas Heer (Arch Package Signing) <me@nheer.io>
29F5 68AE 95EC 9031 8408 C9EA C672 0BEC E8A5 1E58
```

With `SigLevel = Required DatabaseRequired`, `pacman` rejects any package or database without a valid signature from this key. A tampered download or swapped release asset fails that check.

**How packages are built.** GitHub Actions builds every package in a clean `archlinux:base-devel` container from the recipes in [`pkgbuilds/`](pkgbuilds/). Each `PKGBUILD` pins the SHA-256 hash of its downloaded files, and `makepkg` stops if a download does not match. The workflow then signs the packages and databases and uploads them to the [`x86_64` release](https://github.com/niklas-heer/arch-repo/releases/tag/x86_64).

**What the signatures do not cover.** A signature proves a package came from my build. It does not guarantee the software inside has no bugs. I write and release the eight tools in the first table myself. Ardia comes from the Ardia project, and I repack its official Linux archive without auditing its source.

**Check your setup.** Run these commands to verify the trusted key, repository listing, and signature validation on an installed package:

```bash
pacman-key --list-keys 29F568AE95EC90318408C9EAC6720BECE8A51E58
pacman -Sl nheer
pacman -Qi repot
```

In `pacman -Qi`, `Validated By` lists `Signature` when the package passed signature verification.

## Problems and requests

Open an [issue](https://github.com/niklas-heer/arch-repo/issues) if repository setup fails or a package is out of date. Report bugs in a tool itself in that tool's upstream repository.

---

## Maintainer notes

Everything below is for maintaining this repository. Users do not need it.

### Publishing workflows

- [`publish.yml`](.github/workflows/publish.yml) runs on pushes to `main` that touch `pkgbuilds/`, `scripts/build-repo.sh`, or the workflow itself. It builds all packages with [`scripts/build-repo.sh`](scripts/build-repo.sh), signs them, installs them from the signed local repository as a test, and updates the `x86_64` release.
- [`update-packages.yml`](.github/workflows/update-packages.yml) runs hourly. It runs [`scripts/update-packages.py`](scripts/update-packages.py) to compare each `PKGBUILD` against upstream releases and opens a pull request with updated versions and SHA-256 hashes.

### Add a package

1. Create `pkgbuilds/<name>/PKGBUILD`.
2. Add the package to `PACKAGES` in `scripts/update-packages.py` if it uses GitHub releases with SHA-256 checksums.
3. Add it to the install check in `.github/workflows/publish.yml` and to the package table in this README.
4. Merge to `main`. GitHub Actions builds, signs, and publishes it.

### Build and sign locally

The signing key lives in 1Password (vault `Private`, item `Arch Repo GPG Signing Key`). `.env.op` holds only secret references, never the key itself. Build and sign into `dist/` without writing the private key to disk:

```bash
SIGN=1 op run --env-file=.env.op -- ./scripts/build-repo.sh
```

### Rotate signing secrets

After updating the key or passphrase in 1Password, sync both to GitHub Actions secrets:

```bash
./scripts/sync-gh-secrets.sh
```

A new key also requires replacing `public-key.asc` and updating the fingerprint in this README, `scripts/install-repo.sh`, `scripts/build-repo.sh`, and `.github/workflows/publish.yml`.
