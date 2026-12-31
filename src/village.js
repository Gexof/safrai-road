// قرية ألبية (Mittenwald / Reit im Winkl): شاليهات ببلكونات ورد، كنيسة بقبة بصلية، بقر، وجبال
// المباني مدموجة حسب الخامة والمربع، والتفاصيل الصغيرة بتختفي لما تبعد
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { branches, groundAt } from "./world.js";
import { pineCard, mountainWall, leafBush } from "./duffey.js";
import { villageBranch, CHURCH } from "./villageMap.js";
import { surface, flowerAtlas } from "./villageTextures.js";
import { cowGeometry, carParts } from "./villageModels.js";

let seed = 4242;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rand = (a, b) => a + rnd() * (b - a);
const pick = (list) => list[(rnd() * list.length) | 0];

// ---------- التجميع: كل قطعة بتتلون وتتحط مكانها وتندمج مع اللي من نفس خامتها ومربعها ----------
const CELL = 150;
const TILE = { plaster: 3, wood: 1.8, roof: 2.2, stone: 2, copper: 3 }; // كام متر في الخامة الواحدة
const buckets = new Map();
const frame = new THREE.Matrix4();
let detail = false, simple = false; // simple: بيوت الصف التاني البعيدة عن الشارع
const flatShutter = new THREE.PlaneGeometry(0.48, 1.3);
const flatBoard = new THREE.BoxGeometry(0.24, 0.86, 0.05);
const fine = (fn) => {
  const was = detail;
  detail = true;
  fn();
  detail = was;
};
function put(bucket, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(color), tile = TILE[bucket];
  if (tile && bucket !== "roof") {
    // الخامة بمقاسها الحقيقي، وألياف الخشب ماشية مع طول القطعة
    g.computeBoundingBox();
    const size = g.boundingBox.getSize(new THREE.Vector3()), uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      let [a, b] = ay > ax && ay > az ? [0, 2] : ax > az ? [2, 1] : [0, 1];
      if (bucket === "wood" && size.getComponent(b) > size.getComponent(a)) [a, b] = [b, a];
      uv.setXY(i, p.getComponent(i, a) / tile, p.getComponent(i, b) / tile);
    }
  }
  g.applyMatrix4(m);
  if (bucket === "roof") {
    // الصفوف أفقية على طول السقف، وأطرافها لتحت
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const slope = Math.max(0.35, Math.hypot(n.getX(i), n.getZ(i)));
      uv.setXY(i, p.getZ(i) / tile, p.getY(i) / slope / tile);
    }
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: p.count }, () => [c.r, c.g, c.b]).flat(), 3));
  g.applyMatrix4(frame);
  const key = [bucket, detail ? 1 : 0, Math.floor(frame.elements[12] / CELL), Math.floor(frame.elements[14] / CELL)].join();
  if (!buckets.has(key)) buckets.set(key, []);
  buckets.get(key).push(g);
}
const box = (b, w, h, d, color, x, y, z, rx, ry, rz) => put(b, new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
const cyl = (b, a, c, h, color, x, y, z, n = 16, rx, ry, rz) => put(b, new THREE.CylinderGeometry(a, c, h, n), color, x, y, z, rx, ry, rz);
const ball = (b, r, color, x, y, z, sx = 1, sy = 1, sz = 1) => put(b, new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz), color, x, y, z);
// شكل مسطح بسُمك (في مستوى xy)
const slab = (shape, depth, curveSegments = 8) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments }).translate(0, 0, -depth / 2);
const poly = (points) => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
function arch(w, h) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false);
  s.lineTo(-w / 2, 0);
  return s;
}
function gable(b, w, h, d, color, x, y, z) {
  put(b, slab(poly([[-w / 2, 0], [w / 2, 0], [0, h]]), d), color, x, y, z);
}
function place(x, y, z, ry) {
  frame.makeRotationY(ry).setPosition(x, y, z);
}

