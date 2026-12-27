import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// ---------- أثاث الطريق ----------
// بيتحمّل لوحده جنب scenery.js. لو أي ملف موديل مش موجود، الباقي بيكمل،
// ولو الموديول نفسه مش موجود الطريق عادي زي ما هو.

const FILES = {
  guardrail: "/models/guardrail.glb",
  delineator: "/models/delineator.glb",
  kmStone: "/models/km_stone.glb",
  chevron: "/models/chevron_board.glb",
  warning: "/models/curve_warning.glb",
  roundel: "/models/speed_roundel.glb",
  boulder: "/models/boulder_01_low.glb",
};

const RAIL_LEN = 8.0; // طول قطعة الحاجز
const RAIL_OFF = 5.35; // بعد الحاجز عن مركز الطريق
const POST_OFF = 5.6; // الديلينيتور
const STONE_OFF = 6.1; // حجر الكيلو
const SIGN_OFF = 5.9; // اللوحات

function loadOne(loader, url) {
  return new Promise((res) => {
    loader.load(url, res, undefined, () => res(null));
  });
}

// مسار الطريق بالأمتار: بنمشي عليه بالمسافة مش بفهرس النقطة
function makePath(frame, NR) {
  const pts = [];
  for (let i = 0; i < NR; i++) pts.push(frame(i));
  const dist = [0];
  for (let i = 1; i < NR; i++) {
    dist.push(dist[i - 1] + Math.hypot(pts[i].p.x - pts[i - 1].p.x, pts[i].p.z - pts[i - 1].p.z));
  }
  const total = dist[dist.length - 1];
  function at(s) {
    s = Math.max(0, Math.min(total, s));
    let lo = 0,
      hi = dist.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (dist[mid] <= s) lo = mid;
      else hi = mid;
    }
    const seg = Math.max(1e-6, dist[hi] - dist[lo]);
    const t = (s - dist[lo]) / seg;
    const a = pts[lo],
      b = pts[hi];
    let tx = a.tx + (b.tx - a.tx) * t,
      tz = a.tz + (b.tz - a.tz) * t;
    const L = Math.hypot(tx, tz) || 1;
    tx /= L;
    tz /= L;
    return {
      x: a.p.x + (b.p.x - a.p.x) * t,
      y: a.p.y + (b.p.y - a.p.y) * t,
      z: a.p.z + (b.p.z - a.p.z) * t,
      tx,
      tz,
      sx: tz,
      sz: -tx,
      i: lo,
    };
  }
  // الانحناء بالإشارة: موجب = الطريق بيلف يمين، فبرّه المنحنى على الشمال
  function curvature(s, half = 12) {
    const a = at(s - half),
      b = at(s + half);
    const cross = a.tx * b.tz - a.tz * b.tx;
    const dot = a.tx * b.tx + a.tz * b.tz;
    return Math.atan2(cross, dot) / (2 * half);
  }
  return { at, curvature, total };
}

// بناخد نسخة من هندسة كل جزء مع تحويله، ونحطها instanced
function instanceParts(root, mats, opts = {}) {
  if (!root || !mats.length) return 0;
  root.updateMatrixWorld(true);
  let parts = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const mat = o.material.clone();
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = opts.castShadow !== false;
    im.receiveShadow = true;
    im.frustumCulled = true;
    im.name = "jpFurniture";
    parts++;
  });
  return parts;
}

// نفس الحاجة، بس بترجّع الـ InstancedMesh نفسه بدل ما تحطه في المشهد
function buildInstanced(root, mats, castShadow = true) {
  const out = [];
  if (!root || !mats.length) return out;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const mat = o.material.clone();
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.side = THREE.DoubleSide;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    im.name = "jpFurniture";
    out.push(im);
  });
  return out;
}

const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler(),
  P = new THREE.Vector3(),
  S = new THREE.Vector3();

// yaw بحيث المحور المحلي +X يمشي مع الطريق
const yawAlong = (tx, tz) => Math.atan2(-tz, tx);
// yaw بحيث الوش المحلي +Z يبص على العربية الجاية
const yawFacing = (tx, tz) => Math.atan2(-tx, -tz);

function place(x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
  E.set(0, yaw, 0);
  Q.setFromEuler(E);
  P.set(x, y, z);
  S.set(sx, sy, sz);
  return new THREE.Matrix4().compose(P, Q, S);
}

