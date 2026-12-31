// البقر والعربيات بأسطح ناعمة
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- البقرة: جسم واحد متصل (surface nets على distance field) ----------
// [بداية, نهاية, نصف قطر البداية, نصف قطر النهاية]
const BONES = [
  [V(0, 1.14, -0.55), V(0, 1.12, 0.5), 0.46, 0.45], // البطن
  [V(0, 1.24, -0.75), V(0, 1.2, -0.45), 0.36, 0.45], // الورك
  [V(0, 1.18, 0.45), V(0, 1.1, 0.65), 0.44, 0.34], // الصدر
  [V(0, 1.28, 0.72), V(0, 1.62, 1.18), 0.28, 0.17], // الرقبة
  [V(0, 1.68, 1.2), V(0, 1.42, 1.55), 0.2, 0.13], // الراس
  [V(0, 0.76, -0.35), V(0, 0.74, -0.2), 0.17, 0.15], // الضرع
  ...[-1, 1].flatMap((s) => [
    [V(s * 0.25, 1.0, 0.56), V(s * 0.25, 0.52, 0.6), 0.19, 0.085],
    [V(s * 0.25, 0.52, 0.6), V(s * 0.25, 0.07, 0.62), 0.085, 0.08],
    [V(s * 0.27, 1.05, -0.66), V(s * 0.27, 0.55, -0.82), 0.23, 0.095],
    [V(s * 0.27, 0.55, -0.82), V(s * 0.27, 0.07, -0.7), 0.095, 0.08],
  ]),
];
function field(x, y, z) {
  let d = 9;
  for (const [a, b, ra, rb] of BONES) {
    const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
    const t = clamp(((x - a.x) * bx + (y - a.y) * by + (z - a.z) * bz) / (bx * bx + by * by + bz * bz), 0, 1);
    const q = Math.hypot(x - a.x - bx * t, y - a.y - by * t, z - a.z - bz * t) - (ra + (rb - ra) * t);
    const h = clamp(0.5 + (0.5 * (q - d)) / 0.13, 0, 1);
    d = q + (d - q) * h - 0.13 * h * (1 - h);
  }
  return d;
}

function surfaceNet(min, max, cell) {
  const n = max.map((m, i) => Math.ceil((m - min[i]) / cell) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const val = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) val[at(i, j, k)] = field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const vert = new Int32Array(val.length).fill(-1), pos = [], idx = [];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        let sx = 0, sy = 0, sz = 0, c = 0;
        for (let e = 0; e < 8; e++) {
          const a = [i + (e & 1), j + ((e >> 1) & 1), k + ((e >> 2) & 1)];
          for (let axis = 0; axis < 3; axis++) {
            if (e & (1 << axis)) continue;
            const b = [...a];
            b[axis]++;
            const va = val[at(...a)], vb = val[at(...b)];
            if (va < 0 === vb < 0) continue;
            const t = va / (va - vb);
            sx += a[0] + (axis === 0 ? t : 0);
            sy += a[1] + (axis === 1 ? t : 0);
            sz += a[2] + (axis === 2 ? t : 0);
            c++;
          }
        }
        if (!c) continue;
        vert[at(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (sx / c) * cell, min[1] + (sy / c) * cell, min[2] + (sz / c) * cell);
      }
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++) {
        const p = [i, j, k];
        for (let axis = 0; axis < 3; axis++) {
          const q = [...p];
          q[axis]++;
          const va = val[at(...p)], vb = val[at(...q)];
          if (va < 0 === vb < 0) continue;
          const u = (axis + 1) % 3, w = (axis + 2) % 3;
          const get = (du, dw) => {
            const r = [...p];
            r[u] -= du;
            r[w] -= dw;
            return vert[at(...r)];
          };
          const quad = [get(1, 1), get(0, 1), get(0, 0), get(1, 0)];
          if (va >= 0) quad.reverse();
          idx.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
        }
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function colored(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, c = new THREE.Color(), data = [];
  for (let i = 0; i < p.count; i++) {
    c.set(typeof fn === "function" ? fn(p.getX(i), p.getY(i), p.getZ(i)) : fn);
    data.push(c.r, c.g, c.b);
  }
  g.deleteAttribute("uv");
  g.setAttribute("color", new THREE.Float32BufferAttribute(data, 3));
  return g;
}
const tube = (points, r, color) => colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), 14, r, 8), color);
const blob = (r, color, x, y, z, sx = 1, sy = 1, sz = 1, rz = 0) =>
  colored(new THREE.SphereGeometry(r, 12, 8).scale(sx, sy, sz).rotateZ(rz).translate(x, y, z), color);

