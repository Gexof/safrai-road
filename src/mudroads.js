// مدق الغابة: طين بأخاديد حقيقية ومعديات، وبعده طريق رملي وسط صفوف صنوبر
import * as THREE from "three";
import { road, branches, groundAt } from "./world.js";
import { river, segDist } from "./network.js";
import { clump, swayMaterial } from "./life.js";

const rand = (a, b) => a + Math.random() * (b - a);
const hash = (n) => ((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1;
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash(a * 57 + b * 131);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
};
const bell = (d, w) => Math.exp(-(d * d) / (w * w));
const BASE = 0.34, WATER = 0.245, HALF = 3.6;

// ارتفاع سطح الطين فوق خط الطريق. s المسافة على الطريق، l يمين/شمال
function shape(s, l, sandy, pools) {
  const k = sandy ? 0.3 : 1, deep = 0.2 + noise(s * 0.11, 3) * 0.7 + noise(s * 0.45, 8) * 0.45;
  let h = 0;
  for (const [at, depth, width] of [[-0.92, 0.14, 0.26], [0.92, 0.14, 0.26], [-2.05, 0.08, 0.2], [1.85, 0.07, 0.22]]) {
    const c = at + (noise(s * 0.09, at * 9) - 0.5) * 0.7;
    h -= depth * k * deep * bell(l - c, width);
    h += depth * 0.45 * k * (bell(l - c - width * 1.7, 0.14) + bell(l - c + width * 1.7, 0.14)) * noise(s * 1.9, at * 5 + l * 3);
  }
  for (const p of pools) h -= p.depth * bell(Math.hypot((s - p.s) / p.long, (l - p.l) / p.wide), 1);
  h += (noise(s * 1.3, l * 1.6) - 0.5) * 0.06 * k + (noise(s * 5, l * 5) - 0.5) * 0.028;
  return Math.max(-0.17, h);
}

function surfaceMaterial(sandy) {
  const loader = new THREE.TextureLoader();
  const tex = (f, color) => {
    const t = loader.load("/textures/" + f);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({
    map: tex("mud_color.jpg", true), normalMap: tex("mud_normal.jpg"), normalScale: new THREE.Vector2(1.5, 1.5),
    color: sandy ? 0xffffff : 0xd2ae8c, roughness: 0.85,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = "attribute vec3 track; varying vec3 vT;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvT = track;");
    s.fragmentShader = "varying vec3 vT;\n" + s.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        ${sandy ? "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.46, 0.18), 0.82) * (0.9 + diffuseColor.g);" : ""}
        // نقشة الكاوتش جوه الأخاديد
        float inRut = max(exp(-pow((abs(vT.y) - 0.92) / 0.22, 2.0)), 0.6 * exp(-pow((abs(vT.y) - 1.95) / 0.18, 2.0)));
        float tread = smoothstep(0.15, 0.55, sin(vT.x * 24.0 + abs(abs(vT.y) - 0.92) * 22.0));
        diffuseColor.rgb *= 1.0 - inRut * tread * ${sandy ? "0.16" : "0.38"};
        float damp = smoothstep(0.02, -0.07, vT.z);
        diffuseColor.rgb *= 1.0 - damp * 0.32;
        // حافة متعرجة بدل خط مستقيم
        float ragged = sin(vT.x * 2.7 + vT.y) * 0.22 + sin(vT.x * 7.3) * 0.12 + sin(vT.x * 17.0 + vT.y * 9.0) * 0.08;
        if (abs(vT.y) + ragged > 3.3) discard;`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${sandy ? "0.6" : "0.3"}, smoothstep(0.01, -0.07, vT.z));`);
  };
  m.customProgramCacheKey = () => "track" + sandy;
  return m;
}

// صفوف الشجر من نفس موديلات الغابة
function forestKinds(scene) {
  const kinds = new Map();
  for (const o of scene.children) {
    const m = o.isInstancedMesh && /^(.+)_(Trunk|Foliage|Branches)$/.exec(o.name);
    if (!m || !o.count) continue;
    if (!kinds.has(m[1])) kinds.set(m[1], new Map());
    if (!kinds.get(m[1]).has(m[2])) kinds.get(m[1]).set(m[2], o);
  }
  return [...kinds.values()].filter((k) => k.has("Trunk") && k.has("Foliage"));
}

function place(scene, geo, mat, list, { solid, shadow = true } = {}) {
  if (!list.length) return;
  const im = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D();
  list.forEach((o, i) => {
    d.position.set(o.x, o.y, o.z);
    d.rotation.set(0, o.r, 0);
    d.scale.set(o.s, o.sy ?? o.s, o.s);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    if (o.c) im.setColorAt(i, o.c);
  });
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.userData.keep = true;
  if (solid) im.userData.solid = solid;
  scene.add(im);
}

// ورق عريض لتحت الشجر
function leafyPlant() {
  const pos = [], nor = [], col = [], ix = [], c = new THREE.Color(), e = new THREE.Euler(), v = new THREE.Vector3();
  for (let i = 0; i < 34; i++) {
    const a = rand(0, 6.28), r = rand(0.05, 0.5), h = rand(0.12, 0.85) * (1 - r * 0.5), w = rand(0.07, 0.13), base = pos.length / 3;
    e.set(rand(-0.5, 0.5), -a, rand(-0.6, 0.1), "YXZ");
    c.setHSL(rand(0.24, 0.3), rand(0.5, 0.65), rand(0.12, 0.24));
    for (const [x, y, z] of [[-0.12, 0, 0], [0, 0.015, w], [0.17, -0.01, 0], [0, 0.015, -w]]) {
      v.set(x, y, z).applyEuler(e);
      pos.push(Math.cos(a) * r + v.x, h + v.y, Math.sin(a) * r + v.z);
      nor.push(0, 1, 0);
      col.push(c.r, c.g, c.b);
    }
    ix.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(ix);
  return g;
}

export function createMudRoads(scene, { dirtMesh, clearings = [] }) {
  const track = branches.find((b) => b.type === "dirt");
  if (!track) return { meshes: [] };
  if (dirtMesh) dirtMesh.visible = false; // يفضل للفيزياء بس
  const paved = [...road, ...branches.filter((b) => b.type === "asphalt").flatMap((b) => b.path)];
  const nearPaved = (x, z) => paved.reduce((d, p) => Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2), 1e9) ** 0.5;

  // نقط كل ربع متر على المدق
  const curve = new THREE.CatmullRomCurve3(track.path), length = curve.getLength(), STEP = 0.25;
  const rows = curve.getSpacedPoints(Math.ceil(length / STEP)).map((p, i, all) => {
    const a = all[Math.max(i - 1, 0)], b = all[Math.min(i + 1, all.length - 1)];
    return { p, side: new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize(), s: i * STEP };
  });
  const split = length * 0.55; // أول جزء طين، والباقي رملي
  const pools = [];
  for (let s = 14; s < length - 14; s += s < split ? rand(5, 13) : rand(18, 34))
    pools.push({ s, l: (Math.random() < 0.5 ? -0.92 : 0.92) + rand(-0.4, 0.4), long: rand(1, 3.4), wide: rand(0.4, 1.15), depth: rand(0.08, 0.15) });

  const COLS = 56, CHUNK = 80, meshes = [];
  const mats = [surfaceMaterial(false), surfaceMaterial(true)];
  const water = new THREE.MeshStandardMaterial({ color: 0x4a3315, roughness: 0.06, transparent: true, opacity: 0.95, envMapIntensity: 0.4, depthWrite: false });
  for (let from = 0; from < rows.length - 1; from += CHUNK) {
    const part = rows.slice(from, from + CHUNK + 1), mid = part[part.length >> 1];
    if (segDist(mid.p.x, mid.p.z, river) < 24) continue; // الكوبري الخشب زي ما هو
    const sandy = mid.s > split;
    const near = pools.filter((p) => p.s > part[0].s - 6 && p.s < part[part.length - 1].s + 6);
    const pos = [], uv = [], info = [], ix = [], wv = [], wi = [];
    part.forEach((r, i) => {
      // عند الأسفلت وعند الأطراف السطح بينزل ويتساوى
      const fade = THREE.MathUtils.smoothstep(nearPaved(r.p.x, r.p.z), 5.5, 11) * Math.min(1, r.s / 5, (length - r.s) / 5);
      for (let c = 0; c <= COLS; c++) {
        const l = (c / COLS) * 2 * HALF - HALF;
        const edge = THREE.MathUtils.smoothstep(Math.abs(l) + (noise(r.s * 0.8, l) - 0.5) * 0.7, HALF - 1, HALF - 0.1);
        const h = shape(r.s, l, sandy, near) * fade * (1 - edge);
        const y = THREE.MathUtils.lerp(0.17, THREE.MathUtils.lerp(BASE, 0.15, edge), fade);
        const x = r.p.x + r.side.x * l, z = r.p.z + r.side.z * l;
        pos.push(x, r.p.y + y + h, z);
        uv.push(x / 3, z / 3);
        info.push(r.s, l, h);
      }
      wv.push(r.p.x - r.side.x * 2.6, r.p.y + WATER, r.p.z - r.side.z * 2.6, r.p.x + r.side.x * 2.6, r.p.y + WATER, r.p.z + r.side.z * 2.6);
      if (i) {
        for (let c = 0; c < COLS; c++) {
          const a = (i - 1) * (COLS + 1) + c, b = a + COLS + 1;
          ix.push(a, b, a + 1, a + 1, b, b + 1);
        }
        const a = (i - 1) * 2;
        if (fade > 0.98) wi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("track", new THREE.Float32BufferAttribute(info, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(COLS >> 1) < 0) {
      ix.reverse();
      g.setIndex(ix);
      g.computeVertexNormals();
    }
    const mesh = new THREE.Mesh(g, mats[sandy ? 1 : 0]);
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(wv, 3));
    wg.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from({ length: wv.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    wg.setIndex(wi);
    water.side = THREE.DoubleSide;
    scene.add(new THREE.Mesh(wg, water));
  }

  // الغابة على الجنبين
  const kinds = forestKinds(scene), trees = kinds.map(() => []), plants = [], grass = [];
  const free = (x, z, gap) => segDist(x, z, river) > 14 && nearPaved(x, z) > 7 && segDist(x, z, track.path) > gap &&
    !clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  const add = (list, r, off, o) => {
    const x = r.p.x + r.side.x * off + rand(-0.6, 0.6), z = r.p.z + r.side.z * off + rand(-0.6, 0.6), y = groundAt(x, z);
    if (y > 1.2 && free(x, z, Math.min(Math.abs(off) - 1, o.gap))) list.push({ x, y: y - (o.sink ?? 0.05), z, r: rand(0, 6.28), ...o });
  };
  rows.forEach((r, i) => {
    const sandy = r.s > split;
    if (i % 3 === 0)
      for (const side of [-1, 1]) {
        if (!sandy) for (let k = 0; k < 3; k++) add(plants, r, side * (3.6 + Math.random() ** 1.6 * 6), { s: rand(0.6, 1.5), gap: 3.2 });
        for (let k = 0; k < 4; k++) {
          const dry = sandy && Math.random() < 0.65;
          add(grass, r, side * rand(3.2, sandy ? 8 : 6), { s: rand(1, 1.7), sy: rand(1, sandy ? 1.9 : 1.6), gap: 2.9, c: new THREE.Color().setRGB(dry ? 2.6 : 1.1, dry ? 1.8 : 1.4, dry ? 0.7 : 0.7) });
        }
      }
    if (!kinds.length) return;
    if (sandy) {
      // صفوف مزروعة بانتظام
      if (i % 14 === 0)
        for (const side of [-1, 1])
          for (const off of [7, 11, 15]) add(trees[0], r, side * off, { s: rand(0.8, 1.05), gap: 6, sink: 0.2 });
    } else if (i % 9 === 0)
      for (const side of [-1, 1]) {
        const k = (Math.random() * kinds.length) | 0;
        add(trees[k], r, side * rand(5.5, 9), { s: rand(0.75, 1.15), gap: 4.8, sink: 0.2 });
        if (Math.random() < 0.8) add(trees[(k + 1) % kinds.length], r, side * rand(10, 18), { s: rand(0.8, 1.25), gap: 8, sink: 0.2 });
      }
  });
  const m = new THREE.Matrix4(), size = new THREE.Vector3();
  kinds.forEach((parts, k) => {
    parts.get("Trunk").getMatrixAt(0, m);
    const base = size.setFromMatrixScale(m).y;
    const list = trees[k].map((t) => ({ ...t, s: t.s * base }));
    for (const [name, src] of parts) place(scene, src.geometry, src.material, list, { solid: name === "Trunk" ? "trunk" : null });
  });
  place(scene, leafyPlant(), swayMaterial(), plants);
  place(scene, clump(), swayMaterial(), grass, { shadow: false });
  return { meshes };
}