// ---------- قطع البيت ----------
// الوش اللي لازق في الحيطة مش بيتشاف
function noBack(g) {
  const n = g.attributes.normal, keep = [];
  for (let i = 0; i < n.count; i += 3) if (n.getZ(i) > -0.5) keep.push(i, i + 1, i + 2);
  for (const [name, a] of Object.entries(g.attributes))
    g.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap((i) => Array.from(a.array.slice(i * a.itemSize, (i + 1) * a.itemSize))), a.itemSize));
  return g;
}
// لوح شيش بفتحة قلب
const heartShutter = (() => {
  const s = poly([[-0.24, -0.65], [0.24, -0.65], [0.24, 0.65], [-0.24, 0.65]]);
  const h = new THREE.Path();
  h.moveTo(0, 0.14);
  h.bezierCurveTo(0.05, 0.28, 0.17, 0.24, 0.13, 0.13);
  h.quadraticCurveTo(0.1, 0.05, 0, -0.04);
  h.quadraticCurveTo(-0.1, 0.05, -0.13, 0.13);
  h.bezierCurveTo(-0.17, 0.24, -0.05, 0.28, 0, 0.14);
  s.holes.push(h);
  return noBack(slab(s, 0.07, 3));
})();
// لوح بلكونة مخرّم
const baluster = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.13, 0);
  s.lineTo(0.13, 0);
  s.lineTo(0.13, 0.2);
  s.quadraticCurveTo(0.03, 0.34, 0.12, 0.5);
  s.quadraticCurveTo(0.17, 0.66, 0.11, 0.86);
  s.lineTo(-0.11, 0.86);
  s.quadraticCurveTo(-0.17, 0.66, -0.12, 0.5);
  s.quadraticCurveTo(-0.03, 0.34, -0.13, 0.2);
  s.lineTo(-0.13, 0);
  s.holes.push(new THREE.Path().absellipse(0, 0.6, 0.045, 0.085, 0, Math.PI * 2, true));
  return slab(s, 0.05, 2);
})();

// عنقود ورد: ٣ كروت متقاطعة من الأتلس
function bloom(x, y, z, size, col = (rnd() * 4) | 0) {
  for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(size * 1.25, size), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (col + uv.getX(i)) / 4);
    put("flower", g, 0xffffff, x, y, z, k === 2 ? -1.05 : 0, k === 1 ? 1.2 : k === 0 ? -0.15 : 0);
  }
}
function flowers(x, y, z, len) {
  box("wood", len, 0.26, 0.3, 0x5a3820, x, y, z);
  fine(() => {
    const col = (rnd() * 4) | 0;
    for (let i = -len / 2 + 0.3; i < len / 2 - 0.1; i += 0.45) bloom(x + i, y + 0.32, z + rand(0, 0.12), rand(0.5, 0.68), rnd() < 0.8 ? col : (col + 2) % 4);
  });
}

// شباك غاطس: برواز حوالين الإزاز، عتبة، ضلف. side للحيطة الجانبية
function windowAt(x, y, z, style, side) {
  const along = side !== undefined;
  const at = (dx, dy, dz, w, h, d, bucket, color) =>
    along ? box(bucket, d, h, w, color, x + side * dz, y + dy, z + dx) : box(bucket, w, h, d, color, x + dx, y + dy, z + dz);
  const turn = along ? (side * Math.PI) / 2 : 0;
  const shape = (bucket, geo, color, dx, dy, dz) =>
    along ? put(bucket, geo.clone(), color, x + side * dz, y + dy, z - side * dx, 0, turn) : put(bucket, geo.clone(), color, x + dx, y + dy, z + dz);
  if (style.surround) at(0, 0.02, 0.015, 1.36, 1.6, 0.03, "plaster", style.surround); // برواز مرسوم
  at(0, 0, 0.035, 0.9, 1.12, 0.03, "glass", 0x5d7c94);
  at(-0.51, 0, 0.08, 0.12, 1.24, 0.14, "wood", 0x7a4a2a);
  at(0.51, 0, 0.08, 0.12, 1.24, 0.14, "wood", 0x7a4a2a);
  at(0, 0.62, 0.09, 1.2, 0.13, 0.17, "wood", 0x7a4a2a);
  at(0, -0.62, 0.12, 1.3, 0.1, 0.26, "stone", 0xc9c2b4);
  fine(() => {
    at(0, 0, 0.07, 0.08, 1.12, 0.05, "paint", 0xf2efe6);
    at(-0.42, 0, 0.065, 0.06, 1.12, 0.04, "paint", 0xf2efe6);
    at(0.42, 0, 0.065, 0.06, 1.12, 0.04, "paint", 0xf2efe6);
    for (const dy of [-0.53, 0, 0.53]) at(0, dy, 0.065, 0.9, 0.055, 0.04, "paint", 0xf2efe6);
    for (const s of [-1, 1]) {
      shape("paint", simple ? flatShutter : heartShutter, style.shutter, s * 0.83, 0, 0.06);
      for (const dy of [-0.45, -0.3]) at(s * 0.83, dy, 0.105, 0.44, 0.07, 0.03, "paint", style.shutter);
      at(s * 0.83, 0.46, 0.105, 0.44, 0.07, 0.03, "paint", style.shutter);
    }
  });
}

