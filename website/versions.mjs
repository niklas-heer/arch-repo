import { packages, recipe } from "./public/catalog.mjs";

const raw = "https://raw.githubusercontent.com/niklas-heer/homebrew-tap/main/";
const release = "https://api.github.com/repos/niklas-heer/arch-repo/releases/tags/x86_64";
const listing = "https://github.com/niklas-heer/arch-repo/releases/expanded_assets/x86_64";
const stable = /^\d+\.\d+\.\d+(?:,\d+)?$/;

export function brewVersion(text) {
  const versions = new Set();
  for (const match of text.matchAll(/^\s*version "([^"]+)"|^\s*url "https:\/\/github\.com\/[^"]+?\/releases\/download\/v([^/]+)\//gm)) {
    const value = match[1] ?? match[2];
    if (value === "#{version}" || value === "#{version.csv.first}") continue;
    if (!stable.test(value)) throw Error("Unexpected recipe version");
    versions.add(value);
  }
  if (versions.size !== 1) throw Error("Missing or inconsistent recipe version");
  return [...versions][0];
}

export function archVersions({ assets }) {
  const names = new Set(assets.map(asset => asset.name));
  const result = {};
  for (const { name, formats } of packages) {
    if (!formats.includes("arch")) continue;
    const matches = assets.filter(({ name: file }) => file.startsWith(name + "-") && file.endsWith("-x86_64.pkg.tar.zst"));
    const file = matches[0]?.name;
    const version = file?.slice(name.length + 1, -"-x86_64.pkg.tar.zst".length);
    if (matches.length !== 1 || !names.has(file + ".sig") || !/^\d+\.\d+\.\d+-\d+$/.test(version))
      throw Error("Missing or ambiguous signed package for " + name);
    result[name] = version;
  }
  return result;
}

export async function refresh(get = fetch) {
  // No incoming request, headers or query parameters reach the upstreams.
  async function load(url) {
    const result = await get(url, {
      headers: { "User-Agent": "packages.nheer.io" },
      // Return redirects to the status check below. Never follow them.
      redirect: "manual", signal: AbortSignal.timeout(7000),
    });
    if (!result.ok) throw Error(url + " returned " + result.status);
    return result;
  }

  async function publishedAssets() {
    try {
      return await (await load(release)).json();
    } catch {
      // The public API can be rate limited on a shared Worker IP. Read only
      // filenames from the same release. Never follow links from the HTML.
      const html = await (await load(listing)).text();
      const links = /href="\/niklas-heer\/arch-repo\/releases\/download\/x86_64\/([a-z0-9._-]+)"/g;
      return { assets: Array.from(html.matchAll(links), match => ({ name: match[1] })) };
    }
  }

  async function group(format) {
    let versions;
    if (format === "arch") versions = archVersions(await publishedAssets());
    else {
      const entries = packages.filter(p => p.formats.includes(format));
      versions = Object.fromEntries(await Promise.all(entries.map(async ({ name }) => {
        const text = await (await load(raw + recipe(format, name))).text();
        return [name, brewVersion(text)];
      })));
    }
    return { checked: new Date().toISOString(), versions };
  }

  const formats = ["arch", "brew", "cask"];
  const results = await Promise.allSettled(formats.map(group));
  return Object.fromEntries(results.flatMap((result, i) => {
    if (result.status === "fulfilled") return [[formats[i], result.value]];
    console.warn(formats[i], result.reason.message);
    return [];
  }));
}
