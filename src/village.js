// قرية ألبية (Mittenwald / Reit im Winkl): شاليهات ببلكونات ورد، كنيسة بقبة بصلية، بقر، وجبال
// كل المباني مدموجة في ٤ ميشات بس (دهان، خشب، قرميد، إزاز)
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { branches, groundAt } from "./world.js";
import { pineCard, mountainWall, leafBush } from "./duffey.js";
import { villageBranch, CHURCH } from "./villageMap.js";

let seed = 4242;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rand = (a, b) => a + rnd() * (b - a);
const pick = (list) => list[(rnd() * list.length) | 0];

// ---------- التجميع: كل قطعة بتتلون وتتحط مكانها وتندمج مع اللي من نفس خامتها ----------
const buckets = { paint: [], wood: [], roof: [], glass: [] };
const frame = new THREE.Matrix4();
function put(bucket, geo, color, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, c = new THREE.Color(color);
  // الخامة بمقاسها الحقيقي قبل ما القطعة تلف
  g.applyMatrix4(m);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, u / 2, v / 2);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: p.count }, () => [c.r, c.g, c.b]).flat(), 3));
  buckets[bucket].push(g.applyMatrix4(frame));
}
const box = (b, w, h, d, color, x, y, z, rx, ry, rz) => put(b, new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
const cyl = (b, a, c, h, color, x, y, z, n = 8, rx, ry, rz) => put(b, new THREE.CylinderGeometry(a, c, h, n), color, x, y, z, rx, ry, rz);
const ball = (b, r, color, x, y, z, sx = 1, sy = 1, sz = 1) => put(b, new THREE.IcosahedronGeometry(r, 0).scale(sx, sy, sz), color, x, y, z);
function gable(b, w, h, d, color, x, y, z) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  put(b, new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), color, x, y, z);
}
function place(x, y, z, ry) {
  frame.makeRotationY(ry).setPosition(x, y, z);
}

// شباك بإطار وضلف ملونة. face = +1 قدام، -1 ورا
function windowAt(x, y, z, shutter, side) {
  const along = side !== undefined; // على الحيطة الجانبية
  const at = (dx, dy, dz, w, h, d, bucket, color) =>
    along ? box(bucket, d, h, w, color, x + side * dz, y + dy, z + dx) : box(bucket, w, h, d, color, x + dx, y + dy, z + dz);
  at(0, 0, 0.04, 1.15, 1.35, 0.1, "wood", 0x6a3f24);
  at(0, 0, 0.09, 0.9, 1.1, 0.06, "glass", 0x6f8ea6);
  at(0, 0, 0.13, 0.07, 1.1, 0.04, "paint", 0xf2efe6);
  at(0, 0.1, 0.13, 0.9, 0.07, 0.04, "paint", 0xf2efe6);
  for (const s of [-1, 1]) at(s * 0.82, 0, 0.07, 0.45, 1.3, 0.08, "paint", shutter);
}
const BLOOMS = [0xd8262c, 0xe0407a, 0xf2f0ea, 0x8a3fb0, 0xd8262c];
function flowers(x, y, z, len) {
  box("wood", len, 0.28, 0.34, 0x5a3820, x, y, z);
  for (let i = -len / 2 + 0.2; i < len / 2; i += 0.34) {
    ball("paint", 0.2, 0x3f7a2c, x + i, y + 0.2, z, 1.2, 0.8, 1);
    ball("paint", 0.14, pick(BLOOMS), x + i + rand(-0.08, 0.08), y + 0.33, z + rand(0, 0.18));
  }
}
function balcony(y, w, zFront, deep = 1.25) {
  box("wood", w, 0.16, deep, 0x6b4126, 0, y, zFront + deep / 2);
  for (let x = -w / 2 + 0.15; x <= w / 2 - 0.1; x += 0.32) box("wood", 0.17, 0.85, 0.07, 0x86512c, x, y + 0.5, zFront + deep - 0.05);
  box("wood", w, 0.14, 0.18, 0x5a361f, 0, y + 1, zFront + deep - 0.05);
  for (let x = -w / 2 + 0.3; x <= w / 2; x += w / 3 - 0.2) box("wood", 0.18, 0.22, deep, 0x4a2e1b, x, y - 0.18, zFront + deep / 2);
  flowers(0, y + 1.05, zFront + deep + 0.05, w - 0.5);
}