function balcony(y, w, zFront, deep = 1.25) {
  box("wood", w, 0.14, deep, 0x6b4126, 0, y, zFront + deep / 2);
  box("wood", w + 0.06, 0.12, 0.1, 0x4a2e1b, 0, y - 0.04, zFront + deep);
  fine(() => {
    for (let x = -w / 2 + 0.16; x <= w / 2 - 0.14; x += 0.29) put("wood", simple ? flatBoard.clone().translate(0, 0.43, 0) : baluster.clone(), 0x9a6034, x, y + 0.11, zFront + deep - 0.05);
    for (const s of [-1, 1])
      for (let z = zFront + 0.2; z < zFront + deep - 0.2; z += 0.29) put("wood", simple ? flatBoard.clone().translate(0, 0.43, 0) : baluster.clone(), 0x9a6034, (s * w) / 2, y + 0.11, z, 0, Math.PI / 2);
  });
  box("wood", w + 0.12, 0.1, 0.16, 0x5a361f, 0, y + 1.02, zFront + deep - 0.05);
  for (const s of [-1, 1]) box("wood", 0.16, 0.1, deep, 0x5a361f, (s * w) / 2, y + 1.02, zFront + deep / 2);
  // كوابيل منحوتة تحت البلكونة
  const bracket = slab(poly([[0, 0], [deep * 0.9, 0], [deep * 0.85, -0.14], [deep * 0.45, -0.22], [0.2, -0.55], [0, -0.6]]), 0.14);
  for (let i = 0; i < 4; i++) put("wood", bracket.clone(), 0x4a2e1b, -w / 2 + 0.3 + (i * (w - 0.6)) / 3, y - 0.07, zFront, 0, -Math.PI / 2);
  flowers(0, y + 1.1, zFront + deep + 0.1, w - 0.4);
}

