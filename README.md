<p align="center">
  <img src="assets/header.png" width="880" alt="[nheer]: Signed packages for Arch Linux and Omarchy">
</p>

<p align="center">
  <a href="https://github.com/niklas-heer/arch-repo/actions/workflows/publish.yml"><img src="https://github.com/niklas-heer/arch-repo/actions/workflows/publish.yml/badge.svg" alt="Build and publish"></a>
  <img src="https://img.shields.io/badge/arch-x86__64-1793D1" alt="x86_64">
  <a href="#trust-and-verification"><img src="https://img.shields.io/badge/GPG-Ed25519%20signed-F59E0B" alt="GPG Ed25519 signed"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/niklas-heer/arch-repo" alt="License"></a>
</p>

<p align="center">
  <a href="https://packages.nheer.io/#arch">Package explorer</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#packages">Packages</a> ·
  <a href="#updates">Updates</a> ·
  <a href="#trust-and-verification">Trust and verification</a> ·
  <a href="#remove-the-repository">Remove</a>
</p>

---

Add `[nheer]` once to install my tools on Arch Linux and [Omarchy](https://omarchy.org) with `pacman`. Every package updates alongside the rest of your system.

- **Prebuilt binaries.** Download ready-made packages for `x86_64` (64-bit Intel and AMD). Nothing compiles on your machine.
- **GPG-signed.** One Ed25519 key signs every package and the package database. `pacman` blocks anything that fails verification.
- **System-managed updates.** Run `omarchy update` or `sudo pacman -Syu` as usual.

In `/etc/pacman.conf`, the repository section is named `[nheer]`, so you can also qualify any package name as `nheer/<package>`. ARM64 (`aarch64`) builds are not available yet. On macOS, the same command-line tools live in my [Homebrew tap](https://github.com/niklas-heer/homebrew-tap).

## Quick start

### 1. Add the repository

Run the [setup script](scripts/install-repo.sh). It asks for `sudo`, verifies the signing key fingerprint, backs up `/etc/pacman.conf`, adds `[nheer]`, and refreshes `pacman`. It installs no packages, and running it again is safe.

```bash
curl -fsSL https://raw.githubusercontent.com/niklas-heer/arch-repo/main/scripts/install-repo.sh | bash
```

To read the script before running it:

```bash
curl -fsSLO https://raw.githubusercontent.com/niklas-heer/arch-repo/main/scripts/install-repo.sh
less install-repo.sh
bash install-repo.sh
```

<details>
<summary>What the setup script changes</summary>

1. Downloads [`public-key.asc`](public-key.asc) and stops if the fingerprint does not match `29F5 68AE 95EC 9031 8408 C9EA C672 0BEC E8A5 1E58`.
2. Imports the key into `pacman`'s keyring and trusts it locally (`pacman-key --lsign-key`).
3. Sets `/etc/pacman.d/gnupg` to mode `755` and its public keyring files (`pubring.gpg`, `trustdb.gpg`) to `644`. Non-root queries such as `pacman -Si` and `omarchy pkg` need read access to verify signed package databases. Private keys stay private.
4. Backs up `/etc/pacman.conf` to `/etc/pacman.conf.bak.<timestamp>`, then adds `[nheer]` (with `https://arch.nheer.io/$arch` as primary mirror and GitHub Releases as fallback) or adds the primary mirror to an existing `[nheer]` section.
5. Syncs `pacman`'s package databases with `pacman -Sy`.

</details>

### 2. Install packages

Install your first package together with a full system upgrade so Arch stays in sync:

```bash
sudo pacman -Syu nheer/repot
```

Once your system is up to date, browse or install any package directly:

```bash
pacman -Sl nheer              # list every package in [nheer]
omarchy pkg add repot         # install on Omarchy
sudo pacman -S nheer/repot    # install on Arch Linux
```

### Manual setup

If you prefer to configure `[nheer]` yourself instead of running the script:

1. Download the signing key and verify its fingerprint:

   ```bash
   curl -fsSLO https://raw.githubusercontent.com/niklas-heer/arch-repo/main/public-key.asc
   gpg --show-keys --with-fingerprint public-key.asc
   ```

   Continue only if the fingerprint is `29F5 68AE 95EC 9031 8408 C9EA C672 0BEC E8A5 1E58`.

2. Import the key, trust it locally, and allow non-root `pacman` queries to read the public keyring:

   ```bash
   sudo pacman-key --add public-key.asc
   sudo pacman-key --lsign-key 29F568AE95EC90318408C9EAC6720BECE8A51E58
   sudo chmod 755 /etc/pacman.d/gnupg
   sudo chmod 644 /etc/pacman.d/gnupg/pubring.gpg /etc/pacman.d/gnupg/trustdb.gpg
   ```

3. Back up `/etc/pacman.conf`, then append this section at the end (`pacman` expands `$arch` automatically; Cloudflare R2 at `arch.nheer.io` is the primary mirror and GitHub Releases is the fallback):

   ```ini
   [nheer]
   SigLevel = Required DatabaseRequired
   Server = https://arch.nheer.io/$arch
   Server = https://github.com/niklas-heer/arch-repo/releases/download/$arch
   ```

4. Sync and install with `sudo pacman -Syu nheer/<package>`.

## Packages

### Command-line tools by Niklas Heer

| Package | What it does | Upstream |
| --- | --- | --- |
| `besuch` | Runs scripts from GitHub and lets you choose what they may do. | [morrow-lang/besuch](https://github.com/morrow-lang/besuch) |
| `kipferl` | Turns Python command-line apps into standalone binaries. | [niklas-heer/kipferl](https://github.com/niklas-heer/kipferl) |
| `latchrun` | Runs local command sessions with scoped credential access. | [niklas-heer/latchrun](https://github.com/niklas-heer/latchrun) |
| `morrow` | Embeddable, statically typed, deterministic sandboxed language CLI, LSP, and C/C++ FFI library. | [morrow-lang/morrow](https://github.com/morrow-lang/morrow) |
| `quirl` | A shell with typed data pipelines and a Lua extension SDK. | [niklas-heer/quirl](https://github.com/niklas-heer/quirl) |
| `repot` | Organizes and updates Git repositories across your machine. | [niklas-heer/repot](https://github.com/niklas-heer/repot) |
| `sceno` | Creates architecture diagrams and slide decks from KDL text files. | [niklas-heer/sceno](https://github.com/niklas-heer/sceno) |
| `sideporch` | Runs self-hosted team chat from a single static binary. | [niklas-heer/sideporch](https://github.com/niklas-heer/sideporch) |
| `tdx` | Manages Markdown to-do lists from the terminal. | [niklas-heer/tdx](https://github.com/niklas-heer/tdx) |
| `vrdx` | Records engineering decisions in Markdown. | [niklas-heer/vrdx](https://github.com/niklas-heer/vrdx) |
| `yearwood` | Replays decisions on writable database branches. | [niklas-heer/yearwood](https://github.com/niklas-heer/yearwood) |
| `zdeck` | Adds completions, task discovery and searchable output to Bash and Zsh. | [niklas-heer/zdeck](https://github.com/niklas-heer/zdeck) |
| `zeile` | Native editor with Agent Studio and offline examples in `/usr/share/zeile`. An hourly job checks GitHub releases and dispatches the signed repository build. | [niklas-heer/zeile](https://github.com/niklas-heer/zeile) |

### Retired packages

- **`ardia-bin`** moved to Ardia's own signed Stable and Nightly Arch repositories. See the [Ardia Linux install guide](https://ardia.dev/docs/linux#arch-linux) to switch.

## Updates

Packages from `[nheer]` update with the rest of your system. Run `omarchy update` on Omarchy or `sudo pacman -Syu` on Arch Linux.

An hourly workflow checks every package for new upstream releases, verifies its SHA-256 checksums, and opens a pull request here. Merging that pull request builds, signs, and publishes the updated packages.

A published package file never changes. The build keeps the files that are already published and only builds new versions, so a change to a `PKGBUILD` needs a new `pkgver` or `pkgrel`.

## Trust and verification

Adding a third-party repository means trusting its maintainer, because `pacman` installs packages as root. Here is what the signatures verify and what they do not.

**What the signatures cover.** One dedicated Ed25519 GPG key signs every package and package database (`nheer.db` and `nheer.files`):

```text
Niklas Heer (Arch Package Signing) <me@nheer.io>
29F5 68AE 95EC 9031 8408 C9EA C672 0BEC E8A5 1E58
```

With `SigLevel = Required DatabaseRequired`, `pacman` refuses any package or package database that fails signature verification. A tampered download or swapped release asset fails that check.

**How packages are built.** GitHub Actions builds every package in a clean `archlinux:base-devel` container from the recipes in [`pkgbuilds/`](pkgbuilds/). Each `PKGBUILD` pins the SHA-256 hash of its downloaded files, so `makepkg` stops if a download does not match. The workflow signs the packages and databases, smoke-tests installation with `pacman`, and publishes the files to `https://arch.nheer.io/x86_64` (Cloudflare R2) and the [`x86_64` GitHub release](https://github.com/niklas-heer/arch-repo/releases/tag/x86_64).

**What the signatures do not cover.** A signature proves a package came from this repository's build. It does not guarantee the software inside has no bugs. I write and release all twelve packages in this repository myself.

**Verify your setup.** Run these commands to inspect the trusted key, list available packages, and confirm signature validation on an installed package:

```bash
pacman-key --list-keys 29F568AE95EC90318408C9EAC6720BECE8A51E58
pacman -Sl nheer
pacman -Qi repot
```

In `pacman -Qi`, `Validated By` shows `Signature` when the package passed signature verification.

## Remove the repository

1. List and uninstall any packages you installed from `[nheer]`:

   ```bash
   pacman -Sl nheer | grep '\[installed'
   sudo pacman -Rns repot
   ```

2. Remove the `[nheer]` section (the header, `SigLevel`, and `Server` lines) from `/etc/pacman.conf`.

3. Delete the signing key and cached package databases:

   ```bash
   sudo pacman-key --delete 29F568AE95EC90318408C9EAC6720BECE8A51E58
   sudo rm -f /var/lib/pacman/sync/nheer.*
   ```

The setup script leaves a backup at `/etc/pacman.conf.bak.<timestamp>`. You can delete it once you no longer need it.

## Problems and requests

Open an [issue](https://github.com/niklas-heer/arch-repo/issues) if repository setup fails or a package is out of date. Report bugs in an individual tool or browser in its upstream repository.

---

<details>
<summary>Maintainer notes</summary>

Everything in this section is for maintaining this repository. Users do not need it.

### Publishing workflows

- [`publish.yml`](.github/workflows/publish.yml) runs on pushes to `main` that touch `pkgbuilds/`, `scripts/build-repo.sh`, `scripts/publish-r2.py`, or the workflow itself. It builds and signs new package versions with [`scripts/build-repo.sh`](scripts/build-repo.sh), keeps the packages that are already published, installs all of them from the signed local repository as a smoke test, publishes them to Cloudflare R2 (`arch.nheer.io`) with [`scripts/publish-r2.py`](scripts/publish-r2.py), and mirrors them to the `x86_64` GitHub release.
- [`update-packages.yml`](.github/workflows/update-packages.yml) runs hourly. It runs [`scripts/update-packages.py`](scripts/update-packages.py) to compare each `PKGBUILD` against upstream releases and opens a pull request with updated versions and SHA-256 hashes.

### Add a package

1. Create `pkgbuilds/<name>/PKGBUILD`.
2. Add the package to `PACKAGES` in `scripts/update-packages.py` if it uses GitHub releases with SHA-256 checksums.
3. Add it to the install check in `.github/workflows/publish.yml` and to the package table in this README.
4. Merge to `main`. GitHub Actions builds, signs, and publishes it.

### Go back to an older version

Keep the older `pkgver`, but set `pkgrel` higher than any release of that version published before. Publishing removes old package files from the server, while Cloudflare can keep serving a copy for a year. A rebuild under the old file name would not match that copy.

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

A new key also requires replacing `public-key.asc` and updating the fingerprint in this README, `scripts/install-repo.sh`, `scripts/build-repo.sh`, and `.github/workflows/publish.yml`. Raise `pkgrel` in every `PKGBUILD` in the same change. The build stops at published packages that the old key signed, and a new `pkgrel` makes it build and sign them again.

</details>