// شاليه: الواجهة (الجمالون) ناحية +z
function chalet({ w, d, floors, wall, upper, roof, shutter }) {
  const H = 3, top = floors * H;
  box("paint", w + 0.5, 3, d + 0.5, 0x8c877e, 0, -1.2, 0); // أساس حجر
  box("paint", w, H * (floors - upper), d, wall, 0, 0.3 + (H * (floors - upper)) / 2, 0);
  if (upper) box("wood", w + 0.1, H * upper, d + 0.1, 0x7a4a2a, 0, 0.3 + H * (floors - upper) + (H * upper) / 2, 0);
  const rise = w * 0.3, eave = 0.3 + top;
  gable("wood", w, rise, d, 0x6e4327, 0, eave, 0);
  const over = 1.15, len = Math.hypot(w / 2 + over, ((w / 2 + over) * rise) / (w / 2)), pitch = Math.atan2(rise, w / 2);
  for (const s of [-1, 1]) {
    const cx = (s * (w / 2 + over)) / 2, cy = eave + rise - ((w / 2 + over) * rise) / w + 0.16;
    box("roof", len, 0.2, d + 2.4, roof, cx, cy, 0.3, 0, 0, -s * pitch);
    box("wood", len, 0.3, 0.16, 0x4a2c1a, cx, cy - 0.16, d / 2 + 1.45, 0, 0, -s * pitch);
  }
  box("wood", 0.22, 0.22, d + 2.6, 0x4a2c1a, 0, eave + rise + 0.25, 0.3);
  box("paint", 0.7, 1.5, 0.7, 0xc9c2b4, w * 0.22, eave + rise * 0.75, -d * 0.2);
  box("paint", 0.9, 0.16, 0.9, 0x5a534a, w * 0.22, eave + rise * 0.75 + 0.82, -d * 0.2);
  // الباب
  box("wood", 1.5, 2.4, 0.14, 0x8a5a30, 0, 1.5, d / 2 + 0.05);
  box("paint", 1.9, 0.18, 0.5, 0x9a958c, 0, 0.25, d / 2 + 0.3);
  const cols = Math.max(2, Math.floor(w / 3.2));
  for (let f = 0; f < floors; f++) {
    const y = 0.3 + f * H + 1.55;
    for (let i = 0; i < cols; i++) {
      const x = -w / 2 + (w / cols) * (i + 0.5);
      if (f || Math.abs(x) > 1.6) windowAt(x, y, d / 2 + (f >= floors - upper ? 0.05 : 0), shutter);
      windowAt(x, y, -d / 2 - 0.13, shutter);
    }
    for (const s of [-1, 1])
      for (let i = 0; i < Math.floor(d / 3.4); i++) windowAt(s * (w / 2 + (f >= floors - upper ? 0.05 : 0)), y, -d / 2 + 2 + i * 3.4, shutter, s);
    if (f) balcony(0.3 + f * H + 0.05, w + 0.3, d / 2);
  }
  windowAt(0, eave + rise * 0.34, d / 2, shutter);
}

// لافتة مكتوبة
function sign(text, w, h, at, bg = "#efe6cf", fg = "#3b2314") {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const g = c.getContext("2d");
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `bold ${c.height * 0.62}px Georgia, serif`;
  g.fillText(text, 256, c.height / 2, 490);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide }));
  m.position.copy(at.position);
  m.rotation.y = at.ry;
  return m;
}

