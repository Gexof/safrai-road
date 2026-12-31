import * as THREE from "three";
import { branchDefs, river, mountains, segDist, desertAt, desertHeight, desertRange } from "./network.js";
import { duffeyHeight } from "./duffeyMap.js";
import { villageHeight } from "./villageMap.js";
const points = [
  [-55, 850],
  [-80, 770],
  [-68, 690],
  [-82, 600],
  [-62, 520],
  [-80, 430],
  [-70, 350],
  [-75, 200],
  [-60, 50],
  [-50, -100],
  [0, -230],
  [110, -320],
  [260, -320],
  [340, -220],
  [320, -100],
  [210, -90],
  [140, -160],
  [170, -230],
  [220, -200],
];
export const COAST_Z = 490; // جنوب الخط ده منطقة الساحل
export const SCALE = 1.4; // تكبير الخريطة: أوسع، والجبل أقل حدّة
const SIZE = 2600, SEG = 650, CELLM = SIZE / SEG;
let grid4 = null;
const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);
function base(wx, wz) {
  const x = wx / SCALE, z = wz / SCALE;
  const land = THREE.MathUtils.clamp((x + 110) * 0.08, -8, 4);
  const hills =
    Math.sin(x * 0.03) * Math.cos(z * 0.025) * 3 * smooth(-60, 40, x);
  const mountain =
    70 * Math.exp(-((x - 220) ** 2 + (z + 200) ** 2) / (2 * 120 ** 2));
  // تلال بعيدة جوه البر، وحفرة البحيرة
  const far = smooth(330, 700, wx) * (14 + 12 * Math.sin(wx * 0.011) * Math.cos(wz * 0.009));
  const lake = -11 * Math.exp(-((wx - 150) ** 2 + (wz - 250) ** 2) / (2 * 34 ** 2));
  let h = land + hills + mountain + far + lake + mountains(wx, wz);
  const desert = desertAt(wx, wz);
  if (desert > 0) h = THREE.MathUtils.lerp(h, desertHeight(wx, wz), desert);
  h = Math.max(h, desertRange(wx, wz));
  h = duffeyHeight(wx, wz, h);
  h = villageHeight(wx, wz, h);
  // مجرى النهر: تحت مستوى البحر فالمية تملاه
  const d = segDist(wx, wz, river);
  return d < 34 ? THREE.MathUtils.lerp(Math.min(h, -2.6), h, smooth(9, 34, d)) : h;
}
export const road = new THREE.CatmullRomCurve3(
  points.map(([px, pz]) => {
    const x = px * SCALE, z = pz * SCALE;
    return new THREE.Vector3(x, Math.max(2, base(x, z)), z);
  }),
).getSpacedPoints(1150);

// الفروع: أطراف من غير ارتفاع بتاخد ارتفاع الطريق اللي بتتوصل بيه
const nearestY = (x, z, lines) => {
  let best = Infinity, y = 2;
  for (const line of lines)
    for (const p of line) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) { best = d; y = p.y; }
    }
  return { y, d: Math.sqrt(best) };
};
export const branches = [];
for (const def of branchDefs) {
  const lines = [road, ...branches.map((b) => b.path)];
  const ctrl = def.pts.map(([x, z, y]) => {
    if (y !== undefined) return new THREE.Vector3(x, y, z);
    // الطرف يلزق في أقرب نقطة من الطريق
    let best = null;
    for (const line of lines)
      for (const p of line) if (!best || Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z)) best = p;
    return best.clone();
  });
  const curve = new THREE.CatmullRomCurve3(ctrl, false, "centripetal");
  const path = curve.getSpacedPoints(Math.ceil(curve.getLength() / 3));
  for (const p of path) {
    let best = 1e9, y = p.y, half = 5;
    [{ path: road, half: 5 }, ...branches].forEach((other) => {
      for (let i = 1; i < other.path.length; i++) {
        const a = other.path[i - 1], b = other.path[i], dx = b.x - a.x, dz = b.z - a.z;
        const t = THREE.MathUtils.clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z);
        if (d < best) { best = d; y = a.y + (b.y - a.y) * t; half = other.half ?? 5; }
      }
    });
    const near = half + def.half + 1, far = near + 22;
    if (best < far) p.y = THREE.MathUtils.lerp(y, p.y, THREE.MathUtils.smoothstep(best, near, far));
  }
  branches.push({ ...def, path });
}
const paths = [road, ...branches.map((b) => b.path)];
export const allRoadPoints = paths.flat();

const CELL = 24,
  grid = new Map(),
  key = (cx, cz) => (cx + 512) * 4096 + (cz + 512);
const segments = paths.flatMap((line) => line.slice(1).map((b, i) => [line[i], b]));
segments.forEach(([a, b], i) => {
  for (let cx = Math.floor(Math.min(a.x, b.x) / CELL); cx <= Math.floor(Math.max(a.x, b.x) / CELL); cx++)
    for (let cz = Math.floor(Math.min(a.z, b.z) / CELL); cz <= Math.floor(Math.max(a.z, b.z) / CELL); cz++) {
      const k = key(cx, cz), l = grid.get(k);
      l ? l.push(i) : grid.set(k, [i]);
    }
});

