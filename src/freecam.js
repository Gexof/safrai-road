// src/freecam.js
// Free camera for Safari Road. Import it in main.js and call it once:
//
//   import { initFreeCam } from "./freecam.js";
//   initFreeCam({ camera, renderer });
//
// That is all. It adds a button top-left: press it to let go of the car and
// fly, press it again or press Escape to drop back onto the car.
// W A S D move, drag with the mouse to look, Q down, E or Space up,
// hold Shift to go faster. The car keeps its fuel, its speed and its place.
import * as THREE from "three";

export function initFreeCam({ camera, renderer }) {
  const btn = document.createElement("button");
  btn.id = "freecam-btn";
  btn.type = "button";
  btn.textContent = "Free camera";
  Object.assign(btn.style, {
    position: "fixed", left: "14px", top: "14px", zIndex: 10,
    padding: "9px 15px", borderRadius: "999px", border: "1px solid #ffffff40",
    background: "#00000088", color: "#fff", cursor: "pointer",
    font: "600 13px/1 system-ui, sans-serif", letterSpacing: "0.02em",
    backdropFilter: "blur(4px)", WebkitBackdropFilter: "blur(4px)",
  });
  const hint = document.createElement("div");
  Object.assign(hint.style, {
    position: "fixed", left: "14px", top: "54px", zIndex: 10, display: "none",
    color: "#fff", font: "500 11px/1.6 system-ui, sans-serif",
    textShadow: "0 1px 4px #000", pointerEvents: "none",
  });
  hint.textContent = "WASD move · drag to look · Q down · E/Space up · Shift faster · Esc back";
  document.body.append(btn, hint);

  const MOVE = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "Space", "ShiftLeft", "ShiftRight"]);
  const SPEED = 18, BOOST = 5, LOOK = 0.0025;
  const held = new Set();
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3(), right = new THREE.Vector3(), step = new THREE.Vector3();
  let free = false, dragging = false, yaw = 0, pitch = 0, last = performance.now();

  function enter() {
    // start from wherever the camera is now, so there is no jump
    pos.copy(camera.position);
    euler.setFromQuaternion(camera.quaternion, "YXZ");
    yaw = euler.y;
    pitch = euler.x;
    free = true;
    held.clear();
    dragging = false;
    last = performance.now();
    document.exitPointerLock?.();
    // let go of anything the game thinks is still held, so the car does not
    // keep accelerating while you fly
    for (const code of MOVE) dispatchEvent(new KeyboardEvent("keyup", { code }));
    btn.textContent = "Back to car (Esc)";
    btn.style.background = "#e0b420cc";
    btn.style.color = "#1a1a1a";
    hint.style.display = "block";
  }

  function leave() {
    free = false;
    held.clear();
    dragging = false;
    btn.textContent = "Free camera";
    btn.style.background = "#00000088";
    btn.style.color = "#fff";
    hint.style.display = "none";
    // nothing to restore: the game's own loop puts the camera back on the car
  }

  const toggle = () => (free ? leave() : enter());
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggle();
    btn.blur();
  });

  // while flying, the game's own keys must not reach the car
  addEventListener("keydown", (e) => {
    if (e.code === "Escape" && free) return leave();
    if (!free) return;
    if (MOVE.has(e.code)) held.add(e.code);
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  addEventListener("keyup", (e) => { held.delete(e.code); }, true);
  addEventListener("blur", () => { held.clear(); dragging = false; });

  // drag to look, and stop the canvas click from grabbing the pointer
  renderer.domElement.addEventListener("click", (e) => {
    if (free) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  renderer.domElement.addEventListener("mousedown", (e) => {
    if (!free || e.button !== 0) return;
    dragging = true;
    e.preventDefault();
  });
  addEventListener("mouseup", () => { dragging = false; });
  addEventListener("mousemove", (e) => {
    if (!free || !dragging) return;
    yaw -= e.movementX * LOOK;
    pitch = Math.max(-1.55, Math.min(1.55, pitch - e.movementY * LOOK));
  });

  // runs just before the frame is drawn, so the game's own camera code has
  // already had its turn and cannot overwrite us. One if when free cam is off.
  const draw = renderer.render.bind(renderer);
  renderer.render = (s, cam) => {
    if (free) {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      cam.quaternion.setFromEuler(euler.set(pitch, yaw, 0, "YXZ"));
      dir.set(0, 0, -1).applyQuaternion(cam.quaternion);
      right.set(1, 0, 0).applyQuaternion(cam.quaternion);
      step.set(0, 0, 0);
      if (held.has("KeyW")) step.add(dir);
      if (held.has("KeyS")) step.sub(dir);
      if (held.has("KeyD")) step.add(right);
      if (held.has("KeyA")) step.sub(right);
      if (held.has("KeyE") || held.has("Space")) step.y += 1;
      if (held.has("KeyQ")) step.y -= 1;
      if (step.lengthSq() > 0) {
        const fast = held.has("ShiftLeft") || held.has("ShiftRight") ? BOOST : 1;
        pos.addScaledVector(step.normalize(), SPEED * fast * dt);
      }
      // the game writes the camera position every frame, so we put ours back
      // here, after its turn and before the draw
      cam.position.copy(pos);
      cam.updateMatrixWorld();
    }
    draw(s, cam);
  };

  // optional, for the console: freeCam.goTo(x, y, z, yawDeg, pitchDeg)
  const api = {
    toggle,
    goTo(x, y, z, yawDeg = 0, pitchDeg = 0) {
      if (!free) enter();
      pos.set(x, y, z);
      camera.position.copy(pos);
      yaw = (yawDeg * Math.PI) / 180;
      pitch = (pitchDeg * Math.PI) / 180;
      last = performance.now();
    },
  };
  window.freeCam = api;
  return api;
}
