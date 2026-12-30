// منظر Duffey Lake Road: بحيرة Seton الفيروزي، الجبال الصخرية، منحنى الـ U، الصنوبر، والطين
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { branches, groundAt } from "./world.js";
import { segDist } from "./network.js";
import { duffeyBranch, LAKE, LOOKOUT } from "./duffeyMap.js";
import { materials, bench } from "./kit.js";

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
function wallHeight(x, u) {
  const top = 165 + 70 * Math.exp(-(((x - 150) / 110) ** 2)) + 48 * Math.exp(-(((x - 450) / 120) ** 2)) - 45 * Math.exp(-(((x - 300) / 45) ** 2));
  const ends = smooth(x, X0, X0 + 130) * (1 - smooth(x, X1 - 130, X1));
  const rib = 1 - Math.abs(2 * vn(x * 0.035 + u * 1.5, u * 2) - 1); // ضلوع وأخاديد
  const fine = vn(x * 0.11, u * 14) - 0.5;
  return -3 + Math.pow(u, 0.85) * top * ends * (0.68 + 0.42 * rib) + fine * 13 * Math.sin(u * Math.PI);
}
function mountainWall() {
  const NX = 170, NZ = 46, pos = [], ix = [];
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
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  indexed.setIndex(ix);
  const g = indexed.toNonIndexed(); // وشوش مسطحة = صخر حاد
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, col = [], trees = [];
  const c = new THREE.Color(), haze = new THREE.Color(0x9fb3c4);
  for (let f = 0; f < p.count; f += 3) {
    const x = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3, y = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3,
      z = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3, flat = n.getY(f);
    const band = vn(x * 0.015, y * 0.11), patch = vn(x * 0.04, y * 0.05 + 7);
    c.set(0x5b514f).lerp(new THREE.Color(0x857770), band).lerp(new THREE.Color(0x3d3639), smooth(patch, 0.55, 0.75));
    // مراوح الحصى: خطوط فاتحة نازلة لحد المية
    for (const [fx, top, w] of [[95, 70, 34], [330, 92, 46], [520, 60, 30]]) {
      const half = w * (1 - y / top) + 3;
      if (y < top && Math.abs(x - fx + Math.sin(y * 0.09) * 5) < half) c.set(0x9d9187).offsetHSL(0, 0, (vn(x * 0.3, y * 0.2) - 0.5) * 0.1);
    }
    if (flat > 0.56 && y < 80 && patch < 0.45) {
      c.set(0x3e5230).offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
      if (rnd() < 0.3) trees.push([x, y, z]);
    } else if (y < 30 && vn(x * 0.03, 3) > 0.55) {
      c.set(0x34492c);
      if (rnd() < 0.5) trees.push([x, y, z]);
    }
    c.lerp(haze, 0.16 + 0.14 * smooth(y, 20, 180)); // منظور جوي ثابت بدل الضباب
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, fog: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat);
  // شجر بعيد: مخاريط مدموجة كلها في ميش واحد
  const cone = new THREE.ConeGeometry(1.5, 6, 5, 1, true).translate(0, 2.6, 0).toNonIndexed();
  cone.deleteAttribute("uv");
  const tint = new THREE.Color(0x2c4228).lerp(haze, 0.18);
  cone.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: cone.attributes.position.count }, () => [tint.r, tint.g, tint.b]).flat(), 3));
  const far = trees.length ? new THREE.Mesh(mergeGeometries(trees.map(([x, y, z]) => cone.clone().scale(1, rand(0.7, 1.3), 1).translate(x, y - 1, z))), mat) : null;
  return far ? [mesh, far] : [mesh];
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