// خريطة مسافات جاهزة عن الطريق (شبكة ٢٠ متر) بدل البحث الحلقي لكل نداء
let DF = null;
const DF_STEP = 20, DF_MIN = -1320, DF_N = 133;
function distField() {
  if (DF) return DF;
  DF = new Float32Array(DF_N * DF_N);
  for (let j = 0; j < DF_N; j++)
    for (let i = 0; i < DF_N; i++) {
      const x = DF_MIN + i * DF_STEP, z = DF_MIN + j * DF_STEP;
      let best = Infinity;
      for (let n = 0; n < allRoadPoints.length; n += 2) {
        const p = allRoadPoints[n];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < best) best = d;
      }
      DF[j * DF_N + i] = Math.sqrt(best);
    }
  return DF;
}
function coarseDist(x, z) {
  const f = distField();
  const gx = (x - DF_MIN) / DF_STEP, gz = (z - DF_MIN) / DF_STEP;
  const i0 = Math.min(DF_N - 2, Math.max(0, Math.floor(gx)));
  const j0 = Math.min(DF_N - 2, Math.max(0, Math.floor(gz)));
  const fx = Math.min(1, Math.max(0, gx - i0)), fz = Math.min(1, Math.max(0, gz - j0));
  const a = f[j0 * DF_N + i0], b = f[j0 * DF_N + i0 + 1];
  const c = f[(j0 + 1) * DF_N + i0], d = f[(j0 + 1) * DF_N + i0 + 1];
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}
export function height(x, z) {
  const cx = Math.floor(x / CELL),
    cz = Math.floor(z / CELL);
  let best = Infinity,
    y = 0,
    any = false;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const list = grid.get(key(cx + i, cz + j));
      if (!list) continue;
      any = true;
      for (const n of list) {
        const [a, b] = segments[n],
          dx = b.x - a.x,
          dz = b.z - a.z;
        const t = THREE.MathUtils.clamp(
          ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1),
          0,
          1,
        );
        const d = (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2;
        if (d < best) {
          best = d;
          y = a.y + (b.y - a.y) * t;
        }
      }
    }
  const dist = any ? Math.sqrt(best) : coarseDist(x, z);
  const b0 = base(x, z);
  // في الجبال الانتقال أوسع عشان يبقى وادي مش حيطة
  let h = any ? THREE.MathUtils.lerp(y, b0, smooth(9, 24 + Math.min(20, Math.abs(b0 - y)), dist)) : b0;
  // فوق النهر الأرض ما بتترفعش للطريق: كده بيبقى كوبري
  const wet = segDist(x, z, river);
  if (wet < 20) h = THREE.MathUtils.lerp(b0, h, smooth(12, 20, wet));
  // الساحل: الأرض البحرية الواطية تنزل تحت سطح البحر براحة بعد ١٨٠ متر،
  // فالماي يلاقي أرض حقيقية وخط شط، وأي حاجة جوه ١٨٠ متر ما تتغيرش
  const coast = smooth(180, 340, dist) * (1 - smooth(2, 26, b0)) * (1 - smooth(-120, 20, x));
  if (coast > 0) h += (-7 - h) * coast;
  return h;
}

// ارتفاع الأرض المرسومة بالظبط (نفس المثلثات اللي الفيزياء ماشية عليها)
export function groundAt(x, z) {
  const gx = THREE.MathUtils.clamp((x + SIZE / 2) / CELLM, 0, SEG - 0.001),
    gz = THREE.MathUtils.clamp((z + SIZE / 2) / CELLM, 0, SEG - 0.001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, w = SEG + 1;
  const h00 = grid4[j * w + i], h10 = grid4[j * w + i + 1],
    h01 = grid4[(j + 1) * w + i], h11 = grid4[(j + 1) * w + i + 1];
  return fx + fz <= 1
    ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
    : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}

// اللي رجلك بتقف عليه: الأسفلت لو على الطريق، وإلا الأرض
export function surface(x, z) {
  let best = 36, y = null;
  for (const p of allRoadPoints) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; y = p.y + 0.2; }
  }
  const h = groundAt(x, z);
  return y === null ? h : Math.max(h, y);
}

