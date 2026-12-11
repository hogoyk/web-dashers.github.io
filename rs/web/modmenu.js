const STORAGE = "wd_modmenu";
const categories = {
  Player: [
    ["Noclip", "noclip", "setting"], ["Noclip Accuracy", "noclipAccuracy", "setting"],
    ["Speedhack", "speedHack", "number", 0.1, 10], ["Respawn Delay", "respawnDelay", "number", 0, 10],
    ["Speedhack Audio", "speedAudio"], ["Jump Hack", "jumpHack"], ["Auto Clicker", "autoClicker"],
  ],
  Level: [
    ["Show Hitboxes", "showHitboxes", "setting"], ["Hitbox Trail", "hitboxTrail", "setting"],
    ["Hitboxes on Death", "hitboxesOnDeath", "setting"], ["Show Trajectory", "trajectory"],
    ["Start Pos Switcher", "startPosSwitcher", "setting"], ["Smart Start Pos", "smartStartPos", "setting"],
    ["Frame Stepper", "frameStepper", "setting"], ["Practice Music Sync", "practiceMusicSync", "setting"],
    ["Accurate Percentage", "percentDecimals", "setting"], ["Safe Mode", "safeMode"],
    ["No Mirror", "noMirror"], ["No Shake", "noShake"], ["Instant Complete", "complete", "button"],
  ],
  Cosmetic: [
    ["No Death Effect", "noDeathEffect"], ["Hide Player", "hidePlayer"], ["No Trail", "noTrail"],
    ["Trail Always On", "trailAlways"], ["No Wave Trail", "noWaveTrail"],
    ["Solid Wave Trail", "solidWaveTrail", "setting"], ["No Particles", "enableParticles", "inverted"],
    ["No Glow", "showGlow", "inverted"], ["No Transition", "noTransition"],
    ["Hide Pause Button", "hidePauseBtn", "setting"], ["Hide Practice UI", "hidePracticeUI", "setting"],
  ],
  Status: [
    ["FPS", "showFPS", "setting"], ["CPS", "showCPS", "setting"], ["Attempts", "attempts"],
    ["Session Time", "sessionTime"], ["Cheat Indicator", "cheatIndicator"],
  ],
  Tools: [["Macro Bot", "macro", "button"], ["Frame Windows", "frames", "button"]],
};

const style = `
  .wd-mods { position: fixed; inset: 0; z-index: 1900; pointer-events: none;
    font: 13px/1.25 system-ui, sans-serif; color: #edf7f7; }
  .wd-mods[hidden], .wd-mods [hidden] { display: none !important; }
  .wd-mods * { box-sizing: border-box; }
  .wd-modbar, .wd-modpanel { pointer-events: auto; background: #192527; border: 1px solid #476161;
    border-radius: 9px; box-shadow: 0 5px 20px #0006; }
  .wd-modbar { position: absolute; top: 8px; left: 8px; display: flex; align-items: center; gap: 8px;
    padding: 6px 8px; max-width: calc(100vw - 16px); }
  .wd-modgrid { position: absolute; top: 54px; left: 8px; right: 8px; bottom: 8px;
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(216px, 100%), 242px));
    align-content: start; align-items: start; gap: 8px; overflow: auto; }
  .wd-modpanel { min-width: 0; max-height: calc(100dvh - 64px); display: flex; flex-direction: column; }
  .wd-modpanel header { padding: 8px 10px; background: #25403e; color: #adf5e1;
    border-radius: 8px 8px 0 0; font-weight: 700; cursor: grab; touch-action: none; user-select: none; }
  .wd-modrows { overflow: auto; padding: 4px 8px; }
  .wd-modrow { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-height: 28px;
    border-bottom: 1px solid #344747; padding: 3px 0; }
  .wd-modrow:last-child { border: 0; }
  .wd-modrow > label { display: flex; align-items: center; gap: 5px; flex: 1; }
  .wd-modrow .wd-mod-numbers { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; flex-basis: 100%; }
  .wd-mods input, .wd-mods button { font: inherit; color: inherit; accent-color: #64dec0; }
  .wd-mods input:not([type=checkbox]):not([type=range]), .wd-mods button {
    background: #263838; border: 1px solid #536e69; border-radius: 4px; padding: 3px 5px; }
  .wd-mods input[type=search] { width: min(165px, 39vw); }
  .wd-mods input[type=range] { width: 90px; }
  .wd-mods input[type=number] { width: 58px; }
  .wd-mods button { cursor: pointer; }
  .wd-mods button:hover { background: #37534e; }
  .wd-mods .wd-mod-key { min-width: 38px; color: #b6d6ce; font-size: 11px; }
  .wd-mod-float { pointer-events: none; position: absolute; inset: 0; }
  .wd-mod-float > .wd-modpanel { position: absolute; width: min(242px, calc(100vw - 16px)); }
`;