export function createDuffey(scene) {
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
    if (Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < 14) return null;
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
    for (let t = 0; t < 6000 && count < 300; t++) {
      const x = rand(0, 500), z = rand(-925, -520);
      const inU = x > 196 && x < 304 && z < -700 && z > -860;
      if (inU || vn(x * 0.03, z * 0.03) < 0.38) continue;
      const q = spot(x, z);
      if (!q) continue;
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

  // الغابة الكثيفة: صنوبر low poly (١٨ مثلث للشجرة) في InstancedMesh واحد بيتقسّم مربعات
  const tier = (r, h, y, hex) => {
    const g = new THREE.ConeGeometry(r, h, 6, 1, true).translate(0, y, 0).toNonIndexed(), c = new THREE.Color(hex);
    g.deleteAttribute("uv");
    g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  const pine = mergeGeometries([tier(1.9, 4, 2.6, 0x2a4327), tier(1.45, 3.4, 4.5, 0x34502d), tier(1, 2.8, 6.3, 0x3f5c33)]);
  const pines = [];
  for (let t = 0; t < 12000 && pines.length < 2200; t++) {
    const x = rand(-10, 510), z = rand(-920, -520);
    if ((x > 192 && x < 308 && z < -695 && z > -865 && vn(x * 0.09, z * 0.09) < 0.62) || vn(x * 0.028, z * 0.028) < 0.36) continue;
    const q = spot(x, z);
    if (!q) continue;
    pines.push({ x, y: q.y - 0.4, z, r: rand(0, 6.28), s: q.low ? rand(0.25, 0.45) : rand(0.6, 1.35), c: new THREE.Color().setScalar(rand(0.75, 1.2)) });
  }
  const forestMesh = instances(pine, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide }), pines);
  forestMesh.userData.solid = "trunk";
  scene.add(forestMesh);

  // شجر الحور الدهبي جوه الـ U (low poly: حوالي ١٠٠ مثلث للشجرة)
  const paint = (geo, hex) => {
    const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex);
    g.deleteAttribute("uv");
    g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  const leaf = AUTUMN ? [0xd99a1e, 0xe8b530, 0xc98a18] : [0x6f9436, 0x7fa540, 0x5d8230];
  const aspen = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.12, 0.2, 4, 5).translate(0, 2, 0), 0xd8d2c0),
    ...[[0, 4, 0, 1.6], [0.2, 5.5, 0.1, 1.2], [-0.1, 6.7, 0, 0.8]].map(([x, y, z, r], i) =>
      paint(new THREE.IcosahedronGeometry(r, 0).scale(1, 1.35, 1).translate(x, y, z), leaf[i])),
  ]);
  const aspens = [];
  for (let t = 0; t < 1200 && aspens.length < 140; t++) {
    const x = rand(204, 297), z = rand(-850, -710);
    const q = vn(x * 0.06, z * 0.06) > 0.38 && spot(x, z);
    if (q) aspens.push({ x, y: q.y - 0.2, z, r: rand(0, 6.28), s: rand(0.6, 1.15) });
  }
  const leafMat = std(0xffffff, { vertexColors: true, flatShading: true });
  const grove = instances(aspen, leafMat, aspens);
  grove.userData.solid = "trunk";
  scene.add(grove);

  // شجيرات وصخور على المنحدرات
  const bushes = [], stones = [];
  for (let t = 0; t < 2500; t++) {
    const x = rand(20, 470), z = rand(-915, -560), q = spot(x, z);
    if (!q) continue;
    if (bushes.length < 450 && t % 3) bushes.push({ x, y: q.y + 0.15, z, r: rand(0, 6), s: rand(0.3, 0.9), c: new THREE.Color(rnd() < 0.25 ? 0x9a8a45 : 0x4c5d31) });
    else if (stones.length < 260 && vn(x * 0.05, z * 0.05) > 0.5) stones.push({ x, y: q.y, z, r: rand(0, 6), s: rand(0.2, 1.1) ** 2 + 0.2 });
  }
  scene.add(
    instances(new THREE.IcosahedronGeometry(1, 0).scale(1, 0.65, 1), std(0xffffff, { flatShading: true }), bushes, false),
    instances(new THREE.DodecahedronGeometry(1, 0).scale(1.2, 0.7, 1), std(0x8b847b, { flatShading: true }), stones),
  );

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

  // الطين اللي على الطريق (الذراع اليمين) ومعاه برك مية
  const mudRows = rows.filter(({ p }) => p.x > 300 && p.z < -765 && p.z > -845);
  if (mudRows.length > 3) {
    const loader = new THREE.TextureLoader();
    const load = (f, srgb) => {
      const t = loader.load("/textures/" + f);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(2, 1);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const mud = std(0xb08a62, { map: load("mud_color.jpg", true), normalMap: load("mud_normal.jpg"), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    // أطراف متعرجة في الأول والآخر بدل خط مسطرة
    const end = ((mudRows.length - 1) / 3).toFixed(2);
    mud.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
        float across = vMapUv.x * 5.4;
        float ragged = 0.8 + 0.3 * sin(across * 1.3) + 0.18 * sin(across * 3.7 + 1.0) + 0.1 * sin(across * 9.0);
        if (min(vMapUv.y, ${end} - vMapUv.y) < ragged) discard;`);
    };
    scene.add(ribbon(mudRows, -5.4, 5.4, 0.3, mud));
    // برك: شكل مش منتظم، لونها بني وبتعكس شوية
    const water = std(0x6b4a24, { roughness: 0.15, envMapIntensity: 0.35, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    const puddle = new THREE.CircleGeometry(1, 28);
    const at = puddle.attributes.position;
    for (let i = 1; i < at.count; i++) {
      const a = Math.atan2(at.getY(i), at.getX(i)), r = 1 + 0.28 * Math.sin(a * 3) + 0.18 * Math.sin(a * 5 + 2);
      at.setXY(i, Math.cos(a) * r, Math.sin(a) * r);
    }
    puddle.rotateX(-Math.PI / 2);
    for (let i = 7; i < mudRows.length - 7; i += 3) {
      const { p, s } = mudRows[i], off = (i % 2 ? 1 : -1) * rand(0.8, 3);
      const m = new THREE.Mesh(puddle, water);
      m.position.set(p.x + s.x * off, p.y + 0.33, p.z + s.z * off);
      m.scale.set(rand(0.5, 1.2), 1, rand(1, 2.4));
      m.rotation.y = Math.atan2(-s.z, s.x);
      scene.add(m);
    }
  }

  return {
    solids,
    update(camera) {
      backdrop.visible = camera.position.z < -350;
    },
  };
}
