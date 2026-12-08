// A Canvas 2D context look-alike that draws into the WebGL renderer (glr.js), so the player, effects, ground, HUD and menus go into the same
// canvas as the level instead of a second, transparent 2D canvas on top. It covers what this game uses: save/restore, transforms,
// globalAlpha, "source-over" / "lighter", drawImage (3, 5, 9 arguments), fillRect, paths (moveTo, lineTo, closePath, rect, arc, roundRect)
// with fill (non-zero: overlapping pieces count once), stroke, rectangular clip, and fillText (text drawn once into a small canvas).
export function createGLCtx(GL, W, H) {
  const colorCache = new Map();
  const parseColor = (s) => { // -> [rgb int, alpha]
    if (typeof s !== "string") return [0, 1];
    let c = colorCache.get(s); if (c) return c;
    let m;
    if (s[0] === "#") {
      let h = s.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      c = [parseInt(h.slice(0, 6), 16) || 0, h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
    } else if ((m = /^rgba?\(([^)]*)\)/i.exec(s))) {
      const p = m[1].split(",").map((v) => parseFloat(v));
      c = [((p[0] & 255) << 16) | ((p[1] & 255) << 8) | (p[2] & 255), p.length > 3 ? p[3] : 1];
    } else c = ({ white: [0xffffff, 1], black: [0, 1], red: [0xff0000, 1], transparent: [0, 0] })[s.toLowerCase()] || [0, 1];
    colorCache.set(s, c);
    return c;
  };
  const st = { m: [1, 0, 0, 1, 0, 0], alpha: 1, op: 0, fill: "#000000", stroke: "#000000", lw: 1, clip: null, font: "10px sans-serif", align: "start", baseline: "alphabetic" };
  const stack = [];
  let subs = [], cur = null; // the current path: subpaths of transformed points [x, y, ...]
  const tx = (x, y) => { const m = st.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
  const scaleOf = () => Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]));
  const mul = (a, b, c, d, e, f) => { const m = st.m; st.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
  const lineTo = (x, y) => { const [X, Y] = tx(x, y); if (!cur) { cur = { pts: [X, Y], closed: false }; subs.push(cur); } else cur.pts.push(X, Y); };
  // fan triangles of every subpath with 3+ points
  const triangulate = (list) => {
    let count = 0; for (const s of list) if (s.pts.length >= 6) count += (s.pts.length / 2 - 2) * 3;
    const xy = new Float32Array(count * 2); let o = 0;
    for (const s of list) { const p = s.pts; for (let i = 2; i + 3 < p.length; i += 2) { xy[o++] = p[0]; xy[o++] = p[1]; xy[o++] = p[i]; xy[o++] = p[i + 1]; xy[o++] = p[i + 2]; xy[o++] = p[i + 3]; } }
    return [xy, count];
  };
  // text: each (font, colour, text) drawn once into a small canvas
  const textCache = new Map(); let measureCtx = null;
  const measure = () => (measureCtx || (measureCtx = document.createElement("canvas").getContext("2d")));
  const textCanvas = (str) => {
    const ts = window.__wdTextScale || 1; // drawn at the canvas's pixel density (1080p: 1.69x), shown at game size
    const key = st.font + "|" + st.fill + "|" + ts + "|" + str;
    let e = textCache.get(key);
    if (e) { textCache.delete(key); textCache.set(key, e); return e; }
    const mc = measure(); mc.font = st.font;
    const tm = mc.measureText(str);
    const asc = Math.ceil(tm.actualBoundingBoxAscent || parseFloat(st.font) || 10) + 2, desc = Math.ceil(tm.actualBoundingBoxDescent || 3) + 2;
    const w = Math.max(1, Math.ceil(tm.width) + 4), h = Math.max(1, asc + desc);
    const cv = document.createElement("canvas"); cv.width = Math.ceil(w * ts); cv.height = Math.ceil(h * ts);
    const g = cv.getContext("2d"); g.scale(ts, ts); g.font = st.font; g.fillStyle = st.fill; g.textBaseline = "alphabetic"; g.fillText(str, 2, asc);
    e = { cv, w, h, asc, width: tm.width, fontAsc: tm.fontBoundingBoxAscent ?? asc - 2, fontDesc: tm.fontBoundingBoxDescent ?? desc - 2 };
    textCache.set(key, e);
    if (textCache.size > 300) { const k0 = textCache.keys().next().value; textCache.delete(k0); }
    return e;
  };

  const ctx = {
    canvas: { width: W, height: H },
    isGL: true,
    get globalAlpha() { return st.alpha; }, set globalAlpha(v) { if (v >= 0 && v <= 1) st.alpha = v; },
    get globalCompositeOperation() { return st.op === 1 ? "lighter" : "source-over"; }, set globalCompositeOperation(v) { st.op = v === "lighter" ? 1 : 0; },
    get fillStyle() { return st.fill; }, set fillStyle(v) { if (typeof v === "string") st.fill = v; },
    get strokeStyle() { return st.stroke; }, set strokeStyle(v) { if (typeof v === "string") st.stroke = v; },
    get lineWidth() { return st.lw; }, set lineWidth(v) { if (v > 0 && isFinite(v)) st.lw = v; },
    get font() { return st.font; }, set font(v) { st.font = v; },
    get textAlign() { return st.align; }, set textAlign(v) { st.align = v; },
    get textBaseline() { return st.baseline; }, set textBaseline(v) { st.baseline = v; },
    lineJoin: "miter", lineCap: "butt", imageSmoothingEnabled: true, imageSmoothingQuality: "low",
    save() { stack.push({ m: st.m.slice(), alpha: st.alpha, op: st.op, fill: st.fill, stroke: st.stroke, lw: st.lw, clip: st.clip, font: st.font, align: st.align, baseline: st.baseline }); },
    restore() { const s = stack.pop(); if (!s) return; Object.assign(st, s); GL.setClip(st.clip); },
    setTransform(a, b, c, d, e, f) { if (typeof a === "object") ({ a, b, c, d, e, f } = a); st.m = [a, b, c, d, e, f]; },
    resetTransform() { st.m = [1, 0, 0, 1, 0, 0]; },
    getTransform() { const m = st.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; },
    transform(a, b, c, d, e, f) { mul(a, b, c, d, e, f); },
    translate(x, y) { mul(1, 0, 0, 1, x, y); },
    scale(x, y) { mul(x, 0, 0, y, 0, 0); },
    rotate(r) { const c = Math.cos(r), s = Math.sin(r); mul(c, s, -s, c, 0, 0); },
    beginPath() { subs = []; cur = null; },
    moveTo(x, y) { const [X, Y] = tx(x, y); cur = { pts: [X, Y], closed: false }; subs.push(cur); },
    lineTo,
    closePath() { if (cur) { cur.closed = true; const p = cur.pts; cur = { pts: [p[0], p[1]], closed: false }; subs.push(cur); } },
    rect(x, y, w, h) { ctx.moveTo(x, y); lineTo(x + w, y); lineTo(x + w, y + h); lineTo(x, y + h); ctx.closePath(); },
    arc(x, y, r, a0, a1, ccw) {
      if (!(r >= 0)) return;
      let span = a1 - a0;
      if (ccw) { if (span > 0) span = span % (2 * Math.PI) - 2 * Math.PI; } else if (span < 0) span = span % (2 * Math.PI) + 2 * Math.PI;
      if (Math.abs(span) > 2 * Math.PI) span = Math.sign(span) * 2 * Math.PI;
      const segs = Math.max(8, Math.min(160, Math.ceil(Math.abs(span) * Math.max(1, r * scaleOf()) / 3)));
      for (let i = 0; i <= segs; i++) { const a = a0 + span * i / segs; lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    },
    roundRect(x, y, w, h, r) {
      const rr = Math.max(0, Math.min(Array.isArray(r) ? r[0] : (r || 0), Math.abs(w) / 2, Math.abs(h) / 2));
      if (!rr) { ctx.rect(x, y, w, h); return; }
      ctx.moveTo(x + rr, y);
      ctx.arc(x + w - rr, y + rr, rr, -Math.PI / 2, 0); ctx.arc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2);
      ctx.arc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI); ctx.arc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5);
      ctx.closePath();
    },
    fill() {
      const list = subs.filter((s) => s.pts.length >= 6);
      if (!list.length) return;
      const [col, ca] = parseColor(st.fill);
      const [xy, count] = triangulate(list);
      GL.tris(xy, count, col, ca * st.alpha, st.op, list.length > 1);
    },
    stroke() {
      const [col, ca] = parseColor(st.stroke);
      const hw = st.lw * scaleOf() / 2;
      const out = [];
      for (const s of subs) {
        const p = s.pts.slice(); if (s.closed) p.push(p[0], p[1]);
        for (let i = 0; i + 3 < p.length; i += 2) {
          const x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3], len = Math.hypot(x1 - x0, y1 - y0); if (!len) continue;
          const ux = (x1 - x0) / len * hw, uy = (y1 - y0) / len * hw, nx = -uy, ny = ux; // square ends close the corners
          const ax = x0 - ux + nx, ay = y0 - uy + ny, bx = x1 + ux + nx, by = y1 + uy + ny, cx2 = x1 + ux - nx, cy2 = y1 + uy - ny, dx = x0 - ux - nx, dy = y0 - uy - ny;
          out.push(ax, ay, bx, by, cx2, cy2, ax, ay, cx2, cy2, dx, dy);
        }
      }
      if (out.length) GL.tris(out, out.length / 2, col, ca * st.alpha, st.op, true);
    },
    clip() { // only rectangles (axis-aligned after the transform), the only clip shape this game uses here
      const s = subs.find((q) => q.pts.length >= 8); if (!s) return;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < s.pts.length; i += 2) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); }
      if (st.clip) { x0 = Math.max(x0, st.clip[0]); y0 = Math.max(y0, st.clip[1]); x1 = Math.min(x1, st.clip[0] + st.clip[2]); y1 = Math.min(y1, st.clip[1] + st.clip[3]); }
      st.clip = [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
      GL.setClip(st.clip);
    },
    clearRect() {},
    fillRect(x, y, w, h) {
      const [col, ca] = parseColor(st.fill);
      const a = tx(x, y), b = tx(x + w, y), c = tx(x + w, y + h), d = tx(x, y + h);
      GL.tris([a[0], a[1], b[0], b[1], c[0], c[1], a[0], a[1], c[0], c[1], d[0], d[1]], 6, col, ca * st.alpha, st.op, false);
    },
    drawImage(img, a, b, c, d, e, f, g, h) {
      if (!img) return;
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      let sx = 0, sy = 0, sw = iw, sh = ih, dx, dy, dw, dh;
      if (e === undefined) { dx = a; dy = b; dw = c === undefined ? iw : c; dh = d === undefined ? ih : d; }
      else { sx = a; sy = b; sw = c; sh = d; dx = e; dy = f; dw = g; dh = h; }
      if (!(sw > 0) || !(sh > 0) || !iw || !ih) return;
      GL.imageRect(img, sx, sy, sw, sh, dx, dy, dw, dh, st.m, -1, st.alpha, st.op);
    },
    /** drawImage with a Phaser-style tint (multiply, alpha kept): the vertex colour instead of a coloured copy of the image */
    drawImageTint(img, tint, sx, sy, sw, sh, dx, dy, dw, dh) { if (img && sw > 0 && sh > 0) GL.imageRect(img, sx, sy, sw, sh, dx, dy, dw, dh, st.m, tint, st.alpha, st.op); },
    /** `drawFrame` (main.js) through the current transform */
    // (like the 2D `drawFrame`, it sets its own alpha and blend mode instead of using the context's)
    frame(fr, x, y, rot, sx, sy, alpha, tint, blend, flips) { GL.frame(fr, x, y, rot, sx, sy, alpha, tint, blend === 1 ? 1 : 0, flips, st.m); },
    /** a textured triangle: screen points d0..d2 (in the current transform), texture pixels s0..s2 */
    texTri(img, s0, s1, s2, d0, d1, d2) {
      const A = tx(d0.x, d0.y), B = tx(d1.x, d1.y), C = tx(d2.x, d2.y);
      GL.texTri(img, A[0], A[1], B[0], B[1], C[0], C[1], s0.x, s0.y, s1.x, s1.y, s2.x, s2.y, st.alpha, st.op);
    },
    fillText(str, x, y) {
      str = String(str); if (!str) return;
      const e = textCanvas(str);
      let ox = 0; const al = st.align;
      if (al === "center") ox = -e.width / 2; else if (al === "right" || al === "end") ox = -e.width;
      let oy = 0; const bl = st.baseline; // y of the alphabetic baseline relative to the given y
      if (bl === "top" || bl === "hanging") oy = e.fontAsc; else if (bl === "middle") oy = (e.fontAsc - e.fontDesc) / 2; else if (bl === "bottom" || bl === "ideographic") oy = -e.fontDesc;
      GL.imageRect(e.cv, 0, 0, e.cv.width, e.cv.height, x + ox - 2, y + oy - e.asc, e.w, e.h, st.m, -1, st.alpha, st.op);
    },
    measureText(str) { const mc = measure(); mc.font = st.font; return mc.measureText(str); },
    getImageData() { return { data: new Uint8ClampedArray(4), width: 1, height: 1 }; },
  };
  return ctx;
}
