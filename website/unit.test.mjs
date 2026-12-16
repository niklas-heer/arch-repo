import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import worker from "./worker.mjs";
const at = (path) => fileURLToPath(new URL(path, import.meta.url));

test("only fixed, empty, same-origin POSTs reach the private counters", async () => {
  const origin = "https://packages.nheer.io";
  const calls = [];
  const limits = [];
  const env = {
    COUNTERS: { record: async (action) => calls.push(action) > 0 },
    EVENT_LIMIT: { limit: async ({ key }) => ({ success: limits.push(key) > 0 }) },
  };
  const send = async (action, headers = {}, options = {}) =>
    (
      await worker.fetch(
        new Request((options.origin ?? origin) + "/_events/" + action, {
          method: "POST",
          headers: { Origin: origin, "Sec-Fetch-Site": "same-origin", "X-Site-Event": "1", ...headers },
          ...options,
        }),
        env,
      )
    ).status;
  for (const headers of [
    { DNT: "1" },
    { "Sec-GPC": "1" },
    { Origin: "https://example.org" },
    { "Sec-Fetch-Site": "same-site" },
    { "User-Agent": "HeadlessChrome" },
    { "User-Agent": "Googlebot/2.1" },
    { "X-Site-Event": "0" },
  ])
    assert.equal(await send("view", headers), 204);
  assert.equal(await send("search", {}, { body: "private text" }), 204);
  assert.equal(await send("view", {}, { origin: "https://packages.example.workers.dev" }), 204);
  assert.equal(await send("view?task=test"), 404);
  for (const action of ["other", "edit/1", "", "constructor"]) assert.equal(await send(action), 404);
  assert.equal(await send("view", {}, { method: "GET" }), 405);
  assert.deepEqual([calls, limits], [[], []]);
  const actions = ["view", "search", "platform", "select", "copy", "github", "brew"];
  for (const action of actions) assert.equal(await send(action), 204);
  assert.deepEqual([calls, limits], [actions, actions]);
  env.EVENT_LIMIT.limit = async () => ({ success: false });
  assert.equal(await send("view"), 204);
  assert.deepEqual(calls, actions);
  env.EVENT_LIMIT.limit = async () => {
    throw Error("unavailable");
  };
  assert.equal(await send("view"), 503);
});

test("the production configuration needs a Worker name and keeps it out of Git", () => {
  const file = at(".wrangler/production.json");
  const kept = existsSync(file) ? readFileSync(file) : null;
  const configure = (name) => spawnSync(process.execPath, [at("config.mjs")], { env: { ...process.env, COUNTER_SERVICE: name } }).status;
  try {
    assert.notEqual(configure(""), 0);
    assert.notEqual(configure("https://example.org"), 0);
    assert.equal(configure("example-counters"), 0);
    const config = JSON.parse(readFileSync(file, "utf8"));
    assert.deepEqual(config.services, [{ binding: "COUNTERS", service: "example-counters", entrypoint: "PackagesMetrics" }]);
    assert.equal(config.name, "packages");
    assert.equal(config.main, "../worker.mjs");
    assert.equal(config.assets.directory, "../dist");
    assert.deepEqual(config.ratelimits, [{ name: "EVENT_LIMIT", namespace_id: "16122093", simple: { limit: 120, period: 60 } }]);
    assert.deepEqual([config.workers_dev, config.preview_urls], [false, false]);
    assert.deepEqual(config.routes, [{ pattern: "packages.nheer.io", custom_domain: true }]);
    assert.equal(spawnSync("git", ["check-ignore", "-q", file], { cwd: at("..") }).status, 0);
  } finally {
    if (kept) writeFileSync(file, kept, { mode: 0o600 });
    else rmSync(file, { force: true });
  }
});

import { archVersions, brewVersion } from "./versions.mjs";
import { packages } from "./public/catalog.mjs";
import snapshot from "./dist/snapshot.mjs";

function release() {
  const assets = Object.entries(snapshot.arch.versions).flatMap(([pkg, version]) => {
    const name = pkg + "-" + version + "-x86_64.pkg.tar.zst";
    return [{ name }, { name: name + ".sig" }];
  });
  return { assets };
}

