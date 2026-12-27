import * as THREE from "three";
import { road, branches, allRoadPoints, groundAt, COAST_Z } from "./world.js";
import { river, segDist } from "./network.js";
import { materials, mat, add, box, cyl, prism, tent, campfire, bench, cabin } from "./kit.js";
import { grass, createLife, clump, swayMaterial } from "./life.js";

const rand = (a, b) => a + Math.random() * (b - a);
const roadGap = (x, z) => allRoadPoints.reduce((d, p) => Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2), 1e9) ** 0.5;

export function createPlaces(scene) {
  const M = materials(), solids = [], clearings = [], spinners = [], windows = [], taken = [];
  const solid = (x, z, r) => solids.push({ x, y: groundAt(x, z), z, r });

  // بيدور على حتة مستوية ناشفة جنب الطريق، والمكان بيبص ناحية الطريق
  function site(path, frac, side, off, radius) {
    for (let t = 0; t < 60; t++) {
      const i = Math.floor(path.length * frac) + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 2;
      const p = path[i], n = path[i + 1];
      if (!p || !n) continue;
      const s = new THREE.Vector3(n.z - p.z, 0, p.x - n.x).normalize();
      for (const sd of [side, -side]) {
        const x = p.x + s.x * off * sd, z = p.z + s.z * off * sd;
        const hs = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]].map(([a, b]) => groundAt(x + a, z + b));
        const lo = Math.min(...hs), hi = Math.max(...hs);
        if (lo < 1.1 || hi - lo > 1.2 || roadGap(x, z) < radius + 4 || segDist(x, z, river) < radius + 12) continue;
        if (taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + radius + 8)) continue;
        const g = new THREE.Group();
        g.position.set(x, lo + (hi - lo) * 0.6, z);
        g.rotation.y = Math.atan2(p.x - x, p.z - z);
        scene.add(g);
        taken.push([x, z, radius]);
        clearings.push({ x, z, r: radius + 2 });
        g.updateMatrixWorld(true);
        const at = (lx, lz) => g.localToWorld(new THREE.Vector3(lx, 0, lz));
        return { g, x, z, block: (lx, lz, r) => { const w = at(lx, lz); solid(w.x, w.z, r); } };
      }
    }
    return null;
  }
  const floor = (s, w, d) => box(s.g, w, 1.4, d, M.gravel, 0, -0.66, 0); // قاعدة غاطسة في الأرض

  // استراحات على الطريق: ترابيزة وكراسي وصندوق زبالة
  const rest = (path, frac, side) => {
    const s = site(path, frac, side, 13, 5);
    if (!s) return;
    floor(s, 10, 8);
    box(s.g, 2.4, 0.1, 1.1, M.wood, 0, 0.82, 0);
    for (const x of [-1, 1]) box(s.g, 0.12, 0.8, 0.9, M.dark, x, 0.4, 0);
    bench(s.g, 0, -1.25);
    bench(s.g, 0, 1.25, Math.PI);
    cyl(s.g, 0.35, 0.3, 0.9, mat(0x2e6b45), 3.6, 0.5, 2.4);
    for (const x of [-4, -1.6]) for (const z of [-3.4, -1.4]) cyl(s.g, 0.08, 0.08, 2.6, M.dark, x, 1.3, z, 8);
    prism(s.g, 3, 0.8, 2.8, M.roof, -2.8, 2.6, -2.4);
    s.block(0, 0, 1.3);
  };
  [0.1, 0.3, 0.56].forEach((f, k) => rest(road, f, k % 2 ? 1 : -1));

  // الساحل: عشة صيادين بشباك ومركب مقلوب
  for (const frac of [0.05, 0.17]) {
    const s = site(road, frac, -1, 22, 5);
    if (!s) continue;
    box(s.g, 3.6, 2.4, 3, M.wood, -1.5, 1.2, -1);
    prism(s.g, 4.2, 1.2, 3.6, M.roof, -1.5, 2.4, -1);
    box(s.g, 1, 1.8, 0.1, M.dark, -1.5, 0.9, 0.52);
    for (const x of [1.4, 3.2, 5]) cyl(s.g, 0.07, 0.07, 2, M.dark, x, 1, 1.5, 8);
    add(s.g, new THREE.PlaneGeometry(3.6, 1.3, 14, 5), mat(0x9a9486, { wireframe: true }), 3.2, 1.15, 1.5);
    const hull = add(s.g, new THREE.SphereGeometry(1, 20, 10, 0, 6.29, 0, Math.PI / 2), mat(0x2e5fa0), 2.6, 0.05, -1.8);
    hull.scale.set(2.2, 0.8, 0.9);
    for (let k = 0; k < 3; k++) cyl(s.g, 0.4, 0.4, 0.9, M.dark, -4, 0.45, 0.2 + k * 0.85);
    s.block(-1.5, -1, 2.3);
  }

  // شماسي وفوط على الرمل
  for (const z of [1080, 930, 700, 560]) {
    let x = -320;
    while (x < 0 && groundAt(x, z) < 1.3) x += 2;
    for (let k = 0; k < 2; k++) {
      const bx = x + rand(1, 5), bz = z + k * rand(4, 7), y = groundAt(bx, bz);
      if (roadGap(bx, bz) < 9) continue;
      const color = [0xd9534f, 0xf0ad4e, 0x2a9d8f][(k + z) % 3];
      cyl(scene, 0.05, 0.05, 2.3, M.wood, bx, y + 1.1, bz, 8);
      add(scene, new THREE.ConeGeometry(1.6, 0.6, 12, 1, true), M.cloth(color), bx, y + 2.3, bz);
      box(scene, 1.1, 0.05, 2.1, M.cloth(color), bx + 1.5, y + 0.08, bz + 0.3, rand(-0.4, 0.4));
      clearings.push({ x: bx, z: bz, r: 4 });
    }
  }

  // مزارع: مخزن، سور، صفوف زرع، بالات قش، وطاحونة
  for (const frac of [0.12, 0.215]) {
    const s = site(road, frac, 1, 40, 17);
    if (!s) continue;
    const { g } = s;
    box(g, 8, 4, 6, M.brick, -8, 2, -8);
    prism(g, 9, 2.6, 7, M.roof, -8, 4, -8);
    box(g, 2.4, 2.8, 0.15, M.dark, -8, 1.4, -4.95);
    s.block(-8, -8, 4.6);
    // قمح وخضرة بيتمايلوا مع الهوا
    const count = 9 * 44, crops = new THREE.InstancedMesh(clump(), swayMaterial(), count), d = new THREE.Object3D(), col = new THREE.Color();
    g.updateMatrixWorld(true);
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / 44), c = i % 44;
      d.position.set(-2 + r * 1.7 + rand(-0.15, 0.15), 0, -12 + c * 0.55);
      g.localToWorld(d.position);
      d.position.y = groundAt(d.position.x, d.position.z) - 0.03;
      d.rotation.y = i * 2.3;
      d.scale.set(1.3, rand(1.4, 1.9), 1.3);
      d.updateMatrix();
      crops.setMatrixAt(i, d.matrix);
      crops.setColorAt(i, r % 3 ? col.setRGB(3.2, 1.9, 0.5) : col.setRGB(1, 1.15, 0.8));
    }
    crops.userData.keep = true;
    scene.add(crops);
    for (let k = -16; k <= 16; k += 2.6)
      for (const [x, z, ry] of [[k, -15, 0], [k, 15, 0], [-15.6, k * 0.94, Math.PI / 2], [15.6, k * 0.94, Math.PI / 2]]) {
        if (z === 15 && Math.abs(x) < 4) continue; // البوابة
        cyl(g, 0.08, 0.1, 1.1, M.dark, x, 0.55, z, 6);
        box(g, 2.6, 0.1, 0.06, M.wood, x, 0.8, z, ry);
      }
    for (let k = 0; k < 4; k++) cyl(g, 0.8, 0.8, 1.2, M.straw, -11 + k * 1.9, 0.75, 6, 20).rotation.x = Math.PI / 2;
    cyl(g, 0.5, 1.6, 9, M.brick, -11, 4.5, 11);
    const rotor = new THREE.Group();
    rotor.position.set(-11, 9, 12);
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group();
      arm.rotation.z = (k * Math.PI) / 2;
      box(arm, 0.12, 5, 0.1, M.dark, 0, 2.5, 0);
      box(arm, 1, 3.6, 0.05, M.cloth(0xe9e2d0), 0.55, 3, 0);
      rotor.add(arm);
    }
    g.add(rotor);
    spinners.push(rotor);
    s.block(-11, 11, 1.8);
  }

  // مخيمات في الغابة
  for (const [frac, side] of [[0.38, 1], [0.49, -1]]) {
    const s = site(road, frac, side, 24, 7);
    if (!s) continue;
    tent(s.g, 0xd35400, -3, -2);
    tent(s.g, 0x2e7d5b, 3, -2.5);
    campfire(s.g, 0, 1.5);
    bench(s.g, -2.6, 2.2, 2.1);
    bench(s.g, 2.6, 2.2, -2.1);
    for (let k = 0; k < 9; k++)
      cyl(s.g, 0.18, 0.18, 1.4, M.dark, 5.4, 0.2 + (k % 3) * 0.3, -0.6 + Math.floor(k / 3) * 0.4, 8).rotation.z = Math.PI / 2;
    s.block(-3, -2, 1.6);
    s.block(3, -2.5, 1.6);
  }

  // كوخ حطّاب في الغابة
  const hut = site(road, 0.44, 1, 30, 8);
  if (hut) {
    windows.push(cabin(hut.g).glass);
    hut.block(0, 0, 3.8);
  }

  // مطلات على الممر الجبلي: سور وكرسي ومنظار
  for (const frac of [0.2, 0.68]) {
    const s = site(branches[0].path, frac, 1, 11, 4);
    if (!s) continue;
    floor(s, 8, 6);
    for (let x = -4; x <= 4; x += 1.6) cyl(s.g, 0.07, 0.07, 1.1, M.dark, x, 0.55, -3, 6);
    box(s.g, 8.1, 0.12, 0.12, M.wood, 0, 1.1, -3);
    bench(s.g, -1.5, -1, Math.PI); // ضهره للطريق ووشه للمنظر
    cyl(s.g, 0.08, 0.08, 1.2, mat(0x444a52), 2, 0.6, -2.2);
    cyl(s.g, 0.18, 0.12, 0.8, mat(0x444a52), 2, 1.3, -2.3).rotation.x = -1.35;
  }

  // عواميد نور وسلوك على الطريق الساحلي
  const wire = new THREE.LineBasicMaterial({ color: 0x1c1c1c });
  let last = null;
  for (let i = 0; i < road.length; i += 10) {
    const p = road[i], n = road[i + 1];
    if (!n || p.z < COAST_Z) continue;
    const s = new THREE.Vector3(n.z - p.z, 0, p.x - n.x).normalize();
    if (s.x < 0) s.negate(); // الناحية البعيدة عن البحر
    const x = p.x + s.x * 8, z = p.z + s.z * 8, y = groundAt(x, z);
    if (roadGap(x, z) < 6.5) { last = null; continue; }
    cyl(scene, 0.13, 0.18, 8, M.dark, x, y + 4, z, 8);
    box(scene, 1.6, 0.12, 0.12, M.dark, x, y + 7.6, z, Math.atan2(n.x - p.x, n.z - p.z));
    solid(x, z, 0.3);
    const top = new THREE.Vector3(x, y + 7.7, z);
    if (last) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([last, last.clone().lerp(top, 0.5).setY((last.y + top.y) / 2 - 0.5), top]), wire));
    last = top;
  }

  // حافة زلط بين الأسفلت والنجيلة
  const tex = M.gravel.map;
  for (const [path, half] of [[road, 5], ...branches.filter((b) => b.type === "asphalt").map((b) => [b.path, b.half])])
    for (const side of [-1, 1]) {
      const v = [], uv = [], ix = [];
      let run = 0;
      path.forEach((p, i) => {
        const n = path[Math.min(i + 1, path.length - 1)], m = path[Math.max(i - 1, 0)];
        const s = new THREE.Vector3(n.z - m.z, 0, m.x - n.x).normalize().multiplyScalar(side);
        if (i) run += p.distanceTo(path[i - 1]);
        v.push(p.x + s.x * (half - 0.1), p.y + 0.2, p.z + s.z * (half - 0.1), p.x + s.x * (half + 1.5), p.y + 0.18, p.z + s.z * (half + 1.5));
        uv.push(0, run / 3, 0.6, run / 3);
        if (i && segDist(p.x, p.z, river) > 18) {
          const a = i * 2;
          ix.push(a - 2, a - 1, a, a - 1, a + 1, a);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(ix);
      g.computeVertexNormals();
      const strip = new THREE.Mesh(g, mat(0xffffff, { map: tex, side: THREE.DoubleSide }));
      strip.userData.clip = true;
      strip.receiveShadow = true;
      scene.add(strip);
    }

  grass(scene);
  const life = createLife(scene);

  return {
    solids,
    clearings,
    update(t, day) {
      life(t, day);
      for (const r of spinners) r.rotation.z = t * 0.7;
      for (const w of windows) w.emissiveIntensity = (1 - day) * 2;
    },
  };
}

