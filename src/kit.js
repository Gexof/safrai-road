// قطع بناء مشتركة: خامات وأشكال للخيمة والكوخ والكراسي
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const wind = { value: 0 }; // وقت مشترك لكل اللي بيتحرك
export const fires = [];

const loader = new THREE.TextureLoader();
function canvas(base, dots, n = 256, r = 3, stripes = 0) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = dots[(Math.random() * dots.length) | 0];
    g.fillRect(Math.random() * n, Math.random() * n, 1 + Math.random() * r, 1 + Math.random() * r);
  }
  g.fillStyle = "rgba(0,0,0,.18)";
  for (let y = 0; stripes && y < n; y += stripes) g.fillRect(0, y, n, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function pebbles() {
  const c = document.createElement("canvas"), n = 512;
  c.width = c.height = n;
  const g = c.getContext("2d"), tones = ["#8c7a5c", "#75654c", "#9b8b6d", "#635640", "#857660"];
  g.fillStyle = "#6f604a";
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 6000; i++) {
    g.fillStyle = tones[(Math.random() * tones.length) | 0];
    g.beginPath();
    g.ellipse(Math.random() * n, Math.random() * n, 2 + Math.random() * 5, 2 + Math.random() * 4, i, 0, 6.3);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}
function normalFrom(tex, strength) {
  const src = tex.image, n = src.width, a = src.getContext("2d").getImageData(0, 0, n, n).data;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d"), out = g.createImageData(n, n), v = new THREE.Vector3();
  const h = (x, y) => a[(((y + n) % n) * n + ((x + n) % n)) * 4] / 255;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      v.set((h(x - 1, y) - h(x + 1, y)) * strength, (h(x, y + 1) - h(x, y - 1)) * strength, 1).normalize();
      out.data.set([v.x * 127 + 128, v.y * 127 + 128, v.z * 127 + 128, 255], (y * n + x) * 4);
    }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const rough = (color, map, strength, extra) => mat(color, { map, normalMap: normalFrom(map, strength), ...extra });

// قماش بيرفرف مع الهوا
export function flutter(m, amount) {
  m.onBeforeCompile = (s) => {
    s.uniforms.windT = wind;
    s.vertexShader = "uniform float windT;\n" + s.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
      float ph = position.x * 3.0 + position.z * 2.0 + modelMatrix[3].x;
      transformed += normal * sin(windT * 3.5 + ph) * ${amount.toFixed(3)} * smoothstep(0.0, 1.0, abs(position.y) + 0.3);`);
  };
  m.customProgramCacheKey = () => "flutter" + amount;
  return m;
}
export const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
let cache;
const clothCache = {};
export function materials() {
  if (cache) return cache;
  const wood = loader.load("/textures/hardwood2_diffuse.jpg");
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  wood.colorSpace = THREE.SRGBColorSpace;
  const load = (f, srgb) => {
    const t = loader.load("/textures/" + f);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const woodBump = load("hardwood2_bump.jpg");
  return (cache = {
    wood: mat(0xb08660, { map: wood, bumpMap: woodBump, bumpScale: 1.2, roughness: 0.72 }),
    dark: mat(0x6b4a30, { map: wood, bumpMap: woodBump, bumpScale: 1.6, roughness: 0.85 }),
    brick: mat(0xffffff, { map: load("brick_diffuse.jpg", true), bumpMap: load("brick_bump.jpg"), bumpScale: 1.5, roughnessMap: load("brick_roughness.jpg") }),
    stone: rough(0xffffff, canvas("#8d877c", ["#a8a296", "#6f6a61", "#7d776d"], 256, 14, 32), 3),
    plaster: rough(0xffffff, canvas("#d8cbb0", ["#e6dbc3", "#c5b697"]), 2.5),
    roof: rough(0xffffff, canvas("#7a3b2a", ["#8d4a35", "#5f2c1f"], 256, 5, 20), 4, { side: THREE.DoubleSide, roughness: 0.65 }),
    cloth: (color) => clothCache[color] ??= flutter(rough(color, canvas("#d8d8d8", ["#ffffff", "#b4b4b4"], 128, 2, 9), 2, { side: THREE.DoubleSide, roughness: 1 }), 0.035),
    straw: rough(0xffffff, canvas("#b9913f", ["#e2c06a", "#8a6a2a", "#d4ae54", "#f0d585"], 256, 9), 4, { roughness: 1 }),
    gravel: rough(0xffffff, pebbles(), 2.5),
  });
}

// الخامة تتفرد بمقاسها الحقيقي (متر) بدل ما تتمط على كل وش
function worldUV(g, size) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  if (!uv || !n) return;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i),
      ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay > ax && ay > az) uv.setXY(i, x / size, z / size);
    else if (ax > az) uv.setXY(i, z / size, y / size);
    else uv.setXY(i, x / size, y / size);
  }
}

export function add(parent, geo, m, x, y, z, ry = 0) {
  if (/Box|Extrude/.test(geo.type)) worldUV(geo, 2);
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.y = ry;
  o.castShadow = o.receiveShadow = true;
  parent.add(o);
  return o;
}
// حواف مدوّرة سنّة عشان تلقط النور زي الحقيقة
export const box = (p, w, h, d, m, x, y, z, ry) => {
  const r = Math.min(0.04, Math.min(w, h, d) * 0.3);
  const g = new RoundedBoxGeometry(w, h, d, 2, r);
  g.type = "BoxGeometry";
  return add(p, g, m, x, y, z, ry);
};
export const cyl = (p, a, b, h, m, x, y, z, n = 12) => add(p, new THREE.CylinderGeometry(a, b, h, n), m, x, y, z);

// جمالون: مقطع مثلث ممدود (للسقف والخيمة)
export function prism(p, w, h, d, m, x, y, z) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return add(p, g, m, x, y, z);
}
export function tent(p, color, x = 0, z = 0) {
  const M = materials(), g = new THREE.Group();
  g.position.set(x, 0, z);
  p.add(g);
  prism(g, 2.8, 1.6, 3, M.cloth(color), 0, 0.05, 0);
  prism(g, 1.1, 1.05, 0.06, M.cloth(0x22201c), 0, 0.06, 1.52); // الباب
  box(g, 0.07, 0.07, 3.3, M.dark, 0, 1.66, 0);
  box(g, 3.1, 0.06, 3.3, M.cloth(0x3b4636), 0, 0.03, 0); // المفرش
  for (const sx of [-1.9, 1.9]) for (const sz of [-1.8, 1.8]) cyl(g, 0.04, 0.02, 0.35, M.dark, sx, 0.1, sz, 6);
  return g;
}
export function campfire(p, x, z) {
  const M = materials(), spot = new THREE.Object3D();
  spot.position.set(x, 0.15, z);
  p.add(spot);
  fires.push(spot);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28;
    add(p, new THREE.DodecahedronGeometry(0.22), M.stone, x + Math.cos(a) * 0.65, 0.1, z + Math.sin(a) * 0.65);
  }
  for (let i = 0; i < 3; i++) {
    const log = cyl(p, 0.09, 0.09, 1, M.dark, x, 0.17, z, 8);
    log.rotation.set(0, i * 1.05, Math.PI / 2, "YXZ");
  }
}
export function bench(p, x, z, ry = 0) {
  const M = materials(), g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  p.add(g);
  box(g, 2, 0.1, 0.55, M.wood, 0, 0.5, 0);
  box(g, 2, 0.45, 0.08, M.wood, 0, 0.95, -0.28);
  for (const s of [-0.85, 0.85]) box(g, 0.12, 0.95, 0.5, M.dark, s, 0.47, -0.05);
  return g;
}
export function cabin(p) {
  const M = materials(), g = new THREE.Group();
  p.add(g);
  box(g, 6.4, 0.5, 5.4, M.stone, 0, 0, 0);
  box(g, 6, 3, 5, M.wood, 0, 1.7, 0);
  for (const x of [-3, 3]) for (const z of [-2.5, 2.5]) cyl(g, 0.17, 0.17, 3.1, M.dark, x, 1.7, z);
  prism(g, 6, 1.9, 5, M.wood, 0, 3.2, 0);
  for (const s of [-1, 1]) {
    const slope = box(g, 3.9, 0.14, 6, M.roof, s * 1.6, 4.2, 0);
    slope.rotation.z = -s * Math.atan2(1.9, 3);
  }
  box(g, 0.7, 2, 0.7, M.brick, 1.7, 4.7, -1);
  const chimney = new THREE.Object3D();
  chimney.position.set(1.7, 5.7, -1);
  chimney.userData.smokeOnly = true;
  g.add(chimney);
  fires.push(chimney);
  box(g, 1.35, 2.3, 0.12, M.dark, 0, 1.35, 2.52);
  const glass = mat(0x2e4256, { roughness: 0.2, emissive: 0xffb050, emissiveIntensity: 0 });
  for (const x of [-1.9, 1.9]) {
    box(g, 1.3, 1.15, 0.1, M.dark, x, 1.95, 2.51);
    box(g, 1.1, 0.95, 0.14, glass, x, 1.95, 2.52);
    box(g, 0.07, 0.95, 0.17, M.dark, x, 1.95, 2.52);
  }
  // شرفة
  box(g, 6.4, 0.15, 1.8, M.wood, 0, 0.18, 3.6);
  for (const x of [-3, 3]) cyl(g, 0.09, 0.09, 2.6, M.dark, x, 1.5, 4.35, 8);
  const porch = box(g, 6.6, 0.12, 2.1, M.roof, 0, 2.88, 3.55);
  porch.rotation.x = 0.16;
  return { group: g, glass };
}
