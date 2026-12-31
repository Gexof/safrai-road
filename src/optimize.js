import * as THREE from "three";
import { branches } from "./world.js";
import { river, segDist } from "./network.js";

const CELL = 120;
const taken = new Set(); // أماكن الفروع: مفيش شجر ولا صخور عليها
for (const b of branches)
  for (const p of b.path)
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        if (Math.hypot(i, j) <= 2.3) taken.add(Math.round(p.x / 3 + i) + "," + Math.round(p.z / 3 + j));

// بيقسّم كل InstancedMesh كبير لمربعات، عشان اللي ورا الكاميرا أو بعيد ما يترسمش
export function optimizeInstances(scene, clearings = []) {
  const big = [], chunks = [], solids = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => o.isInstancedMesh && big.push(o));
  const m = new THREE.Matrix4(), c = new THREE.Color(),
    p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (const old of big) {
    old.geometry.computeBoundingSphere();
    const cells = new Map();
    for (let i = 0; i < old.count; i++) {
      old.getMatrixAt(i, m);
      m.decompose(p, q, s);
      if (!old.userData.keep && clearings.some((c) => Math.abs(p.x - c.x) < c.r && Math.hypot(p.x - c.x, p.z - c.z) < c.r)) continue;
      if (!old.userData.solid && old.geometry.boundingSphere?.radius < 1.2 && p.y < 2 && p.x < -80) continue; // الشط نضيف
      if (!old.userData.keep && (taken.has(Math.round(p.x / 3) + "," + Math.round(p.z / 3)) || segDist(p.x, p.z, river) < 16)) continue;
      const key = Math.floor(p.x / CELL) + "," + Math.floor(p.z / CELL);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
      const kind = old.userData.solid;
      if (kind === "trunk") solids.push({ x: p.x, y: p.y, z: p.z, r: 0.35 });
      if (kind === "rock" && s.x > 0.7) solids.push({ x: p.x, y: p.y, z: p.z, r: s.x * 0.85, ball: true });
    }
    old.geometry.computeBoundingSphere();
    const plant = old.geometry.boundingSphere.radius < 2 && !old.userData.solid;
    for (const list of cells.values()) {
      const im = new THREE.InstancedMesh(old.geometry, old.material, list.length);
      const center = new THREE.Vector3();
      list.forEach((i, j) => {
        old.getMatrixAt(i, m);
        im.setMatrixAt(j, m);
        center.add(p.setFromMatrixPosition(m));
        if (old.instanceColor) {
          old.getColorAt(i, c);
          im.setColorAt(j, c);
        }
      });
      center.divideScalar(list.length);
      im.receiveShadow = old.receiveShadow;
      im.layers.mask = old.layers.mask;
      im.computeBoundingSphere();
      old.parent.add(im);
      chunks.push({ im, center, total: list.length, shadow: old.castShadow, max: plant ? 130 : old.userData.solid === "rock" ? 320 : 420 });
    }
    old.removeFromParent();
  }
  return {
    solids,
    update(camera) {
      for (const k of chunks) {
        const d = Math.hypot(k.center.x - camera.position.x, k.center.z - camera.position.z);
        k.im.visible = d < k.max;
        k.im.castShadow = k.shadow && d < 100;
        k.im.count = d > 220 ? Math.ceil(k.total * 0.5) : k.total; // نص الكثافة للبعيد
      }
    },
  };
}
