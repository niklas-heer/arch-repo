import { refresh } from "./versions.mjs";

const actions = new Set([
  "view",
  "search",
  "platform",
  "select",
  "copy",
  "github",
  "brew",
]);
const ignore = () => new Response(null, { status: 204 });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/versions" && !url.search) return versions(request, url);
    const action = /^\/_events\/([a-z-]+)$/.exec(url.pathname)?.[1];
    if (!actions.has(action) || url.search)
      return new Response(null, { status: 404 });
    if (request.method !== "POST")
      return new Response(null, { status: 405, headers: { Allow: "POST" } });

    const h = request.headers;
    if (
      url.origin !== "https://packages.nheer.io" ||
      h.get("Origin") !== url.origin ||
      h.get("Sec-Fetch-Site") !== "same-origin" ||
      h.get("X-Site-Event") !== "1" ||
      h.get("DNT") === "1" ||
      h.get("Sec-GPC") === "1" ||
      /bot|crawler|spider|headless/i.test(h.get("User-Agent") ?? "") ||
      (request.body && h.get("Content-Length") !== "0")
    )
      return ignore();

    try {
      // workerd can give an empty POST a zero-length stream.
      if (request.body && (await request.arrayBuffer()).byteLength)
        return ignore();
      const { success } = await env.EVENT_LIMIT.limit({ key: action });
      if (!success || (await env.COUNTERS.record(action))) return ignore();
    } catch {
      // Never pass a binding failure on to the browser.
    }
    return new Response(null, { status: 503 });
  },
};

async function versions(request, url) {
  if (url.origin !== "https://packages.nheer.io") return new Response(null, { status: 404 });
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const key = "https://packages.nheer.io/versions?v=3";
  const cache = caches.default;
  let entry = await cache.match(key);
  if (!entry) {
    const data = await refresh();
    entry = Response.json(data, { headers: {
      "Cache-Control": Object.keys(data).length === 3 ? "public, max-age=3600" : "public, max-age=300",
    } });
    await cache.put(key, entry.clone());
  }
  // The zone can extend browser TTLs on cache hits. Keep the cache at the edge.
  return new Response(entry.body, { headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
