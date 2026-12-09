// Frame Windows + Hitbox trail -> GD (Web Bot tools). Kept out of main.js: this file is only downloaded and run the first time the
// Frame Windows button is pressed, so playing without it costs no memory or time.
export function install(api) {
  const { w, text, put, MB, mbRefresh, mbState } = api;
  // ---- Frame Windows (Web Bot), counted like nangd's: every press and every release is an input of its own; its window is how many
  // ticks (240 per second) in a row it can go on with every other input where the macro has it. Wave / ship presses move with the
  // release kept; other modes' clicks are taps, moved as a whole. The checks run on a copy of the level; the game itself is untouched.
  const FW = { el: null, clicks: [], ev: [], sel: 0, pick: -1, res: {}, resJson: null, all: false, tightOnly: true, legend: false, rings: [], lastF: -1 };
  const FW_COL = ["#36e2ff", "#ff5fd2"]; // press, release
  const FW_MAX = 12, FW_RADIUS = 16;
  const MODE_NAME = { cube: "Cube", ship: "Ship", ball: "Ball", ufo: "UFO", wave: "Wave", robot: "Robot", spider: "Spider", swing: "Swing" };
  const fwKey = (e) => e.k + "|" + e.kind;
  const fwClose = () => { FW.all = false; if (FW.el) { FW.el.remove(); FW.el = null; } if (w.wd_fw_clear) w.wd_fw_clear(); };
  const fwLoad = () => {
    const [p, n] = put(MB.json); const c = w.wd_fw_load(p, n);
    if (c < 0) { FW.clicks = []; FW.ev = []; return c === -1 ? "Open a level first." : "This macro can't be read."; }
    FW.clicks = text(w.wd_fw_clicks()).split(";").filter(Boolean).map((s) => { const a = s.split(","); return { p: +a[0], r: +a[1], x: +a[2], hold: a[3] === "1", mode: a[4] }; });
    FW.ev = []; FW.clicks.forEach((c, k) => { FW.ev.push({ k, kind: 0, tick: c.p }); FW.ev.push({ k, kind: 1, tick: c.r }); });
    if (FW.resJson !== MB.json) { FW.res = {}; FW.resJson = MB.json; }
    return FW.clicks.length ? "" : "This macro has no clicks yet (record it first).";
  };
  // one input checked into `FW.res`; false when the macro dies before it
  const fwCheck = (e) => {
    const s = text(w.wd_fw_scan(e.k, e.kind, FW_RADIUS)); if (!s) return false;
    const [range, codes, ticks, dep, alt] = s.split(";"), [lo, hi, orig] = range.split(",").map(Number);
    FW.res[fwKey(e)] = { lo, hi, orig, codes, ticks: ticks ? ticks.split(",").map(Number) : [], dep: new Set(dep ? dep.split(",").map(Number) : []), alt: alt ? alt.split(",").map((x) => x.split(":").map(Number)) : [] };
    return true;
  };
  // the window of a checked input in nangd's notation: { text, size, tight, lines (plain English) }
  const fwBadge = (e) => {
    const r = FW.res[fwKey(e)]; if (!r) return null;
    const ok = (t) => t >= r.lo && t <= r.hi && r.codes[t - r.lo] !== "D", code = (t) => r.codes[t - r.lo];
    const lines = [];
    if (!ok(r.orig)) return { text: "0", size: 0, tight: true, lines: ["The macro's own timing doesn't work when re-simulated here, so this input can't be measured."] };
    let a = r.orig, b = r.orig; while (ok(a - 1)) a--; while (ok(b + 1)) b++;
    const size = b - a + 1, edge = a === r.lo || b === r.hi;
    if (size > FW_MAX || (edge && size >= FW_MAX)) return { text: FW_MAX + "+", size, tight: false, lines: [`More than ${FW_MAX} ticks: plenty of room.`] };
    let t = "" + size; const suf = [];
    lines.push(`${size} tick${size === 1 ? "" : "s"} work in a row (ticks ${a}–${b}${size > 1 ? `, your timing is ${r.orig - a + 1} of ${size}` : ""}).`);
    let rec = false; for (let x = a; x <= b; x++) if (code(x) === "V") rec = true;
    if (rec) { suf.push("^"); lines.push("^ Recovery window: some of these ticks don't get back onto the macro's exact path, but survive past the next inputs (how ship / wave windows are counted)."); }
    // disconnected: more working ticks right past a 1-2 tick gap (OOXOO)
    let lo2 = a, hi2 = b, bad = 0;
    for (;;) { if (ok(lo2 - 2) && !ok(lo2 - 1)) { lo2 -= 2; bad++; while (ok(lo2 - 1)) lo2--; } else if (ok(lo2 - 3) && !ok(lo2 - 1) && !ok(lo2 - 2)) { lo2 -= 3; bad += 2; while (ok(lo2 - 1)) lo2--; } else break; }
    for (;;) { if (ok(hi2 + 2) && !ok(hi2 + 1)) { hi2 += 2; bad++; while (ok(hi2 + 1)) hi2++; } else if (ok(hi2 + 3) && !ok(hi2 + 1) && !ok(hi2 + 2)) { hi2 += 3; bad += 2; while (ok(hi2 + 1)) hi2++; } else break; }
    if (bad) { const n = hi2 - lo2 + 1 - bad; t = "" + n; suf.push("-"); lines.push(`- Disconnected: ${n} working ticks across ticks ${lo2}–${hi2}, with ${bad} tick${bad > 1 ? "s" : ""} in between that die${bad > 1 ? "" : "s"}.`); }
    if (r.dep.size) { suf.push("~"); lines.push(`~ Dependent: ${r.dep.size} more tick${r.dep.size > 1 ? "s" : ""} (${[...r.dep].sort((x, y) => x - y).join(", ")}) work if you also move the next input, which then has less room.`); }
    const alts = r.alt.filter(([, n], i, all) => n !== size && all.findIndex(([, m]) => m === n) === i);
    if (alts.length) { t = size + "/" + alts.map(([, n]) => n).join("/"); lines.push(`Alternating: ${alts.map(([d, n]) => `${n} if the input before is 1 tick ${d < 0 ? "early" : "late"}`).join(", ")} (frame-based physics shifts it).`); }
    return { text: t + suf.join(""), size, tight: true, lines };
  };
  const fwColor = (n) => n <= 2 ? "#ff5a5a" : n <= 4 ? "#ff9f43" : n <= 7 ? "#ffd84a" : "#5ee07a";
  const fwNearest = () => { const f = w.wd_game_frame(); let best = 0; FW.ev.forEach((e, i) => { if (Math.abs(e.tick - f) < Math.abs(FW.ev[best].tick - f)) best = i; }); return best; };
  // ---- Hitbox trail → real GD: a copy of the level (.gmd, for GDShare's import) with the macro's path drawn in as no-touch objects in GD
  // units (Web Dashers' world is GD × 2). Everything sits on an editor layer the level doesn't use (9 or the next free one) and in group 9999; the colours are level colour channels
  // the level doesn't use. Light: centre path + boxes on every input; Normal: + a hitbox every 6 ticks; Full: a hitbox every tick.
  const b64u = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_"); };
  const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  const gdDecode = async (t) => { t = t.trim(); if (t.includes(";") && !/^H4sI|^eJ/.test(t)) return t; const raw = unb64u(t); return new TextDecoder().decode(await pipe(raw, new DecompressionStream(raw[0] === 0x1f ? "gzip" : "deflate"))); };
  const gdEncode = async (t) => b64u(await pipe(new TextEncoder().encode(t), new CompressionStream("gzip")));
  const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fwTrailGmd = async (density) => {
    if (!MB.json || !window.__levelText) throw new Error("Load a level and a macro first.");
    const frames = (JSON.parse(MB.json).frames || []).slice().sort((a, b) => a.frame - b.frame);
    if (frames.length < 2) throw new Error("This macro is empty. Record it first.");
    const level = await gdDecode(window.__levelText), cut = level.indexOf(";");
    let header = level.slice(0, cut), body = level.slice(cut + 1);
    // free colour channels (not used by any object or colour trigger)
    const used = new Set(); for (const m of body.matchAll(/(?:^|;)[^;]*?(?:,|^)(?:21|22|23),(\d+)/g)) used.add(+m[1]);
    for (const m of body.matchAll(/,(?:21|22|23|50),(\d+)/g)) used.add(+m[1]);
    const free = []; for (let c = 999; c > 0 && free.length < 6; c--) if (!used.has(c)) free.push(c);
    const [chRed, chBlue, chPath, chPress, chRel, chDead] = free;
    const col = (ch, r, g, b, o) => `1_${r}_2_${g}_3_${b}_11_255_12_255_13_255_4_-1_6_${ch}_7_${o}_15_1_18_0_8_1`;
    const cols = [col(chRed, 255, 40, 40, 0.55), col(chBlue, 60, 110, 255, 0.85), col(chPath, 255, 230, 60, 1), col(chPress, 54, 226, 255, 1), col(chRel, 255, 95, 210, 1), col(chDead, 255, 255, 255, 1)].join("|");
    header = /kS38,/.test(header) ? header.replace(/kS38,([^,]*)/, (m, v) => "kS38," + v.split("|").filter((e) => e && !free.includes(+((e.match(/(?:^|_)6_(\d+)/) || [])[1]))).concat(cols).join("|")) : header + ",kS38," + cols;
    const f2 = (n) => +n.toFixed(2);
    const layers = new Set(); for (const m of body.matchAll(/,(?:20|61),(\d+)/g)) layers.add(+m[1]);
    let layer = 9; while (layers.has(layer)) layer++;
    const base = `20,${layer},57,9999,24,9,25,100,64,1,67,1,96,1,121,1`;
    const obj = (id, x, y, ch, sc, extra) => `1,${id},2,${f2(x)},3,${f2(y)},21,${ch},${sc !== 1 ? `32,${sc},128,${sc},129,${sc},` : ""}${base}${extra || ""}`;
    const box = (x, y, half, ch) => obj(467, x, y, ch, f2(half / 15)); // 467 = the outline-only block, 30 units at scale 1
    const label = (x, y, txt, ch) => `1,914,2,${f2(x)},3,${f2(y)},21,${ch},32,0.35,128,0.35,129,0.35,31,${btoa(txt).replace(/\+/g, "-").replace(/\//g, "_")},${base}`;
    const out = [], every = density === "full" ? 1 : density === "normal" ? 6 : 0;
    const badge = {}; for (const e of FW.ev) { const bd = FW.res[fwKey(e)] && fwBadge(e); badge[e.tick + ":" + e.kind] = bd && bd.tight ? bd.text : ""; }
    const pl = (f, second) => { const p = second ? f.dualPlayer : f.player; if (!p || !p.state) return null; const s = p.state; return { x: f.playerWorldX / 2, y: s.y / 2, mini: !!s.isMini, wave: !!s.isWave, dead: !!s.isDead, up: !!s.upKeyDown }; };
    for (const second of [false, true]) {
      let prev = null, n = 0, presses = 0;
      for (const f of frames) {
        if (second && !f.dual) { prev = null; continue; }
        const p = pl(f, second); if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        const half = p.wave ? (p.mini ? 3 : 4.5) : (p.mini ? 9 : 15), inner = p.wave ? half / 3 : 4.5;
        if (n % 2 === 0) out.push(obj(472, p.x, p.y, chPath, 0.6)); // the centre path (472 = a 2-unit dot)
        const edge = prev && prev.up !== p.up;
        if (edge) {
          const press = p.up, ch = press ? chPress : chRel; if (press) presses++;
          out.push(box(p.x, p.y, half, ch), box(p.x, p.y, inner, ch));
          const bd = second ? "" : badge[f.frame + ":" + (press ? 0 : 1)] || "";
          out.push(label(p.x, p.y + half + (press ? 8 : 14), `${press ? "P" : "R"}${second ? "2" : ""} ${f.frame}${bd ? "  " + bd : ""}`, ch));
        } else if (every && n % every === 0) out.push(box(p.x, p.y, half, chRed), box(p.x, p.y, inner, chBlue));
        if (p.dead && !(prev && prev.dead)) { out.push(box(p.x, p.y, half, chDead)); out.push(label(p.x, p.y + half + 8, "died", chDead)); }
        prev = p; n++;
      }
    }
    const lvl = header + ";" + body.replace(/;*$/, ";") + out.join(";") + ";";
    const name = ((window.__levelName || MB.name || "Level") + " trail").slice(0, 40);
    const song = window.__levelSongId > 0 ? `<k>k45</k><i>${window.__levelSongId}</i>` : window.__levelSongId < 0 ? `<k>k8</k><i>${-window.__levelSongId - 1}</i>` : "";
    const gmd = `<?xml version="1.0"?><plist version="1.0" gjver="2.0"><dict><k>kCEK</k><i>4</i><k>k2</k><s>${xmlEsc(name)}</s><k>k4</k><s>${await gdEncode(lvl)}</s><k>k13</k><t />${song}<k>k21</k><i>2</i><k>k50</k><i>45</i></dict></plist>`;
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([gmd], { type: "application/xml" }));
    a.download = name.replace(/[^\w.\-]+/g, "_") + ".gmd"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return { objects: out.length, file: a.download, layer };
  };
  const fwRender = (status) => {
    const el = FW.el; if (!el) return;
    const b = (a, label, style) => `<button data-a="${a}" style="cursor:pointer;padding:5px 10px;border-radius:6px;border:1px solid #b8742c;background:${style || "#3a230f"};color:#fff;font:inherit">${label}</button>`;
    let h = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><div><b style="font-size:19px">Frame Windows</b> <span style="opacity:.6">· 240 ticks per second</span></div>${b("x", "✕")}</div>`;
    if (!FW.ev.length) { el.innerHTML = h + `<div style="color:#ffd84a">${status || ""}</div>`; return; }
    const checked = FW.ev.filter((e) => FW.res[fwKey(e)]), badges = checked.map(fwBadge), tight = badges.filter((x) => x && x.tight);
    h += `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${FW.all ? b("stop", "Stop", "#7a2a2a") : b("all", checked.length ? "Check all again" : "Check all timings", "#b8742c")} ${b("near", "Jump to where I paused")} ${b("gd", "Hitbox trail → GD", "#1f4a7a")} <select data-i="dens" title="How much of the hitbox trail to draw" style="font:inherit;background:#24150a;color:#fff;border:1px solid #b8742c;border-radius:6px;padding:4px"><option value="light"${FW.dens === "light" ? " selected" : ""}>Light (path + inputs)</option><option value="normal"${FW.dens !== "light" && FW.dens !== "full" ? " selected" : ""}>Normal (+ a hitbox every 6 ticks)</option><option value="full"${FW.dens === "full" ? " selected" : ""}>Full (a hitbox every tick)</option></select> <label style="cursor:pointer"><input type="checkbox" data-i="tight" ${FW.tightOnly ? "checked" : ""}> only tight inputs (${FW_MAX} ticks or less)</label></div>`;
    if (FW.all) h += `<div style="margin-top:8px;height:8px;background:#ffffff1a;border-radius:4px"><div style="height:8px;width:${Math.round(100 * checked.length / FW.ev.length)}%;background:#b8742c;border-radius:4px"></div></div>`;
    if (checked.length) {
      const sizes = tight.map((x) => x.size).filter((n) => n > 0);
      h += `<div style="margin-top:8px;opacity:.85">Checked ${checked.length} of ${FW.ev.length} inputs · <b>${tight.length}</b> tight${sizes.length ? ` · tightest: <b style="color:${fwColor(Math.min(...sizes))}">${Math.min(...sizes)} tick${Math.min(...sizes) > 1 ? "s" : ""}</b>` : ""}</div>`;
    }
    // the input list
    h += `<div style="margin-top:8px;max-height:200px;overflow:auto;border:1px solid #b8742c55;border-radius:6px"><table style="width:100%;border-collapse:collapse;font-size:13px">`;
    h += `<tr style="position:sticky;top:0;background:#24150a;text-align:left"><th style="padding:4px 6px">Input</th><th>Tick</th><th>Mode</th><th style="text-align:right;padding-right:8px">Window</th></tr>`;
    let shown = 0;
    FW.ev.forEach((e, i) => {
      const bd = fwBadge(e); if (FW.tightOnly && bd && !bd.tight) return; shown++;
      const c = FW.clicks[e.k], col = FW_COL[e.kind];
      h += `<tr data-ev="${i}" style="cursor:pointer;${i === FW.sel ? "background:#b8742c55;" : ""}border-top:1px solid #ffffff10"><td style="padding:4px 6px"><span style="color:${col}">●</span> ${e.kind ? "Release" : "Press"} #${e.k + 1}</td><td>${e.tick}</td><td style="opacity:.75">${MODE_NAME[c.mode] || c.mode}</td>`;
      h += `<td style="text-align:right;padding-right:8px">${bd ? `<b style="display:inline-block;min-width:34px;text-align:center;padding:1px 6px;border-radius:9px;background:${bd.tight ? fwColor(bd.size) : "#ffffff22"};color:${bd.tight ? "#111" : "#fff"}">${bd.text}</b>` : `<span style="opacity:.4">not checked</span>`}</td></tr>`;
    });
    if (!shown) h += `<tr><td colspan="4" style="padding:8px;opacity:.7">No tight inputs${FW.tightOnly ? ` (untick "only tight inputs" to see all)` : ""}.</td></tr>`;
    h += `</table></div>`;
    // the selected input
    const e = FW.ev[FW.sel];
    if (e) {
      const c = FW.clicks[e.k], r = FW.res[fwKey(e)], bd = fwBadge(e), what = e.kind ? "release" : "press", col = FW_COL[e.kind];
      h += `<div style="margin-top:12px;padding:10px;border-radius:8px;background:#ffffff0d">`;
      h += `<div style="font-size:15px"><span style="color:${col}">●</span> <b>${e.kind ? "Release" : "Press"} #${e.k + 1}</b> on tick ${e.tick} · ${MODE_NAME[c.mode] || c.mode}${e.kind === 0 ? (c.hold ? " (held: the release stays where it is when the press moves)" : " (tap: moves as a whole)") : ""} ${b("one", r ? "Check again" : "Check this input")}</div>`;
      if (bd) {
        h += `<div style="margin-top:8px;font-size:22px;font-weight:bold;color:${bd.tight ? fwColor(bd.size) : "#fff"}">${bd.text} <span style="font-size:14px;font-weight:normal;color:#fff;opacity:.8">frame window</span></div>`;
        h += bd.lines.map((l) => `<div style="margin-top:3px">${l}</div>`).join("");
        h += `<div style="display:flex;flex-wrap:wrap;gap:2px;margin:10px 0 4px">`;
        [...r.codes].forEach((code, i) => {
          const t = r.lo + i, off = t - r.orig, dep = r.dep.has(t), bg = code === "D" ? (dep ? "#3c6fd6" : "#7d2626") : code === "V" ? "#c9a227" : "#2e9e44";
          const why = { R: "gets back onto the macro's path", W: "beats the level", S: "survives to the end", V: "survives past the next inputs (recovery)", D: dep ? "works only if you move the next input" : "dies" }[code];
          h += `<div data-t="${t}" title="tick ${t} (${off >= 0 ? "+" : ""}${off}): ${why}" style="cursor:pointer;min-width:28px;padding:4px 2px;text-align:center;font-size:11px;border-radius:4px;background:${bg};${off === 0 ? "box-shadow:inset 0 -3px #fff;" : ""}${t === FW.pick ? "outline:2px solid #fff;" : ""}">${off >= 0 ? "+" : ""}${off}</div>`;
        });
        h += `</div><div style="font-size:12px;opacity:.7"><span style="color:#2e9e44">■</span> works <span style="color:#c9a227">■</span> recovers <span style="color:#3c6fd6">■</span> works if the next input moves <span style="color:#7d2626">■</span> dies · white line = your timing · click a tick to move the ${what} there</div>`;
        if (FW.pick >= 0) {
          const off = FW.pick - e.tick;
          h += `<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">Tick ${FW.pick} (${off >= 0 ? "+" : ""}${off}): ${b("move", `Move the ${what} here`, "#2e6e34")}${e.kind === 0 && !c.hold ? " " + b("tap", "Make it a 1-tick tap here", "#2e6e34") : ""}</div>`;
        }
      }
      h += `</div>`;
    }
    h += `<div style="margin-top:8px">${b("legend", FW.legend ? "Hide what the symbols mean" : "What do the symbols mean?")}</div>`;
    if (FW.legend) h += `<div style="margin-top:6px;font-size:12.5px;line-height:1.5;opacity:.9">
      <b>4</b> — the input works on 4 ticks in a row, every other input where it is.<br>
      <b>4^</b> recovery — ship / wave: some ticks don't get back onto the exact path but survive past the next inputs.<br>
      <b>4-</b> disconnected — 4 working ticks with a dying tick between them (like O O X O O).<br>
      <b>4~</b> dependent — at least 4; more ticks work if you also move the next input (which then gets less room).<br>
      <b>2/3</b> alternating — 2 normally, 3 when the input before is 1 tick off (frame-based physics).<br>
      Colours: <span style="color:#ff5a5a">1–2</span> · <span style="color:#ff9f43">3–4</span> · <span style="color:#ffd84a">5–7</span> · <span style="color:#5ee07a">8–12</span>. Inputs with more than ${FW_MAX} ticks are hidden.<br>
      During Playback, tight checked inputs get a ring with their window: <span style="color:${FW_COL[0]}">press</span>, <span style="color:${FW_COL[1]}">release</span>.</div>`;
    h += `<div style="margin-top:8px;color:#ffd84a;min-height:1em">${status || ""}</div>`;
    el.innerHTML = h;
    const row = el.querySelector(`[data-ev="${FW.sel}"]`); if (row && FW.scrollSel) { row.scrollIntoView({ block: "nearest" }); FW.scrollSel = false; }
  };
  const fwOne = () => {
    fwRender("Checking…");
    setTimeout(() => { const t0 = performance.now(); const ok = fwCheck(FW.ev[FW.sel]); FW.pick = -1; fwRender(ok ? `Checked in ${Math.round(performance.now() - t0)} ms.` : "The macro dies before this input, so it can't be checked."); }, 20);
  };
  const fwAll = () => {
    FW.all = true; FW.res = {}; FW.resJson = MB.json; let i = 0, failed = 0; const t0 = performance.now();
    const step = () => {
      if (!FW.all || !FW.el) { FW.all = false; fwRender(`Stopped after ${i} of ${FW.ev.length} inputs.`); return; }
      const end = performance.now() + 40;
      while (i < FW.ev.length && performance.now() < end) { if (!fwCheck(FW.ev[i])) failed++; i++; }
      if (i < FW.ev.length) { fwRender(`Checking… ${i} / ${FW.ev.length} inputs`); setTimeout(step, 0); return; }
      FW.all = false;
      fwRender(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} s${failed ? ` (${failed} couldn't be checked: the macro dies before them)` : ""}. Press Playback in Web Bot to see the rings.`);
    };
    fwRender("Checking…"); setTimeout(step, 20);
  };
  // replay rings: while the checked macro plays back, a ring at the player on each tight checked input, its window beside it
  const drawFwRings = () => {
    const playing = !api.menuMode() && mbState() === 2 && FW.resJson && MB.json === FW.resJson;
    if (!playing) { FW.rings.length = 0; FW.lastF = -1; return; }
    const f = w.wd_game_frame(), now = performance.now();
    if (f < FW.lastF || FW.lastF < 0) FW.lastF = f - 1;
    if (f > FW.lastF) {
      for (const e of FW.ev) if (e.tick > FW.lastF && e.tick <= f) { const bd = fwBadge(e); if (bd && bd.tight) FW.rings.push({ wx: w.wd_player_view(0), wy: w.wd_player_view(1), label: bd.text, col: FW_COL[e.kind], born: now }); }
      FW.lastF = f;
    }
    if (!FW.rings.length) return;
    const camX = w.wd_player_view(2), camY = w.wd_player_view(3), mir = w.wd_player_view(4), sw = w.wd_player_view(5);
    const ctx = api.ctx(); ctx.save(); ctx.globalCompositeOperation = "source-over"; ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = "bold 22px 'Trebuchet MS', 'Segoe UI', Arial, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    FW.rings = FW.rings.filter((r) => now - r.born < 1100);
    for (const r of FW.rings) {
      const age = (now - r.born) / 1100, a = 1 - age * age, rad = 22 + 26 * Math.sqrt(age);
      let x = r.wx - camX; if (mir) x = sw - x; const y = r.wy + camY;
      ctx.globalAlpha = a; ctx.lineWidth = 4; ctx.strokeStyle = r.col;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "#ffffff"; ctx.globalAlpha = a * 0.6;
      ctx.beginPath(); ctx.arc(x, y, rad - 4, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = a; ctx.fillStyle = "#000000"; ctx.fillText(r.label, x + rad + 8, y + 2);
      ctx.fillStyle = r.col; ctx.fillText(r.label, x + rad + 6, y);
    }
    ctx.restore();
  };
  const open = () => {
    fwClose();
    const el = FW.el = document.createElement("div");
    el.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9999;width:min(760px,95vw);max-height:92vh;overflow:auto;background:rgba(22,13,6,.96);border:2px solid #b8742c;border-radius:12px;padding:14px 16px;color:#fff;font:14px 'Segoe UI',system-ui,Arial,sans-serif;box-shadow:0 10px 40px #000c";
    for (const ev of ["keydown", "keyup", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend", "wheel"]) el.addEventListener(ev, (e) => e.stopPropagation());
    el.addEventListener("click", (ev) => {
      const a = ev.target.closest("[data-a]"), t = ev.target.closest("[data-t]"), row = ev.target.closest("[data-ev]");
      if (row) { FW.sel = +row.dataset.ev; FW.pick = -1; fwRender(); return; }
      if (t) { const e = FW.ev[FW.sel], r = FW.res[fwKey(e)], v = +t.dataset.t; if (r.codes[v - r.lo] !== "D") { FW.pick = v; fwRender(); } else fwRender(r.dep.has(v) ? "That tick only works if you also move the next input." : "That tick dies."); return; }
      if (!a) return;
      const act = a.dataset.a;
      if (act === "x") fwClose();
      else if (act === "all") fwAll();
      else if (act === "stop") FW.all = false;
      else if (act === "one") fwOne();
      else if (act === "gd") {
        fwRender("Building the GD level…");
        fwTrailGmd(FW.dens || "normal").then((r) => fwRender(`Saved <b>${r.file}</b> (${r.objects} trail objects). In Geometry Dash: My Levels → GDShare's import button → pick the file → open it in the editor. The trail is in group 9999 on editor layer ${r.layer}, which nothing else in your level uses (switch to layer ${r.layer} to see only the trail; to remove it, select everything there and delete): yellow dots = the path, cyan = presses, pink = releases, with the tick and frame window above each; red/blue boxes = the hitbox.`)).catch((err) => fwRender("Couldn't build it: " + err.message));
      }
      else if (act === "legend") { FW.legend = !FW.legend; fwRender(); }
      else if (act === "near") { FW.sel = fwNearest(); FW.pick = -1; FW.scrollSel = true; fwRender(); }
      else if (act === "move" || act === "tap") {
        const e = FW.ev[FW.sel], c = FW.clicks[e.k], t = FW.pick;
        const [np, nr] = act === "tap" ? [t, t + 1] : e.kind === 1 ? [c.p, t] : c.hold ? [t, c.r] : [t, t + (c.r - c.p)];
        const res = text(w.wd_fw_apply(e.k, np, nr));
        if (res[0] === "!") { fwRender("Couldn't do that: " + res.slice(1)); return; }
        const keep = FW.res; MB.json = res; mbRefresh(true);
        const err = fwLoad(); if (err) { fwRender(err); return; }
        FW.res = keep; FW.resJson = MB.json; // the rest of the macro is unchanged: keep those results, re-check the inputs around this one
        for (const x of FW.ev) if (Math.abs(x.k - e.k) <= 1) { delete FW.res[fwKey(x)]; fwCheck(x); }
        FW.sel = Math.min(FW.sel, FW.ev.length - 1); FW.pick = -1;
        fwRender(act === "tap" ? `Done: press #${e.k + 1} is now a 1-tick tap on tick ${t}. Press Playback in Web Bot to watch it.` : `Done: the ${e.kind ? "release" : "press"} of #${e.k + 1} is now on tick ${t}. Press Playback in Web Bot to watch it.`);
      }
    });
    el.addEventListener("change", (ev) => { const i = ev.target.dataset && ev.target.dataset.i; if (i === "tight") { FW.tightOnly = ev.target.checked; fwRender(); } else if (i === "dens") FW.dens = ev.target.value; });
    document.body.appendChild(el);
    const err = fwLoad();
    if (!err) { FW.sel = fwNearest(); FW.scrollSel = true; }
    FW.pick = -1;
    fwRender(err || (Object.keys(FW.res).length ? "" : "Press “Check all timings” to measure every press and release, or pick one and check just that."));
  };
  return { open, drawRings: drawFwRings };
}
