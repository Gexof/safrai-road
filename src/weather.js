// src/weather.js — rain, fog, wet roads and a wet car body
//
// One file, one import and one call in main.js. Nothing else changes.
//   import { updateWeather } from "./weather.js";
//   updateWeather({ scene, renderer, camera, sun, ambient, car, sky, surface, driving, time, dt });
// Call it inside the animation loop AFTER mood?.update(time) and BEFORE renderer.render(...),
// so it lands on top of atmosphere.js every frame instead of fighting it.
//
// Testing: window.setRain(true) ramps rain on, setRain(true, true) snaps it on instantly,
// setRain(false) clears it, setRain(null) goes back to the day schedule.
// window.weather() returns the live rain and wetness values. ?rain=1 / ?rain=0 also work.
import * as THREE from "three";

const DROPS = 2600; // rain streaks (2 verts each, one draw call)
const BOX = 60; // size of the rain volume around the camera, metres
const SPLASHES = 96; // ground splashes (one instanced draw call)

let W = null;

export function updateWeather(ctx) {
  if (!W) W = create(ctx);
  W.tick(ctx, ctx.time, ctx.dt);
}

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

// When does it rain? One band of a few hours per game day, plus sometimes a
// short second shower. The clock in main.js runs a full day in 480 s, so one
// game hour is 20 s and a 3 hour band lasts about a minute.
function rainTarget(forced, time) {
  if (forced !== null) return forced;
  const day = Math.floor(time / 24),
    h = time % 24;
  const a = hash(day * 7.13 + 1),
    b = hash(day * 13.7 + 5),
    c = hash(day * 29.3 + 3);
  const inBand = (s, d) => {
    const e = s + d;
    return (h >= s && h <= e) || (e > 24 && h <= e - 24);
  };
  if (inBand(5 + a * 14, 2.5 + b * 2.5)) return 1;
  if (c > 0.6 && inBand(1.5 + c * 19, 1 + c * 1.5)) return 1;
  return 0;
}

function ring() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.strokeStyle = "#ffffff";
  g.lineWidth = 5;
  g.beginPath();
  g.ellipse(32, 34, 22, 8, 0, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 0.5;
  g.beginPath();
  g.ellipse(32, 34, 11, 4, 0, 0, Math.PI * 2);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Beads drawn once into a canvas: this is the height source for the wet paint
// normal map below, so rain on the car body catches the light. It is not drawn on
// the windscreen - the windscreen layer was removed.
function dropletHeight(n = 512, count = 60) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d");
  const bead = (x, y, r, a) => {
    const grd = g.createRadialGradient(x - r * 0.15, y - r * 0.2, r * 0.05, x, y, r);
    grd.addColorStop(0, "rgba(26,42,58," + 0.72 * a + ")");
    grd.addColorStop(0.55, "rgba(64,92,118," + 0.5 * a + ")");
    grd.addColorStop(0.86, "rgba(150,184,210," + 0.4 * a + ")");
    grd.addColorStop(0.96, "rgba(235,246,255," + 0.5 * a + ")");
    grd.addColorStop(1, "rgba(235,246,255,0)");
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, 6.283);
    g.fill();
    const sx = x - r * 0.33,
      sy = y - r * 0.36,
      sr = Math.max(0.8, r * 0.2);
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
    sg.addColorStop(0, "rgba(255,255,255," + 0.9 * a + ")");
    sg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = sg;
    g.beginPath();
    g.arc(sx, sy, sr, 0, 6.283);
    g.fill();
  };
  // wrapped copies so the tile has no seams
  const put = (x, y, r, a) => {
    for (const dx of [-n, 0, n])
      for (const dy of [-n, 0, n]) {
        const px = x + dx,
          py = y + dy;
        if (px < -r || px > n + r || py < -r || py > n + r) continue;
        bead(px, py, r, a);
      }
  };
  for (let i = 0; i < count; i++) {
    const clumped = Math.random() < 0.35;
    const cx = Math.random() * n,
      cy = Math.random() * n;
    const k = clumped ? 2 + ((Math.random() * 3) | 0) : 1;
    for (let j = 0; j < k; j++) {
      const x = clumped ? cx + (Math.random() - 0.5) * n * 0.1 : Math.random() * n;
      const y = clumped ? cy + (Math.random() - 0.5) * n * 0.1 : Math.random() * n;
      const r = 2.5 + Math.random() ** 2.2 * 20;
      put(x, y, r, 0.75 + Math.random() * 0.35);
    }
  }
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * n,
      y = Math.random() * n,
      r = 0.6 + Math.random() * 1.4;
    g.fillStyle = "rgba(226,240,252,0.06)";
    g.beginPath();
    g.arc(x, y, r, 0, 6.283);
    g.fill();
  }
  return c;
}