function church() {
  const white = 0xf3efe4, trim = 0xc9bfa6, copper = 0x5f8272;
  box("paint", 7, 3, 7, 0x8c877e, 0, -1.2, 0);
  box("paint", 6, 22, 6, white, 0, 11, 0);
  for (const y of [8, 17, 22]) box("paint", 6.7, 0.45, 6.7, trim, 0, y, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, x = Math.sin(a) * 3.06, z = Math.cos(a) * 3.06;
    box("wood", 1.4, 3, 0.12, 0x8a5630, x, 13, z, 0, a);
    cyl("wood", 0.7, 0.7, 0.12, 0x8a5630, x, 14.5, z, 14, Math.PI / 2, a); // قوس الشباك
    cyl("paint", 1.15, 1.15, 0.14, 0x2a2a2c, x, 19.6, z, 20, Math.PI / 2, a); // الساعة
    cyl("paint", 0.95, 0.95, 0.18, 0xf7f3e6, x, 19.6, z, 20, Math.PI / 2, a);
    const fx = Math.sin(a) * 3.19, fz = Math.cos(a) * 3.19;
    box("paint", 0.1, 0.75, 0.06, 0x222222, fx, 19.95, fz, 0, a);
    box("paint", 0.55, 0.1, 0.06, 0x222222, fx + Math.cos(a) * 0.22, 19.6, fz - Math.sin(a) * 0.22, 0, a);
  }
  // القبة البصلية
  const onion = [[3.3, 0], [2.4, 0.5], [2.9, 1.3], [3.6, 2.6], [3.5, 3.6], [2.6, 4.7], [1.3, 5.4], [1.1, 6], [1.15, 7.6], [1.7, 7.9], [1.9, 8.8], [1.3, 9.7], [0.45, 10.4], [0.16, 12], [0, 12.2]];
  put("paint", new THREE.LatheGeometry(onion.map(([r, y]) => new THREE.Vector2(r, y)), 16), copper, 0, 22.2, 0);
  for (let i = 0; i < 4; i++) box("paint", 0.45, 1.1, 0.12, 0x20302a, Math.sin(i * 1.571) * 1.15, 29.1, Math.cos(i * 1.571) * 1.15, 0, i * 1.571);
  ball("paint", 0.4, 0xd9b03a, 0, 34.7, 0);
  box("paint", 0.14, 1.6, 0.14, 0xd9b03a, 0, 35.6, 0);
  box("paint", 0.8, 0.14, 0.14, 0xd9b03a, 0, 35.8, 0);
  // صحن الكنيسة ورا البرج
  box("paint", 11, 9, 18, white, 0, 4.5, -11.5);
  gable("paint", 11, 5.5, 18, white, 0, 9, -11.5);
  const pitch = Math.atan2(5.5, 5.5), len = Math.hypot(6.2, 6.2);
  for (const s of [-1, 1]) box("roof", len, 0.22, 18.8, 0x6d625c, s * 3.1, 11.65, -11.5, 0, 0, -s * pitch);
  for (const s of [-1, 1])
    for (let z = -17; z <= -6; z += 3.6) {
      box("glass", 0.12, 3.2, 1.1, 0x55708a, s * 5.52, 4.8, z);
      cyl("paint", 0.7, 0.7, 0.1, trim, s * 5.51, 6.4, z, 14, 0, 0, Math.PI / 2);
    }
  box("wood", 2.2, 3.4, 0.2, 0x6a3f24, 0, 1.7, 3.05);
}

function cow() {
  const brown = 0x9a5426, white = 0xf1ebe0;
  const cap = (r, len, color, x, y, z, rx = 0) => put("paint", new THREE.CapsuleGeometry(r, len, 3, 10), color, x, y, z, rx);
  cap(0.52, 1.05, brown, 0, 1.15, 0, Math.PI / 2);
  cap(0.53, 0.1, white, 0, 1.13, rand(-0.35, 0.35), Math.PI / 2);
  cap(0.24, 0.45, brown, 0, 1.45, 0.95, 0.85); // الرقبة
  cap(0.22, 0.25, white, 0, 1.6, 1.35, 2.1); // الراس
  ball("paint", 0.17, 0xd8a89a, 0, 1.45, 1.6, 1.1, 0.8, 0.9);
  for (const s of [-1, 1]) {
    cyl("paint", 0.01, 0.05, 0.28, 0xd9d0b8, s * 0.22, 1.9, 1.2, 6, 0, 0, -s * 0.7);
    ball("paint", 0.12, brown, s * 0.3, 1.72, 1.15, 1.4, 0.6, 0.8);
    ball("paint", 0.04, 0x1b120c, s * 0.19, 1.68, 1.47);
    for (const z of [-0.6, 0.6]) {
      cyl("paint", 0.14, 0.09, 0.85, brown, s * 0.27, 0.48, z, 8);
      cyl("paint", 0.1, 0.11, 0.2, white, s * 0.27, 0.12, z, 8);
    }
  }
  cyl("paint", 0.03, 0.05, 0.9, brown, 0, 0.95, -1.05, 6, 0.18);
  cyl("paint", 0.11, 0.17, 0.22, 0xc99a2e, 0, 1.0, 1.05, 8); // الجرس
}