export async function addFurniture(scene, ctx) {
  const { frame, planeHeight, regionAt, NR } = ctx;
  const path = makePath(frame, NR);
  const loader = new GLTFLoader();
  const names = Object.keys(FILES);
  const loaded = {};
  const res = await Promise.all(names.map((n) => loadOne(loader, FILES[n])));
  names.forEach((n, i) => (loaded[n] = res[i]));

  const groundAt = (x, z) => planeHeight(x, z);
  const counts = {};

  // ---- ١) الحاجز: قطع ٨ متر على برّه المنحنيات ----
  if (loaded.guardrail && !ctx.noGuardrail) {
    const mats = [];
    const step = 2;
    let s = 10;
    while (s < path.total - 10) {
      const k = path.curvature(s, 14);
      if (Math.abs(k) > 0.0055) {
        const p = path.at(s);
        const side = k > 0 ? 1 : -1; // برّه المنحنى
        const x = p.x + p.sx * RAIL_OFF * side,
          z = p.z + p.sz * RAIL_OFF * side;
        const yaw = yawAlong(p.tx, p.tz);
        // القطعة لازم تبدأ من مكانها وتمشي مع الطريق
        mats.push(place(x, groundAt(x, z) + 0.06, z, yaw));
        s += RAIL_LEN;
      } else {
        s += step;
      }
    }
    for (const im of buildInstanced(loaded.guardrail.scene, mats)) scene.add(im);
    counts.guardrail = mats.length;
    // الحاجز القديم البسيط بيختفي لو الحاجز الحقيقي اتحمّل
    scene.traverse((o) => {
      if (o.name === "jpLegacyRail") o.visible = false;
    });
  }

  // ---- ٢) الديلينيتور كل ٢٥ متر ----
  if (loaded.delineator) {
    const mats = [];
    for (let s = 12; s < path.total - 12; s += 25) {
      const p = path.at(s);
      for (const side of [1, -1]) {
        const x = p.x + p.sx * POST_OFF * side,
          z = p.z + p.sz * POST_OFF * side;
        mats.push(place(x, groundAt(x, z), z, yawFacing(p.tx, p.tz)));
      }
    }
    for (const im of buildInstanced(loaded.delineator.scene, mats)) scene.add(im);
    counts.delineator = mats.length;
  }

  // ---- ٣) حجر الكيلو كل ١٠٠ متر ----
  if (loaded.kmStone) {
    const mats = [];
    for (let s = 30; s < path.total - 20; s += 100) {
      const p = path.at(s);
      const x = p.x - p.sx * STONE_OFF,
        z = p.z - p.sz * STONE_OFF;
      mats.push(place(x, groundAt(x, z), z, yawFacing(p.tx, p.tz)));
    }
    for (const im of buildInstanced(loaded.kmStone.scene, mats)) scene.add(im);
    counts.kmStone = mats.length;
  }

  // ---- ٤) اللوحات: شيفرون على المنحنى الضيق، تحذير قبله، راوندل على المستقيم ----
  const bends = [];
  {
    let s = 15;
    while (s < path.total - 15) {
      const k = path.curvature(s, 12);
      if (Math.abs(k) > 0.016) {
        let a = s;
        while (a < path.total - 15 && Math.abs(path.curvature(a, 12)) > 0.016) a += 4;
        bends.push({ s0: s, s1: a, side: path.curvature(s, 12) > 0 ? 1 : -1 });
        s = a + 20;
      } else s += 6;
    }
  }
  if (loaded.chevron) {
    const mats = [];
    for (const b of bends) {
      const p = path.at((b.s0 + b.s1) / 2);
      for (let n = -1; n <= 1; n++) {
        const s = (b.s0 + b.s1) / 2 + n * 7;
        if (s < 5 || s > path.total - 5) continue;
        const q = path.at(s);
        const x = q.x + q.sx * SIGN_OFF * b.side,
          z = q.z + q.sz * SIGN_OFF * b.side;
        mats.push(place(x, groundAt(x, z), z, yawFacing(q.tx, q.tz)));
      }
    }
    for (const im of buildInstanced(loaded.chevron.scene, mats)) scene.add(im);
    counts.chevron = mats.length;
  }
  if (loaded.warning) {
    const mats = [];
    for (const b of bends) {
      const s = b.s0 - 45;
      if (s < 8) continue;
      const q = path.at(s);
      const x = q.x + q.sx * SIGN_OFF * b.side,
        z = q.z + q.sz * SIGN_OFF * b.side;
      mats.push(place(x, groundAt(x, z), z, yawFacing(q.tx, q.tz)));
    }
    for (const im of buildInstanced(loaded.warning.scene, mats)) scene.add(im);
    counts.warning = mats.length;
  }
  if (loaded.roundel) {
    const mats = [];
    let s = 60;
    while (s < path.total - 40) {
      const k = path.curvature(s, 30);
      if (Math.abs(k) < 0.003) {
        const p = path.at(s);
        const x = p.x - p.sx * SIGN_OFF,
          z = p.z - p.sz * SIGN_OFF;
        mats.push(place(x, groundAt(x, z), z, yawFacing(p.tx, p.tz)));
        s += 240;
      } else s += 15;
    }
    for (const im of buildInstanced(loaded.roundel.scene, mats)) scene.add(im);
    counts.roundel = mats.length;
  }

  // ---- ٥) جلاميد على البنوك في الممر ----
  if (loaded.boulder) {
    const mats = [];
    let s = 20;
    let n = 0;
    while (s < path.total - 20) {
      const p = path.at(s);
      if (regionAt(p.i) > 0.3) {
        for (let k = 0; k < 3; k++) {
          const side = n % 2 ? 1 : -1;
          const off = 9 + Math.random() * 34;
          const x = p.x + p.sx * off * side + (Math.random() - 0.5) * 6;
          const z = p.z + p.sz * off * side + (Math.random() - 0.5) * 6;
          const sc = 0.7 + Math.random() * 1.5;
          mats.push(
            place(x, groundAt(x, z) - sc * 0.25, z, Math.random() * 6.28, sc, sc, sc),
          );
          n++;
        }
      }
      s += 11;
    }
    for (const im of buildInstanced(loaded.boulder.scene, mats)) scene.add(im);
    counts.boulder = mats.length;
  }

  scene.userData.jpFurniture = counts;
  return counts;
}