// coat: لون الجسم، patch: البقع
export function cowGeometry(coat, patch, shift) {
  const body = surfaceNet([-0.75, -0.05, -1.3], [0.75, 2.05, 1.75], 0.085);
  const spot = (x, y, z) =>
    Math.sin(x * 4.1 + shift) * Math.sin(y * 3.7 + z * 1.9) + Math.sin(z * 4.3 + shift * 2 + x * 2) * 0.8;
  const parts = [
    colored(body, (x, y, z) => {
      if (y < 0.15) return 0x2a211c; // الحوافر
      if (z > 1.45 && y < 1.62) return 0xd9a89a; // البوز
      if (y < 0.86 && Math.abs(x) < 0.17 && z > -0.55 && z < 0) return 0xdca398; // الضرع
      if ((z > 1.12 && y > 1.3) || (y < 0.5)) return 0xf1ebe0; // وش وشرابات بيضا
      return spot(x, y, z) > 0.45 ? patch : coat;
    }),
    tube([[0, 1.45, -1.05], [0, 1.25, -1.2], [0, 0.85, -1.2], [0, 0.55, -1.17]], 0.035, coat),
    blob(0.08, 0x3a2a1c, 0, 0.47, -1.16, 0.8, 1.7, 0.8),
  ];
  for (const s of [-1, 1]) {
    parts.push(
      tube([[s * 0.11, 1.8, 1.2], [s * 0.24, 1.88, 1.2], [s * 0.27, 2.0, 1.24]], 0.028, 0xe5dcc4),
      blob(0.13, coat, s * 0.3, 1.68, 1.12, 1.25, 0.55, 0.45, s * -0.3),
      blob(0.035, 0x140e0a, s * 0.165, 1.66, 1.38),
      blob(0.025, 0x6a4038, s * 0.07, 1.47, 1.66),
    );
  }
  const collar = new THREE.TorusGeometry(0.31, 0.035, 8, 24).rotateX(Math.PI / 2 - 0.85).translate(0, 1.39, 0.87);
  parts.push(colored(collar, 0x5a2c18), colored(new THREE.CylinderGeometry(0.07, 0.12, 0.17, 16).translate(0, 1.03, 1.02), 0xc99a2e));
  return mergeGeometries(parts);
}

// ---------- العربية: جنب مقصوص بحواف مدوّرة + كاوتش دائري ----------
function profile(points, width, bevel) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (const p of points.slice(1)) {
    if (p.length === 4) s.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else s.lineTo(p[0], p[1]);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 14 });
  // الشكل مرسوم (z, y) وبنلفه عشان العرض يبقى على x
  return g.translate(0, 0, -(width - bevel * 2) / 2).rotateY(-Math.PI / 2);
}

// بترجع [خامة, geometry, لون] لكل جزء
export function carParts(color, tall) {
  const body = [[-1.98, 0.5], [-1.7, 0.42], [1.75, 0.42], [2.02, 0.55], [2.08, 0.82, 1.9, 0.92], [1.5, 1.04, 0.95, 1.08], [-1.75, 1.1], [-2.06, 1.08, -2.04, 0.8]];
  const cabin = tall
    ? [[-1.92, 1.08], [1.0, 1.08], [0.5, 1.84], [0.3, 1.96, 0, 1.96], [-1.75, 1.95], [-1.9, 1.9, -1.93, 1.7]]
    : [[-1.55, 1.08], [0.95, 1.08], [0.35, 1.55], [0.15, 1.68, -0.25, 1.68], [-0.8, 1.66], [-1.15, 1.58, -1.55, 1.08]];
  const roofTop = tall ? 2.03 : 1.74;
  const out = [
    ["gloss", profile(body, 1.82, 0.14), color],
    ["glass", profile(cabin, 1.62, 0.07), 0x2b3a46],
    ["gloss", new THREE.BoxGeometry(1.5, 0.05, tall ? 1.75 : 0.85).translate(0, roofTop + 0.04, tall ? -0.85 : -0.3), color],
  ];
  for (const s of [-1, 1]) {
    for (const z of tall ? [-1.85, -0.55, 0.35] : [-0.4, 0.3])
      out.push(["gloss", new THREE.BoxGeometry(0.05, tall ? 0.86 : 0.56, 0.09).translate(s * 0.815, tall ? 1.5 : 1.34, z), color]);
    out.push(["gloss", new THREE.SphereGeometry(0.1, 12, 8).scale(1.3, 0.8, 0.7).translate(s * 0.99, 1.18, 0.78), color]);
    out.push(["paint", new THREE.SphereGeometry(0.13, 14, 8).scale(1.4, 0.7, 0.35).translate(s * 0.6, 0.9, 2.19), 0xf4f1dc]);
    out.push(["gloss", new THREE.BoxGeometry(0.3, 0.2, 0.06).translate(s * 0.66, 0.92, -2.18), 0x9c1414]);
    for (const z of [-1.3, 1.35]) {
      const side = (g, x) => g.rotateY(Math.PI / 2).translate(s * x, 0.36, z);
      out.push(["paint", side(new THREE.CircleGeometry(0.47, 24, 0, Math.PI), 0.912), 0x0c0c0d]); // تجويف العجلة
      out.push(["paint", side(new THREE.TorusGeometry(0.27, 0.11, 12, 28), 0.9), 0x141416]);
      out.push(["gloss", side(new THREE.CylinderGeometry(0.19, 0.19, 0.16, 24).rotateX(Math.PI / 2), 0.9), 0xb9bdc2]);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        out.push(["paint", new THREE.CircleGeometry(0.035, 10).rotateY((s * Math.PI) / 2).translate(s * 0.983, 0.36 + Math.sin(a) * 0.11, z + Math.cos(a) * 0.11), 0x3a3c40]);
      }
    }
  }
  out.push(["paint", new THREE.BoxGeometry(1.1, 0.22, 0.05).translate(0, 0.68, 2.21), 0x1b1c1e]);
  for (const z of [-2.21, 2.25]) out.push(["paint", new THREE.BoxGeometry(0.5, 0.13, 0.02).translate(0, 0.52, z), 0xf2f2ee]);
  return out;
}
