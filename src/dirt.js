// src/dirt.js — بقع طين ومعديات مية على المدق، واتساخ العربية وتنضيفها
import * as THREE from "three";
import { allRoadPoints, branches } from "./world.js";
import { river, segDist } from "./network.js";

export function createDirt(scene, car, body) {
  const amount = { value: 0 }, inverse = { value: new THREE.Matrix4() };
  const track = branches.find((b) => b.type === "dirt");
  const pools = [];

  const loader = new THREE.TextureLoader();
  const tex = (file, color) => {
    const t = loader.load("/textures/" + file);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const soil = tex("mud_color.jpg", true), bumps = tex("mud_normal.jpg");
  const splash = { value: tex("splash_color.jpg", true) }, mask = { value: tex("splash_mask.jpg") };

  const time = { value: 0 }, wet = { value: 0 };

  // بقعة بحدود طبيعية: طين مبلول من بره، ومية واقفة في الأماكن الواطية
  const patchMaterial = (level) => {
    const m = new THREE.MeshStandardMaterial({
      map: soil, normalMap: bumps, normalScale: new THREE.Vector2(1.6, 1.6),
      color: 0x8a7360, roughness: 0.75, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6,
    });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: time, uRain: wet, uMask: mask, uLevel: { value: level } });
      s.vertexShader = "attribute vec2 edge;\nvarying vec2 vEdge, vXZ;\n" + s.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvEdge = edge;\nvXZ = (modelMatrix * vec4(transformed, 1.0)).xz;",
      );
      s.fragmentShader = "uniform float uTime, uRain, uLevel;\nuniform sampler2D uMask;\nvarying vec2 vEdge, vXZ;\n" + s.fragmentShader
        .replace("#include <map_fragment>", `#include <map_fragment>
float n1 = texture2D(uMask, vXZ * 0.11).r, n2 = texture2D(uMask, vXZ * 0.43).r;
float r = length(vEdge) + (n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.35;
float body = 1.0 - smoothstep(0.65, 1.0, r);
float water = smoothstep(uLevel, uLevel + 0.08, (1.0 - r) + (0.5 - n2) * 0.5) * body;
float rim = smoothstep(uLevel - 0.25, uLevel, (1.0 - r) + (0.5 - n2) * 0.5);
diffuseColor.rgb *= mix(1.0, 0.5, rim);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.038, 0.022) + diffuseColor.rgb * 0.12, water);
diffuseColor.a = body;`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.28, rim), 0.04, water);")
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
vec2 a = texture2D(uMask, vXZ * 0.35 + uTime * vec2(0.021, 0.013)).rg;
vec2 b = texture2D(uMask, vXZ * 0.9 - uTime * vec2(0.017, 0.031)).rg;
float ax = texture2D(uMask, vXZ * 0.35 + uTime * vec2(0.021, 0.013) + vec2(0.01, 0.0)).r - a.r;
float bz = texture2D(uMask, vXZ * 0.9 - uTime * vec2(0.017, 0.031) + vec2(0.0, 0.01)).r - b.r;
vec3 wave = normalize(vec3(ax * (0.5 + uRain * 2.0), 1.0, bz * (0.5 + uRain * 2.0)));
normal = normalize(mix(normal, normalize((viewMatrix * vec4(wave, 0.0)).xyz), water));`);
    };
    m.customProgramCacheKey = () => "mud-patch";
    return m;
  };
  // قيمة أقل = مية أكتر
  const materialsByType = { water: patchMaterial(0.18), mud: patchMaterial(0.55) };

  const patch = (frac, type) => {
    let i = Math.floor(track.path.length * frac);
    // بعيد عن النهر عشان ما يركبش على الكوبري
    while (i < track.path.length - 5 && segDist(track.path[i].x, track.path[i].z, river) < 20) i++;
    const v = [], uv = [], edge = [], idx = [], ROWS = 16, COLS = 8;
    for (let k = 0; k <= ROWS; k++) {
      const t = (k / ROWS) * 4, a = i + Math.min(Math.floor(t), 3);
      const p = track.path[a], n = track.path[a + 1];
      const q = p.clone().lerp(n, t - (a - i));
      const side = new THREE.Vector3(p.z - n.z, 0, n.x - p.x).normalize();
      for (let c = 0; c <= COLS; c++) {
        const e = (c / COLS) * 2 - 1;
        const x = q.x + side.x * e * 3, z = q.z + side.z * e * 3;
        v.push(x, q.y + 0.27, z);
        uv.push(x / 2.5, z / 2.5);
        edge.push(e, (k / ROWS) * 2 - 1);
        if (k < ROWS && c < COLS) {
          const o = k * (COLS + 1) + c, d = o + COLS + 1;
          idx.push(o, o + 1, d, o + 1, d + 1, d);
        }
      }
    }
    for (let k = 1; k < 4; k++) pools.push({ x: track.path[i + k].x, z: track.path[i + k].z, type });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("edge", new THREE.Float32BufferAttribute(edge, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, materialsByType[type]);
    m.receiveShadow = true;
    scene.add(m);
  };
  if (track) {
    [0.15, 0.35, 0.6, 0.85].forEach((f) => patch(f, "mud"));
    [0.47, 0.73].forEach((f) => patch(f, "water"));
  }

  // الطين بيتلزق أكتر تحت، والإزاز بيفضل نضيف
  const paint = (m) => {
    // خامات العربية اللي من بره بس، عشان الفرش والتابلوه يفضلوا نضاف
    const outside = /^(Paint|Arch|Under|Rubber|Alu|Chrome|Alloy|Tyre|Tread|Sidewall|Chassis|Exhaust|Canvas|Tent|Tube|Board|Jerry)/;
    if (m.userData.dirt || m.transparent || !outside.test(m.name)) return;
    m.userData.dirt = true;
    m.onBeforeCompile = (s) => {
      s.uniforms.uDirt = amount;
      s.uniforms.uCarInv = inverse;
      s.uniforms.uSplash = splash;
      s.uniforms.uMask = mask;
      s.vertexShader = "uniform mat4 uCarInv;\nvarying vec3 vDirtP;\nvarying vec3 vDirtN;\n" + s.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
vDirtP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;
vDirtN = mat3(uCarInv) * mat3(modelMatrix) * vec3(normal);`,
      );
      // الخامة بتتسقط من ٣ اتجاهات عشان ما تتمطش على جسم العربية
      s.fragmentShader = `uniform float uDirt;
uniform sampler2D uSplash, uMask;
varying vec3 vDirtP, vDirtN;
vec4 dTri(sampler2D t, float k) {
  vec3 w = pow(abs(normalize(vDirtN)), vec3(4.0));
  w /= w.x + w.y + w.z;
  return texture2D(t, vDirtP.zy * k) * w.x + texture2D(t, vDirtP.xz * k) * w.y + texture2D(t, vDirtP.xy * k) * w.z;
}
` + s.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
float dLow = 1.0 - smoothstep(0.5, 1.9, vDirtP.y);
float dN = dTri(uMask, 0.55).r * 0.65 + dTri(uMask, 1.9).r * 0.35;
float dCover = uDirt * (0.15 + 0.85 * dLow);
float dMask = smoothstep(1.0 - dCover - 0.04, 1.0 - dCover + 0.12, dN) * step(0.01, uDirt);
// الأسطح اللي باصة لجوه العربية (بطانة الأبواب والسقف) ما تتوسخش
vec3 dNn = normalize(vDirtN);
if (abs(vDirtP.x) > 0.5 && dNn.x * sign(vDirtP.x) < -0.4) dMask = 0.0;
if (vDirtP.y > 1.5 && dNn.y < -0.4) dMask = 0.0;
vec3 dMud = dTri(uSplash, 0.8).rgb * mix(0.18, 0.42, smoothstep(0.3, 0.7, dN));
diffuseColor.rgb = mix(diffuseColor.rgb, dMud, dMask);`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, dMask);")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - dMask;");
    };
    m.customProgramCacheKey = () => "car-dirt";
    m.needsUpdate = true;
  };

  let scan = 0;
  window.setDirt = (v) => (v === undefined ? amount.value : (amount.value = v)); // للتجربة من الـ console

  return {
    update(dt, speed) {
      // موديل العربية بيتحمّل متأخر، فبنراجع كل ثانية
      if ((scan -= dt) <= 0) {
        scan = 1;
        body.traverse((o) => o.isMesh && [o.material].flat().forEach(paint));
      }
      time.value += dt;
      wet.value = window.weather?.().rain ?? 0;
      car.updateMatrixWorld();
      inverse.value.copy(car.matrixWorld).invert();

      const { x, y, z } = car.position, v = Math.min(Math.abs(speed) / 8, 1);
      const rain = window.weather?.().rain ?? 0;
      const pool = pools.find((p) => Math.hypot(p.x - x, p.z - z) < 3);
      const onRoad = allRoadPoints.some((p) => Math.hypot(p.x - x, p.z - z) < 6);
      const onDirt = track?.path.some((p) => Math.hypot(p.x - x, p.z - z) < 4);
      let change = -rain * 0.04; // المطر بينضف
      if (pool?.type === "water" || (segDist(x, z, river) < 7 && !onRoad && y < 5)) change -= 0.5 * v;
      else if (pool) change += 0.35 * v * (1 + rain);
      else if (onDirt || !onRoad) change += 0.02 * v * (1 + rain * 2);
      amount.value = THREE.MathUtils.clamp(amount.value + change * dt, 0, 1);
    },
  };
}
