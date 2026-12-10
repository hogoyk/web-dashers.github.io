// Offline cache of the Rust port. GitHub Pages lets a browser keep a file for only 10 minutes, after which every visit asks again for each
// of its ~130 files. This worker keeps them: once a file is here, a visit needs no network for it (and the game also starts offline).
// Each deploy writes web/sw-manifest.json ({ rev, files: { path: git blob hash } }); a new deploy drops the cached files whose hash changed
// and the build-numbered (?v=) files of older builds. The page itself is always fetched first (so a deploy is seen at once), and the cache
// is only its fallback.
const ROOT = new URL("../", self.location).href; // the rs/ folder
const ROOT_PATH = new URL(ROOT).pathname;
const CACHE = "wd-rs";
const MANIFEST = ROOT + "web/sw-manifest.json";

const pathOf = (url) => (url.startsWith(ROOT) ? decodeURIComponent(new URL(url).pathname.slice(ROOT_PATH.length)) : null);
const versionOf = (url) => new URL(url).searchParams.get("v");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(syncManifest().catch(() => {}).then(() => self.clients.claim())));

async function syncManifest() {
  const r = await fetch(MANIFEST, { cache: "no-store" });
  if (!r.ok) return;
  const fresh = await r.json();
  const cache = await caches.open(CACHE);
  const oldRes = await cache.match(MANIFEST);
  const old = oldRes ? await oldRes.json() : null;
  for (const req of await cache.keys()) {
    if (req.url === MANIFEST) continue;
    const path = pathOf(req.url), v = versionOf(req.url);
    // without a record of the cached builds everything goes; otherwise the files that changed, and other builds' numbered files
    const stale = !old || (v !== null && v !== fresh.rev) || (v === null && (path === null || old.files[path] !== fresh.files[path] || fresh.files[path] === undefined));
    if (stale) await cache.delete(req);
  }
  await cache.put(MANIFEST, new Response(JSON.stringify(fresh), { headers: { "content-type": "application/json" } }));
}

const networkFirst = async (req) => {
  try {
    const res = await fetch(req);
    if (res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
    return res;
  } catch (e) {
    const hit = await caches.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    throw e;
  }
};
const cacheFirst = async (req) => {
  const c = await caches.open(CACHE);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic" && res.status === 200) c.put(req, res.clone());
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const path = pathOf(req.url);
  if (path === null || path === "web/sw.js" || path === "web/sw-manifest.json") return;
  // the page (always fetched first, so a deploy shows at once) and an un-numbered wasm (it has to match the page's scripts)
  if (req.mode === "navigate" || path.endsWith(".html") || path === "" || (path === "web/wd_core.wasm" && versionOf(req.url) === null)) e.respondWith(networkFirst(req));
  else e.respondWith(cacheFirst(req));
});

// the page sends the files its first visit loaded (before this worker was in charge): they go into the cache from the browser's own cache
self.addEventListener("message", (e) => {
  if (!e.data || e.data.type !== "warm") return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const url of new Set(e.data.urls || [])) {
      const path = pathOf(url);
      if (path === null || path === "web/sw.js" || path === "web/sw-manifest.json" || path.endsWith(".html")) continue;
      if (await c.match(url)) continue;
      try { const res = await fetch(url, { cache: "force-cache" }); if (res.ok && res.status === 200) await c.put(url, res); } catch (err) {}
    }
  })());
});