// A droplet normal map, built from the same canvas the way kit.js derives its
// normals - only used on car paint, so the wet body catches the light.
function normalFromCanvas(canvas, strength) {
  const n = canvas.width;
  const a = canvas.getContext("2d").getImageData(0, 0, n, n).data;
  const out = document.createElement("canvas");
  out.width = out.height = n;
  const g = out.getContext("2d");
  const img = g.createImageData(n, n);
  const h = (x, y) => a[(((y + n) % n) * n + ((x + n) % n)) * 4 + 3] / 255;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (h(x - 1, y) - h(x + 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const o = (y * n + x) * 4;
      img.data[o] = ((dx / len) * 127 + 128) | 0;
      img.data[o + 1] = ((dy / len) * 127 + 128) | 0;
      img.data[o + 2] = ((1 / len) * 127 + 128) | 0;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Car parts that should stay dry: glass, rubber, wheels, lights, trim.
const DRY = /glass|window|screen|windscreen|tyre|tire|rubber|wheel|rim|light|lamp|led|lens|projector|brake|indicator|mirror|chrome|grill|badge|plate|exhaust/i;

function create(ctx) {
  const q = new URLSearchParams(location.search).get("rain");
  const state = {
    rain: 0, // 0..1, smoothed
    wet: 0, // 0..1, lags rain (asphalt and paint dry slowly)
    forced: q === "1" ? 1 : q === "0" ? 0 : null,
    scan: 0,
    surf: [],
    body: [],
    bodyOn: false,
    splashAt: 0,
  };

  // ---- rain: one LineSegments, all motion in the vertex shader ----
  const pos = new Float32Array(DROPS * 6),
    end = new Float32Array(DROPS * 2),
    len = new Float32Array(DROPS * 2),
    spd = new Float32Array(DROPS * 2);
  for (let i = 0; i < DROPS; i++) {
    const x = Math.random(),
      y = Math.random(),
      z = Math.random(),
      l = 0.35 + Math.random() * 0.75,
      s = 13 + Math.random() * 12;
    for (let k = 0; k < 2; k++) {
      const o = i * 2 + k;
      pos[o * 3] = x;
      pos[o * 3 + 1] = y;
      pos[o * 3 + 2] = z;
      end[o] = k;
      len[o] = l;
      spd[o] = s;
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  rg.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
  rg.setAttribute("aLen", new THREE.BufferAttribute(len, 1));
  rg.setAttribute("aSpeed", new THREE.BufferAttribute(spd, 1));
  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uBox: { value: BOX },
      uRain: { value: 0 },
      uClear: { value: 0 },
      uWind: { value: new THREE.Vector2(0.35, 0.12) },
      uColor: { value: new THREE.Color(0xdcecf7) },
    },
    vertexShader: `
      uniform float uTime, uBox, uRain, uClear;
      uniform vec3 uCam;
      uniform vec2 uWind;
      attribute float aEnd, aLen, aSpeed;
      varying float vA;
      void main() {
        vec3 b = position;
        float y = mod(b.y * uBox - uTime * aSpeed, uBox);
        vec3 head = vec3(
          b.x * uBox - uBox * 0.5 + uCam.x,
          y - uBox * 0.22 + uCam.y,
          b.z * uBox - uBox * 0.5 + uCam.z
        );
        head.xz += uWind * (uBox - y) * 0.30;
        vec3 dir = normalize(vec3(uWind.x * 0.30, -1.0, uWind.y * 0.30));
        vec3 p = head + dir * aLen * aEnd;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = smoothstep(uBox * 0.50, uBox * 0.05, -mv.z) * (0.35 + 0.65 * aEnd);
        if (distance(head.xz, uCam.xz) < uClear && head.y < uCam.y + 1.6) vA = 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uRain;
      varying float vA;
      void main() {
        gl_FragColor = vec4(uColor, vA * uRain * 0.55);
      }`,
  });
  const rain = new THREE.LineSegments(rg, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 4;
  rain.visible = false;
  ctx.scene.add(rain);

  // ---- splashes on the ground ----
  const splashMat = new THREE.MeshBasicMaterial({
    map: ring(),
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
  });
  const splash = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), splashMat, SPLASHES);
  splash.frustumCulled = false;
  splash.visible = false;
  splash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const birth = new Float32Array(SPLASHES).fill(-9);
  const splashPos = new Float32Array(SPLASHES * 3);
  ctx.scene.add(splash);

  // height source for the wet paint normal map (the windscreen layer is gone)
  const beadCanvas = dropletHeight();

  const grey = new THREE.Color(0x8f9aa4),
    fogGrey = new THREE.Color(0x9aa7b0);
  const d = new THREE.Object3D(), tmp = new THREE.Color();

  // car paint materials: everything on the car except glass, rubber, wheels, lights, trim.
  // The GLB arrives after the first frame, so this keeps re-scanning and only adds
  // materials it has not seen yet - the originals it stores are always the real ones.
  function scanCar(car) {
    if (!car) return;
    car.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (!m || state.body.some((b) => b.m === m)) continue;
        const name = (m.name || "") + " " + (o.name || "");
        if (DRY.test(name)) continue;
        if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) continue;
        // A material is only ever scanned before it is touched, so what it carries
        // here is its real dry value - rain or no rain.
        state.body.push({
          m,
          rough: m.roughness,
          metal: m.metalness,
          nm: m.normalMap ?? null,
          ns: m.normalScale?.clone?.() ?? null,
        });
      }
    });
  }

  window.setRain = (v, snap) => {
    state.forced = v === true ? 1 : v === false ? 0 : null;
    if (snap) state.rain = state.wet = state.forced ?? 0;
    return state.forced;
  };
  window.weather = () => ({ rain: +state.rain.toFixed(2), wet: +state.wet.toFixed(2), forced: state.forced, body: state.body.length });

  return {
    tick(c, time, dt) {
      const step = Math.min(dt, 0.1);
      if (time < (state.hour ?? time)) state.days = (state.days ?? 0) + 1;
      state.hour = time;
      const target = rainTarget(state.forced, time + 24 * (state.days ?? 0));

      // rain arrives in a couple of seconds and clears a little slower
      state.rain += (target - state.rain) * (1 - Math.exp(-step / (target > state.rain ? 2.2 : 3.2)));
      if (state.rain < 0.002 && target === 0) state.rain = 0;
      // surfaces soak fast and dry slowly
      state.wet += (state.rain - state.wet) * (1 - Math.exp(-step / (state.rain > state.wet ? 2.5 : 12)));
      if (state.wet < 0.002 && state.rain === 0) state.wet = 0;
      const r = state.rain;

      // ---- rain streaks ----
      rain.visible = r > 0.01;
      if (rain.visible) {
        const u = rainMat.uniforms;
        u.uTime.value += step;
        u.uCam.value.copy(c.camera.position);
        u.uRain.value = r;
        u.uClear.value = c.driving ? 3.2 : 0;
        u.uWind.value.set(0.30 + Math.sin(u.uTime.value * 0.21) * 0.12, 0.10 + Math.cos(u.uTime.value * 0.17) * 0.08);
      }

      // ---- splashes ----
      splash.visible = r > 0.05;
      if (splash.visible) {
        state.splashAt += step;
        const respawn = state.splashAt > 0.4;
        if (respawn) state.splashAt = 0;
        const cam = c.camera.position;
        for (let i = 0; i < SPLASHES; i++) {
          if (respawn) {
            const a = Math.random() * 6.283,
              rad = 2 + Math.sqrt(Math.random()) * 15;
            const x = cam.x + Math.cos(a) * rad,
              z = cam.z + Math.sin(a) * rad;
            const y = c.surface ? c.surface(x, z) : 0;
            birth[i] = -Math.random() * 0.4;
            splashPos[i * 3] = x;
            splashPos[i * 3 + 1] = y + 0.04;
            splashPos[i * 3 + 2] = z;
          }
          birth[i] += step;
          const k = birth[i] / 0.45;
          d.rotation.set(0, 0, 0);
          if (k >= 0 && k <= 1) {
            d.position.set(splashPos[i * 3], splashPos[i * 3 + 1], splashPos[i * 3 + 2]);
            d.scale.setScalar(0.25 + k * 0.9);
          } else {
            d.position.set(0, -999, 0);
            d.scale.setScalar(0.001);
          }
          d.updateMatrix();
          splash.setMatrixAt(i, d.matrix);
        }
        splash.instanceMatrix.needsUpdate = true;
        splashMat.opacity = 0.55 * r;
      }

      // ---- wet car body ----
      state.carScan = (state.carScan ?? 0) - step;
      if (state.carScan <= 0) {
        scanCar(c.car);
        // keep looking for the real model until the paint shows up, then relax
        state.carScan = state.body.length < 20 ? 0.25 : 2.0;
      }
      const wantBody = state.wet > 0.01;
      if (wantBody !== state.bodyOn) {
        state.bodyOn = wantBody;
        if (wantBody && state.body.length) {
          const nm = normalFromCanvas(beadCanvas, 2.2);
          for (const b of state.body) {
            if (b.nm) continue; // leave panels that already have a normal map alone
            b.m.normalMap = nm;
            b.m.normalScale = new THREE.Vector2(0.25, 0.25);
            b.m.needsUpdate = true;
          }
        } else {
          for (const b of state.body) {
            if (!b.nm && b.m.normalMap) {
              b.m.normalMap = null;
              b.m.needsUpdate = true;
            }
            if (b.ns && b.m.normalScale) b.m.normalScale.copy(b.ns);
          }
        }
      }
      if (state.body.length) {
        for (const b of state.body) {
          b.m.roughness = lerp(b.rough, 0.16, Math.min(state.wet, 0.95));
          b.m.metalness = lerp(b.metal, 0.22, Math.min(state.wet, 0.95));
          if (!b.nm && b.m.normalScale) b.m.normalScale.setScalar(lerp(0, 0.35, Math.min(state.wet, 0.95)));
        }
      }

      // ---- light: applied on top of atmosphere.js, which rewrites these every frame ----
      const sun = c.sun;
      if (sun) {
        sun.intensity *= 1 - 0.62 * r;
        sun.color.lerp(grey, 0.5 * r);
      }
      const hemi = c.ambient;
      if (hemi) hemi.intensity *= 1 + 0.18 * r;
      if (c.renderer) c.renderer.toneMappingExposure *= 1 - 0.17 * r;

      const fog = c.scene.fog;
      if (fog) {
        // المدى الأصلي بتاع المشهد بنحفظه، ونقرّب منه بس وقت المطر
        state.fog ??= [fog.near, fog.far];
        fog.color.lerp(fogGrey, 0.72 * r);
        fog.near = lerp(state.fog[0], 26, smooth(r));
        fog.far = lerp(state.fog[1], 220, smooth(r));
      }
      // السما نفسها (القبة) تغيّم مع المطر
      state.dome ??= c.scene.children.find((o) => o.material?.uniforms?.top && o.material.uniforms.low);
      if (state.dome && r > 0) {
        const light = 0.15 + 0.85 * Math.max(0, Math.sin(((time - 6) / 12) * Math.PI));
        state.dome.material.uniforms.top.value.lerp(tmp.setHex(0x6b7682).multiplyScalar(light), 0.85 * r);
        state.dome.material.uniforms.low.value.lerp(tmp.setHex(0x9aa7b0).multiplyScalar(light), 0.85 * r);
      }

      // sky dome: main.js sets these once at startup, so absolute values are safe
      const sk = c.sky;
      if (sk?.material?.uniforms) {
        const u = sk.material.uniforms;
        if (u.turbidity) u.turbidity.value = lerp(3, 12, r);
        if (u.rayleigh) u.rayleigh.value = lerp(2.2, 0.6, r);
        if (u.mieCoefficient) u.mieCoefficient.value = lerp(0.004, 0.024, r);
      }

      // ---- wet asphalt ----
      if (state.wet > 0 || state.surf.length) {
        state.scan -= step;
        if (state.scan <= 0) {
          state.scan = 1.5;
          if (!state.surf.length) {
            c.scene.traverse((o) => {
              if (!o.isMesh || !o.material) return;
              const m = o.material;
              const src = m.map?.image?.src || m.normalMap?.image?.src || "";
              if (typeof src === "string" && src.includes("asphalt") && !state.surf.some((s) => s.m === m))
                state.surf.push({ m, rough: m.roughness ?? 1, metal: m.metalness ?? 0 });
            });
          }
        }
        for (const s of state.surf) {
          s.m.roughness = lerp(s.rough, 0.16, Math.min(state.wet, 0.95));
          s.m.metalness = lerp(s.metal, 0.34, Math.min(state.wet, 0.95));
        }
      }
    },
  };
}