// شاليه: الواجهة (الجمالون) ناحية +z
function chalet({ w, d, floors, wall, upper, roof, shutter, surround }) {
  const style = { shutter, surround };
  const H = 3, top = floors * H, low = H * (floors - upper);
  box("stone", w + 0.4, 3.1, d + 0.4, 0xa39c90, 0, -0.95, 0); // أساس حجر
  box("plaster", w, low, d, wall, 0, 0.3 + low / 2, 0);
  if (upper) {
    box("wood", w + 0.1, H * upper, d + 0.1, 0x8a5530, 0, 0.3 + low + (H * upper) / 2, 0);
    box("wood", w + 0.3, 0.22, d + 0.3, 0x4a2c1a, 0, 0.3 + low, 0);
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      if (upper) box("wood", 0.24, H * upper, 0.24, 0x5a361f, sx * (w / 2 + 0.02), 0.3 + low + (H * upper) / 2, sz * (d / 2 + 0.02));
      // حجر الأركان
      else for (let y = 0.55; y < low; y += 0.42) box("stone", y % 0.84 > 0.42 ? 0.56 : 0.36, 0.34, 0.1, 0xc4bba8, sx * (w / 2 - 0.2), y, sz * (d / 2 + 0.02));
    }
  const rise = w * 0.3, eave = 0.3 + top;
  gable("wood", w, rise, d, 0x7a4a2a, 0, eave, 0);

  // السقف: لوح تحتاني خشب، وفوقه صفوف قرميد راكبة على بعض
  const over = 1.15, run = w / 2 + over, pitch = Math.atan2(rise, w / 2), len = run / Math.cos(pitch), deep = d + 2.4;
  const rows = Math.ceil(len / 0.55), step = len / rows;
  for (const s of [-1, 1]) {
    const cos = Math.cos(pitch), sin = Math.sin(pitch), turn = -s * pitch;
    // نقطة على السقف: t من الحرف لحد القمة، n عمودي على السطح
    const on = (t, n) => [s * (run - t * cos + n * sin), eave + rise - run * Math.tan(pitch) + t * sin + n * cos];
    const lay = (bucket, l, th, depth, color, t, n, z, tilt = 0) => {
      const [x, y] = on(t, n);
      box(bucket, l, th, depth, color, x, y, z, 0, 0, turn + s * tilt);
    };
    lay("wood", len, 0.12, deep - 0.1, 0x6b4126, len / 2, 0.06, 0.3);
    for (let r = 0; r < rows; r++) lay("roof", step * 1.18, 0.075, deep, roof, (r + 0.5) * step, 0.18, 0.3, 0.045);
    lay("wood", len, 0.2, 0.12, 0x4a2c1a, len / 2, 0.08, d / 2 + 1.52); // حرف الجمالون
    lay("wood", len, 0.2, 0.12, 0x4a2c1a, len / 2, 0.08, -d / 2 - 0.92);
    fine(() => {
      // حلية مسننة تحت الحرف
      const tooth = slab(poly([[-0.2, 0], [0.2, 0], [0.2, -0.1], [0, -0.3], [-0.2, -0.1]]), 0.05);
      for (let t = 0.25; !simple && t < len - 0.2; t += 0.42) {
        const [x, y] = on(t, -0.01);
        put("wood", tooth.clone(), 0x5a361f, x, y, d / 2 + 1.52, 0, 0, turn);
      }
      // أطراف العروق تحت الرفرف
      for (let z = -d / 2; z <= d / 2; z += 0.9) lay("wood", 1.25, 0.16, 0.13, 0x4a2c1a, 0.72, -0.06, z);
    });
    const [gx, gy] = on(0.02, 0.02);
    cyl("paint", 0.09, 0.09, deep, 0x5b4a3c, gx, gy, 0.3, 10, Math.PI / 2); // المزراب
    cyl("paint", 0.06, 0.06, eave, 0x5b4a3c, s * (w / 2 + 0.14), eave / 2, -d / 2 + 0.2, 10);
  }
  cyl("roof", 0.2, 0.2, deep + 0.1, roof, 0, eave + rise + 0.19, 0.3, 14, Math.PI / 2);
  for (const x of [-w / 2 + 0.1, 0, w / 2 - 0.1]) // عروق طالعة تحت الجمالون
    box("wood", 0.24, 0.26, 1.5, 0x4a2c1a, x, eave + rise * (1 - Math.abs(x) / (w / 2)) - 0.14, d / 2 + 0.7);
  // المدخنة
  const cx = w * 0.22, cy = eave + rise * 0.75;
  box("plaster", 0.7, 1.5, 0.7, 0xd8d0c0, cx, cy, -d * 0.2);
  box("stone", 0.92, 0.14, 0.92, 0x8a8378, cx, cy + 0.8, -d * 0.2);
  for (const s of [-1, 1]) box("paint", 0.12, 0.3, 0.6, 0x3a352f, cx + s * 0.24, cy + 1.02, -d * 0.2);
  box("roof", 0.95, 0.1, 0.95, roof, cx, cy + 1.22, -d * 0.2);
  // الباب المقوس
  put("stone", slab(arch(1.86, 2.75), 0.14), 0xc9c2b4, 0, 0.3, d / 2 + 0.03);
  put("wood", slab(arch(1.48, 2.5), 0.1), 0x8a5a30, 0, 0.3, d / 2 + 0.11);
  box("paint", 0.05, 2.3, 0.03, 0x3a2415, 0, 1.45, d / 2 + 0.17);
  for (const s of [-1, 1]) ball("paint", 0.06, 0xc9a23a, s * 0.14, 1.4, d / 2 + 0.2);
  box("stone", 2.1, 0.18, 0.6, 0xa8a296, 0, 0.21, d / 2 + 0.35);

  const cols = Math.max(2, Math.floor(w / 3.2));
  for (let f = 0; f < floors; f++) {
    const y = 0.3 + f * H + 1.55, out = f >= floors - upper ? 0.05 : 0;
    const painted = { shutter, surround: out ? 0 : surround };
    for (let i = 0; i < cols; i++) {
      const x = -w / 2 + (w / cols) * (i + 0.5);
      if (f || Math.abs(x) > 1.75) {
        windowAt(x, y, d / 2 + out, painted);
        if (!f) flowers(x, y - 0.82, d / 2 + 0.3, 1.2);
      }
      put("glass", new THREE.BoxGeometry(0.9, 1.1, 0.04), 0x5d7c94, x, y, -d / 2 - out - 0.02);
      for (const dy of [-0.62, 0.62]) box("wood", 1.15, 0.12, 0.12, 0x7a4a2a, x, y + dy, -d / 2 - out - 0.05);
      for (const s of [-1, 0, 1]) box("wood", s ? 0.12 : 0.07, 1.24, 0.1, 0x7a4a2a, x + s * 0.51, y, -d / 2 - out - 0.05);
    }
    for (const s of [-1, 1])
      for (let i = 0; i < Math.floor(d / 3.4); i++) windowAt(s * (w / 2 + out), y, -d / 2 + 2 + i * 3.4, painted, s);
    if (f) balcony(0.3 + f * H + 0.05, w + 0.3, d / 2);
  }
  windowAt(0, eave + rise * 0.36, d / 2, { shutter });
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

// وش ساعة مرسوم
function clockFace() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const disc = (r, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(128, 128, r, 0, 7);
    g.fill();
  };
  disc(128, "#c9a23a");
  disc(118, "#23262b");
  disc(104, "#f5f0de");
  g.fillStyle = "#23262b";
  g.font = "bold 24px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((t, i) =>
    g.fillText(t, 128 + Math.sin((i / 6) * Math.PI) * 84, 128 - Math.cos((i / 6) * Math.PI) * 84));
  g.strokeStyle = "#23262b";
  g.lineCap = "round";
  for (const [x, y, w] of [[80, 100, 9], [164, 64, 6]]) {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(128, 128);
    g.lineTo(x, y);
    g.stroke();
  }
  disc(9, "#c9a23a");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function church(extra) {
  const white = 0xf6f1e4, trim = 0xd3bd8c, copper = 0x6f9c86, lead = 0x55708a, gold = 0xe0b440;
  box("stone", 7, 3.6, 7, 0xa39c90, 0, -1.2, 0);
  box("plaster", 6, 22, 6, white, 0, 11, 0);
  for (const y of [8, 17, 22]) {
    box("plaster", 6.5, 0.24, 6.5, trim, 0, y - 0.22, 0);
    box("plaster", 6.85, 0.22, 6.85, trim, 0, y, 0);
  }
  for (const x of [-2.9, 2.9])
    for (const z of [-2.9, 2.9])
      for (let y = 0.6, i = 0; y < 21.5; y += 0.62, i++) box("stone", i % 2 ? 0.95 : 0.55, 0.5, i % 2 ? 0.55 : 0.95, 0xcbc0a8, x - Math.sign(x) * (i % 2 ? 0.25 : 0.05), y, z - Math.sign(z) * (i % 2 ? 0.05 : 0.25));
  const clockMat = new THREE.MeshStandardMaterial({ map: clockFace(), roughness: 0.6, transparent: false, alphaTest: 0.5 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, sin = Math.sin(a), cos = Math.cos(a);
    const face = (bucket, geo, color, side, y, depth) => put(bucket, geo, color, sin * depth + cos * side, y, cos * depth - sin * side, 0, a);
    // شبابيك الأجراس
    for (const s of [-0.75, 0.75]) {
      face("plaster", slab(arch(1.25, 3.4), 0.12), trim, s, 11.6, 3.04);
      face("wood", slab(arch(0.95, 3.1), 0.12), 0x6a4026, s, 11.75, 3.08);
      for (let y = 12; y < 14.2; y += 0.34) face("wood", new THREE.BoxGeometry(0.85, 0.08, 0.12), 0x8a5630, s, y, 3.15);
    }
    face("plaster", slab(arch(0.9, 2.2), 0.1), trim, 0, 4.6, 3.04);
    face("glass", slab(arch(0.62, 1.9), 0.1), lead, 0, 4.75, 3.08);
    put("plaster", new THREE.TorusGeometry(1.28, 0.13, 10, 40), trim, sin * 3.08, 19.6, cos * 3.08, 0, a);
    const clock = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), clockMat);
    clock.position.set(sin * 3.09, 19.6, cos * 3.09);
    clock.rotation.y = a;
    clock.applyMatrix4(frame);
    extra.push(clock);
  }
  // القبة البصلية (منحنى ناعم)
  const onion = [[3.3, 0], [2.45, 0.45], [2.85, 1.3], [3.6, 2.5], [3.55, 3.6], [2.7, 4.6], [1.5, 5.3], [1.05, 5.9], [1.1, 7.4], [1.75, 7.9], [1.9, 8.8], [1.35, 9.7], [0.5, 10.4], [0.18, 11.6], [0.02, 12.2]];
  const smooth = new THREE.SplineCurve(onion.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(90);
  put("copper", new THREE.LatheGeometry(smooth, 48), copper, 0, 22.2, 0);
  for (const [r, y] of [[3.35, 22.25], [1.15, 28.1], [1.2, 29.6]]) put("copper", new THREE.TorusGeometry(r, 0.12, 10, 48), 0x4e7a66, 0, y, 0, Math.PI / 2);
  for (let i = 0; i < 8; i++) put("paint", slab(arch(0.42, 1.05), 0.1), 0x16241e, Math.sin((i * Math.PI) / 4) * 1.09, 28.35, Math.cos((i * Math.PI) / 4) * 1.09, 0, (i * Math.PI) / 4);
  ball("gloss", 0.42, gold, 0, 34.7, 0);
  box("gloss", 0.13, 1.7, 0.13, gold, 0, 35.8, 0);
  box("gloss", 0.85, 0.13, 0.13, gold, 0, 36.1, 0);

  // صحن الكنيسة ورا البرج
  box("stone", 11.4, 3.6, 18.4, 0xa39c90, 0, -1.2, -11.5);
  box("plaster", 11, 9, 18, white, 0, 4.5, -11.5);
  for (const y of [1, 8.85]) box("plaster", 11.3, 0.3, 18.3, trim, 0, y, -11.5);
  gable("plaster", 11, 5.5, 18, white, 0, 9, -11.5);
  const len = Math.hypot(6.2, 6.2), rows = 16, cos = Math.SQRT1_2;
  for (const s of [-1, 1])
    for (let r = 0; r < rows; r++) {
      const t = ((r + 0.5) * len) / rows;
      box("roof", (len / rows) * 1.18, 0.09, 18.8, 0x8d6a5c, s * (6.2 - t * cos + 0.16), 8.35 + t * cos + 0.16, -11.5, 0, 0, -s * (Math.PI / 4 - 0.045));
    }
  cyl("roof", 0.24, 0.24, 18.9, 0x7a5a4e, 0, 14.75, -11.5, 14, Math.PI / 2);
  // الحنية المدورة ورا
  put("plaster", new THREE.CylinderGeometry(4, 4, 8, 40, 1, false, Math.PI / 2, Math.PI), white, 0, 3.5, -20.5);
  put("copper", new THREE.ConeGeometry(4.35, 3.6, 40, 1, false, Math.PI / 2, Math.PI), copper, 0, 9.3, -20.5);
  for (const s of [-1, 1])
    for (let z = -17; z <= -6; z += 3.6) {
      put("plaster", slab(arch(1.6, 4.3), 0.12), trim, s * 5.53, 2.8, z, 0, Math.PI / 2);
      put("glass", slab(arch(1.2, 3.9), 0.12), lead, s * 5.57, 3, z, 0, Math.PI / 2);
      for (const y of [3.9, 4.9, 5.9]) box("paint", 0.05, 0.06, 1.2, 0x2c3034, s * 5.65, y, z);
      box("paint", 0.05, 3.8, 0.06, 0x2c3034, s * 5.65, 4.9, z);
      box("stone", 0.5, 7.4, 0.7, 0xcbc0a8, s * 5.6, 3.6, z - 1.8); // دعامات
    }
  put("stone", slab(arch(2.8, 4.3), 0.2), 0xc9c2b4, 0, 0, 3.03);
  put("wood", slab(arch(2.2, 3.9), 0.14), 0x7a4a2a, 0, 0, 3.14);
  box("paint", 0.07, 3.7, 0.04, 0x2a1a10, 0, 1.85, 3.23);
}

