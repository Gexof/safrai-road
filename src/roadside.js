// حواف الطريق: عشب وزهور، كتف زلط وحصى، تشققات الأسفلت، أخاديد المدقات، وكراكيب الأرض
import * as THREE from "three";
import { road, branches, allRoadPoints, groundAt } from "./world.js";
import { river, segDist, desertAt } from "./network.js";
import { tracks } from "./regions.js";
import { materials } from "./kit.js";
import { clump, swayMaterial } from "./life.js";

const rand = (a, b) => a + Math.random() * (b - a);
const NOISE = `
float rHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1,0)), f.x), mix(rHash(i + vec2(0,1)), rHash(i + 1.0), f.x), f.y); }
`;
const vnoise = (x) => {
  const i = Math.floor(x), f = x - i, h = (n) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;
  return h(i) + (h(i + 1) - h(i)) * f * f * (3 - 2 * f);
};

// خانات للطرق عشان نعرف بسرعة: النقطة دي على أسفلت؟
function roadIndex() {
  const bins = new Map(), key = (x, z) => Math.floor(x / 12) + "," + Math.floor(z / 12);
  const lines = [[road, 5], ...branches.map((b) => [b.path, b.half]), ...tracks.map((t) => [t.map(([x, z]) => new THREE.Vector3(x, 0, z)), 2])];
  for (const [path, half] of lines)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6);
      for (let k = 0; k <= n; k++) {
        const k0 = key(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n);
        if (!bins.has(k0)) bins.set(k0, new Set());
        bins.get(k0).add([a, b, half]);
      }
    }
  // المسافة من حافة أقرب طريق (سالب = جوه الطريق)
  return (x, z) => {
    let best = 99;
    const cx = Math.floor(x / 12), cz = Math.floor(z / 12);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const [a, b, half] of bins.get(cx + i + "," + (cz + j)) ?? []) {
          const dx = b.x - a.x, dz = b.z - a.z;
          const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          best = Math.min(best, Math.hypot(a.x + dx * t - x, a.z + dz * t - z) - half);
        }
    return best;
  };
}

// بيمشي على مسار ويدّي نقطة كل step متر
function walk(path, step, fn) {
  let carry = 0, run = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    const s = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize();
    for (; carry < len; carry += step) {
      const t = carry / len;
      fn(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, s, run + carry);
    }
    carry -= len;
    run += len;
  }
}

function instances(scene, geo, mat, list, shadow) {
  const im = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D();
  list.forEach((o, i) => {
    d.position.set(o.x, o.y, o.z);
    d.rotation.set(o.tilt ?? 0, o.r, o.tilt ?? 0);
    d.scale.set(o.s, o.sy ?? o.s, o.s);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    if (o.c) im.setColorAt(i, o.c);
  });
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.userData.keep = true; // مكانها متحسوب هنا، optimize ما يشيلهاش
  im.layers.set(1);
  scene.add(im);
}

