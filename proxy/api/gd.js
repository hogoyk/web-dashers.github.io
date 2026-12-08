// Private Geometry Dash server proxy for the Web Dashers (Rust) build at hogoyk.github.io/web-dashers.github.io/rs/.
//   POST /<page>.php        -> https://www.boomlings.com/database/<page>.php (form body passed through)
//   GET  /audio-proxy?url=  -> the song file (Newgrounds / GD song CDN hosts only)
// Every request must carry X-WD-Key; its SHA-256 must equal the WD_KEY_HASH environment variable (set in the Vercel project).
// No secret is in this file. Wrong or missing keys get a plain 404.
const https = require("https");
const crypto = require("crypto");

const ORIGINS = new Set(["https://hogoyk.github.io", "http://127.0.0.1:8766", "http://localhost:8766"]);
const AUDIO_HOST = /^(?:[a-z0-9-]+\.)*(?:ngfiles\.com|newgrounds\.com)$|^geometrydash(?:files|content)\.b-cdn\.net$/i;

function keyOk(req) {
  const want = String(process.env.WD_KEY_HASH || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(want)) return false;
  const got = crypto.createHash("sha256").update(String(req.headers["x-wd-key"] || "")).digest();
  return crypto.timingSafeEqual(got, Buffer.from(want, "hex"));
}

function readStream(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (d) => chunks.push(d));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function bodyOf(req) {
  const b = req.body;
  if (Buffer.isBuffer(b)) return b;
  if (typeof b === "string") return Buffer.from(b);
  if (b && typeof b === "object") return Buffer.from(new URLSearchParams(b).toString());
  return readStream(req);
}

// one request with Node's https (it sends no User-Agent of its own, like the game client)
function call(url, method, headers, body, redirects = 3) {
  return new Promise((resolve, reject) => {
    const r = https.request(url, { method, headers, timeout: 20000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        const next = new URL(res.headers.location, url);
        if (next.protocol !== "https:" || !AUDIO_HOST.test(next.hostname)) return reject(new Error("redirect"));
        return resolve(call(next.toString(), method, headers, body, redirects - 1));
      }
      resolve(res);
    });
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", reject);
    if (body) r.write(body);
    r.end();
  });
}

module.exports = async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ORIGINS.has(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  res.setHeader("Access-Control-Allow-Headers", "content-type, x-wd-key");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (!keyOk(req)) { res.statusCode = 404; return res.end(); }
  try {
    const q = new URL(req.url, "http://local").searchParams;
    const page = q.get("page");
    if (page) {
      if (req.method !== "POST" || !/^[A-Za-z0-9_]{1,64}$/.test(page)) { res.statusCode = 404; return res.end(); }
      const body = await bodyOf(req);
      const up = await call(`https://www.boomlings.com/database/${page}.php`, "POST", { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": body.length }, body);
      res.statusCode = up.statusCode || 502;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      up.pipe(res);
      return;
    }
    if (q.get("audio")) {
      let target;
      try { target = new URL(q.get("url") || ""); } catch (e) { res.statusCode = 404; return res.end(); }
      if (target.protocol !== "https:" || !AUDIO_HOST.test(target.hostname)) { res.statusCode = 404; return res.end(); }
      const up = await call(target.toString(), "GET", {}, null);
      res.statusCode = up.statusCode || 502;
      res.setHeader("Content-Type", up.headers["content-type"] || "audio/mpeg");
      if (up.headers["content-length"]) res.setHeader("Content-Length", up.headers["content-length"]);
      res.setHeader("Cache-Control", "public, max-age=86400");
      up.pipe(res);
      return;
    }
    res.statusCode = 404; res.end();
  } catch (e) {
    res.statusCode = 502; res.end("upstream error");
  }
};
