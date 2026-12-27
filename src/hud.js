// src/hud.js — the whole HUD: minimap, fuel, speed, clock, prompts
//
// Import once in main.js and call it once per frame:
//   import { createHud } from "./hud.js";
//   const hudUi = createHud();                        // once, before the animation loop
//   hudUi.update({ me, car, yaw, driving, time, fuel, speed, station, tent, spots });
//
// Roads come straight from world.js, so the map always matches the map he drives.
// One look for everything: thin uppercase type, warm bone text, soft dark panels
// with a hairline brass edge - muted enough to sit under the landscape.
import { road, branches } from "./world.js";

const MAP_PX = 132; // the dial
const MAP_METRES = 240; // ground across the dial
const RANGE = 6; // car prompt distance
const VISITED = 40; // a place counts as visited within this many metres

const INK = "#efe7d7", // bone
  DIM = "#a89c86", // dust
  BRASS = "#c8a862", // brass accent
  RUST = "#c9704b", // warning
  PANEL = "rgba(26,24,20,0.56)",
  EDGE = "rgba(216,198,158,0.20)";

const CSS = `
:root{--ink:${INK};--dim:${DIM};--brass:${BRASS};--rust:${RUST};--panel:${PANEL};--edge:${EDGE}}
#hud,#minimap,#hud-fuel,#hud-speed,#hud-prompt,#msg{
  font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
  font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
#hud{position:static!important;background:none!important;padding:0!important;border:0!important}

/* the dial */
#minimap{position:fixed;top:14px;left:14px;width:${MAP_PX}px;height:${MAP_PX}px;border-radius:50%;
  background:var(--panel);border:1px solid var(--edge);box-shadow:0 8px 26px rgba(0,0,0,.38),inset 0 0 24px rgba(0,0,0,.35);
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);pointer-events:none;z-index:6;overflow:hidden}
#minimap canvas{display:block;width:100%;height:100%}
#minimap .ring{position:absolute;inset:5px;border-radius:50%;border:1px solid rgba(200,168,98,.22);pointer-events:none}

/* fuel, bottom left */
#hud-fuel{position:fixed;left:16px;bottom:16px;z-index:6;padding:9px 12px 10px;border-radius:10px;
  background:var(--panel);border:1px solid var(--edge);backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.3)}
#hud-fuel .lbl{font-size:9.5px;letter-spacing:.22em;color:var(--dim);text-transform:uppercase}
#hud-fuel .row{display:flex;align-items:center;gap:9px;margin-top:5px}
#hud-fuel .track{width:88px;height:3px;border-radius:2px;background:rgba(239,231,215,.16);overflow:hidden}
#hud-fuel .fill{height:100%;width:70%;background:var(--brass);transition:width .25s linear,background .3s}
#hud-fuel .val{font-size:11px;letter-spacing:.06em;color:var(--ink)}
#hud-fuel.low .fill{background:var(--rust)}
#hud-fuel.low .val{color:var(--rust)}
#hud-fuel.low .lbl{color:var(--rust)}

/* speed and clock, bottom right */
#hud-speed{position:fixed;right:16px;bottom:16px;z-index:6;padding:9px 13px 10px;border-radius:10px;
  background:var(--panel);border:1px solid var(--edge);backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);text-align:right;pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.3)}
#hud-speed .clock{font-size:10px;letter-spacing:.2em;color:var(--dim)}
#hud-speed .num{font-size:26px;line-height:1;letter-spacing:.01em;color:var(--ink);font-weight:500;margin-top:3px}
#hud-speed .unit{font-size:9.5px;letter-spacing:.2em;color:var(--dim);margin-left:5px}

/* switch positions, top right */
#hud-status{position:fixed;top:14px;right:16px;z-index:6;padding:7px 10px;border-radius:10px;
  background:var(--panel);border:1px solid var(--edge);backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.3);
  display:flex;align-items:center;gap:11px}
#hud-status .item{display:flex;align-items:center;gap:5px;color:var(--dim)}
#hud-status .item svg{width:16px;height:16px;display:block;color:inherit;transition:color .2s}
#hud-status .item .t{font-size:8.5px;letter-spacing:.14em;text-transform:uppercase;color:inherit;transition:color .2s}
#hud-status .item.on{color:var(--ink)}
#hud-status .item.hot{color:var(--brass)}

/* prompts */
#hud-prompt{position:fixed;left:50%;bottom:19%;transform:translateX(-50%) translateY(7px);
  padding:8px 15px 8px 11px;border-radius:9px;background:var(--panel);border:1px solid var(--edge);
  color:var(--ink);font-size:12.5px;letter-spacing:.06em;display:flex;align-items:center;gap:9px;
  opacity:0;pointer-events:none;transition:opacity .3s ease,transform .3s ease;
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:7;white-space:nowrap;
  box-shadow:0 8px 24px rgba(0,0,0,.35)}
#hud-prompt.on{opacity:1;transform:translateX(-50%) translateY(0)}
#hud-prompt kbd{font:600 10px/1 inherit;padding:4px 6px;border-radius:5px;background:rgba(239,231,215,.9);
  color:#241f18;letter-spacing:.08em}
#msg{font-size:12px;letter-spacing:.06em;padding:7px 12px;border-radius:9px;background:var(--panel);
  border:1px solid var(--edge);bottom:8%;color:var(--ink)}
`;

