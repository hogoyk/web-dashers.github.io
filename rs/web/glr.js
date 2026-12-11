// Everything in one WebGL canvas, as Phaser does: one textured quad per sprite, the tint is a vertex colour, and sprites that share a
// texture and a blend mode go out in one draw call. Besides the quads of the level (`frame`, `image`, `quad`, `raw`) it draws the
// triangles of `glctx.js` (the Canvas 2D calls of the player, effects, ground and menus): textured or flat triangles, filled paths
// whose pieces may overlap (the stencil buffer makes every pixel of a path count once, like Canvas 2D's non-zero fill), and a
// rectangular clip (scissor).
export function createGL(canvas, opts = {}) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: opts.aa !== false, stencil: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "high-performance", desynchronized: !!opts.desync });
  if (!gl) return null;
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, `
    attribute vec2 a_pos; attribute vec2 a_uv; attribute vec4 a_col;
    uniform vec2 u_size; uniform vec2 u_off;
    varying vec2 v_uv; varying vec4 v_col;
    void main() { vec2 p = (a_pos + u_off) / u_size; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); v_uv = a_uv; v_col = a_col; }`));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D u_tex; varying vec2 v_uv; varying vec4 v_col;
    void main() { gl_FragColor = texture2D(u_tex, v_uv) * v_col; }`));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const aPos = gl.getAttribLocation(prog, "a_pos"), aUv = gl.getAttribLocation(prog, "a_uv"), aCol = gl.getAttribLocation(prog, "a_col");
  const uSize = gl.getUniformLocation(prog, "u_size"), uOff = gl.getUniformLocation(prog, "u_off");
  gl.uniform1i(gl.getUniformLocation(prog, "u_tex"), 0);

  const IDX = [0, 1, 2, 0, 2, 3];
  // Every vertex of the frame goes into one array and is uploaded once per flush; the draw calls (one per run of vertices that share a
  // texture and blend mode) just point into it. Uploading after each batch made the driver wait for the GPU to finish with the buffer.
  const MAXV = 16384 * 6, STRIDE = 8; // vertices per upload; floats per vertex: x y u v r g b a
  const data = new Float32Array(MAXV * STRIDE);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const runs = []; // { tex, blend, start, count } in vertices
  let runStart = 0;
  for (const [loc, n, off] of [[aPos, 2, 0], [aUv, 2, 2], [aCol, 4, 4]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, STRIDE * 4, off * 4); }
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);

  // textures: images once; canvases are uploaded again when their `__glv` (bumped by whoever repaints them) changes, and canvases not
  // drawn for a while give their texture back (death-effect pieces are new canvases every death)
  const textures = new WeakMap(), canvasTex = new Set();
  let frameNo = 0;
  const texFor = (img) => {
    let t = textures.get(img);
    const ver = img.__glv | 0;
    if (t && t.ver === ver && t.tex) { t.used = frameNo; return t; }
    if (!t) { t = { tex: gl.createTexture(), w: 0, h: 0, ver: -1, used: frameNo, isCanvas: !(img instanceof HTMLImageElement) }; textures.set(img, t); if (t.isCanvas) { t.src = new WeakRef(img); canvasTex.add(t); } }
    if (!t.tex) t.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (t.ver < 0) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    t.w = img.naturalWidth || img.width; t.h = img.naturalHeight || img.height; t.ver = ver; t.used = frameNo;
    return t;
  };
  const evictCanvases = () => { // every few seconds: canvas textures unused for ~10 s (or whose canvas is gone) are deleted
    for (const t of canvasTex) {
      if (frameNo - t.used > 600 || !t.src.deref()) { if (t.tex) gl.deleteTexture(t.tex); t.tex = null; t.ver = -1; if (!t.src.deref()) canvasTex.delete(t); }
    }
  };
  const white = (() => { // 1x1 white, for flat-coloured polygons
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { tex: t, w: 1, h: 1 };
  })();

  let n = 0, curTex = null, curBlend = -1, W = opts.w || canvas.width, H = opts.h || canvas.height, offX = 0, offY = 0; // W x H: the game's size (the canvas may hold fewer pixels: render scale)
  const closeRun = () => { if (n > runStart && curTex) runs.push({ tex: curTex, blend: curBlend, start: runStart, count: n - runStart }); runStart = n; };
  // additive: Web Dashers adds the (premultiplied) colour once; Geometry Dash (cocos2d) draws additive sprites with (SRC_ALPHA, ONE) on
  // premultiplied textures and opacity-premultiplied vertex colours, so texture alpha and opacity count twice: much fainter soft glows
  let gdAdditive = false;
  const setBlend = (b) => { if (b === 1) gl.blendFunc(gdAdditive ? gl.SRC_ALPHA : gl.ONE, gl.ONE); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };
  const flush = () => { // sends what was collected so far
    closeRun();
    if (!runs.length) { n = 0; runStart = 0; return; }
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * STRIDE), gl.DYNAMIC_DRAW); // a fresh store each time, so the GPU may still read the old one
    let bl = -1;
    for (const r of runs) {
      if (r.blend !== bl) { setBlend(r.blend); bl = r.blend; }
      gl.bindTexture(gl.TEXTURE_2D, r.tex.tex);
      gl.drawArrays(gl.TRIANGLES, r.start, r.count);
    }
    runs.length = 0; n = 0; runStart = 0;
  };
  const setState = (tex, blend, verts) => {
    if (tex !== curTex || blend !== curBlend) { closeRun(); curTex = tex; curBlend = blend; }
    if (n + verts > MAXV) { const t = curTex, b = curBlend; flush(); curTex = t; curBlend = b; }
  };
  // one quad from four corners (x y u v each), premultiplied colour
  const push = (p, r, g, b, a) => {
    let o = n * STRIDE; n += 6;
    for (let q = 0; q < 6; q++) {
      const k = IDX[q];
      data[o++] = p[k * 4]; data[o++] = p[k * 4 + 1]; data[o++] = p[k * 4 + 2]; data[o++] = p[k * 4 + 3];
      data[o++] = r * a; data[o++] = g * a; data[o++] = b * a; data[o++] = a;
    }
  };
  const P = new Float64Array(16);
  let cx = 0, cy = 0, cc = 1, cs = 0, cSx = 1, cSy = 1, ck = 0, ctw = 1, cth = 1;
  const corner = (px, py, u, v) => { // local point -> screen, with its texture coordinate
    const ax = px * cSx, ay = py * cSy;
    P[ck++] = cx + ax * cc - ay * cs; P[ck++] = cy + ax * cs + ay * cc; P[ck++] = u / ctw; P[ck++] = v / cth;
  };
  // an affine matrix [a b c d e f] applied to the corners in P (Canvas 2D's current transform, for `glctx.js`)
  const applyM = (m) => {
    if (!m || (m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0)) return;
    for (let k = 0; k < 16; k += 4) { const x = P[k], y = P[k + 1]; P[k] = m[0] * x + m[2] * y + m[4]; P[k + 1] = m[1] * x + m[3] * y + m[5]; }
  };
  const tintRGB = (tint) => { const tn = tint >= 0 && tint !== 0xffffff; return [tn ? ((tint >> 16) & 255) / 255 : 1, tn ? ((tint >> 8) & 255) / 255 : 1, tn ? (tint & 255) / 255 : 1]; };
  const clamp01 = (a) => Math.max(0, Math.min(1, a));

  // ---- Low Latency (desynchronized context): the screen may show the canvas while a frame is still being drawn, so the frame is
  // drawn off screen (colour texture + stencil) and copied to the canvas in one quad at `end`; without it nothing changes ----
  let fbo = null, fboTex = null, fboRb = null, fboW = 0, fboH = 0, offscreen = !!opts.desync;
  const bindTarget = () => {
    if (!offscreen) return;
    if (!fbo) { fbo = gl.createFramebuffer(); fboTex = { tex: gl.createTexture(), w: 1, h: 1 }; fboRb = gl.createRenderbuffer(); }
    if (fboW !== canvas.width || fboH !== canvas.height) {
      fboW = canvas.width; fboH = canvas.height;
      gl.bindTexture(gl.TEXTURE_2D, fboTex.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fboW, fboH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindRenderbuffer(gl.RENDERBUFFER, fboRb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, fboW, fboH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex.tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, fboRb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { offscreen = false; gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  };
  const present = () => { // the off-screen frame onto the canvas: one opaque quad (the texture's rows are bottom-up)
    if (!offscreen || !fbo) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uOff, 0, 0);
    let k = 0;
    for (const [px, py, u, v] of [[0, 0, 0, 1], [W, 0, 1, 1], [W, H, 1, 0], [0, H, 0, 0]]) { P[k++] = px; P[k++] = py; P[k++] = u; P[k++] = v; }
    curTex = null; curBlend = -1; setState(fboTex, 0, 6); push(P, 1, 1, 1, 1);
    gl.disable(gl.BLEND); flush(); gl.enable(gl.BLEND);
  };

  // ---- clip (scissor) and stencil fills ----
  let scissor = null; // [x, y, w, h] in canvas pixels, or null
  const applyScissor = () => {
    if (!scissor) { gl.disable(gl.SCISSOR_TEST); return; }
    const kx = canvas.width / W, ky = canvas.height / H; // game units to canvas pixels
    const x0 = Math.floor((scissor[0] + offX) * kx), y0 = Math.floor((scissor[1] + offY) * ky), x1 = Math.ceil((scissor[0] + scissor[2] + offX) * kx), y1 = Math.ceil((scissor[1] + scissor[3] + offY) * ky);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.max(0, x0), Math.max(0, canvas.height - y1), Math.max(0, x1 - Math.max(0, x0)), Math.max(0, y1 - y0));
  };

  const api = {
    gl,
    begin(shakeX, shakeY) {
      offX = shakeX || 0; offY = shakeY || 0; n = 0; runStart = 0; runs.length = 0; curTex = null; curBlend = -1; scissor = null;
      frameNo++; if (frameNo % 300 === 0) evictCanvases();
      gl.disable(gl.SCISSOR_TEST);
      bindTarget();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uSize, W, H); gl.uniform2f(uOff, offX, offY);
      gl.clearColor(0, 0, 0, 1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    },
    end() { flush(); gl.disable(gl.SCISSOR_TEST); present(); },
    flush,
    texFor,
    /** `drawFrame` of main.js: a frame of an atlas (`fr = { img, d }`) with the same arguments; `m` = an extra affine transform */
    frame(fr, x, y, rot, sx, sy, alpha, tint, blend, flips, m) {
      const d = fr.d, f = d.frame, fw = f.w, fh = f.h, t = texFor(fr.img);
      const src = d.sourceSize || { w: fw, h: fh }, ss = d.spriteSourceSize || { x: 0, y: 0 };
      const ox = -src.w / 2 + ss.x, oy = -src.h / 2 + ss.y;
      const ins = (fw < t.w || fh < t.h) ? 0.5 : 0; // the original insets the UVs of every atlas frame by half a texel (core/main.js `insetFrameUVs`)
      const Sx = (flips & 1 ? -1 : 1) * sx, Sy = (flips & 2 ? -1 : 1) * sy;
      cx = x; cy = y; cc = rot ? Math.cos(rot) : 1; cs = rot ? Math.sin(rot) : 0; cSx = Sx; cSy = Sy; ck = 0; ctw = t.w; cth = t.h;
      if (d.rotated) { // stored turned by 90 degrees: the source rectangle is fh wide and fw high
        const u0 = -oy - fh, u1 = -oy, v0 = ox, v1 = ox + fw;
        // rotate(-90deg): (u, v) -> (v, -u)
        corner(v0, -u0, f.x, f.y); corner(v0, -u1, f.x + fh, f.y); corner(v1, -u1, f.x + fh, f.y + fw); corner(v1, -u0, f.x, f.y + fw);
      } else {
        corner(ox, oy, f.x + ins, f.y + ins); corner(ox + fw, oy, f.x + fw - ins, f.y + ins); corner(ox + fw, oy + fh, f.x + fw - ins, f.y + fh - ins); corner(ox, oy + fh, f.x + ins, f.y + fh - ins);
      }
      if (m) applyM(m);
      setState(t, blend === 1 ? 1 : 0, 6);
      const tn = tint >= 0 && tint !== 0xffffff;
      push(P, tn ? ((tint >> 16) & 255) / 255 : 1, tn ? ((tint >> 8) & 255) / 255 : 1, tn ? (tint & 255) / 255 : 1, Math.max(0, Math.min(1, alpha)));
    },
    /** a whole image (or canvas) as a rectangle, optionally mirrored vertically */
    image(img, x, y, w, h, tint, flipV) {
      const t = texFor(img);
      let k = 0;
      const v0 = flipV ? 1 : 0, v1 = flipV ? 0 : 1;
      for (const [px, py, u, v] of [[x, y, 0, v0], [x + w, y, 1, v0], [x + w, y + h, 1, v1], [x, y + h, 0, v1]]) { P[k++] = px; P[k++] = py; P[k++] = u; P[k++] = v; }
      setState(t, 0, 6);
      const tn = tint >= 0 && tint !== 0xffffff;
      push(P, tn ? ((tint >> 16) & 255) / 255 : 1, tn ? ((tint >> 8) & 255) / 255 : 1, tn ? (tint & 255) / 255 : 1, 1);
    },
    /** part of an image (source rectangle sx sy sw sh) into a destination rectangle, through the affine matrix m (Canvas 2D drawImage) */
    imageRect(img, sx, sy, sw, sh, dx, dy, dw, dh, m, tint, alpha, blend) {
      const t = texFor(img);
      const u0 = sx / t.w, u1 = (sx + sw) / t.w, v0 = sy / t.h, v1 = (sy + sh) / t.h;
      P[0] = dx; P[1] = dy; P[2] = u0; P[3] = v0; P[4] = dx + dw; P[5] = dy; P[6] = u1; P[7] = v0;
      P[8] = dx + dw; P[9] = dy + dh; P[10] = u1; P[11] = v1; P[12] = dx; P[13] = dy + dh; P[14] = u0; P[15] = v1;
      applyM(m);
      setState(t, blend === 1 ? 1 : 0, 6);
      const [r, g, b] = tintRGB(tint);
      push(P, r, g, b, clamp01(alpha));
    },
    /** a flat-coloured quad given by four corners [x0, y0, ...] */
    quad(pts, color, alpha, additive) {
      setState(white, additive ? 1 : 0, 6);
      for (let i = 0; i < 4; i++) { P[i * 4] = pts[i * 2]; P[i * 4 + 1] = pts[i * 2 + 1]; P[i * 4 + 2] = 0.5; P[i * 4 + 3] = 0.5; }
      push(P, ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, Math.max(0, Math.min(1, alpha)));
    },
    /** flat triangles (xy pairs, already transformed), one colour; `union`: overlapping triangles count once (stencil) */
    tris(xy, count, color, alpha, blend, union) {
      if (count < 3) return;
      const r = ((color >> 16) & 255) / 255, g = ((color >> 8) & 255) / 255, b = (color & 255) / 255, a = clamp01(alpha);
      if (!union) {
        setState(white, blend === 1 ? 1 : 0, count);
        let o = n * STRIDE; n += count;
        for (let i = 0; i < count; i++) { data[o++] = xy[i * 2]; data[o++] = xy[i * 2 + 1]; data[o++] = 0.5; data[o++] = 0.5; data[o++] = r * a; data[o++] = g * a; data[o++] = b * a; data[o++] = a; }
        return;
      }
      // pass 1: mark the covered pixels in the stencil buffer (no colour); pass 2: colour each marked pixel once and clear its mark
      const t0 = curTex, b0 = curBlend; flush(); curTex = t0; curBlend = b0;
      if (count > MAXV) count = MAXV - (MAXV % 3);
      let o = 0;
      for (let i = 0; i < count; i++) { data[o++] = xy[i * 2]; data[o++] = xy[i * 2 + 1]; data[o++] = 0.5; data[o++] = 0.5; data[o++] = r * a; data[o++] = g * a; data[o++] = b * a; data[o++] = a; }
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * STRIDE), gl.DYNAMIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, white.tex);
      gl.enable(gl.STENCIL_TEST);
      gl.colorMask(false, false, false, false);
      gl.stencilFunc(gl.ALWAYS, 1, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.colorMask(true, true, true, true);
      gl.stencilFunc(gl.EQUAL, 1, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
      setBlend(blend === 1 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.disable(gl.STENCIL_TEST);
      curTex = null; curBlend = -1;
    },
    /** one textured triangle: d* = screen points (already transformed), s* = texture pixels */
    texTri(img, d0x, d0y, d1x, d1y, d2x, d2y, s0x, s0y, s1x, s1y, s2x, s2y, alpha, blend) {
      const t = texFor(img), a = clamp01(alpha);
      setState(t, blend === 1 ? 1 : 0, 3);
      let o = n * STRIDE; n += 3;
      for (const [x, y, u, v] of [[d0x, d0y, s0x, s0y], [d1x, d1y, s1x, s1y], [d2x, d2y, s2x, s2y]]) { data[o++] = x; data[o++] = y; data[o++] = u / t.w; data[o++] = v / t.h; data[o++] = a; data[o++] = a; data[o++] = a; data[o++] = a; }
    },
    /** rectangular clip in canvas pixels ([x, y, w, h]) or null */
    setClip(rect) {
      const same = (!rect && !scissor) || (rect && scissor && rect[0] === scissor[0] && rect[1] === scissor[1] && rect[2] === scissor[2] && rect[3] === scissor[3]);
      if (same) return;
      const t0 = curTex, b0 = curBlend; flush(); curTex = t0; curBlend = b0;
      scissor = rect ? rect.slice() : null;
      applyScissor();
    },
    /** quads built in wasm (`wd_gl_build`: x y u v r g b a per vertex, 4 vertices per quad) and their draw calls [texture, blend, first, count]
     *  as runs of 4; drawn after what was collected so far, in order */
    raw(verts, runs, images, quads) {
      flush();
      if (!runs.length) return;
      // 4 vertices per quad: the triangles (0 1 2) (0 2 3) of each come from a shared index buffer, the same triangles as 6 vertices
      if (!idxBuf) { idxBuf = gl.createBuffer(); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      if (quads > idxQuads) {
        idxQuads = Math.max(quads, idxQuads * 2, 4096);
        const ix = new Uint32Array(idxQuads * 6);
        for (let q = 0; q < idxQuads; q++) { const v = q * 4, o = q * 6; ix[o] = v; ix[o + 1] = v + 1; ix[o + 2] = v + 2; ix[o + 3] = v; ix[o + 4] = v + 2; ix[o + 5] = v + 3; }
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      }
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      let bl = -1;
      for (let r = 0; r < runs.length; r += 4) {
        const blend = runs[r + 1];
        if (blend !== bl) { setBlend(blend); bl = blend; }
        gl.bindTexture(gl.TEXTURE_2D, texFor(images[runs[r]]).tex);
        gl.drawElements(gl.TRIANGLES, runs[r + 3] * 6, gl.UNSIGNED_INT, runs[r + 2] * 24);
      }
      curTex = null; curBlend = -1;
    },
    /** the GD Visuals option: Geometry Dash's additive blending */
    setGdAdditive(on) { if (gdAdditive !== !!on) { flush(); gdAdditive = !!on; } },
    /** whether `raw` can draw (32-bit indices) */
    canRaw: !!gl.getExtension("OES_element_index_uint"),
  };
  let idxBuf = null, idxQuads = 0; // the shared quad index buffer of `raw`
  return api;
}