function flowerHead() {
  const pos = [], nor = [], ix = [];
  for (let f = 0; f < 6; f++) {
    const x = rand(-0.14, 0.14), z = rand(-0.14, 0.14), y = rand(0.26, 0.44), base = pos.length / 3;
    pos.push(x, y + 0.008, z);
    nor.push(0, 1, 0);
    for (let k = 0; k <= 5; k++) {
      const a = (k / 5) * 6.283;
      pos.push(x + Math.cos(a) * 0.035, y + (k % 2) * 0.012, z + Math.sin(a) * 0.035);
      nor.push(0, 1, 0);
      if (k) ix.push(base, base + k + 1, base + k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(ix);
  return g;
}

function vegetation(scene, edge, open) {
  const tufts = [], stems = [], heads = [];
  const petals = [0x8a6fd1, 0xf4f1e6, 0xf2df86].map((c) => new THREE.Color(c));
  const place = (x, z, list, o) => {
    const y = groundAt(x, z);
    if (y > 2 && y < 55 && edge(x, z) > 1 && open(x, z) && !desertAt(x, z)) list.push({ x, y: y - 0.03, z, r: rand(0, 6.28), ...o });
  };
  const lines = [[road, 5], ...branches.map((b) => [b.path, b.half]), ...tracks.map((t) => [t.map(([x, z]) => new THREE.Vector3(x, 0, z)), 2])];
  for (const [path, half] of lines)
    walk(path, 1, (x, y, z, s, run) => {
      for (const side of [-1, 1]) {
        const lush = 0.45 + vnoise(run * 0.07 + side * 40) * 1.1; // كثافة بتتغير على طول الطريق
        for (let k = 0; k < 6 * lush; k++) {
          // أكتف حاجة في أول مترين بعد الكتف، وبتخف لحد ٨ متر
          const d = 1 + (Math.random() < 0.65 ? Math.random() * 2 : 2 + Math.random() ** 1.5 * 5.5);
          const near = d < 3, dry = Math.random() < 0.3;
          place(x + s.x * (half + d) * side + rand(-0.5, 0.5), z + s.z * (half + d) * side + rand(-0.5, 0.5), tufts, {
            s: rand(0.8, 1.45) * (near ? 1.1 : 0.85), sy: rand(0.75, 1.65) * (near ? 1.05 : 0.8),
            c: new THREE.Color().setRGB(dry ? rand(2, 2.6) : rand(1.1, 1.6), dry ? rand(1.5, 1.8) : rand(1.1, 1.45), dry ? 0.7 : rand(0.6, 1)),
          });
        }
        // بقع زهور متباعدة
        if (vnoise(run * 0.06 + side * 90) > 0.55 && Math.random() < 0.3) {
          const d = half + rand(1.3, 4.5), cx = x + s.x * d * side, cz = z + s.z * d * side, c = petals[(Math.floor(run / 60) + (side > 0)) % 3];
          for (let k = 0; k < 11; k++) {
            const px = cx + rand(-1.1, 1.1), pz = cz + rand(-1.1, 1.1), o = { s: rand(1.05, 1.7), r: rand(0, 6.28) };
            place(px, pz, stems, { ...o, s: o.s * 0.55, sy: o.s * 0.75 });
            place(px, pz, heads, { ...o, c });
          }
        }
      }
    });
  instances(scene, clump(), swayMaterial(), tufts, true);
  instances(scene, clump(), swayMaterial(), stems, false);
  const petalMat = swayMaterial();
  petalMat.vertexColors = false;
  instances(scene, flowerHead(), petalMat, heads, false);
}

// كتف زلط بحافة متعرجة، مدموج في الأسفلت والأرض بضوضاء
function shoulders(scene, edge) {
  const gravel = materials().gravel;
  const mat = new THREE.MeshStandardMaterial({ map: gravel.map, normalMap: gravel.normalMap, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = "attribute float fade; varying float vFade; varying vec2 vW;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvFade = fade; vW = position.xz;");
    s.fragmentShader = "varying float vFade; varying vec2 vW;\n" + NOISE + s.fragmentShader.replace("#include <map_fragment>",
      `#include <map_fragment>
      float n = rNoise(vW * 5.0) * 0.55 + rNoise(vW * 17.0) * 0.45;
      if (vFade < n * 0.95 + 0.03) discard;
      diffuseColor.rgb *= 0.8 + 0.4 * rNoise(vW * 0.6);`);
  };
  const stones = [];
  for (const [path, half, top] of [[road, 5, 0.268], ...branches.filter((b) => b.type === "asphalt").map((b) => [b.path, b.half, 0.222])]) {
    for (const side of [-1, 1]) {
      const v = [], uv = [], fade = [], ix = [];
      let n = 0, prev = false;
      walk(path, 2, (x, y, z, s, run) => {
        const w = 0.6 + vnoise(run * 0.23 + side * 7) * 0.6;
        // من فوق الأسفلت، لوسط الكتف، لحافته البرانية
        for (const [off, h, f] of [[half - 0.4, top, 0], [half + 0.1, top, 1], [half + w * 0.6, 0.2, 1], [half + w + 0.45, 0.16, 0]]) {
          v.push(x + s.x * off * side, y + h, z + s.z * off * side);
          uv.push(off / 1.6, run / 1.6);
          fade.push(f);
        }
        const dry = segDist(x, z, river) > 18;
        if (n && dry && prev)
          for (let k = 0; k < 3; k++) {
            const a = (n - 1) * 4 + k, b = n * 4 + k;
            ix.push(a, a + 1, b, a + 1, b + 1, b);
          }
        prev = dry;
        n++;
        if (dry)
          for (let k = 0; k < 7; k++) {
            const size = 0.02 + Math.random() ** 3 * 0.13, off = half + 0.05 + Math.random() * (w + 0.2);
            const px = x + s.x * off * side + rand(-1, 1), pz = z + s.z * off * side + rand(-1, 1), shade = rand(0.55, 1.15);
            if (edge(px, pz) > 0) stones.push({ x: px, y: y + 0.19 + size * 0.2, z: pz, r: rand(0, 6), tilt: rand(-0.5, 0.5), s: size / 2, sy: size * 0.3, c: new THREE.Color(shade, shade * 0.94, shade * 0.85) });
          }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("fade", new THREE.Float32BufferAttribute(fade, 1));
      g.setIndex(ix);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      mesh.userData.clip = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
  instances(scene, new THREE.DodecahedronGeometry(1), new THREE.MeshStandardMaterial({ color: 0x9d917e, roughness: 1, flatShading: true }), stones, false);
}

// تفاصيل الأسفلت في الشيدر: بقع، مسار العجل، وتشققات
function weather(mesh, half) {
  const count = mesh.geometry.attributes.position.count;
  mesh.geometry.setAttribute("aLane", new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => (i % 2 ? -half : half)), 1));
  const m = mesh.material.clone();
  m.onBeforeCompile = (s) => {
    s.vertexShader = "attribute float aLane; varying float vLane; varying vec2 vW;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLane = aLane; vW = position.xz;");
    s.fragmentShader = "varying float vLane; varying vec2 vW;\n" + NOISE + s.fragmentShader.replace("#include <color_fragment>",
      `#include <color_fragment>
      diffuseColor.rgb *= 0.82 + 0.36 * rNoise(vW * 0.16) - 0.2 * smoothstep(0.66, 0.8, rNoise(vW * 0.55 + 7.0));
      // مسار العجل: خطين في كل حارة
      float inLane = abs(abs(vLane) - ${(half / 2).toFixed(2)});
      float wear = 1.0 - smoothstep(0.12, 0.42, abs(inLane - 0.8));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.22 + 0.008, wear * (0.45 + 0.4 * rNoise(vW * 0.3)));
      vec2 q = vW * 0.9 + vec2(rNoise(vW * 2.3), rNoise(vW * 2.3 + 5.0)) * 0.9;
      float crack = (1.0 - smoothstep(0.006, 0.022, abs(rNoise(q) - 0.5))) * smoothstep(0.55, 0.75, rNoise(vW * 0.11 + 3.0));
      diffuseColor.rgb *= 1.0 - crack * 0.65;`);
  };
  m.customProgramCacheKey = () => "road" + half;
  mesh.material = m;
}

// سطح المدق: أخدودين للعجل بعمق متغير، وتراب متكوم على أطرافهم
function dirtMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: materials().gravel.map, color: 0xd8c4a4, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = "attribute float aLane; varying float vLane; varying vec2 vW;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLane = aLane; vW = position.xz;");
    s.fragmentShader = "varying float vLane; varying vec2 vW;\n" + NOISE + s.fragmentShader.replace("#include <map_fragment>",
      `#include <map_fragment>
      float e = abs(vLane) + (rNoise(vW * 1.7) - 0.5) * 0.5;
      if (e > 2.5 + rNoise(vW * 4.0) * 0.6) discard;
      float deep = 0.35 + 0.65 * rNoise(vW * 0.13);
      float wobble = abs(vLane) - 0.85 + (rNoise(vW * 0.45) - 0.5) * 0.3;
      float rut = (1.0 - smoothstep(0.12, 0.38, abs(wobble))) * deep;
      float pile = (1.0 - smoothstep(0.05, 0.2, abs(abs(wobble) - 0.45))) * deep * rNoise(vW * 9.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(0.19, 0.14, 0.085), 0.55); // حصى أهدى
      diffuseColor.rgb *= (0.8 + 0.4 * rNoise(vW * 0.35)) * (1.0 - 0.68 * rut) + 0.9 * pile;
      diffuseColor.rgb += vec3(0.02, 0.028, 0.008) * (1.0 - smoothstep(0.15, 0.45, abs(vLane))) * rNoise(vW * 6.0); // عشب في النص`);
  };
  return m;
}

function dirtTracks(scene, dirtMeshes, open) {
  const mat = dirtMaterial(), rocks = [], roots = [];
  for (const mesh of dirtMeshes) {
    const count = mesh.geometry.attributes.position.count;
    mesh.geometry.setAttribute("aLane", new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => (i % 2 ? -3 : 3)), 1));
    const p = mesh.geometry.attributes.position; // الخامة بمقاسها الحقيقي مش ممطوطة
    mesh.geometry.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: p.count * 2 }, (_, i) => (i % 2 ? p.getZ(i >> 1) : p.getX(i >> 1)) / 3.2), 2));
    mesh.material = mat;
  }
  // المدقات الصغيرة (البحيرة والفنار) بتمشي على الأرض نفسها
  const small = tracks.map((t) => new THREE.CatmullRomCurve3(t.map(([x, z]) => new THREE.Vector3(x, 0, z))).getSpacedPoints(80));
  for (const path of small) {
    const v = [], uv = [], lane = [], ix = [];
    let n = 0;
    walk(path, 1.5, (x, _, z, s, run) => {
      for (const off of [-3, -1.5, 0, 1.5, 3]) {
        const px = x + s.x * off, pz = z + s.z * off;
        v.push(px, groundAt(px, pz) + 0.05, pz);
        uv.push(px / 3.2, pz / 3.2);
        lane.push(off);
      }
      if (n) for (let k = 0; k < 4; k++) {
        const a = (n - 1) * 5 + k, b = n * 5 + k;
        ix.push(a, a + 1, b, a + 1, b + 1, b);
      }
      n++;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aLane", new THREE.Float32BufferAttribute(lane, 1));
    g.setIndex(ix);
    g.computeVertexNormals();
    const strip = new THREE.Mesh(g, mat);
    strip.receiveShadow = true;
    scene.add(strip);
  }
  for (const path of [...branches.filter((b) => b.type === "dirt").map((b) => b.path), ...small])
    walk(path, 1.3, (x, _, z, s) => {
      for (const side of [-1, 1]) {
        const off = rand(2.4, 3.4) * side, px = x + s.x * off, pz = z + s.z * off, y = groundAt(px, pz);
        if (y < 1 || !open(px, pz)) continue;
        if (Math.random() < 0.3) {
          const size = 0.08 + Math.random() ** 2 * 0.22;
          rocks.push({ x: px, y: y + size * 0.25, z: pz, r: rand(0, 6), tilt: rand(-0.4, 0.4), s: size, sy: size * 0.65 });
        }
        if (Math.random() < 0.09) roots.push({ x: px, y: y - 0.02, z: pz, r: Math.atan2(s.x, s.z) + rand(-0.5, 0.5), s: rand(0.7, 1.4) });
      }
    });
  instances(scene, new THREE.DodecahedronGeometry(1), new THREE.MeshStandardMaterial({ color: 0x8b7a63, roughness: 1, flatShading: true }), rocks, true);
  const bend = new THREE.CatmullRomCurve3([[0, -0.03, -0.9], [0.08, 0.07, -0.3], [-0.06, 0.04, 0.3], [0.05, -0.04, 0.9]].map((p) => new THREE.Vector3(...p)));
  instances(scene, new THREE.TubeGeometry(bend, 10, 0.045, 5), new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 }), roots, true);
}

