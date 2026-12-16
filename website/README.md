# Package explorer

[Browse packages](https://packages.nheer.io/#demo) from the Homebrew tap and the signed Arch Linux repository. Press `/` to search by name or task. Choose a package to see its version, supported systems and install command.

Use [#brew](https://packages.nheer.io/#brew), [#cask](https://packages.nheer.io/#cask), [#arch](https://packages.nheer.io/#arch) or [#omarchy](https://packages.nheer.io/#omarchy) to open one list. Add the package name to share a particular command, as in [#cask/zeile](https://packages.nheer.io/#cask/zeile) or [#arch/repot](https://packages.nheer.io/#arch/repot).

## Versions and coverage

The build reads the public Homebrew recipes on `main` and the [Arch release assets](https://github.com/niklas-heer/arch-repo/releases/tag/x86_64). It saves a dated snapshot for all three package types. The build stops if any listed version is missing or ambiguous.

The browser starts with that snapshot. It then asks the Worker for `/versions`. On a cache miss the Worker reads the same fixed GitHub URLs and caches the result for an hour. If a source fails, the page keeps its dated snapshot for that source. The Worker caches partial results for five minutes. If the GitHub API is unavailable, the Worker reads filenames from the same release’s public asset list and applies the same checks.

Only version numbers come from those responses. The code reads recipes as text and checks that each Arch package has a matching signature file. The user's package manager verifies the downloads during installation.

New releases of listed packages need no site changes. For a new package or platform change, update [catalog.mjs](public/catalog.mjs). Check the command against the package guide and adjust the test counts. Arch and Omarchy share one package set. Zeile has separate Homebrew recipes for the Mac app and the command-line tool.

## Test

Run these commands from the Arch repository root with Node.js 24 or newer. The build needs public GitHub access. The browser tests intercept requests locally and exercise both Chromium and WebKit.

```sh
npm install --prefix website --no-save --package-lock=false playwright@1.63.0 axe-core@4.10.3
website/node_modules/.bin/playwright install chromium webkit
node website/build.mjs
node --test website/unit.test.mjs
node website/browser.test.cjs
COUNTER_SERVICE=example-counters node website/deploy.mjs --dry-run
```

## Publish

Deploy the private counter Worker with the `PackagesMetrics` entrypoint first. Set `COUNTER_SERVICE` to that Worker's name in your shell. The deploy script rebuilds the site and writes the private binding to the ignored `website/.wrangler/production.json`.

```sh
node website/deploy.mjs
node website/browser.test.cjs --live
```

The live check blocks counter requests. To roll back, restore the previous version of the `packages` Worker in Cloudflare. Publishing this site leaves the package build and signing workflows alone.

## Daily counts

The client counts each of these actions at most once per page load.

| Action | When it counts |
| --- | --- |
| `view` | The page becomes visible. |
| `search` | Someone types a nonempty search. |
| `platform` | Someone changes a filter or installation method. |
| `select` | Someone selects a package. |
| `copy` | The browser copies an install command. |
| `github` | Someone follows a link to the Arch repository. |
| `brew` | Someone follows a link to the Homebrew repository. |

Each event uses an empty same-origin POST. The counter receives only the action name. Searches and package selections stay in the browser. The client skips counts for automated browsers, Do Not Track and Global Privacy Control.
