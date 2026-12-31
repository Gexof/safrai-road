// خامات القرية: مرسومة بالكود (512px + normal map)، ولو حطيت صور حقيقية في
// public/textures/village/<name>.jpg و <name>_nor.jpg بتتحمل بدالها لوحدها
import * as THREE from "three";

const S = 512;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const hash = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
// noise بيتكرر من غير فواصل: px خلية بالعرض و py بالطول
function noise(u, v, px, py = px) {
  const x = u * px, y = v * py, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const h = (a, b) => hash(((a % px) + px) % px, ((b % py) + py) % py);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = h(ix, iy) + (h(ix + 1, iy) - h(ix, iy)) * sx;
  const bot = h(ix, iy + 1) + (h(ix + 1, iy + 1) - h(ix, iy + 1)) * sx;
  return top + (bot - top) * sy;
}
const fbm = (u, v, p) => noise(u, v, p) * 0.55 + noise(u, v, p * 2) * 0.3 + noise(u, v, p * 4) * 0.15;

// u,v من 0 لـ 1 و v لفوق. بيرجع [r, g, b, height]
const painters = {
  plaster(u, v) {
    const big = fbm(u, v, 4), grain = fbm(u, v, 48), streak = noise(u, v, 24, 3);
    const l = 0.9 + (big - 0.5) * 0.12 + (grain - 0.5) * 0.1 - (streak > 0.7 ? (streak - 0.7) * 0.12 : 0);
    return [l, l * 0.99, l * 0.965, grain * 0.5 + big * 0.5];
  },
  wood(u, v) {
    const n = 5, row = Math.floor(v * n), f = v * n - row;
    const joint = Math.abs(((u + hash(row, 7)) % 1) - 0.5) < 0.004;
    const warp = fbm(u, v, 6) * 2.2;
    const grain = 0.5 + 0.5 * Math.sin((f * 7 + warp * 3 + hash(row, 3) * 6) * 3.1);
    const fine = noise(u, v, 8, 160);
    const seam = f < 0.05 || f > 0.97 || joint;
    const l = seam ? 0.38 : 0.72 + hash(row, 1) * 0.2 + grain * 0.1 + (fine - 0.5) * 0.22;
    return [l, l * 0.95, l * 0.88, seam ? 0 : 0.6 + grain * 0.15 + fine * 0.2 + Math.sin(f * Math.PI) * 0.15];
  },
  // قرميد "ديل القندس": صفوف راكبة على بعض وأطرافها السفلية مدوّرة
  roof(u, v) {
    const rows = 8, cols = 8;
    const y = v * rows;
    // الصف الأعلى بيغطي اللي تحته، فبنجرب من فوق
    for (let r = Math.floor(y) + 1; r >= Math.floor(y) - 1; r--) {
      const rr = ((r % rows) + rows) % rows;
      const x = u * cols + (rr % 2) * 0.5, c = Math.floor(x), dx = x - c - 0.5;
      const bottom = r + 0.45 * (1 - Math.sqrt(Math.max(0, 1 - 4.2 * dx * dx)));
      if (y < bottom || y > r + 1.6 || Math.abs(dx) > 0.47) continue;
      const t = y - bottom, tone = hash(((c % cols) + cols) % cols, rr);
      const l = 0.7 + tone * 0.28 + (fbm(u, v, 32) - 0.5) * 0.24 - (t < 0.06 ? 0.18 : 0) - (t > 0.85 ? 0.22 : 0);
      return [l, l * 0.96, l * 0.93, clamp01(1 - t * 0.6) * (0.85 + 0.15 * Math.cos(dx * 2.6))];
    }
    return [0.32, 0.3, 0.29, 0];
  },
  stone(u, v) {
    const rows = 5, row = Math.floor(v * rows), fv = v * rows - row;
    const count = 3 + (row % 2);
    const x = u * count + hash(row, 11) + (noise(u, v, 16) - 0.5) * 0.12;
    const c = Math.floor(x), fu = x - c;
    const e = Math.min(fu / count, (1 - fu) / count, fv / rows, (1 - fv) / rows);
    const tone = hash(((c % count) + count) % count, row), rough = fbm(u, v, 20);
    if (e < 0.008) return [0.55, 0.53, 0.49, 0];
    const l = 0.6 + tone * 0.3 + (rough - 0.5) * 0.35;
    return [l, l * 0.98, l * 0.94, clamp01(e * 28) * 0.7 + rough * 0.5];
  },
  cobble(u, v) {
    const n = 9, wob = (noise(u, v, 32) - 0.5) * 0.22;
    const y = v * n + wob, row = Math.floor(y), rr = ((row % n) + n) % n;
    const x = u * n + (rr % 2) * 0.5 + wob, c = Math.floor(x);
    const dx = Math.abs(x - c - 0.5) * 2, dy = Math.abs(y - row - 0.5) * 2;
    const d = Math.pow(dx ** 4 + dy ** 4, 0.25);
    const tone = hash(((c % n) + n) % n, rr), rough = fbm(u, v, 40);
    if (d > 0.9) return [0.34, 0.31, 0.27, 0];
    const l = 0.55 + tone * 0.35 + (rough - 0.5) * 0.3;
    return [l, l * 0.98, l * 0.95, Math.sqrt(1 - (d / 0.9) ** 4) + rough * 0.2];
  },
  copper(u, v) {
    const patina = fbm(u, v, 6), drip = noise(u, v, 40, 4);
    const seam = (u * 8) % 1 < 0.04;
    const l = 0.8 + (patina - 0.5) * 0.45 + (drip - 0.5) * 0.3 - (seam ? 0.25 : 0);
    return [l * (0.93 + patina * 0.1), l, l * 0.98, seam ? 1 : patina * 0.4];
  },
};
const STRENGTH = { plaster: 1.6, wood: 3, roof: 6, stone: 5, cobble: 5, copper: 2 };

