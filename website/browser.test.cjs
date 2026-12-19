const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, webkit } = require("playwright");

const origin = "https://packages.nheer.io";
const live = process.argv.includes("--live");
const policy = fs.readFileSync(path.join(__dirname, "public/_headers"), "utf8")
  .match(/Content-Security-Policy: (.*)/)[1];
const errors = [];

async function open(browser, options, mode) {
  const page = await browser.newPage({ reducedMotion: "reduce", ...options });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.origin !== origin || url.pathname.startsWith("/_events/")) errors.push(url.pathname);
  });
  if (live) {
    await page.route("**/_events/**", route => route.abort());
  } else {
    // All non-static requests are errors, including any real counter calls.
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith("/_events/")) return route.abort();
      if (url.pathname === "/versions") return route.fulfill({ json: { brew: { checked: "2099-01-01T10:20:00.000Z", versions: { repot: "3.2.1" } } } });
      const file = path.join(__dirname, "dist", url.pathname === "/" ? "index.html" : url.pathname);
      return route.fulfill({ path: file, headers: { "content-security-policy": policy } });
    });
  }
  if (mode) await page.addInitScript((mode) => {
    Object.defineProperties(navigator, {
      webdriver: { value: mode === "automated" },
      doNotTrack: { value: mode === "dnt" ? "1" : "0" },
      globalPrivacyControl: { value: mode === "gpc" },
    });
    if (mode === "hidden") Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    window.sent = [];
    const original = window.fetch;
    window.fetch = (url, init) => {
      if (url === "/versions") return original(url, init);
      window.sent.push([url, init]);
      return Promise.reject(Error("Offline"));
    };
    document.addEventListener("click", (e) => { if (e.target.closest("a")) e.preventDefault(); });
  }, mode);
  const response = await page.goto(origin + "/#demo");
  assert.equal(response.status(), 200);
  assert.equal(response.headers()["content-security-policy"], policy);
  if (live) {
    assert.equal(response.headers()["referrer-policy"], "no-referrer");
    assert.equal(response.headers()["x-frame-options"], undefined);
    assert.equal(response.headers()["set-cookie"], undefined);
  }
  await page.waitForSelector("#count");
  return page;
}

async function accessibility(page) {
  await page.evaluate(fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const issues = await page.evaluate(async () =>
    (await window.axe.run()).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]));
  assert.deepEqual(issues, []);
}

async function desktop(browser) {
  const page = await open(browser, { viewport: { width: 1440, height: 900 } });
  assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"), origin + "/");
  assert.equal(await page.innerText("#count"), "18 PACKAGES");
  if (live) {
    const response = await page.request.get(origin + "/versions");
    assert.equal(response.status(), 200);
    const data = await response.json();
    for (const [source, size] of [["arch", 13], ["brew", 13], ["cask", 5]]) {
      assert.equal(Object.keys(data[source]?.versions ?? {}).length, size, source + " version refresh");
    }
  }
  if (process.env.SHOTS) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({path: path.join(__dirname, "shots/overview.png")});
  }
  await accessibility(page);
  await page.keyboard.press("/");
  await page.keyboard.type("git repo");
  await page.keyboard.press("Enter");
  assert.equal(await page.innerText("#command"), "brew install niklas-heer/tap/repot");
  assert.equal(page.url(), origin + "/#brew/repot");
  if (!live) assert.equal(await page.innerText("#version"), "v3.2.1");
  await page.getByRole("button", {name: "Arch Linux", exact: true}).last().click();
  assert.equal(await page.innerText("#command"), "sudo pacman -Syu nheer/repot");
  if (!live) assert.match(await page.innerText("#checked"), /Snapshot/);
  assert.match(await page.locator("#recipe").getAttribute("href"), /pkgbuilds\/repot\/PKGBUILD$/);
  await page.fill("#query", "does not exist");
  assert.ok(await page.isHidden("#label"));
  await page.click("#reset");
  await page.click("[data-filter=cask]");
  assert.equal(await page.locator(".row:visible").count(), 5);
  await page.getByText("zeile", {exact: true}).first().click();
  assert.equal(await page.innerText("#command"), "brew install --cask niklas-heer/tap/zeile");
  await page.click("#formats button:text('Formula')");
  assert.equal(await page.innerText("#command"), "brew install --formula niklas-heer/tap/zeile");
  assert.match(await page.innerText("#platforms"), /glibc 2.39/);
  await accessibility(page);
  for (const width of [320, 360, 390, 430, 541, 744, 810, 811, 960, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForSelector("#label:visible");
    const overflow = await page.evaluate(() => [...document.querySelectorAll("body,main,.row,#label,.terminal,#formats,#filters,header")]
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.tagName));
    assert.deepEqual(overflow, [], String(width));
  }
  await page.goto(origin + "/#omarchy/ardia-bin");
  await page.waitForSelector("#command:text('omarchy pkg add ardia-bin')");
  await page.reload();
  await page.waitForSelector("#command:text('omarchy pkg add ardia-bin')");
  assert.deepEqual(await page.context().cookies(), []);
  await page.close();
}

async function touch(browser) {
  const page = await open(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.tap("[data-filter=arch]");
  assert.equal(await page.locator(".row:visible").count(), 13);
  await page.tap(".row:has-text('repot')");
  assert.equal(await page.innerText("#command"), "sudo pacman -Syu nheer/repot");
  await page.tap("#formats button:text('Omarchy')");
  assert.equal(await page.innerText("#command"), "omarchy pkg add repot");
  await page.tap(".row:has-text('repot')");
  assert.ok(await page.isHidden("#label"));
  await page.tap("[data-filter=cask]");
  await page.tap(".row:has-text('takewise')");
  assert.match(await page.innerText("#note"), /models install/);
  if (process.env.SHOTS) await page.screenshot({path: path.join(__dirname, "shots/touch.png")});
  await accessibility(page);
  await page.close();
}

async function privacy(browser) {
  for (const mode of ["normal", "automated", "dnt", "gpc", "hidden"]) {
    const page = await open(browser, {}, mode);
    if (mode === "hidden") {
      assert.deepEqual(await page.evaluate(() => window.sent), []);
      await page.evaluate(() => {
        delete document.visibilityState;
        document.dispatchEvent(new Event("visibilitychange"));
      });
    }
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard",
      { value: { writeText: async (value) => { window.copiedCommand = value; } } }));
    await page.fill("#query", "my private note");
    await page.fill("#query", "repot");
    await page.click("[data-filter=arch]");
    await page.click(".row:visible");
    await page.click("#copy");
    assert.equal(await page.evaluate(() => window.copiedCommand), "sudo pacman -Syu nheer/repot");
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error("blocked"); }; });
    await page.click("#copy");
    assert.equal(await page.evaluate(() => getSelection().toString()), await page.innerText("#command"));
    for (const event of ["github", "brew", "github"]) await page.click("nav [data-event=" + event + "]");
    const expected = ["normal", "hidden"].includes(mode)
      ? ["view", "search", "platform", "select", "copy", "github", "brew"] : [];
    assert.deepEqual(await page.evaluate(() => window.sent), expected.map((name) => ["/_events/" + name, {
      method: "POST", headers: { "X-Site-Event": "1" }, keepalive: true,
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    }]));
    await page.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      await desktop(browser);
      if (engine === chromium && !live) await privacy(browser);
      await touch(browser);
    } finally { await browser.close(); }
    assert.deepEqual(errors, []);
    console.log(engine.name(), live ? "live" : "local", "passed");
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
