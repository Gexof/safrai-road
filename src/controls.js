import { createWipers } from "./wipers.js";
// src/controls.js — headlights, ignition and wipers for Safari Road.
//
// Import once in main.js and call it once per frame:
//   import { createControls } from "./controls.js";
//   const controls = createControls({ car });        // once, before the loop
//   controls.update(dt);                             // once per frame
//
// Keys: L cycles the headlights (off, low, high, off), K turns the engine on
// and off, J cycles the wipers (off, normal, fast, off). Nothing else is bound.
//
// Read the state anywhere through controls.state: { lights: 0|1|2, engine: bool,
// wipers: 0|1|2 }.

export function createControls({ car }) {
  const state = { lights: 0, engine: false, wipers: 0, starting: 0 };
  const CRANK = 2.2; // ثواني المارش قبل ما الموتور يقوم

  // النور نفسه في atmosphere.js (من فوانيس الموديل)، وهنا الزرار بس

  const wipe = createWipers(car);

  // ---------- keys ----------
  addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "KeyL") {
      state.lights = (state.lights + 1) % 3;
    } else if (e.code === "KeyK") {
      // دوسة أثناء المارش بتلغي التشغيل
      if (state.engine) state.engine = false;
      else state.starting = state.starting > 0 ? 0 : CRANK;
    } else if (e.code === "KeyJ") {
      state.wipers = (state.wipers + 1) % 3;
    }
  });

  return {
    state,
    update(dt) {
      state.wiperPhase = wipe(dt, state.wipers) ?? 0;
      if (state.starting > 0 && (state.starting -= dt) <= 0) {
        state.starting = 0;
        state.engine = true;
      }
    },
  };
}