function canvasTexture(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const blank = (w = S, h = S) => Object.assign(document.createElement("canvas"), { width: w, height: h });

function paint(name) {
  const color = blank(), normal = blank(), cg = color.getContext("2d"), ng = normal.getContext("2d");
  const ci = cg.createImageData(S, S), ni = ng.createImageData(S, S), h = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x, p = painters[name](x / S, 1 - (y + 0.5) / S);
      ci.data.set([p[0] * 255, p[1] * 255, p[2] * 255, 255], i * 4);
      h[i] = p[3];
    }
  const k = STRENGTH[name];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const at = (dx, dy) => h[((y + dy + S) % S) * S + ((x + dx + S) % S)];
      const nx = -(at(1, 0) - at(-1, 0)) * k, ny = (at(0, 1) - at(0, -1)) * k; // v لفوق = صفوف الصورة لتحت
      const len = Math.hypot(nx, ny, 1);
      ni.data.set([(nx / len) * 127.5 + 127.5, (ny / len) * 127.5 + 127.5, (1 / len) * 127.5 + 127.5, 255], (y * S + x) * 4);
    }
  cg.putImageData(ci, 0, 0);
  ng.putImageData(ni, 0, 0);
  return { map: canvasTexture(color, true), normalMap: canvasTexture(normal, false) };
}

// الصورة الحقيقية بنفتّحها ونقلل ألوانها، عشان تلوين كل بيت يفضل شغال فوقها
function neutral(image) {
  const c = blank(image.width, image.height), g = c.getContext("2d");
  g.drawImage(image, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum += a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
  const gain = (0.82 * 255) / Math.max(1, sum / (a.length / 4));
  for (let i = 0; i < a.length; i += 4) {
    const l = a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
    for (let k = 0; k < 3; k++) a[i + k] = Math.min(255, (l + (a[i + k] - l) * 0.35) * gain);
  }
  g.putImageData(d, 0, 0);
  return canvasTexture(c, true);
}

// خامة كاملة على material، ومعاها محاولة تحميل الصورة الحقيقية
export function surface(name, params) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...paint(name), ...params });
  const loader = new THREE.TextureLoader(), url = `/textures/village/${name}`;
  loader.load(url + ".jpg", (t) => {
    material.map = neutral(t.image);
    material.needsUpdate = true;
    loader.load(url + "_nor.jpg", (n) => {
      n.wrapS = n.wrapT = THREE.RepeatWrapping;
      n.anisotropy = 8;
      material.normalMap = n;
      material.needsUpdate = true;
    });
  }, undefined, () => {});
  return material;
}

// أتلس الورد: ٤ ألوان جنب بعض، كل واحد عنقود ورق وزهور بخلفية شفافة
export function flowerAtlas() {
  const c = blank(1024, 256), g = c.getContext("2d");
  const blooms = ["#d8202a", "#e8468a", "#f4f1ea", "#8d46b8"];
  const dot = (x, y, rx, ry, a, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
    g.fill();
  };
  let k = 1;
  const r = () => hash(k++, 17);
  blooms.forEach((bloom, col) => {
    const cx = col * 256 + 128;
    for (let i = 0; i < 260; i++) {
      const a = r() * 6.28, d = Math.sqrt(r());
      dot(cx + Math.cos(a) * d * 108, 150 + Math.sin(a) * d * 85, 17, 9, r() * 3, `hsl(${92 + r() * 30},${45 + r() * 20}%,${18 + r() * 22}%)`);
    }
    for (let i = 0; i < 34; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()), x = cx + Math.cos(a) * d * 95, y = 122 + Math.sin(a) * d * 70, s = 9 + r() * 6;
      for (let p = 0; p < 5; p++) dot(x + Math.cos(p * 1.256) * s * 0.7, y + Math.sin(p * 1.256) * s * 0.7, s * 0.65, s * 0.5, p * 1.256, bloom);
      dot(x, y, s * 0.3, s * 0.3, 0, "#f2c230");
    }
  });
  const t = canvasTexture(c, true);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