function car(color, tall) {
  box("paint", 1.85, 0.62, 4.1, color, 0, 0.72, 0);
  const h = tall ? 1.05 : 0.66, len = tall ? 3 : 2.2;
  box("glass", 1.72, h - 0.12, len, 0x33444f, 0, 1.03 + h / 2 - 0.06, tall ? -0.45 : -0.3);
  box("paint", 1.74, 0.12, len - 0.2, color, 0, 1.03 + h, tall ? -0.45 : -0.3);
  for (const s of [-1, 1]) {
    for (const z of [-1.3, 1.35]) {
      cyl("paint", 0.36, 0.36, 0.26, 0x17181a, s * 0.86, 0.36, z, 14, 0, 0, Math.PI / 2);
      cyl("paint", 0.2, 0.2, 0.28, 0xb9bdc2, s * 0.86, 0.36, z, 10, 0, 0, Math.PI / 2);
    }
    box("paint", 0.35, 0.16, 0.06, 0xf4f1dc, s * 0.6, 0.82, 2.07);
    box("paint", 0.3, 0.16, 0.06, 0xb01e1e, s * 0.65, 0.84, -2.07);
  }
}

export function createVillage(scene) {
  for (const k in buckets) buckets[k].length = 0;
  const solids = [];
  const path = branches.find((b) => b.pts === villageBranch.pts).path;
  const all = branches.flatMap((b) => b.path);
  const rows = path.map((p, i) => {
    const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, path.length - 1)];
    return { p, s: new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize(), t: new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize() };
  });
  const street = rows.filter(({ p }) => p.x > 668 && p.x < 915 && p.z > -790);
  const taken = [{ x: CHURCH.x, z: CHURCH.z, r: 19 }, { x: CHURCH.x + 18, z: CHURCH.z, r: 17 }];
  const free = (x, z, r, road = r + 5) => all.every((p) => Math.hypot(p.x - x, p.z - z) > road) && taken.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r);
  const block = (x, y, z, r) => solids.push({ x, y, z, r });
  const signs = [];

  // ---------- البيوت على الشارع (الواجهة ناحية الطريق) ----------
  const styles = [
    { wall: 0xf4f0e6, upper: 1, roof: 0x6a4434, shutter: 0x2f6b46 },
    { wall: 0xf4f0e6, upper: 0, roof: 0xb4523a, shutter: 0xc4492e },
    { wall: 0xefe1bd, upper: 1, roof: 0x6b5348, shutter: 0x2f6b46 },
    { wall: 0xf4f0e6, upper: 2, roof: 0xb4523a, shutter: 0x6b4025 },
  ];
  let n = 0, hotel = false;
  for (const side of [1, -1]) {
    let next = side > 0 ? 0 : 3;
    for (let i = next; i < street.length; i++) {
      if (i < next) continue;
      const { p, s } = street[i];
      const big = side > 0 && !hotel && p.x > 735;
      const w = big ? 13 : rand(8, 10.5), d = big ? 12 : rand(8, 10), floors = big ? 3 : rnd() < 0.3 ? 3 : 2;
      const off = 4.5 + 4.6 + d / 2, x = p.x + s.x * side * off, z = p.z + s.z * side * off, r = Math.max(w, d) * 0.55;
      if (!free(x, z, r, r + 4)) continue;
      taken.push({ x, z, r });
      hotel ||= big;
      const ry = Math.atan2(-s.x * side, -s.z * side), y = Math.max(groundAt(x, z), p.y - 0.1);
      place(x, y, z, ry);
      const style = big ? styles[0] : styles[n++ % styles.length];
      chalet({ w, d, floors, ...style, upper: Math.min(style.upper, floors - 1) });
      for (const k of [-0.25, 0.25]) block(x + Math.sin(ry) * d * k, y, z + Math.cos(ry) * d * k, w * 0.48);
      if (big || n === 4) {
        const at = new THREE.Vector3(0, big ? 3.05 : 3.0, d / 2 + 1.42).applyMatrix4(frame);
        signs.push(sign(big ? "Gasthof Alpenrose" : "Bäckerei Huber", big ? 6 : 4, 0.7, { position: at, ry }));
      }
      // حوض ورد قدام البيت
      for (let k = 0; k < 14; k++) {
        const fx = (k % 2 ? 1 : -1) * rand(1.4, w / 2);
        ball("paint", 0.3, 0x3f7a2c, fx, 0.2, d / 2 + 0.9, 1.2, 0.8, 1);
        ball("paint", 0.15, pick(BLOOMS), fx + rand(-0.2, 0.2), 0.45, d / 2 + 0.9 + rand(-0.2, 0.2));
      }
      next = i + Math.ceil((w + 4) / 3);
    }
  }
  // صف تاني من البيوت ورا، متبعتر على المروج والسفوح
  for (let t = 0, count = 0; t < 900 && count < 24; t++) {
    const x = rand(670, 1035), z = rand(-1000, -600);
    if (!free(x, z, 7, 17)) continue;
    taken.push({ x, z, r: 8 });
    const y = groundAt(x, z), ry = Math.atan2(800 - x, -745 - z) + rand(-0.3, 0.3);
    place(x, y, z, ry);
    chalet({ w: rand(7, 9), d: rand(7, 9), floors: 2, ...pick(styles), upper: 1 });
    block(x, y, z, 4.5);
    count++;
  }

  // ---------- الكنيسة في آخر الشارع ----------
  const cy = groundAt(CHURCH.x, CHURCH.z);
  place(CHURCH.x, cy, CHURCH.z, -Math.PI / 2 - 0.25);
  frame.scale(new THREE.Vector3(1.35, 1.35, 1.35));
  church();
  for (const k of [0, -11, -19]) block(CHURCH.x - k * 0.97, cy, CHURCH.z - k * 0.25, k ? 7.6 : 4.8);

  // ---------- الرصيف والسور وأعمدة النور ----------
  const extra = [];
  const paving = new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const side of [-1, 1]) {
    const v = [], ix = [];
    street.forEach(({ p, s }, i) => {
      for (const off of [4.9, 7.2]) v.push(p.x + s.x * side * off, p.y + 0.24, p.z + s.z * side * off);
      if (i) { const a = i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    const walk = new THREE.Mesh(g, paving);
    walk.receiveShadow = true;
    extra.push(walk);
  }
  street.forEach(({ p, s, t }, i) => {
    const yaw = Math.atan2(t.x, t.z);
    for (const side of [-1, 1]) {
      // سور خشب بفتحات قدام البيوت
      if (i % 7 < 4) {
        place(p.x + s.x * side * 7.6, p.y, p.z + s.z * side * 7.6, yaw);
        for (let k = -1.4; k < 1.6; k += 0.42) box("wood", 0.09, 1, 0.16, 0x8a5c36, 0, 0.5, k);
        for (const h of [0.35, 0.8]) box("wood", 0.07, 0.1, 3, 0x6b4428, 0, h, 0);
      }
      if (i % 9 === (side > 0 ? 2 : 6)) {
        const x = p.x + s.x * side * 5.6, z = p.z + s.z * side * 5.6;
        place(x, p.y, z, yaw);
        cyl("paint", 0.09, 0.14, 4.4, 0x2b3032, 0, 2.2, 0);
        box("glass", 0.45, 0.55, 0.45, 0xfff0c0, 0, 4.6, 0);
        cyl("paint", 0.05, 0.42, 0.3, 0x2b3032, 0, 5, 0, 4, 0, Math.PI / 4);
        block(x, p.y, z, 0.25);
      }
    }
  });

  // عربيات راكنة وبقر على جنب الشارع
  const along = (frac) => street[Math.floor(frac * (street.length - 1))];
  for (const [frac, side, color, tall] of [[0.18, 1, 0xc22a23, true], [0.42, -1, 0xeeeeea, false], [0.55, 1, 0x2766b8, false], [0.78, -1, 0x45484d, false]]) {
    const { p, s, t } = along(frac), x = p.x + s.x * side * 6, z = p.z + s.z * side * 6, ry = Math.atan2(t.x, t.z);
    place(x, p.y + 0.24, z, ry);
    car(color, tall);
    for (const k of [-1.2, 1.2]) block(x + t.x * k, p.y, z + t.z * k, 1);
  }
  for (let i = 0; i < 6; i++) {
    const { p, s, t } = along(0.62 + i * 0.028), off = -2.3 + rand(-0.9, 0.9), x = p.x + s.x * off, z = p.z + s.z * off;
    place(x, p.y + 0.22, z, Math.atan2(-t.x, -t.z) + rand(-0.25, 0.25));
    cow();
    block(x, p.y, z, 0.8);
  }
  // وكام بقرة ترعى في المروج
  for (let t = 0, count = 0; t < 400 && count < 12; t++) {
    const x = rand(640, 900), z = rand(-850, -775);
    if (!free(x, z, 2, 9)) continue;
    place(x, groundAt(x, z), z, rand(0, 6.28));
    cow();
    block(x, groundAt(x, z), z, 0.8);
    taken.push({ x, z, r: 2 });
    count++;
  }

  // ---------- دمج المباني ----------
  const tile = (base, line, row, col) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = base;
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * 128, Math.random() * 128, 3, 3);
    }
    g.fillStyle = line;
    for (let y = 0; y < 128; y += row) g.fillRect(0, y, 128, 2);
    for (let x = 0; col && x < 128; x += col) g.fillRect(x, 0, 1.5, 128);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const std = (extra) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, ...extra });
  const glass = std({ roughness: 0.18, metalness: 0.2, emissive: 0xffb050, emissiveIntensity: 0 });
  const looks = {
    paint: std(),
    wood: std({ map: tile("#f2ece4", "rgba(60,30,10,.45)", 16, 0) }),
    roof: std({ map: tile("#efe9e4", "rgba(40,15,5,.55)", 16, 13), roughness: 0.75 }),
    glass,
  };
  for (const k in buckets) {
    const m = new THREE.Mesh(mergeGeometries(buckets[k]), looks[k]);
    m.castShadow = k !== "glass";
    m.receiveShadow = true;
    scene.add(m);
    buckets[k].forEach((g) => g.dispose());
    buckets[k].length = 0;
  }
  scene.add(...extra, ...signs);

  // ---------- الشجر ----------
  const instances = (geo, material, list, shadow = true) => {
    const im = new THREE.InstancedMesh(geo, material, list.length), o = new THREE.Object3D();
    list.forEach((e, i) => {
      o.position.set(e.x, e.y, e.z);
      o.rotation.set(0, e.r ?? 0, 0);
      o.scale.setScalar(e.s ?? 1);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      if (e.c) im.setColorAt(i, e.c);
    });
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.userData.keep = true;
    return im;
  };
  // شجر الشارع المقصوص مدوّر
  const leaves = [];
  for (let i = 0; i < 70; i++) {
    const a = rnd() * 6.28, b = Math.acos(rand(-1, 1)), r = rand(1.1, 1.8);
    leaves.push(new THREE.PlaneGeometry(1.3, 1.3).toNonIndexed().rotateX(rand(-1, 1)).rotateY(rand(0, 6.28))
      .translate(Math.sin(b) * Math.cos(a) * r, 4.2 + Math.cos(b) * r * 1.15, Math.sin(b) * Math.sin(a) * r));
  }
  const crown = mergeGeometries(leaves), cn = crown.attributes.normal;
  for (let i = 0; i < cn.count; i++) cn.setXYZ(i, 0, 1, 0);
  const trees = [];
  street.forEach(({ p, s }, i) => {
    for (const side of [-1, 1]) {
      if (i % 6 !== (side > 0 ? 4 : 1)) continue;
      const x = p.x + s.x * side * 6.6, z = p.z + s.z * side * 6.6;
      trees.push({ x, y: p.y, z, r: rand(0, 6.28), s: rand(0.8, 1.05), c: new THREE.Color(0x9fc468) });
    }
  });
  const trunks = instances(new THREE.CylinderGeometry(0.14, 0.22, 3.6, 7).translate(0, 1.8, 0), new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 1 }), trees);
  trunks.userData.solid = "trunk";
  scene.add(trunks, instances(crown, new THREE.MeshStandardMaterial({ map: leafBush(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }), trees));

  // غابة السفوح: صنوبر، وحواليه مروج مفتوحة
  const card = pineCard(), pines = [];
  const meadow = (x, z) => Math.sin(x * 0.037 + Math.sin(z * 0.029) * 2) * Math.cos(z * 0.041) > 0.45;
  for (let t = 0; t < 30000 && pines.length < 4500; t++) {
    const x = rand(590, 1085), z = rand(-1060, -505);
    const y = groundAt(x, z), slope = y > 15.8 || x > 985 || z < -910 || z > -635; // السفوح وأطراف الوادي
    if ((meadow(x, z) && !slope) || (!slope && rnd() > 0.04) || !free(x, z, 1.5, 12)) continue;
    pines.push({ x, y: y - 0.4, z, r: rand(0, 6.28), s: rand(0.7, 1.5), c: new THREE.Color().setScalar(rand(0.8, 1.3)) });
  }
  const woods = instances(card.geo, card.mat, pines);
  woods.userData.solid = "trunk";
  scene.add(woods);

  // ---------- الجبل الصخري ورا الكنيسة (نفس جبل Duffey ملفوف ناحية الشرق) ----------
  const [wall, far] = mountainWall();
  const turn = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(0, 0, -1010);
  // أوطى من جبل البحيرة (تلج أقل)، وغابة طالعة لنصه
  wall.geometry.scale(1, 0.7, 1);
  const wp = wall.geometry.attributes.position, wn = wall.geometry.attributes.normal, wc = wall.geometry.attributes.color;
  const green = new THREE.Color(0x3a5a2c), tint = new THREE.Color();
  for (let i = 0; i < wp.count; i++) {
    const y = wp.getY(i) + 14 * Math.sin(wp.getX(i) * 0.05) + 8 * Math.sin(wp.getX(i) * 0.13);
    const k = (1 - THREE.MathUtils.smoothstep(y, 55, 105)) * THREE.MathUtils.smoothstep(wn.getY(i), 0.12, 0.45);
    tint.fromBufferAttribute(wc, i).lerp(green, k);
    wc.setXYZ(i, tint.r, tint.g, tint.b);
  }
  wall.applyMatrix4(turn);
  wall.scale.y = 1.5; // الخامة محسوبة على الارتفاع الأصلي، فالتلج ما يزيدش
  wall.material.color.set(0xd4dbe4); // حجر جيري رمادي
  const m = new THREE.Matrix4();
  for (let i = 0; i < far.count; i++) {
    far.getMatrixAt(i, m);
    m.elements[13] *= 1.05; // 0.7 × 1.5
    far.setMatrixAt(i, m.premultiply(turn));
  }
  scene.add(wall, far);

  return {
    solids,
    update(camera, day = 1) {
      wall.visible = camera.position.x > 300 && camera.position.z < -250;
      glass.emissiveIntensity = day < 0.35 ? 0.9 : 0;
    },
  };
}