test("every advertised channel has a snapshot, including both Zeile recipes", () => {
  for (const format of ["brew", "cask", "arch"]) {
    assert.deepEqual(Object.keys(snapshot[format].versions).sort(),
      packages.filter(p => p.formats.includes(format)).map(p => p.name).sort());
  }
  assert.deepEqual(archVersions(release()), snapshot.arch.versions);
  const unsigned = release();
  unsigned.assets.pop();
  assert.throws(() => archVersions(unsigned));
  assert.throws(() => archVersions({ assets: release().assets.concat(release().assets) }));
});

test("read only literal stable versions, rejecting mismatched or executable text", () => {
  const download = 'url "https://github.com/owner/tool/releases/download/v1.2.3/tool.tar.gz"';
  assert.equal(brewVersion(download), "1.2.3");
  assert.equal(brewVersion('version "0.3.0,12"'), "0.3.0,12");
  assert.throws(() => brewVersion('version "1.2.4"\n' + download));
  assert.throws(() => brewVersion('version "1.2.3; echo bad"'));
  assert.throws(() => brewVersion('version "#{run()}"'));
  assert.throws(() => brewVersion("no version"));
});

test("a cold cache requests only the public manifest set, then reuses it and isolates failure", async t => {
  const original = globalThis.caches;
  const store = new Map();
  globalThis.caches = { default: {
    match: key => store.get(key)?.clone(),
    put: (key, response) => store.set(key, response),
  }};
  t.after(() => { if (original) globalThis.caches = original; else delete globalThis.caches; });
  const calls = new Set();
  let outage = 0;
  let limited = false;
  const requests = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.deepEqual(opts.headers, { "User-Agent": "packages.nheer.io" });
    assert.equal(opts.redirect, "manual");
    calls.add(url);
    if (url === "https://api.github.com/repos/niklas-heer/arch-repo/releases/tags/x86_64")
      return limited ? new Response(null, {status: 403}) : Response.json(release());
    if (url === "https://github.com/niklas-heer/arch-repo/releases/expanded_assets/x86_64") {
      const prefix = "/niklas-heer/arch-repo/releases/download/x86_64/";
      const links = release().assets.map(({name}) => '<a href="' + prefix + name + '"></a>');
      return new Response(links.join("") + '<a href="/elsewhere/zeile-9.9.9-1-x86_64.pkg.tar.zst"></a>');
    }
    assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/niklas-heer\/homebrew-tap\/main\/(Formula|Casks)\/[a-z]+\.rb$/);
    if (outage && url.endsWith("/focal.rb")) return new Response(null, {status: outage});
    return new Response('version "9.2.3"');
  });
  const endpoint = "https://packages.nheer.io/versions";
  const request = () => worker.fetch(new Request(endpoint, { headers: { Cookie: "private" }}), {});
  assert.equal((await worker.fetch(new Request(endpoint + "?search=abc"), {})).status, 404);
  assert.equal((await worker.fetch(new Request(endpoint, { method: "POST" }), {})).status, 405);
  assert.equal(requests.mock.callCount(), 0);
  const first = await request();
  assert.equal(first.headers.get("Cache-Control"), "no-store");
  assert.equal([...store.values()][0].headers.get("Cache-Control"), "public, max-age=3600");
  const cold = await first.json();
  const warm = await (await request()).json();
  assert.deepEqual(warm, cold);
  assert.equal(warm.brew.versions.repot, "9.2.3");
  assert.equal(warm.cask.versions.zeile, "9.2.3");
  assert.deepEqual(warm.arch.versions, snapshot.arch.versions);
  assert.equal(calls.size, 19);
  assert.equal(requests.mock.callCount(), 19);
  store.clear();
  limited = true;
  const alternate = await (await request()).json();
  assert.deepEqual(alternate.arch.versions, snapshot.arch.versions);
  for (const status of [302, 503]) {
    outage = status;
    store.clear();
    const failed = await request();
    assert.equal([...store.values()][0].headers.get("Cache-Control"), "public, max-age=300");
    assert.deepEqual(Object.keys(await failed.json()), ["arch", "brew"]);
  }
});
