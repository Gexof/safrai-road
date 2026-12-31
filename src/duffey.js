// منظر Duffey Lake Road: بحيرة Seton الفيروزي، الجبال الصخرية، منحنى الـ U، الصنوبر، والطين
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { branches, groundAt } from "./world.js";
import { segDist } from "./network.js";
import { duffeyBranch, LAKE, LOOKOUT } from "./duffeyMap.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { materials, bench, cabin, campfire, box, cyl, add, mat } from "./kit.js";

const AUTUMN = true; // false = صيف، شجر الحور أخضر
let seed = 99;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rand = (a, b) => a + rnd() * (b - a);
const smooth = THREE.MathUtils.smoothstep;
const vn = (x, y) => {
  const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
};

// ---------- الجبال ورا البحيرة: ميش واحد (draw call واحد) ----------
const X0 = -300, X1 = 800, Z0 = -1064, Z1 = -1299;
function fbm(x, y) {
  let sum = 0, amp = 0.55, f = 1;
  for (let o = 0; o < 5; o++) {
    sum += amp * (1 - Math.abs(2 * vn(x * f, y * f) - 1)) ** 2; // قمم حادة وأخاديد
    f *= 2.1;
    amp *= 0.5;
  }
  return sum;
}
function wallHeight(x, u) {
  const top = 165 + 70 * Math.exp(-(((x - 150) / 110) ** 2)) + 48 * Math.exp(-(((x - 450) / 120) ** 2)) - 45 * Math.exp(-(((x - 300) / 45) ** 2));
  const ends = smooth(x, X0, X0 + 130) * (1 - smooth(x, X1 - 130, X1));
  const warp = (vn(x * 0.012, u * 3) - 0.5) * 1.6;
  const rib = fbm(x * 0.014 + warp, u * 2.6 + warp * 0.5);
  return -3 + Math.pow(u, 0.9) * top * ends * (0.55 + 0.6 * rib) + (fbm(x * 0.07, u * 16) - 0.5) * 9 * Math.sin(u * Math.PI);
}

