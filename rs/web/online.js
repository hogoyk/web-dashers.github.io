// Online levels: the Geometry Dash server calls behind the Search, Featured, Saved and Daily / Weekly / Event screens (game-scene.js
// `_openOnlineLevelsScene`, `_fetchSpecialLevel`, `_playSelectedOnlineLevel`). The screens themselves are drawn by online.rs; this file
// asks the servers (through the same proxies the original uses), turns the answers into JSON for it, and starts a downloaded level.
(() => {
  const E = window.WD_EVENTS, SECRET = "Wmfd2893gb7";
  // The Web Dashers servers (index.html `GD_PROXY_HOSTS` of web-dashers.github.io): `<host>/<page>.php` is the GD server page,
  // `<host>/audio-proxy?url=<song>` a song. Every request tries the Web Dashers servers first; when they fail (or answer with a
  // block page), the same request goes on to the private server, if a password was entered (Settings, hidden spot right of the
  // panel). The next request starts with the Web Dashers servers again. Only a hash of what was typed is kept and sent.
  const GD_PROXY_HOSTS = ["https://ishy-gd-proxy.ishanarunraj.workers.dev", "https://gd-proxy.webdashers.workers.dev", "https://gd-proxy-v2.theblehlollipop.workers.dev", "https://webdashers.tungfallback.workers.dev"];
  // upstream config.js `fetchSongById`: a song by id from this worker first
  const SONG_WORKER = (id) => `https://fetchsongid.lasokar.workers.dev/?id=${encodeURIComponent(id)}`;
  const PRIVATE_HOSTS = ["https://wd-rs-gd.vercel.app"];
  const keyOf = () => { try { return localStorage.getItem("wd_sk") || ""; } catch (e) { return ""; } };
  // (code names for the little server label: the public host without its provider, the private one without anything that finds it)
  const hostList = () => {
    const k = keyOf();
    return GD_PROXY_HOSTS.map((h) => ({ h, k: "", name: h.replace(/^https:\/\//, "").split(".").slice(0, 1)[0], ms: 8000 })).concat(k ? PRIVATE_HOSTS.map((h, i) => ({ h, k, name: "gd-proxy.alt" + (i ? i + 1 : ""), ms: 20000 })) : []);
  };
  let lastServer = "";
  const looksLikePage = (t) => /^\s*<(!doctype|html)/i.test(t);
  for (const [n, f] of [["GJ_button02", "GJ_button_02"], ["loadingCircle", "loadingCircle"], ["GJ_square01", "GJ_square01"], ["GJ_square02", "GJ_square02"], ["GJ_square04", "GJ_square04"], ["GJ_square05", "GJ_square05"]]) window.WD_ASSETS.push([n, `../ref/assets/sprites/${f}.png`]);

  // one form POST to a GD server page: the Web Dashers servers, then the private one
  const post = async (path, body) => {
    let last = null;
    for (const e of hostList()) {
      const host = e.h.replace(/\/$/, "");
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), e.ms);
      try {
        const headers = { "Content-Type": "application/x-www-form-urlencoded" }; if (e.k) headers["X-WD-Key"] = e.k;
        const r = await fetch(`${host}/${path}`, { method: "POST", headers, body, signal: ctrl.signal });
        const t = await r.text();
        if (!r.ok || looksLikePage(t)) throw new Error("HTTP " + r.status + " " + t.slice(0, 80));
        lastServer = e.name;
        return t;
      } catch (err) { last = err; } finally { clearTimeout(timer); }
    }
    throw last || new Error("no server");
  };
  // a song file through the audio proxy: the private server first (when its password is kept), then the Web Dashers servers.
  // An answer only counts when it is audio (not an error or block page, not a few bytes).
  const fetchSong = async (url) => {
    url = String(url).replace(/^http:\/\//i, "https://");
    const list = hostList(), order = list.filter((e) => e.k).concat(list.filter((e) => !e.k));
    for (const e of order) {
      const host = e.h.replace(/\/$/, "");
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 60000);
      try {
        const r = await fetch(`${host}/audio-proxy?url=${encodeURIComponent(url)}`, { signal: ctrl.signal, ...(e.k ? { headers: { "X-WD-Key": e.k } } : {}) });
        if (!r.ok || /text\/html|json/i.test(r.headers.get("content-type") || "")) continue;
        const buf = await r.arrayBuffer();
        if (buf.byteLength < 8192) continue;
        lastServer = e.name;
        return { ok: true, arrayBuffer: async () => buf };
      } catch (err) {} finally { clearTimeout(timer); }
    }
    return { ok: false };
  };
  const kv = (str, sep) => { const p = str.split(sep), o = {}; for (let i = 0; i + 1 < p.length; i += 2) o[p[i]] = p[i + 1]; return o; };
  const b64 = (s) => { try { return atob((s || "").replace(/-/g, "+").replace(/_/g, "/")); } catch (e) { return ""; } };
  const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  // the difficulty face index of the original: 0 N/A .. 5 insane, 6-10 the demons, 11 auto
  const diffOf = (m) => {
    if (parseInt(m["25"]) === 1) return 11;
    if (parseInt(m["17"]) === 1) {
      const d9 = parseInt(m["9"]), d43 = parseInt(m["43"]);
      if (!isNaN(d9) && d9 >= 1 && d9 <= 5) return [7, 8, 6, 9, 10][d9 - 1] ?? 8;
      if (!isNaN(d43)) { const mp = { 3: 7, 4: 8, 0: 6, 5: 9, 6: 10 }; return mp.hasOwnProperty(d43) ? mp[d43] : 8; }
      return 8;
    }
    return Math.min(5, Math.max(0, Math.round((parseInt(m["9"]) || 0) / 10)));
  };
  const allLevels = () => window.__allLevels || [];
  const officialName = (n) => (allLevels()[n] ? allLevels()[n][1] : "Unknown");
  const toLevel = (m, author, songName) => {
    const id = m["1"] || "";
    return {
      id, name: (m["2"] || "Unknown").trim(), author: author || "Unknown", desc: b64(m["3"]), songName: songName || "", customSong: (m["35"] || "").trim(),
      difficulty: diffOf(m), stars: parseInt(m["18"]) || 0, downloads: parseInt(m["10"]) || 0, likes: parseInt(m["14"]) || 0, length: parseInt(m["15"]) || 0,
      featured: (parseInt(m["19"]) || 0) > 0 ? 1 : 0, epic: parseInt(m["42"]) || 0, coins: parseInt(m["37"]) || 0,
      best: parseFloat(ls("bestPercent_level_" + id) || "0") || 0, bestPractice: parseFloat(ls("practiceBestPercent_level_" + id) || "0") || 0, viewed: ls("viewedLevel_" + id) ? 1 : 0,
    };
  };
  // `getGJLevels21.php`: levels # users # songs # page info # hash
  const parseList = (raw) => {
    const sec = raw.split("#"), players = {}, songs = {};
    for (const ps of (sec[1] || "").split("|").filter(Boolean)) { const p = ps.split(":"); if (p.length >= 2) players[p[0]] = p[1]; }
    for (const ss of (sec[2] || "").split("~:~").filter(Boolean)) { const sm = kv(ss, "~|~"); if (sm["1"]) songs[sm["1"]] = sm["2"] || ""; }
    const info = (sec[3] || "0:0:10").split(":");
    const levels = (sec[0] || "").split("|").filter(Boolean).map((s) => {
      const m = kv(s, ":"), c = (m["35"] || "").trim(), custom = c && c !== "0";
      return toLevel(m, players[m["6"]], custom ? (songs[c] || "Song #" + c) : officialName(parseInt(m["12"]) || 0));
    });
    return { levels, total: parseInt(info[0]) || 0, offset: parseInt(info[1]) || 0, count: parseInt(info[2]) || 10 };
  };

  const send = (wd, fn, s, ...rest) => { const [p, l] = wd.put(s); wd.w[fn](p, l, ...rest); };
  const results = (wd, levels, total, offset, count, server) => { window.__onlineList = levels; if (wd.w.wd_on_server) send(wd, "wd_on_server", server || ""); send(wd, "wd_on_results", JSON.stringify(levels), total, offset, count); };
  const fail = (wd, e) => { console.warn("online", e); send(wd, "wd_on_error", navigator.onLine === false ? "You are offline" : "Could not reach the servers"); };

  // a level asked for by its number: the level itself with its author (the original asks gdbrowser.com for it)
  const byId = async (id) => {
    const raw = await post("downloadGJLevel22.php", `levelID=${id}&secret=${SECRET}`);
    if (!raw || raw === "-1" || !raw.includes(":")) return null;
    const m = kv(raw.split("#")[0], ":"), c = (m["35"] || "").trim(), custom = c && c !== "0";
    let author = "Unknown", song = custom ? "Song #" + c : officialName(parseInt(m["12"]) || 0);
    for (const seg of raw.split("#").slice(1)) { const pm = /^\d+:([^:#|]+):\d+$/.exec(seg); if (pm) { author = pm[1]; break; } }
    try { const r = await fetch(`https://gdbrowser.com/api/level/${m["1"] || id}`); if (r.ok) { const j = await r.json(); if (j.author) author = j.author; if (j.songName) song = j.songName; } } catch (e) {}
    return toLevel(m, author, song);
  };

  const load = async (wd) => {
    const kind = wd.w.wd_on_kind(), page = wd.w.wd_on_page();
    try {
      if (kind === 2) { // saved levels live in this browser
        const saved = JSON.parse(localStorage.getItem("gd_saved_online_levels") || "[]");
        const list = saved.map((s) => { const id = String(s.id).replace(/^online_/, ""); return { id, name: s.name, author: s.author, desc: "", songName: s.songName || "", customSong: s.customSongID || "", difficulty: s.difficulty || 0, stars: s.stars || 0, downloads: s.downloads || 0, likes: s.likes || 0, length: s.length || 0, featured: s.featured ? 1 : 0, epic: s.epic || 0, coins: s.coins || 0, best: parseFloat(ls("bestPercent_level_" + id) || "0") || 0, bestPractice: parseFloat(ls("practiceBestPercent_level_" + id) || "0") || 0, viewed: 1 }; });
        results(wd, list, list.length, 0, Math.max(1, list.length)); return;
      }
      const q = wd.text(wd.w.wd_on_query()).trim();
      if (kind === 0 && /^\d+$/.test(q)) { const l = await byId(q); results(wd, l ? [l] : [], l ? -1 : 0, 0, 1, lastServer); return; } // total -1: a single level, no page controls
      const params = { secret: SECRET, page };
      if (kind === 1) params.type = 6;
      else if (kind >= 10) params.type = kind - 10;
      else if (q) { params.type = 0; params.str = q; } else params.type = 2;
      const diff = wd.text(wd.w.wd_on_diff());
      if (diff) { params.diff = diff; const dt = wd.w.wd_on_demon(); if (dt) params.demonFilter = dt; }
      const body = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
      const raw = await post("getGJLevels21.php", body);
      if (!raw || raw === "-1") { results(wd, [], 0, 0, 10, lastServer); return; }
      const r = parseList(raw);
      results(wd, r.levels, r.total, r.offset, r.count, lastServer);
    } catch (e) { fail(wd, e); }
  };
  for (const ev of ["OnSearch", "OnFeatured", "OnSaved", "OnPage", "OnPrev", "OnNext", "OnRefresh"]) E[`Pop("${ev}", 0)`] = (e, wd) => load(wd);
  for (const t of [1, 2, 3, 4, 7, 11]) E[`Pop("OnQuick", ${t})`] = (e, wd) => load(wd);

  // daily / weekly / event (`_fetchSpecialLevel`)
  const SPECIAL = [{ dlId: -1, listType: 21 }, { dlId: -2, listType: 22 }, { dlId: -3, listType: 23 }];
  for (let k = 0; k < 3; k++) {
    E[`Pop("OnDaily", ${k})`] = async (ev, wd) => {
      const C = SPECIAL[k];
      try {
        let lvl = null;
        try { const raw = await post("getGJLevels21.php", `secret=${SECRET}&page=0&type=${C.listType}`); if (raw && raw !== "-1") lvl = parseList(raw).levels[0] || null; } catch (e) { console.warn("list request failed", e); }
        if (!lvl) {
          const raw = await post("downloadGJLevel22.php", `levelID=${C.dlId}&secret=${SECRET}`);
          if (!raw || raw === "-1" || !raw.includes(":")) throw new Error("no level");
          const segs = raw.split("#"), m = kv(segs[0], ":");
          let author = "Unknown";
          for (const seg of segs.slice(1)) { const pm = /^\d+:([^:#|]+):\d+$/.exec(seg); if (pm) { author = pm[1]; break; } }
          lvl = toLevel(m, author, officialName(parseInt(m["12"]) || 0));
        }
        try { const t = await post("getGJDailyLevel.php", `type=${k}&secret=${SECRET}`); const n = parseInt((t || "").split("|")[0]); if (n > 0) lvl.dailyNumber = n; } catch (e) {}
        window.__special = lvl; window.__onlineList = [lvl]; send(wd, "wd_on_special", JSON.stringify(lvl));
      } catch (e) { fail(wd, e); }
    };
  }
  E[`Pop("OnSpecialPlay", 0)`] = (ev, wd) => { const l = window.__special; if (l) { window.__onlineList = [l]; try { localStorage.setItem("viewedLevel_" + l.id, "1"); } catch (e) {} saveLevel(l); songInfo(wd, l); } };

  // `_saveOnlineLevelToSavedList`
  const saveLevel = (l, extra = {}) => {
    try {
      const key = "gd_saved_online_levels", all = JSON.parse(localStorage.getItem(key) || "[]");
      const have = all.find((s) => String(s.id).replace(/^online_/, "") === String(l.id));
      if (have) { if (!have.levelString && extra.levelString) { have.levelString = extra.levelString; have.officialSong = extra.officialSong; have.songOffset = extra.songOffset; localStorage.setItem(key, JSON.stringify(all)); } return; }
      all.unshift({ id: String(l.id), name: l.name || "Online Level", author: l.author || "Unknown", customSongID: l.customSong || null, songName: l.songName || "Unknown", difficulty: l.difficulty || 0, downloads: l.downloads || 0, likes: l.likes || 0, stars: l.stars || 0, coins: l.coins || 0, length: l.length || 0, featured: !!l.featured, epic: l.epic || 0, savedAt: Date.now(), levelString: null, ...extra });
      localStorage.setItem(key, JSON.stringify(all));
    } catch (e) {}
  };

  // the real song name and artist of a custom song (`getGJSongInfo.php`), shown in the play menu's song box
  const songInfo = async (wd, l) => {
    if (!l || !l.customSong || l.customSong === "0") return;
    try {
      const t = await post("getGJSongInfo.php", `songID=${l.customSong}&secret=${SECRET}`);
      if (!t || t === "-1") return;
      const m = kv(t, "~|~");
      send2(wd, "wd_on_song", (m["2"] || "").trim(), (m["4"] || "Unknown").trim());
    } catch (e) { console.warn("song info", e); }
  };
  const send2 = (wd, fn, a, b) => { const [p, l] = wd.put(a), [q, m] = wd.put(b); wd.w[fn](p, l, q, m); };
  E['Pop("OnDeleteSaved", 0)'] = () => { try { localStorage.removeItem("gd_saved_online_levels"); } catch (e) {} };

  // opening the play menu marks the level as viewed and saves it (`_openPlayMenu`)
  for (let i = 0; i < 40; i++) {
    E[`Pop("OnView", ${i})`] = (ev, wd) => { const l = window.__onlineList && window.__onlineList[i]; if (l) { try { localStorage.setItem("viewedLevel_" + l.id, "1"); } catch (e) {} saveLevel(l); songInfo(wd, l); } };
    E[`Pop("OnPlay", ${i})`] = (ev, wd) => { const l = window.__onlineList && window.__onlineList[i]; if (l) playOnline(wd, l); };
    E[`Pop("OnCopy", ${i})`] = (ev, wd) => { const l = window.__onlineList && window.__onlineList[i]; if (l) copyToEditor(wd, l); };
    // the delete button of the play menu: confirm, drop the level from the saved list, leave the menu
    E[`Pop("OnDeleteLevel", ${i})`] = (ev, wd) => {
      const l = window.__onlineList && window.__onlineList[i]; if (!l) return;
      if (!confirm(`Are you sure you want to delete ${l.name}?`)) return;
      try {
        const key = "gd_saved_online_levels", id = String(l.id).replace(/^online_/, "");
        localStorage.setItem(key, JSON.stringify(JSON.parse(localStorage.getItem(key) || "[]").filter((sl) => String(sl.id).replace(/^online_/, "") !== id)));
      } catch (err) { console.warn("Failed to delete:", err); return; }
      wd.w.wd_on_menu_back();
    };
  }

  const download = async (l) => {
    const raw = await post("downloadGJLevel22.php", `levelID=${l.id}&secret=${SECRET}`);
    if (!raw || raw === "-1" || !raw.includes(":")) throw new Error("level not found");
    const m = kv(raw.split("#")[0], ":");
    if (!m["4"]) throw new Error("no level data");
    return m;
  };
  // `_duplicateOnlineLevelToEditor`: a copy in My Levels
  const copyToEditor = async (wd, l) => {
    try {
      const m = await download(l), ED = window.WD_ED; if (!ED) return;
      const levels = ED.read(), id = ED.nextLocalId ? ED.nextLocalId(levels) : "local_" + Date.now();
      levels.push({ createdId: id, levelName: l.name, description: l.desc || "", song: l.songName || "", levelLength: l.length || 0, status: "Copy", version: 1, levelString: m["4"], lastModified: Date.now() });
      ED.write(levels);
    } catch (e) { fail(wd, e); }
  };

  // custom songs are kept in IndexedDB once downloaded (the original's `SongDB`)
  const songDb = () => new Promise((res, rej) => { const r = indexedDB.open("wd_songs", 1); r.onupgradeneeded = () => r.result.createObjectStore("songs"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const songGet = async (id) => { try { const db = await songDb(); return await new Promise((res) => { const q = db.transaction("songs").objectStore("songs").get(String(id)); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; } };
  const songPut = async (id, buf) => { try { const db = await songDb(); db.transaction("songs", "readwrite").objectStore("songs").put(buf, String(id)); } catch (e) {} };

  // a custom song by its Newgrounds id: from the IndexedDB copy, else downloaded through the proxy
  // (GD 2.2 music library songs, ids from 10000000, are files on the GD CDN; Newgrounds songs get their URL from getGJSongInfo)
  const LIB_URL = (id) => `https://geometrydashfiles.b-cdn.net/music/${id}.ogg`;
  // a message at the bottom; with `pickId`, a button to use an audio file from this computer as that song (kept like a download)
  const songToast = (msg, pickId) => {
    const d = document.createElement("div"); d.textContent = msg;
    d.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;background:rgba(0,0,0,.88);color:#fff;padding:8px 14px;border-radius:8px;font:14px system-ui,Arial,sans-serif;max-width:90vw;" + (pickId ? "" : "pointer-events:none");
    for (const ev of ["mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend", "keydown"]) d.addEventListener(ev, (e) => e.stopPropagation());
    let timer = setTimeout(() => d.remove(), pickId ? 15000 : 6000);
    if (pickId) {
      const b = document.createElement("button"); b.textContent = "Use a file from my computer…"; b.style.cssText = "margin-left:10px;cursor:pointer";
      b.onclick = () => {
        const inp = document.createElement("input"); inp.type = "file"; inp.accept = "audio/*,.mp3,.ogg,.wav,.m4a";
        inp.onchange = async () => {
          const f = inp.files && inp.files[0]; if (!f) return;
          await songPut(pickId, await f.arrayBuffer());
          clearTimeout(timer); d.textContent = `Saved "${f.name}" as song ${pickId}. Restart the level (or open it again) to hear it.`; timer = setTimeout(() => d.remove(), 8000);
        };
        inp.click();
      };
      d.appendChild(b);
    }
    document.body.appendChild(d);
  };
  window.__songById = async (custom) => {
    const id = parseInt(custom) || 0;
    let songData = await songGet(custom);
    if (!songData && id > 0) {
      try {
        const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 30000);
        const r = await fetch(SONG_WORKER(id), { signal: ctrl.signal }).finally(() => clearTimeout(timer));
        if (r.ok && !/text\/html|json/i.test(r.headers.get("content-type") || "")) { const buf = await r.arrayBuffer(); if (buf.byteLength >= 8192) { songData = buf; songPut(custom, buf.slice(0)); } }
      } catch (e) {}
    }
    if (!songData && id > 0) {
      const urls = []; let gone = false;
      if (id >= 10000000) urls.push(LIB_URL(id));
      else {
        try {
          const info = (await post("getGJSongInfo.php", `songID=${id}&secret=${SECRET}`)).trim();
          if (/^-\d+$/.test(info)) gone = true; // -1 / -2: GD has no file for it (not allowed in GD, or removed)
          const url = decodeURIComponent((info.split("~|~10~|~")[1] || "").split("~|~")[0]); if (url) urls.push(url);
        } catch (e) { console.warn("song info", e); }
        urls.push(`https://geometrydashcontent.b-cdn.net/songs/${id}.mp3`); // GD's own copy of Newgrounds songs
      }
      for (const url of urls) { const r = await fetchSong(url); if (r.ok) { songData = await r.arrayBuffer(); songPut(custom, songData.slice(0)); break; } }
      if (!songData) songToast(gone ? `Song ${id} isn't available from Geometry Dash (not allowed in GD or removed), so it can't be downloaded.`
        : keyOf() ? `Couldn't download song ${id} (servers didn't return it).` : `Couldn't download song ${id}: the Web Dashers server is busy and no private-server password is saved.`, id);
    }
    return songData;
  };
  // `_playSelectedOnlineLevel`: the level from the saved list when it is there, else downloaded; the song; then the start
  const playOnline = async (wd, l) => {
    if (window.__onlineBusy) return; window.__onlineBusy = true;
    let started = false;
    window.__onlinePress && window.__onlinePress(); // music off and the play sound, the moment the button is pressed
    wd.w.wd_on_play_busy(1);
    try {
      let text = null, official = 0, custom = "", offset = 0;
      try { const c = JSON.parse(ls("gd_saved_online_levels") || "[]").find((s) => String(s.id).replace(/^online_/, "") === String(l.id)); if (c && c.levelString) { text = c.levelString; official = c.officialSong || 0; custom = c.customSongID || ""; offset = c.songOffset || 0; } } catch (e) {}
      if (!text) {
        const m = await download(l);
        text = m["4"]; official = parseInt(m["12"]) || 0; custom = (m["35"] || "").trim(); offset = parseFloat(m["45"] || "0") || 0;
        saveLevel(l, { levelString: text, officialSong: official, songOffset: offset });
      }
      let songData = null;
      try {
        if (custom && custom !== "0") {
          songData = await window.__songById(custom);
        } else { const e = allLevels()[official]; if (e) { const r = await fetch(`../ref/assets/music/${e[4] || String(e[1]).replaceAll(" ", "")}.mp3`); if (r.ok) songData = await r.arrayBuffer(); } }
      } catch (e) { console.warn("song", e); }
      await window.__playOnline({ id: String(l.id), name: l.name, text, songData, offset, song: custom && custom !== "0" ? +custom : -(official + 1) });
      started = true;
    } catch (e) { fail(wd, e); } finally { window.__onlineBusy = false; if (!started) wd.w.wd_on_play_busy(0); }
  };
})();