export function buildWorld(scene) {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
  const pos = g.attributes.position,
    colors = [],
    c = new THREE.Color();
  // الأرض لازم تفضل تحت الأسفلت: فهرسة نقاط الطريق عشان نلاقي أقرب نقطة بسرعة
  const BIN = 25;
  const bins = new Map();
  allRoadPoints.forEach((p) => {
    const k = Math.floor(p.x / BIN) + "," + Math.floor(p.z / BIN);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(p);
  });
  const nearRoad = (x, z) => {
    let best = null;
    const cx = Math.floor(x / BIN),
      cz = Math.floor(z / BIN);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const list = bins.get(cx + a + "," + (cz + b));
        if (!list) continue;
        for (let n = 0; n < list.length; n++) {
          const p = list[n];
          const d = Math.hypot(p.x - x, p.z - z);
          if (!best || d < best.d) best = { d, y: p.y };
        }
      }
    return best;
  };
  for (let i = 0; i < pos.count; i++) {
    const h = height(pos.getX(i), pos.getZ(i));
    pos.setY(i, h);
    // أي رأس جوه ممر الطريق يترمي تحت الأسفلت، فالوش الأبيض ما يعديش فوقه
    const nr = nearRoad(pos.getX(i), pos.getZ(i));
    if (nr && nr.d < 10 && segDist(pos.getX(i), pos.getZ(i), river) > 20) pos.setY(i, h + 0.17); // الأرض تحت الأسفلت بشعرة، من غير سلّمة
    c.set(
      h < 1.5 ? 0xd9c08a : h < 35 ? 0x5f7f35 : h < 58 ? 0x7d705f : 0xe8e8e8,
    );
    c.offsetHSL(0, 0, (Math.random() - 0.5) * 0.04);
    colors.push(c.r, c.g, c.b);
  }
  // عند التقاطعات: الأرض تفضل تحت أوطى طريق فيهم
  for (const p of allRoadPoints) {
    const ci = Math.round((p.x + SIZE / 2) / CELLM), cj = Math.round((p.z + SIZE / 2) / CELLM);
    for (let j = cj - 2; j <= cj + 2; j++)
      for (let i = ci - 2; i <= ci + 2; i++) {
        if (i < 0 || j < 0 || i > SEG || j > SEG) continue;
        const k = j * (SEG + 1) + i;
        if (Math.hypot(pos.getX(k) - p.x, pos.getZ(k) - p.z) < 6.5) pos.setY(k, Math.min(pos.getY(k), p.y + 0.17));
      }
  }
  grid4 = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) grid4[i] = pos.getY(i);
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const ground = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  );
  ground.receiveShadow = true;

  const verts = [],
    index = [];
  road.forEach((p, i) => {
    const n = road[Math.min(i + 1, road.length - 1)],
      m = road[Math.max(i - 1, 0)];
    const side = new THREE.Vector3(n.z - m.z, 0, m.x - n.x)
      .normalize()
      .multiplyScalar(5);
    verts.push(
      p.x + side.x,
      p.y + 0.2,
      p.z + side.z,
      p.x - side.x,
      p.y + 0.2,
      p.z - side.z,
    );
    if (i) {
      const a = i * 2;
      index.push(a - 2, a - 1, a, a - 1, a + 1, a);
    }
  });
  const rg = new THREE.BufferGeometry();
  rg.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  rg.setIndex(index);
  rg.computeVertexNormals();
  const asphalt = new THREE.Mesh(
    rg,
    new THREE.MeshStandardMaterial({ color: 0x333333, side: THREE.DoubleSide }),
  );

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x156a8a,
      roughness: 0.62,
      metalness: 0.05,
      transparent: true,
      opacity: 0.92,
    }),
  );

  const paint = new THREE.MeshStandardMaterial({
    color: 0xe8e6da,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const across = (i) => {
    const n = road[Math.min(i + 1, road.length - 1)],
      m = road[Math.max(i - 1, 0)];
    return new THREE.Vector3(n.z - m.z, 0, m.x - n.x).normalize();
  };
  function stripe(offset, half, dash) {
    const v = [],
      ix = [];
    for (let i = 0; i < road.length - 1; i++) {
      if (dash && i % 4 > 1) continue;
      const base = v.length / 3;
      [
        [road[i], across(i)],
        [road[i + 1], across(i + 1)],
      ].forEach(([p, s]) => {
        v.push(
          p.x + s.x * (offset + half),
          p.y + 0.23,
          p.z + s.z * (offset + half),
          p.x + s.x * (offset - half),
          p.y + 0.23,
          p.z + s.z * (offset - half),
        );
      });
      ix.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    return new THREE.Mesh(g, paint);
  }
  scene.add(
    stripe(0, 0.1, true),
    stripe(4.4, 0.09, false),
    stripe(-4.4, 0.09, false),
  );
  // أسفلت الفروع (بيدخل في الفيزياء زي الرئيسي)
  const extra = branches.map((br) => {
    const v = [], uv = [], ix = [];
    let run = 0;
    br.path.forEach((p, i) => {
      const n = br.path[Math.min(i + 1, br.path.length - 1)], m = br.path[Math.max(i - 1, 0)];
      const side = new THREE.Vector3(n.z - m.z, 0, m.x - n.x).normalize().multiplyScalar(br.half);
      if (i) run += p.distanceTo(br.path[i - 1]);
      v.push(p.x + side.x, p.y + 0.21, p.z + side.z, p.x - side.x, p.y + 0.21, p.z - side.z);
      uv.push(0, run / 8, 1, run / 8);
      if (i) { const a = i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x444444, side: THREE.DoubleSide }));
  });
  scene.add(...extra, ground, asphalt, sea);
  return [ground, asphalt, ...extra];
}
