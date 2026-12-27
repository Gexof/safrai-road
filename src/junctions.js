// بيشيل خطوط الحافة وشريط الزلط من جوه أي طريق تاني (مداخل التقاطعات)
import * as THREE from "three";
import { road, branches } from "./world.js";

export function cleanJunctions(scene) {
  const bins = new Map(), key = (x, z) => Math.floor(x / 10) + "," + Math.floor(z / 10);
  for (const [path, half] of [[road, 5], ...branches.map((b) => [b.path, b.half])])
    for (let i = 1; i < path.length; i++) {
      const seg = [path[i - 1], path[i], half], k = key(seg[0].x, seg[0].z);
      bins.has(k) ? bins.get(k).push(seg) : bins.set(k, [seg]);
    }
  const inside = (v) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const [a, b, half] of bins.get(key(v.x + i * 10, v.z + j * 10)) ?? []) {
          const dx = b.x - a.x, dz = b.z - a.z;
          const t = THREE.MathUtils.clamp(((v.x - a.x) * dx + (v.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          if (Math.hypot(a.x + dx * t - v.x, a.z + dz * t - v.z) < half - 0.65 && Math.abs(a.y - v.y) < 3) return true;
        }
    return false;
  };
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || !o.userData.clip || !o.geometry.index) return;
    const p = o.geometry.attributes.position, ix = o.geometry.index.array, keep = [];
    for (let i = 0; i < ix.length; i += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(p, ix[i + k]));
      if (!inside(c.divideScalar(3))) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    }
    o.geometry.setIndex(keep);
  });
}