// عيدان ناشفة وحصى في الأرض المفتوحة
function clutter(scene, edge, open) {
  const twigs = [], pebbles = [];
  walk(road, 1.6, (x, _, z, s) => scatter(x, z, s));
  for (const b of branches) walk(b.path, 1.6, (x, _, z, s) => scatter(x, z, s));
  function scatter(x, z, s) {
    for (let k = 0; k < 3; k++) {
      const off = rand(8, 34) * (Math.random() < 0.5 ? -1 : 1), px = x + s.x * off + rand(-2, 2), pz = z + s.z * off + rand(-2, 2), y = groundAt(px, pz);
      if (y < 2 || y > 55 || edge(px, pz) < 4 || !open(px, pz) || desertAt(px, pz)) continue;
      if (Math.random() < 0.5) twigs.push({ x: px, y: y + 0.03, z: pz, r: rand(0, 6.3), s: rand(0.5, 1.4) });
      else {
        const size = 0.05 + Math.random() ** 2 * 0.18;
        pebbles.push({ x: px, y: y + size * 0.2, z: pz, r: rand(0, 6), s: size, sy: size * 0.6 });
      }
    }
  }
  const stick = (len, angle, off) => new THREE.CylinderGeometry(0.008, 0.014, len, 4).rotateZ(Math.PI / 2).rotateY(angle).translate(off, 0, off * 0.4);
  const parts = [stick(0.6, 0, 0), stick(0.3, 0.8, 0.1), stick(0.22, -0.9, -0.12)].map((g) => g.toNonIndexed());
  const twig = new THREE.BufferGeometry();
  for (const name of ["position", "normal"]) twig.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((g) => Array.from(g.attributes[name].array)), 3));
  instances(scene, twig, new THREE.MeshStandardMaterial({ color: 0x8a7254, roughness: 1 }), twigs, false);
  instances(scene, new THREE.DodecahedronGeometry(1), new THREE.MeshStandardMaterial({ color: 0x938775, roughness: 1, flatShading: true }), pebbles, false);
}

export function createRoadside(scene, { branchMeshes, clearings = [] }) {
  const edge = roadIndex();
  const open = (x, z) => segDist(x, z, river) > 14 && !clearings.some((c) => Math.abs(x - c.x) < c.r && Math.hypot(x - c.x, z - c.z) < c.r);
  const main = scene.children.find((o) => o.isMesh && o.material.roughnessMap && o.geometry.attributes.position.count === road.length * 2);
  if (main) weather(main, 5.05);
  branches.forEach((b, i) => b.type === "asphalt" && weather(branchMeshes[i], b.half));
  shoulders(scene, edge);
  dirtTracks(scene, branchMeshes.filter((_, i) => branches[i].type === "dirt"), open);
  vegetation(scene, edge, open);
  clutter(scene, edge, open);
}