// خامة الصخر بتتحسب في الشيدر: طبقات، شقوق، وتلج. ولو فيه cliff_color.jpg بتتحط فوقيها
function rockMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, fog: false, side: THREE.DoubleSide });
  const cliff = { value: null }, useCliff = { value: 0 };
  new THREE.TextureLoader().load("/textures/cliff_color.jpg", (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    cliff.value = t;
    useCliff.value = 1;
  }, undefined, () => {});
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { cliff, useCliff });
    s.vertexShader = "varying vec3 vW; varying vec3 vN;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position; vN = normal;");
    s.fragmentShader = `varying vec3 vW; varying vec3 vN; uniform sampler2D cliff; uniform float useCliff;
      float mh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mh(i), mh(i + vec2(1,0)), f.x), mix(mh(i + vec2(0,1)), mh(i + 1.0), f.x), f.y); }
      float mf(vec2 p){ return mn(p) * 0.5 + mn(p * 2.7) * 0.3 + mn(p * 7.3) * 0.2; }
      ` + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        vec2 face = vec2(vW.x + vW.z * 0.4, vW.y);
        float strata = mn(vec2(vW.x * 0.006, vW.y * 0.16 + mn(vW.xz * 0.02) * 2.0));
        float grain = mf(face * 0.22), crack = 1.0 - smoothstep(0.02, 0.09, abs(mf(face * vec2(0.16, 0.045)) - 0.5));
        float steep = 1.0 - normalize(vN).y;
        diffuseColor.rgb *= (0.72 + 0.6 * grain) * (0.82 + 0.36 * strata) * (1.0 - 0.45 * crack * steep);
        if (useCliff > 0.5) diffuseColor.rgb *= texture2D(cliff, face / 28.0).rgb * 2.2;
        float snow = smoothstep(125.0, 175.0, vW.y + mf(vW.xz * 0.05) * 50.0) * smoothstep(0.86, 0.45, steep + (grain - 0.5) * 0.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88) * (0.85 + 0.25 * grain), snow);`);
  };
  return m;
}

// صنوبرة مرسومة على كرتين متقاطعتين (للبعيد)
export function pineCard() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#3d2e22";
  g.fillRect(61, 20, 5, 236);
  // فروع منفصلة بفراغات بينها، وإبر رفيعة
  for (let y = 10; y < 226; y += 7 + Math.random() * 4) {
    for (const side of [-1, 1]) {
      const len = (7 + (y / 226) * 52) * (0.6 + Math.random() * 0.5), drop = len * (0.22 + Math.random() * 0.2);
      for (let k = 0; k < len * 2.2; k++) {
        const t = Math.random(), x = 64 + side * len * t, by = y + drop * t + (Math.random() - 0.5) * 3;
        g.strokeStyle = `hsl(${90 + Math.random() * 35}, ${18 + Math.random() * 16}%, ${13 + Math.random() * 19}%)`;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, by);
        g.lineTo(x + side * (2 + Math.random() * 4), by + (Math.random() - 0.3) * 9);
        g.stroke();
      }
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const quads = [0, 1, 2].map((i) => new THREE.PlaneGeometry(4.6, 9).translate(0, 4.5, 0).rotateY((i * Math.PI) / 3).toNonIndexed());
  const geo = mergeGeometries(quads), n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); // إضاءة موحدة بدل وش منور ووش أسود
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 1 });
  return { geo, mat };
}

export function mountainWall() {
  const NX = 440, NZ = 130, pos = [], ix = [];
  for (let j = 0; j <= NZ; j++)
    for (let i = 0; i <= NX; i++) {
      const u = j / NZ, x = X0 + ((X1 - X0) * i) / NX;
      const z = Z0 + (Z1 - Z0) * u + (vn(x * 0.02, u * 5) - 0.5) * 40 * Math.min(1, u * 4);
      pos.push(x, wallHeight(x, u), z);
    }
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + NX + 1;
      ix.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, col = [], trees = [];
  const c = new THREE.Color(), haze = new THREE.Color(0x9fb3c4), rockA = new THREE.Color(0x857a70), rockB = new THREE.Color(0x4c4442), green = new THREE.Color(0x33462a);
  for (let v = 0; v < p.count; v++) {
    const x = p.getX(v), y = p.getY(v), z = p.getZ(v), flat = n.getY(v);
    const patch = vn(x * 0.04, y * 0.05 + 7);
    c.set(0x66594f).lerp(rockA, vn(x * 0.015, y * 0.11)).lerp(rockB, smooth(patch, 0.5, 0.8));
    for (const [fx, top, w] of [[95, 70, 34], [330, 92, 46], [520, 60, 30]]) {
      const half = w * (1 - y / top) + 3;
      const d = Math.abs(x - fx + Math.sin(y * 0.09) * 5);
      if (y < top && d < half + 6) c.lerp(rockA, 1 - smooth(d, half - 6, half + 6));
    }
    const wood = smooth(flat, 0.34, 0.62) * (1 - smooth(y + patch * 30, 55, 105));
    c.lerp(green, wood);
    if (wood > 0.55 && rnd() < 0.22) trees.push([x + rand(-1.5, 1.5), y, z + rand(-1.5, 1.5)]);
    c.lerp(haze, 0.1 + 0.12 * smooth(y, 20, 180));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, rockMaterial());
  const card = pineCard();
  card.mat.fog = false;
  card.mat.color.set(0xa9bcc4);
  const far = new THREE.InstancedMesh(card.geo, card.mat, trees.length), d = new THREE.Object3D();
  trees.forEach(([x, y, z], i) => {
    d.position.set(x, y - 1, z);
    d.rotation.set(0, i * 2.1, 0);
    d.scale.setScalar(rand(0.55, 1.05));
    d.updateMatrix();
    far.setMatrixAt(i, d.matrix);
  });
  far.userData.keep = true;
  return [mesh, far];
}

// ---------- أدوات الطريق ----------
function frames(path) {
  return path.map((p, i) => {
    const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, path.length - 1)];
    return { p, s: new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize() };
  });
}
function ribbon(rows, from, to, y, material) {
  const v = [], uv = [], ix = [];
  rows.forEach(({ p, s }, i) => {
    v.push(p.x + s.x * from, p.y + y, p.z + s.z * from, p.x + s.x * to, p.y + y, p.z + s.z * to);
    uv.push(0, i / 3, 1, i / 3);
    if (i) { const a = i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}
function instances(geo, material, list, shadow = true) {
  const im = new THREE.InstancedMesh(geo, material, list.length), d = new THREE.Object3D();
  list.forEach((o, i) => {
    d.position.set(o.x, o.y, o.z);
    d.rotation.set(0, o.r ?? 0, 0);
    d.scale.setScalar(o.s ?? 1);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    if (o.c) im.setColorAt(i, o.c);
  });
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.userData.keep = true;
  return im;
}

// ورق شجيرات
export function leafBush() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  for (let i = 0; i < 180; i++) {
    const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 56, v = 150 + Math.random() * 105;
    g.fillStyle = `rgb(${v * 0.75},${v},${v * 0.55})`;
    g.beginPath();
    g.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 4 + Math.random() * 4, 2 + Math.random() * 2, Math.random() * 3, 0, 6.3);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// استراحة على البحيرة: كوخ ومرسى وقوارب ونار، ومدق تراب من الطريق
function lakeStop(scene, road, solids) {
  const M = materials();
  let at = null;
  for (let x = 405; x <= 500 && !at; x += 5)
    for (let z = -915; z < -860; z += 3) {
      const y = groundAt(x, z);
      if (y > 1.2 && y < 9 && road.every((p) => Math.hypot(p.x - x, p.z - z) > 13)) { at = new THREE.Vector3(x, y, z); break; }
    }
  if (!at) return;
  const g = new THREE.Group();
  g.position.copy(at);
  g.rotation.y = Math.PI; // وشه للبحيرة
  cabin(g);
  campfire(g, 5.5, 3);
  bench(g, 5.5, 0.6);
  scene.add(g);
  solids.push({ x: at.x, y: at.y, z: at.z, r: 3.8 });
  let z = at.z - 6;
  while (z > at.z - 40 && groundAt(at.x, z) > 0.6) z -= 2;
  for (let i = 0; i < 8; i++) {
    box(scene, 2.2, 0.18, 1.9, M.wood, at.x, 0.75, z - i * 1.95);
    for (const s of [-1, 1]) cyl(scene, 0.14, 0.14, 3, M.dark, at.x + s * 1.15, -0.4, z - i * 1.95, 8);
  }
  for (const [dx, dz, color] of [[2.6, -9, 0xb5412f], [-2.7, -12, 0x2f6d8a]]) {
    const hull = add(scene, new THREE.SphereGeometry(1, 20, 10, 0, 6.29, Math.PI / 2, Math.PI / 2), mat(color, { side: THREE.DoubleSide }), at.x + dx, 0.72, z + dz);
    hull.scale.set(0.6, 0.45, 2.2);
  }
}

// موديلات الصنوبر والحور (متولّدة بمكتبة ez-tree، رخصة MIT)
export async function loadTrees() {
  const loader = new GLTFLoader(), out = {};
  for (const name of ["pine", "aspen"]) {
    try {
      const { scene } = await loader.loadAsync(`/models/${name}.glb`);
      const parts = [scene.getObjectByName("Trunk"), scene.getObjectByName("Foliage")];
      for (const p of parts) p.material.map && (p.material.map.anisotropy = 8);
      parts[1].material.alphaTest = 0.22; // الورق ما يختفيش من بعيد
      if (name === "aspen") parts[1].material.color.setRGB(1.7, 1.25, 0.25); // أصفر خريف دهبي
      out[name] = parts;
    } catch (e) {
      console.warn("موديل الشجر ما اتحمّلش:", name, e);
    }
  }
  return out;
}

export function createDuffey(scene, trees = {}) {
  const solids = [];
  const road = branches.find((b) => b.pts === duffeyBranch.pts).path;
  const rows = frames(road);
  const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, ...extra });

  // البعيد كله في جروب واحد بيتخفي وأنت في باقي الخريطة
  const backdrop = new THREE.Group();
  backdrop.add(...mountainWall());
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x128a86, roughness: 0.22, metalness: 0.15, fog: false }));
  lake.scale.set(LAKE.rx * 1.18, 1, LAKE.rz * 1.18);
  lake.position.set(LAKE.x, 0.35, LAKE.z);
  const wc = document.createElement("canvas");
  wc.width = wc.height = 128;
  const wg = wc.getContext("2d"), img = wg.createImageData(128, 128), k = (Math.PI * 2) / 128;
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++)
      img.data.set([128 + 30 * Math.sin(k * (3 * x + 2 * y)) + 18 * Math.sin(k * (9 * x - 5 * y)), 128 + 30 * Math.cos(k * (2 * x - 5 * y)) + 18 * Math.sin(k * (7 * x + 11 * y)), 255, 255], (y * 128 + x) * 4);
  wg.putImageData(img, 0, 0);
  const ripples = new THREE.CanvasTexture(wc);
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping;
  ripples.repeat.set(40, 16);
  lake.material.normalMap = ripples;
  lake.material.roughness = 0.12;
  backdrop.add(lake);
  scene.add(backdrop);

  // خطين صفر في النص
  const yellow = std(0xe0a91c, { polygonOffset: true, polygonOffsetFactor: -2 });
  for (const at of [-0.1, 0.1]) scene.add(ribbon(rows, at - 0.092, at + 0.092, 0.27, yellow));

  // حاجز خرسانة على برّه منحنى الـ U
  const posts = [], rails = [];
  let last = null;
  rows.forEach(({ p, s }) => {
    if (p.x < 180 || p.x > 325 || p.z > -684 || p.z < -760) { last = null; return; }
    const side = (p.x + s.x - 250) ** 2 + (p.z + s.z + 760) ** 2 > (p.x - 250) ** 2 + (p.z + 760) ** 2 ? 5.5 : -5.5;
    const q = new THREE.Vector3(p.x + s.x * side, p.y, p.z + s.z * side);
    posts.push({ x: q.x, y: q.y + 0.5, z: q.z });
    solids.push({ x: q.x, y: q.y, z: q.z, r: 0.35 });
    if (last) {
      const d = q.clone().sub(last), mid = last.clone().lerp(q, 0.5);
      rails.push({ mid, yaw: Math.atan2(d.x, d.z), len: d.length(), pitch: -Math.asin(d.y / d.length()) });
    }
    last = q;
  });
  const concrete = std(0xd6d3ca);
  scene.add(instances(new THREE.BoxGeometry(0.3, 1, 0.3), concrete, posts));
  const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.34, 1), concrete, rails.length), d = new THREE.Object3D();
  rails.forEach((r, i) => {
    d.position.copy(r.mid).y += 0.78;
    d.rotation.set(r.pitch, r.yaw, 0, "YXZ");
    d.scale.set(1, 1, r.len);
    d.updateMatrix();
    rail.setMatrixAt(i, d.matrix);
  });
  rail.userData.keep = true;
  scene.add(rail);

  // مكان فاضي للشجر: على أرض ناشفة وبعيد عن الطرق
  const paths = branches.map((b) => b.path);
  const nearRoad = (x, z) => paths.some((path) => path.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 100));
  const spot = (x, z) => {
    const y = groundAt(x, z);
    if (y < 1.4 || nearRoad(x, z)) return null;
    if (Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < 34) return null;
    if (Math.abs(x - LOOKOUT.x) < 45 && z < LOOKOUT.z && z > -690) return { y, low: true }; // المنظر من المطلة يفضل مفتوح
    return { y };
  };

  // صنوبر من نفس موديلات الغابة
  const kinds = new Map();
  for (const o of scene.children) {
    const m = o.isInstancedMesh && /^(.+)_(Trunk|Foliage|Branches)$/.exec(o.name);
    if (!m || !o.count) continue;
    if (!kinds.has(m[1])) kinds.set(m[1], new Map());
    if (!kinds.get(m[1]).has(m[2])) kinds.get(m[1]).set(m[2], o);
  }
  const models = [...kinds.values()].filter((k) => k.has("Trunk") && k.has("Foliage"));
  if (models.length) {
    const lists = models.map(() => []);
    let count = 0;
    for (let t = 0; t < 20000 && count < 650; t++) {
      const x = rand(0, 500), z = rand(-925, -520);
      const inU = x > 196 && x < 304 && z < -700 && z > -860;
      if (inU || vn(x * 0.03, z * 0.03) < 0.38) continue;
      const q = spot(x, z);
      if (!q || !paths.some((path) => path.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 2500))) continue; // الموديلات الحقيقية جنب الطريق بس
      lists[(rnd() * models.length) | 0].push({ x, y: q.y - 0.3, z, r: rand(0, 6.28), s: q.low ? rand(0.2, 0.3) : rand(0.45, 0.8) });
      count++;
    }
    const m = new THREE.Matrix4(), v = new THREE.Vector3(), col = new THREE.Color();
    models.forEach((parts, k) => {
      parts.get("Trunk").getMatrixAt(0, m);
      const base = v.setFromMatrixScale(m).y;
      for (const [name, src] of parts) {
        if (!lists[k].length) continue;
        const list = lists[k].map((o) => {
          if (src.instanceColor) src.getColorAt(0, col);
          return { ...o, s: o.s * base, c: src.instanceColor ? col.clone() : null };
        });
        const im = instances(src.geometry, src.material, list);
        if (name === "Trunk") im.userData.solid = "trunk";
        scene.add(im);
      }
    });
  }

  // الغابة البعيدة عن الطريق: كروت مرسومة
  const card = pineCard();
  const pines = [];
  for (let t = 0; t < 14000 && pines.length < 2400; t++) {
    const x = rand(-10, 570), z = rand(-920, -430);
    if ((x > 192 && x < 308 && z < -695 && z > -865 && vn(x * 0.09, z * 0.09) < 0.62) || vn(x * 0.028, z * 0.028) < 0.36) continue;
    const q = spot(x, z);
    if (!q) continue;
    pines.push({ x, y: q.y - 0.4, z, r: rand(0, 6.28), s: q.low ? rand(0.25, 0.45) : rand(0.7, 1.45), c: new THREE.Color().setScalar(rand(0.8, 1.25)) });
  }
  // القريب من الطريق موديل حقيقي، والبعيد كروت
  const near = (p) => trees.pine && paths.some((path) => path.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 32 * 32));
  const close = pines.filter(near), far = pines.filter((p) => !close.includes(p));
  const forestMesh = instances(card.geo, card.mat, far);
  forestMesh.userData.solid = "trunk";
  scene.add(forestMesh);
  if (close.length) {
    const sized = close.map((p) => ({ ...p, s: p.s * 0.95, c: new THREE.Color().setScalar(rand(0.85, 1.15)) }));
    trees.pine.forEach((part, i) => {
      const mesh = instances(part.geometry, part.material, sized);
      if (i === 0) mesh.userData.solid = "trunk";
      scene.add(mesh);
    });
  }

  // شجر الحور الدهبي جوه الـ U (low poly: حوالي ١٠٠ مثلث للشجرة)
  const paint = (geo, hex) => {
    const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex);
    g.deleteAttribute("uv");
    g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  // ورق صغير مرسوم على كروت كتير
  const lc = document.createElement("canvas");
  lc.width = lc.height = 128;
  const lg = lc.getContext("2d");
  for (let i = 0; i < 230; i++) {
    const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 56;
    lg.fillStyle = AUTUMN ? `hsl(${34 + rnd() * 16}, 78%, ${40 + rnd() * 22}%)` : `hsl(${75 + rnd() * 25}, 45%, ${28 + rnd() * 18}%)`;
    lg.beginPath();
    lg.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 3 + rnd() * 4, 2 + rnd() * 3, rnd() * 3, 0, 6.3);
    lg.fill();
  }
  const leafMap = new THREE.CanvasTexture(lc);
  leafMap.colorSpace = THREE.SRGBColorSpace;
  const cards = [];
  for (let i = 0; i < 30; i++) {
    const y = rand(2.8, 7), w = 1.25 * (1 - Math.abs(y - 4.6) / 4.2);
    cards.push(new THREE.PlaneGeometry(1.5, 1.5).toNonIndexed().rotateX(rand(-0.8, 0.8)).rotateY(rand(0, 6.28)).translate(rand(-w, w), y, rand(-w, w)));
  }
  const crown = mergeGeometries(cards), cn = crown.attributes.normal;
  for (let i = 0; i < cn.count; i++) cn.setXYZ(i, 0, 1, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.07, 0.17, 5.6, 7).translate(0, 2.8, 0);
  const aspens = [];
  for (let t = 0; t < 1200 && aspens.length < 140; t++) {
    const x = rand(204, 297), z = rand(-850, -710);
    const q = vn(x * 0.06, z * 0.06) > 0.38 && spot(x, z);
    if (q) aspens.push({ x, y: q.y - 0.2, z, r: rand(0, 6.28), s: rand(0.6, 1.15) });
  }
  if (trees.aspen) {
    const sized = aspens.map((a) => ({ ...a, s: a.s * 0.82 }));
    trees.aspen.forEach((part, i) => {
      const mesh = instances(part.geometry, part.material, sized);
      if (i === 0) mesh.userData.solid = "trunk";
      scene.add(mesh);
    });
  } else {
    const trunks = instances(trunkGeo, std(0xd8d2c0), aspens);
    trunks.userData.solid = "trunk";
    scene.add(trunks, instances(crown, new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }), aspens));
  }

  // شجيرات وصخور على المنحدرات
  const bushes = [], stones = [];
  for (let t = 0; t < 2500; t++) {
    const x = rand(20, 470), z = rand(-915, -560), q = spot(x, z);
    if (!q) continue;
    if (bushes.length < 450 && t % 3) bushes.push({ x, y: q.y + 0.15, z, r: rand(0, 6), s: rand(0.3, 0.9), c: new THREE.Color(rnd() < 0.25 ? 0xd8b45a : 0x86a85a) });
    else if (stones.length < 260 && vn(x * 0.05, z * 0.05) > 0.5) stones.push({ x, y: q.y, z, r: rand(0, 6), s: rand(0.2, 1.1) ** 2 + 0.2 });
  }
  const bushCards = [];
  for (let i = 0; i < 22; i++)
    bushCards.push(new THREE.PlaneGeometry(0.9, 0.9).toNonIndexed().rotateX(rand(-1, 1)).rotateY(rand(0, 6.28)).translate(rand(-0.6, 0.6), rand(0, 0.7), rand(-0.6, 0.6)));
  const bush = mergeGeometries(bushCards), bn = bush.attributes.normal;
  for (let i = 0; i < bn.count; i++) bn.setXYZ(i, 0, 1, 0);
  let rock = new THREE.IcosahedronGeometry(1, 3);
  const rp = rock.attributes.position, tmp = new THREE.Vector3();
  for (let i = 0; i < rp.count; i++) {
    tmp.fromBufferAttribute(rp, i);
    tmp.multiplyScalar(0.75 + 0.55 * vn(tmp.x * 1.8 + tmp.z, tmp.y * 2.1 - tmp.z));
    rp.setXYZ(i, tmp.x * 1.2, tmp.y * 0.7, tmp.z);
  }
  rock.deleteAttribute("normal");
  rock.deleteAttribute("uv");
  rock = mergeVertices(rock);
  rock.computeVertexNormals();
  rock.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: rock.attributes.position.count }, (_, i) => {
    const a = rock.attributes.position;
    return [a.getX(i) * 0.6 + a.getZ(i) * 0.3, a.getY(i) * 0.6];
  }).flat(), 2));
  const stoneMap = materials().stone;
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb8aea2, map: stoneMap.map, normalMap: stoneMap.normalMap, roughness: 1 });
  scene.add(
    instances(bush, new THREE.MeshStandardMaterial({ map: leafBush(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }), bushes, false),
    instances(rock, stoneMat, stones),
  );

  lakeStop(scene, road, solids);

  // المطلة: سور خشب وكرسيين
  const M = materials(), view = new THREE.Group();
  view.position.set(LOOKOUT.x, groundAt(LOOKOUT.x, LOOKOUT.z), LOOKOUT.z);
  const part = (w, h, dp, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), M.wood);
    b.position.set(x, y, z);
    b.castShadow = true;
    view.add(b);
  };
  for (let x = -6; x <= 6; x += 2) {
    const y = groundAt(LOOKOUT.x + x, LOOKOUT.z - 10) - view.position.y;
    part(0.14, 0.9, 0.14, x, y + 0.45, -10);
  }
  const fy = groundAt(LOOKOUT.x, LOOKOUT.z - 10) - view.position.y;
  part(12.2, 0.1, 0.12, 0, fy + 0.9, -10);
  bench(view, -3, -2, Math.PI);
  bench(view, 3, -2, Math.PI);
  scene.add(view);

  return {
    solids,
    update(camera) {
      backdrop.visible = camera.position.z < -350;
    },
  };
}
