// src/dirt.js — بقع طين ومعديات مية على المدق، واتساخ العربية وتنضيفها
import * as THREE from "three";
import { allRoadPoints, branches } from "./world.js";
import { river, segDist } from "./network.js";

export function createDirt(scene, car, body) {
  const amount = { value: 0 }, inverse = { value: new THREE.Matrix4() };
  const track = branches.find((b) => b.type === "dirt");
  const pools = [];

  // شريط ماشي مع ميل المدق، أطرافه متعرجة
  const patch = (frac, type) => {
    let i = Math.floor(track.path.length * frac);
    // بعيد عن النهر عشان ما يركبش على الكوبري
    while (i < track.path.length - 5 && segDist(track.path[i].x, track.path[i].z, river) < 20) i++;
    const v = [], idx = [];
    for (let k = 0; k <= 4; k++) {
      const p = track.path[i + k], n = track.path[i + k + 1] ?? p;
      const side = new THREE.Vector3(p.z - n.z, 0, n.x - p.x).normalize();
      const w = k === 0 || k === 4 ? 0.6 : 2.2 + Math.random() * 0.7;
      for (const s of [-w, w]) v.push(p.x + side.x * s, p.y + 0.26, p.z + side.z * s);
      if (k < 4) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      if (k > 0 && k < 4) pools.push({ x: p.x, z: p.z, type });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const water = type === "water";
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: water ? 0x5d7f8c : 0x3b2a1a,
      roughness: water ? 0.05 : 0.45,
      metalness: water ? 0.4 : 0,
      transparent: water,
      opacity: water ? 0.8 : 1,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    }));
    m.receiveShadow = true;
    scene.add(m);
  };
  if (track) {
    [0.15, 0.35, 0.6, 0.85].forEach((f) => patch(f, "mud"));
    [0.47, 0.73].forEach((f) => patch(f, "water"));
  }

  // الطين بيتلزق أكتر تحت، والإزاز بيفضل نضيف
  const paint = (m) => {
    if (m.userData.dirt || m.transparent || /glass|wind|wiper/i.test(m.name)) return;
    m.userData.dirt = true;
    m.onBeforeCompile = (s) => {
      s.uniforms.uDirt = amount;
      s.uniforms.uCarInv = inverse;
      s.vertexShader = "uniform mat4 uCarInv;\nvarying vec3 vDirtP;\n" + s.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvDirtP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
      s.fragmentShader = `uniform float uDirt;
varying vec3 vDirtP;
float dHash(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
float dNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}
` + s.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
float dN = dNoise(vDirtP * 3.0) * 0.65 + dNoise(vDirtP * 11.0) * 0.35;
float dLow = 1.0 - smoothstep(0.4, 2.4, vDirtP.y);
float dMask = smoothstep(0.0, 0.3, uDirt * (0.35 + dLow) - dN * 0.8) * min(1.0, uDirt * 4.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.065, 0.03), dMask * 0.95);`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, dMask);");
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