function make(tag, parent, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE));
    if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved;
  } catch {}
  return {};
}

// Keep the busy-level overlay within a small render budget. Shorter predictions
// still start at the current game state and end at the first simulated death.
export function trajectoryBuilder(w) {
  let ticks = 32;
  return () => {
    w.wd_mod_set(8, ticks);
    const start = performance.now();
    const length = w.wd_hitbox_build();
    const elapsed = performance.now() - start;
    if (length && elapsed > 3.5) ticks = Math.max(4, Math.floor(ticks * 2.8 / elapsed));
    else if (length && elapsed < 2.5) ticks = Math.min(480, ticks + 8);
    return length;
  };
}

export function install(ctx) {
  const state = readState();
  for (const key of ["options", "bindings", "positions"]) {
    if (!state[key] || typeof state[key] !== "object" || Array.isArray(state[key])) state[key] = {};
  }
  const { options, bindings, positions } = state;
  const save = () => { try { localStorage.setItem(STORAGE, JSON.stringify(state)); } catch {} };
  const api = Object.fromEntries(Object.values(categories).flat()
    .filter(([, , kind]) => !kind).map(([, key]) => [key, options[key] === true]));
  const count = (value, fallback) => Math.max(1, Math.min(3600, Math.trunc(Number(value) || fallback)));
  api.buildTrajectory = trajectoryBuilder(ctx.w);
  api.applyGlow = () => {
    api.noGlow = !Number(ctx.readSettings().showGlow ?? ctx.defaults.showGlow);
    ctx.w.wd_mod_set(9, Number(api.noGlow));
  };
  api.applyFlags = () => {
    for (const [id, key] of ["jumpHack", "noShake", "noMirror", "trajectory", "safeMode"].entries()) {
      ctx.w.wd_mod_set(id, Number(!!api[key]));
    }
    ctx.w.wd_mod_set(6, count(state.holdTicks, 1));
    ctx.w.wd_mod_set(5, api.autoClicker ? count(state.periodTicks, 24) : 0);
    api.applyGlow();
  };

  make("style", document.head, "", style);
  const root = make("div", document.body, "wd-mods");
  root.hidden = true;
  const bar = make("div", root, "wd-modbar");
  make("strong", bar, "", "Mods");
  const search = make("input", bar);
  search.type = "search";
  search.placeholder = "Search mods";
  search.setAttribute("aria-label", "Search mods");
  const close = make("button", bar, "", "Close");
  const grid = make("div", root, "wd-modgrid");
  const floating = make("div", root, "wd-mod-float");

  // Only the panels and toolbar take pointer input. Let canvas interactions outside them continue.
  const menuPointers = new Set();
  root.addEventListener("pointerdown", (e) => {
    menuPointers.add(e.pointerId);
    e.stopPropagation();
  });
  for (const event of ["pointerup", "pointercancel"]) {
    root.addEventListener(event, (e) => {
      if (menuPointers.delete(e.pointerId)) e.stopPropagation();
    });
    addEventListener(event, (e) => menuPointers.delete(e.pointerId));
  }
  for (const event of ["pointermove", "click", "dblclick", "wheel"]) {
    root.addEventListener(event, (e) => e.stopPropagation());
  }

  const rows = [];
  const panels = [];
  const actions = {
    complete: () => {
      if (ctx.playing() && ctx.w.wd_mod_set(7, 1)) {
        usedComplete = true;
        setOpen(false);
      }
    },
    macro: () => { setOpen(false); ctx.openMacro(); },
    frames: () => { setOpen(false); ctx.openFrameWindows(); },
  };
  let usedComplete = false;
  let binding;
  const toggledByEvent = new WeakMap();
  api.toggledBy = (e, key) => toggledByEvent.get(e)?.includes(key);
  const setting = (key) => ctx.readSettings()[key] ?? ctx.defaults[key] ?? false;
  const setSetting = (key, value) => {
    const settings = ctx.readSettings();
    settings[key] = value;
    try { localStorage.setItem("gd_settings", JSON.stringify(settings)); } catch {}
    ctx.applyOptions();
  };
  const setOption = (key, value) => {
    options[key] = api[key] = value;
    save();
    api.applyFlags();
    if (key === "speedAudio") ctx.applyOptions();
  };
  const layoutPanel = (panel, x, y) => {
    if (panel.parentNode !== floating) floating.append(panel);
    panel.style.left = Math.max(0, Math.min(innerWidth - panel.offsetWidth, x)) + "px";
    panel.style.top = Math.max(0, Math.min(innerHeight - panel.offsetHeight, y)) + "px";
  };

  for (const [category, controls] of Object.entries(categories)) {
    const panel = make("section", grid, "wd-modpanel");
    const header = make("header", panel, "", category);
    const body = make("div", panel, "wd-modrows");
    panels.push({ category, panel, body });
    let drag;
    header.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const { left, top } = panel.getBoundingClientRect();
      layoutPanel(panel, left, top);
      floating.append(panel);
      drag = { id: e.pointerId, dx: e.clientX - left, dy: e.clientY - top };
      header.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    header.addEventListener("pointermove", (e) => {
      if (drag?.id === e.pointerId) layoutPanel(panel, e.clientX - drag.dx, e.clientY - drag.dy);
    });
    const finishDrag = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = undefined;
      positions[category] = [panel.offsetLeft, panel.offsetTop];
      save();
    };
    header.addEventListener("lostpointercapture", finishDrag);

    for (const [name, key, kind, min, max] of controls) {
      const row = make("div", body, "wd-modrow");
      if (kind === "button") {
        make("button", row, "", name).onclick = actions[key];
        rows.push({ row, name });
        continue;
      }
      const label = make("label", row);
      const toggle = make("input", label);
      toggle.type = "checkbox";
      label.append(name);
      const slot = make("button", row, "wd-mod-key");
      slot.title = "Press a key to bind, or Backspace to clear";
      slot.setAttribute("aria-label", `Hotkey for ${name}`);
      const checked = () => {
        if (kind === "number") return Number(setting(key)) !== 1;
        if (kind === "inverted") return !Number(setting(key));
        return !!(kind === "setting" ? setting(key) : api[key]);
      };
      let previous = key === "speedHack" ? 2 : 0;
      const change = (on) => {
        if (kind === "number") {
          if (!on) previous = Number(setting(key));
          setSetting(key, on ? previous : 1);
        } else if (kind) {
          setSetting(key, kind === "inverted" ? !on : on);
        } else {
          setOption(key, on);
        }
        sync();
      };
      toggle.onchange = () => change(toggle.checked);
      let syncNumbers = () => {};
      if (kind === "number") {
        const numbers = make("div", row, "wd-mod-numbers");
        const slider = make("input", numbers);
        const box = make("input", numbers);
        for (const [input, type] of [[slider, "range"], [box, "number"]]) {
          input.type = type;
          input.min = min;
          input.max = max;
          input.step = 0.1;
          input.setAttribute("aria-label", name);
          input.addEventListener(type === "range" ? "input" : "change", () => {
            const value = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : 1;
            setSetting(key, Math.min(max, Math.max(min, value)));
            sync();
          });
        }
        syncNumbers = () => { box.value = slider.value = setting(key); };
      }
      if (key === "autoClicker") {
        const numbers = make("div", row, "wd-mod-numbers");
        for (const [title, prop, fallback] of [["Hold ticks", "holdTicks", 1], ["Period", "periodTicks", 24]]) {
          const label = make("label", numbers, "", title + " ");
          const box = make("input", label);
          box.type = "number";
          box.min = 1;
          box.max = 3600;
          box.value = count(state[prop], fallback);
          box.onchange = () => {
            box.value = state[prop] = count(box.value, fallback);
            save();
            api.applyFlags();
          };
        }
      }
      const sync = () => {
        toggle.checked = checked();
        slot.textContent = binding?.key === key ? "Press key" : (bindings[key] || "Unbound");
        syncNumbers();
      };
      const entry = { row, name, key, sync, flip: () => change(!checked()) };
      slot.onclick = () => { binding = entry; refresh(); };
      rows.push(entry);
    }
  }

  const refresh = () => { for (const row of rows) row.sync?.(); };
  const filter = () => {
    const query = search.value.trim().toLowerCase();
    for (const { row, name } of rows) row.hidden = !name.toLowerCase().includes(query);
    for (const { panel, body } of panels) panel.hidden = !Array.from(body.children).some((row) => !row.hidden);
  };
  const place = () => {
    if (root.hidden) return;
    for (const { category, panel } of panels) {
      const pos = positions[category];
      if (Array.isArray(pos) && pos.length === 2 && pos.every(Number.isFinite) && !panel.hidden) layoutPanel(panel, ...pos);
    }
  };
  function setOpen(open) {
    root.hidden = !open;
    binding = undefined;
    if (open) {
      refresh();
      place();
    } else {
      menuPointers.clear();
      if (root.contains(document.activeElement)) document.activeElement.blur();
    }
  }

  search.addEventListener("input", () => { filter(); place(); });
  close.onclick = () => setOpen(false);
  addEventListener("resize", place);
  api.toggle = () => setOpen(root.hidden);
  api.key = (e) => {
    if ((e.code === "BracketLeft" || e.key === "[") && !e.target?.closest?.("input, textarea")) {
      if (!e.repeat) api.toggle();
      return true;
    }
    if (!root.hidden && e.code === "Escape") { setOpen(false); return true; }
    if (binding) {
      if (e.repeat || !e.code) return false;
      if (e.code === "Backspace") delete bindings[binding.key];
      else bindings[binding.key] = e.code;
      binding = undefined;
      save();
      refresh();
      return false;
    }
    if (!e.repeat && !e.target?.closest?.("input, textarea, select, [contenteditable]")) {
      const matched = rows.filter((row) => row.key && bindings[row.key] === e.code);
      if (matched.length) {
        toggledByEvent.set(e, matched.map((row) => row.key));
        for (const row of matched) row.flip();
      }
    }
    return false;
  };
  api.resetAttempt = () => { usedComplete = false; };
  api.drawStatus = (canvas, width, attempts, seconds, botted) => {
    if (!api.attempts && !api.sessionTime && !api.cheatIndicator) return;
    canvas.save();
    canvas.font = "17px Arial";
    canvas.textAlign = "right";
    canvas.textBaseline = "top";
    canvas.fillStyle = "#fff";
    let y = 60;
    if (api.attempts) { canvas.fillText(`Attempt ${attempts}`, width - 10, y); y += 21; }
    if (api.sessionTime) {
      const time = Math.floor(seconds);
      canvas.fillText(`${Math.floor(time / 60)}:${String(time % 60).padStart(2, "0")}`, width - 10, y);
      y += 21;
    }
    if (api.cheatIndicator) {
      const active = setting("noclip") || Number(setting("speedHack")) !== 1 ||
        api.jumpHack || api.autoClicker || usedComplete || botted;
      canvas.fillStyle = active ? "#ff5d65" : "#68e4ad";
      canvas.beginPath();
      canvas.arc(width - 16, y + 6, 5, 0, Math.PI * 2);
      canvas.fill();
    }
    canvas.restore();
  };
  return api;
}