export function createVillage(scene) {
  buckets.clear();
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
  const signs = [], clocks = [];

  // ---------- البيوت على الشارع (الواجهة ناحية الطريق) ----------
  const styles = [
    { wall: 0xf6f2e8, upper: 1, roof: 0x9a6650, shutter: 0x2f6b46 },
    { wall: 0xf6f2e8, upper: 0, roof: 0xc4563a, shutter: 0xb8402a, surround: 0xd9a54a },
    { wall: 0xf1ddae, upper: 1, roof: 0x8a6a5c, shutter: 0x2f6b46, surround: 0xfaf6ea },
    { wall: 0xf6f2e8, upper: 2, roof: 0xb4523a, shutter: 0x6b4025 },
    { wall: 0xe9c4ae, upper: 0, roof: 0x6e7178, shutter: 0x2e5a7a, surround: 0xfaf6ea },
    { wall: 0xcfdcc2, upper: 1, roof: 0xa8503a, shutter: 0x7a2e2a, surround: 0xfaf6ea },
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
      fine(() => {
        for (let k = 0; k < 14; k++) bloom((k % 2 ? 1 : -1) * rand(1.5, w / 2), 0.22, d / 2 + 0.9 + rand(-0.2, 0.2), rand(0.6, 0.85));
      });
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
    simple = true;
    chalet({ w: rand(7, 9), d: rand(7, 9), floors: 2, ...pick(styles), upper: 1 });
    simple = false;
    block(x, y, z, 4.5);
    count++;
  }

  // ---------- الكنيسة في آخر الشارع ----------
  const cy = groundAt(CHURCH.x, CHURCH.z);
  place(CHURCH.x, cy, CHURCH.z, -Math.PI / 2 - 0.25);
  frame.scale(new THREE.Vector3(1.35, 1.35, 1.35));
  church(clocks);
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
  const picket = slab(poly([[-0.075, 0], [0.075, 0], [0.075, 0.9], [0, 1.04], [-0.075, 0.9]]), 0.035);
  street.forEach(({ p, s, t }, i) => {
    const yaw = Math.atan2(t.x, t.z);
    for (const side of [-1, 1]) {
      // سور خشب بفتحات قدام البيوت
      if (i % 7 < 4) {
        place(p.x + s.x * side * 7.6, p.y, p.z + s.z * side * 7.6, yaw);
        for (let k = -1.4; k < 1.6; k += 0.3) put("wood", picket.clone(), 0xa06a40, 0, 0, k, 0, Math.PI / 2);
        for (const h of [0.35, 0.78]) box("wood", 0.07, 0.1, 3, 0x6b4428, -0.05 * side, h, 0);
      }
      if (i % 9 === (side > 0 ? 2 : 6)) {
        const x = p.x + s.x * side * 5.6, z = p.z + s.z * side * 5.6;
        place(x, p.y, z, yaw);
        cyl("paint", 0.075, 0.12, 4.3, 0x2b3032, 0, 2.15, 0);
        cyl("paint", 0.18, 0.24, 0.3, 0x2b3032, 0, 0.15, 0);
        for (const h of [0.55, 3.9, 4.25]) put("paint", new THREE.TorusGeometry(0.12, 0.035, 8, 16), 0x2b3032, 0, h, 0, Math.PI / 2);
        cyl("glass", 0.27, 0.17, 0.5, 0xfff0c0, 0, 4.6, 0, 6);
        cyl("paint", 0.06, 0.4, 0.28, 0x2b3032, 0, 5, 0, 6);
        ball("paint", 0.07, 0x2b3032, 0, 5.18, 0);
        block(x, p.y, z, 0.25);
      }
    }
  });

  // عربيات راكنة وبقر على جنب الشارع
  const along = (frac) => street[Math.floor(frac * (street.length - 1))];
  for (const [frac, side, color, tall] of [[0.18, 1, 0xc22a23, true], [0.42, -1, 0xeeeeea, false], [0.55, 1, 0x2766b8, false], [0.78, -1, 0x45484d, false]]) {
    const { p, s, t } = along(frac), x = p.x + s.x * side * 6, z = p.z + s.z * side * 6, ry = Math.atan2(t.x, t.z);
    place(x, p.y + 0.24, z, ry);
    for (const [bucket, geo, c] of carParts(color, tall)) put(bucket, geo, c);
    for (const k of [-1.2, 1.2]) block(x + t.x * k, p.y, z + t.z * k, 1);
  }
  const herds = [[], []];
  const cowAt = (x, y, z, r) => {
    herds[(rnd() * 2) | 0].push({ x, y, z, r, s: rand(0.92, 1.05) });
    block(x, y, z, 0.8);
  };
  for (let i = 0; i < 6; i++) {
    const { p, s, t } = along(0.62 + i * 0.028), off = -2.3 + rand(-0.9, 0.9);
    cowAt(p.x + s.x * off, p.y + 0.22, p.z + s.z * off, Math.atan2(-t.x, -t.z) + rand(-0.25, 0.25));
  }
  // وكام بقرة ترعى في المروج
  for (let t = 0, count = 0; t < 400 && count < 12; t++) {
    const x = rand(640, 900), z = rand(-850, -775);
    if (!free(x, z, 2, 9)) continue;
    cowAt(x, groundAt(x, z), z, rand(0, 6.28));
    taken.push({ x, z, r: 2 });
    count++;
  }

  // ---------- دمج المباني ----------
  const std = (extra) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...extra });
  const glass = std({ roughness: 0.08, metalness: 0.55, envMapIntensity: 1.4, emissive: 0xffb050, emissiveIntensity: 0 });
  const looks = {
    plaster: surface("plaster"),
    wood: surface("wood", { roughness: 0.8 }),
    roof: surface("roof", { roughness: 0.7 }),
    stone: surface("stone"),
    copper: surface("copper", { roughness: 0.5, metalness: 0.35 }),
    paint: std({ roughness: 0.65 }),
    gloss: std({ roughness: 0.25, metalness: 0.45 }),
    flower: std({ map: flowerAtlas(), alphaTest: 0.45, side: THREE.DoubleSide }),
    glass,
  };
  const details = [], meshes = [];
  for (const [key, list] of buckets) {
    const [bucket, small] = key.split(",");
    const geo = mergeGeometries(list);
    if (bucket === "flower") {
      const n = geo.attributes.normal; // الورد ينور من فوق زي الشجر
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    }
    const m = new THREE.Mesh(geo, looks[bucket]);
    m.castShadow = bucket !== "glass" && small === "0";
    m.receiveShadow = true;
    geo.computeBoundingSphere();
    meshes.push(m);
    if (small === "1") details.push(m);
    list.forEach((g) => g.dispose());
  }
  buckets.clear();

  // الرصيف الحجر وبردورته
  const walkMat = surface("cobble", { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const side of [-1, 1])
    for (const [from, to, lift, color] of [[4.9, 5.15, 0.28, 0xd8d2c4], [5.15, 7.2, 0.24, 0xb4a998]]) {
      const v = [], uv = [], col = [], ix = [], c = new THREE.Color(color);
      let dist = 0;
      street.forEach(({ p, s }, i) => {
        if (i) dist += p.distanceTo(street[i - 1].p);
        for (const off of [from, to]) {
          v.push(p.x + s.x * side * off, p.y + lift, p.z + s.z * side * off);
          uv.push(off / 2, dist / 2);
          col.push(c.r, c.g, c.b);
        }
        if (i) {
          const a = i * 2;
          if (side > 0) ix.push(a - 2, a - 1, a, a - 1, a + 1, a);
          else ix.push(a - 2, a, a - 1, a - 1, a, a + 1);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) {
        g.index.array.reverse();
        g.computeVertexNormals();
      }
      const walk = new THREE.Mesh(g, walkMat);
      walk.receiveShadow = true;
      meshes.push(walk);
    }
  scene.add(...meshes, ...signs, ...clocks);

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
  const cowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  scene.add(
    instances(cowGeometry(0xa4561f, 0xf1ebe0, 1.3), cowMat, herds[0]),
    instances(cowGeometry(0xf0ebe2, 0x2a2523, 4.2), cowMat, herds[1]),
  );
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
      for (const m of details) {
        const b = m.geometry.boundingSphere;
        m.visible = b.center.distanceTo(camera.position) - b.radius < 90;
      }
      glass.emissiveIntensity = day < 0.35 ? 0.9 : 0;
    },
  };
}