export function createHud() {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);

  // ---------- dial ----------
  const dial = document.createElement("div");
  dial.id = "minimap";
  const mapCanvas = document.createElement("canvas");
  const ring = document.createElement("div");
  ring.className = "ring";
  dial.append(mapCanvas, ring);
  document.body.appendChild(dial);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  mapCanvas.width = mapCanvas.height = Math.round(MAP_PX * dpr);
  const g = mapCanvas.getContext("2d");
  g.scale(dpr, dpr);

  // ---------- fuel ----------
  const fuelBox = document.createElement("div");
  fuelBox.id = "hud-fuel";
  fuelBox.innerHTML = '<div class="lbl">Fuel</div><div class="row"><div class="track"><div class="fill"></div></div><div class="val">70%</div></div>';
  document.body.appendChild(fuelBox);
  const fuelFill = fuelBox.querySelector(".fill"),
    fuelVal = fuelBox.querySelector(".val");

  // ---------- speed + clock ----------
  const speedBox = document.createElement("div");
  speedBox.id = "hud-speed";
  speedBox.innerHTML = '<div class="clock">09:00</div><div class="num">0<span class="unit">km/h</span></div>';
  document.body.appendChild(speedBox);
  const clockEl = speedBox.querySelector(".clock"),
    speedEl = speedBox.querySelector(".num");

  // ---------- switch positions ----------
  const statusBox = document.createElement("div");
  statusBox.id = "hud-status";
  statusBox.innerHTML =
    '<div class="item" data-k="lights"></div>' +
    '<div class="item" data-k="engine"></div>' +
    '<div class="item" data-k="wipers"></div>';
  document.body.appendChild(statusBox);

  // Small drawn marks, no images: a lamp, an engine block, a wiper arc. The tiny
  // word beside each one is what tells low from high at a glance.
  const S = (inner) =>
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" ' +
    'stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
  const LAMP = (beams) =>
    S('<path d="M2 6.1h4.6l2.6-1.7v7.2L6.6 9.9H2z" fill="currentColor" fill-opacity=".28"/>' + beams);
  const ICONS = {
    lights: [LAMP(""), LAMP('<path d="M11.4 8h2.6"/>'),
      LAMP('<path d="M11.2 6.1h3"/><path d="M11.2 9.9h3"/><path d="M11.6 8h3.2"/>')],
    engine: [
      S('<path d="M3 6.4h7.2v4.8H3z"/><path d="M5.6 6.4V4.9h2.6v1.5"/><path d="M10.2 7.6h2.6v2.4"/>'),
      S('<path d="M3 6.4h7.2v4.8H3z" fill="currentColor" fill-opacity=".5"/>' +
        '<path d="M5.6 6.4V4.9h2.6v1.5"/><path d="M10.2 7.6h2.6v2.4"/>'),
    ],
    wipers: [
      S('<path d="M2.6 11.6a6.2 6.2 0 0 1 10.4-1.6"/><path d="M4.2 10.1l6.2-3.4"/>'),
      S('<path d="M2.6 11.6a6.2 6.2 0 0 1 10.4-1.6"/><path d="M4.2 10.1l6.2-3.4"/><path d="M11.6 3.6v2"/>'),
      S('<path d="M2.6 11.6a6.2 6.2 0 0 1 10.4-1.6"/><path d="M4.2 10.1l6.2-3.4"/>' +
        '<path d="M11.6 3.6v2"/><path d="M13.6 4.4v2"/>'),
    ],
  };
  const LIGHTS = ["off", "low", "high"], WIPERS = ["off", "normal", "fast"];
  const statusEl = {};
  for (const k of ["lights", "engine", "wipers"]) {
    const el = statusBox.querySelector('[data-k="' + k + '"]');
    statusEl[k] = { el, shown: "" };
  }
  const setStatus = (key, idx, text, cls) => {
    const slot = statusEl[key];
    const want = idx + "|" + text + "|" + cls;
    if (slot.shown === want) return;
    slot.shown = want;
    slot.el.className = "item" + (cls ? " " + cls : "");
    slot.el.innerHTML = ICONS[key][idx] + '<span class="t">' + text + "</span>";
  };

  // ---------- prompt ----------
  const prompt = document.createElement("div");
  prompt.id = "hud-prompt";
  prompt.innerHTML = '<kbd>E</kbd><span></span>';
  document.body.appendChild(prompt);
  const promptKey = prompt.querySelector("kbd"),
    promptText = prompt.querySelector("span");
  let promptOn = false;

  // ---------- road geometry, pre-sampled ----------
  const lines = [];
  const addLine = (path, width, color) => {
    const pts = [];
    for (let i = 0; i < path.length; i += 3) pts.push([path[i].x, path[i].z]);
    if (path.length) pts.push([path[path.length - 1].x, path[path.length - 1].z]);
    lines.push({ pts, width, color });
  };
  addLine(road, 2.0, "rgba(244,238,226,0.95)");
  for (const b of branches)
    addLine(b.path, b.type === "asphalt" ? 1.3 : 1.0, b.type === "asphalt" ? "rgba(214,206,190,0.6)" : "rgba(190,160,116,0.66)");

  const visited = new Set();
  let lastDraw = -1, lastX = 1e9, lastZ = 1e9, lastYaw = 1e9;
  let lastTick = performance.now(), stoppedFor = 0;
  const STOPPED_KMH = 2, STOP_DELAY = 0.5;

  const drawDial = (x, z, yaw, car, station, tent, spots) => {
    const s = MAP_PX / MAP_METRES, half = MAP_PX / 2;
    g.clearRect(0, 0, MAP_PX, MAP_PX);
    // ground tint + a faint radial falloff so the dial reads as an instrument
    const grad = g.createRadialGradient(half, half, 8, half, half, half);
    grad.addColorStop(0, "rgba(44,39,31,0.22)");
    grad.addColorStop(1, "rgba(14,13,10,0.46)");
    g.fillStyle = grad;
    g.fillRect(0, 0, MAP_PX, MAP_PX);
    // 50 m grid, very quiet
    g.strokeStyle = "rgba(239,231,215,0.07)";
    g.lineWidth = 1;
    const step = 50 * s;
    const ox = ((-x * s) % step + step) % step, oz = ((-z * s) % step + step) % step;
    for (let i = ox; i < MAP_PX; i += step) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, MAP_PX); g.stroke(); }
    for (let i = oz; i < MAP_PX; i += step) { g.beginPath(); g.moveTo(0, i); g.lineTo(MAP_PX, i); g.stroke(); }

    g.save();
    g.beginPath();
    g.arc(half, half, half - 1, 0, 6.283);
    g.clip();
    for (const line of lines) {
      g.strokeStyle = line.color;
      g.lineWidth = line.width;
      g.lineJoin = "round";
      g.lineCap = "round";
      g.beginPath();
      let started = false;
      for (const [px, pz] of line.pts) {
        const sx = (px - x) * s + half, sy = (pz - z) * s + half;
        if (sx < -50 || sx > MAP_PX + 50 || sy < -50 || sy > MAP_PX + 50) { started = false; continue; }
        if (!started) { g.moveTo(sx, sy); started = true; } else g.lineTo(sx, sy);
      }
      g.stroke();
    }
    // places: hollow until visited, filled after
    if (spots?.clearings) {
      spots.clearings.forEach((c, i) => {
        if (Math.hypot(c.x - x, c.z - z) < VISITED) visited.add(i);
        const sx = (c.x - x) * s + half, sy = (c.z - z) * s + half;
        if (sx < 4 || sx > MAP_PX - 4 || sy < 4 || sy > MAP_PX - 4) return;
        const seen = visited.has(i);
        g.beginPath();
        g.arc(sx, sy, seen ? 2.4 : 2.1, 0, 6.283);
        if (seen) { g.fillStyle = "rgba(239,231,215,0.72)"; g.fill(); }
        else { g.strokeStyle = "rgba(239,231,215,0.42)"; g.lineWidth = 1; g.stroke(); }
      });
    }
    // fuel station: a brass diamond
    if (station) {
      const sx = (station.position.x - x) * s + half, sy = (station.position.z - z) * s + half;
      if (sx > 5 && sx < MAP_PX - 5 && sy > 5 && sy < MAP_PX - 5) {
        g.save();
        g.translate(sx, sy);
        g.rotate(Math.PI / 4);
        g.fillStyle = BRASS;
        g.fillRect(-2.6, -2.6, 5.2, 5.2);
        g.restore();
      }
    }
    // tent: a small triangle when one is pitched
    if (tent?.visible) {
      const sx = (tent.position.x - x) * s + half, sy = (tent.position.z - z) * s + half;
      if (sx > 5 && sx < MAP_PX - 5 && sy > 5 && sy < MAP_PX - 5) {
        g.fillStyle = "rgba(201,112,75,0.95)";
        g.beginPath();
        g.moveTo(sx, sy - 4);
        g.lineTo(sx + 3.6, sy + 2.6);
        g.lineTo(sx - 3.6, sy + 2.6);
        g.closePath();
        g.fill();
      }
    }
    // the car when he is on foot
    if (car && !car.parent?.visible === false) {
      const sx = (car.position.x - x) * s + half, sy = (car.position.z - z) * s + half;
      if (sx > 4 && sx < MAP_PX - 4 && sy > 4 && sy < MAP_PX - 4) {
        g.fillStyle = "rgba(239,231,215,0.9)";
        g.beginPath();
        g.arc(sx, sy, 2.6, 0, 6.283);
        g.fill();
      }
    }
    g.restore();

    // player marker: a slim arrow, rotating with the heading
    g.save();
    g.translate(half, half);
    g.rotate(-yaw);
    g.beginPath();
    g.moveTo(0, -6.6);
    g.lineTo(4.2, 4.8);
    g.lineTo(0, 2.6);
    g.lineTo(-4.2, 4.8);
    g.closePath();
    g.fillStyle = "#fffaf0";
    g.strokeStyle = "rgba(26,24,20,0.9)";
    g.lineWidth = 1.1;
    g.fill();
    g.stroke();
    g.restore();

    // north marker on the rim
    g.fillStyle = "rgba(239,231,215,0.82)";
    g.font = "600 9px ui-sans-serif,system-ui,sans-serif";
    g.textAlign = "center";
    g.fillText("N", half, 11);
  };

  return {
    update({ me, car, yaw, driving, time, fuel, speed, station, tent, spots, lights = 0, engine = true, wipers = 0 }) {
      // ---- switch positions (in the car only) ----
      const wantStatus = driving ? "" : "none";
      if (statusBox.style.display !== wantStatus) statusBox.style.display = wantStatus;
      setStatus("lights", lights, LIGHTS[lights] ?? LIGHTS[0], lights === 2 ? "hot" : lights === 1 ? "on" : "");
      setStatus("engine", engine ? 1 : 0, engine ? "on" : "off", engine ? "on" : "");
      setStatus("wipers", wipers, WIPERS[wipers] ?? WIPERS[0], wipers === 2 ? "hot" : wipers === 1 ? "on" : "");

      // ---- clock ----
      const hh = Math.floor(time) % 24,
        mm = Math.floor((time % 1) * 60);
      clockEl.textContent = String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");

      // ---- speed ----
      speedEl.innerHTML = Math.floor(Math.abs(speed) * 3.6) + '<span class="unit">km/h</span>';

      // ---- fuel ----
      const f = Math.max(0, Math.min(100, fuel));
      fuelFill.style.width = f + "%";
      fuelVal.textContent = Math.round(f) + "%";
      fuelBox.classList.toggle("low", f <= 20);

      // ---- prompt ----
      // Getting out or refuelling only makes sense with the car stopped, so those
      // two wait until it has been under a walking pace for half a second, and
      // vanish the moment he is moving again.
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastTick) / 1000, 0.25);
      lastTick = nowMs;
      const kmh = Math.abs(speed) * 3.6;
      stoppedFor = kmh < STOPPED_KMH ? stoppedFor + dt : 0;

      let key = null, label = null;
      const dCar = me && car ? Math.hypot(me.x - car.position.x, me.z - car.position.z) : 99;
      const dStation = me && station ? Math.hypot(me.x - station.position.x, me.z - station.position.z) : 99;
      const dTent = tent?.visible ? Math.hypot(me.x - tent.position.x, me.z - tent.position.z) : 99;
      if (driving) {
        if (stoppedFor >= STOP_DELAY) {
          if (dStation < 10 && f < 99) { key = "E"; label = "Refuel"; }
          else { key = "E"; label = "Exit the car"; }
        }
      } else if (dCar < RANGE) { key = "E"; label = "Enter the car"; }
      else if (dTent < 8) { key = "R"; label = "Sleep"; }
      if (key) {
        if (promptKey.textContent !== key) promptKey.textContent = key;
        if (promptText.textContent !== label) promptText.textContent = label;
        if (!promptOn) { prompt.classList.add("on"); promptOn = true; }
      } else if (promptOn) {
        prompt.classList.remove("on");
        promptOn = false;
      }

      // ---- map, throttled ----
      if (!me) return;
      const now = performance.now();
      const moved = Math.hypot(me.x - lastX, me.z - lastZ) > 0.5 || Math.abs(yaw - lastYaw) > 0.03;
      if (now - lastDraw < 60 || (!moved && now - lastDraw < 350)) return;
      lastDraw = now;
      lastX = me.x;
      lastZ = me.z;
      lastYaw = yaw;
      drawDial(me.x, me.z, yaw, car, station, tent, spots);
    },
  };
}
