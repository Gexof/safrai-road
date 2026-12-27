import * as THREE from "three";
import { road, groundAt, COAST_Z } from "./world.js";
import { materials, tent as buildTent, campfire, bench, cabin as buildCabin } from "./kit.js";

const rand = (a, b) => a + Math.random() * (b - a);
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });

// مدقات تراب بتودّي للأماكن المميزة
export const tracks = [
  [[-105, 260], [-40, 235], [30, 265], [88, 250]], // للبحيرة
  [[-108, 990], [-128, 1005], [-146, 1012]], // للفنار
];

function add(parent, geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (p, w, h, d, m, x, y, z) => add(p, new THREE.BoxGeometry(w, h, d), m, x, y, z);
const cyl = (p, a, b, h, m, x, y, z, n = 16) => add(p, new THREE.CylinderGeometry(a, b, h, n), m, x, y, z);

// خط الشط: أول نقطة أرضها طالعة من المية
function shore(z) {
  for (let x = -320; x < 0; x += 2) if (groundAt(x, z) > 1) return x;
  return -150;
}

// بنستخدم موديلات الشجر الحقيقية اللي اتحمّلت مع الغابة
function coastTrees(scene) {
  const kinds = new Map();
  for (const o of scene.children) {
    const m = o.isInstancedMesh && /^(.+)_(Trunk|Foliage|Branches)$/.exec(o.name);
    if (!m || !o.count) continue;
    if (!kinds.has(m[1])) kinds.set(m[1], new Map());
    if (!kinds.get(m[1]).has(m[2])) kinds.get(m[1]).set(m[2], o);
  }
  const list = [...kinds.values()].filter((k) => k.has("Trunk") && k.has("Foliage"));
  if (!list.length) return console.warn("مفيش موديلات شجر للساحل");
  const spots = list.map(() => []);
  for (let i = 6; i < road.length - 1; i += 7) {
    const p = road[i], n = road[i + 1];
    if (p.z < COAST_Z) continue;
    const t = new THREE.Vector3(n.x - p.x, 0, n.z - p.z).normalize(), s = new THREE.Vector3(-t.z, 0, t.x);
    if (s.x < 0) s.negate(); // ناحية البر
    for (const side of [1, -1]) {
      if (side < 0 && Math.random() < 0.65) continue; // البحر يفضل باين
      const off = rand(12, side > 0 ? 32 : 16) * side, cx = p.x + s.x * off, cz = p.z + s.z * off;
      const kind = (Math.random() * list.length) | 0, size = side > 0 ? 4 + ((Math.random() * 6) | 0) : 2;
      for (let k = 0; k < size; k++) {
        const x = cx + rand(-7, 7), z = cz + rand(-7, 7), y = groundAt(x, z);
        const clear = road.every((q) => (q.x - x) ** 2 + (q.z - z) ** 2 > 81);
        if (y > 1.8 && clear) spots[kind].push({ x, y, z, s: rand(0.7, 1.15), r: rand(0, 6.28) });
      }
    }
  }
  const m = new THREE.Matrix4(), scale = new THREE.Vector3(), d = new THREE.Object3D(), col = new THREE.Color();
  list.forEach((parts, k) => {
    parts.get("Trunk").getMatrixAt(0, m);
    const base = scale.setFromMatrixScale(m).y;
    for (const [name, src] of parts) {
      const im = new THREE.InstancedMesh(src.geometry, src.material, spots[k].length);
      spots[k].forEach((sp, i) => {
        d.position.set(sp.x, sp.y - 0.25, sp.z);
        d.rotation.set(0, sp.r, 0);
        d.scale.setScalar(base * sp.s);
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
        if (src.instanceColor) {
          src.getColorAt(0, col);
          im.setColorAt(i, col);
        }
      });
      if (name === "Trunk") im.userData.solid = "trunk";
      im.castShadow = true;
      scene.add(im);
    }
  });
}

export function createRegions(scene) {
  const solids = [], solid = (x, z, r) => solids.push({ x, y: groundAt(x, z), z, r });
  coastTrees(scene);

  // الفنار
  const lz = 1012, lx = shore(lz) + 8, house = new THREE.Group();
  house.position.set(lx, groundAt(lx, lz), lz);
  const white = mat(0xf2efe6), red = mat(0xb03a2e);
  for (let i = 0; i < 5; i++)
    cyl(house, 2.6 - i * 0.28, 2.88 - i * 0.28, 4, i % 2 ? red : white, 0, 2 + i * 4, 0, 24);
  cyl(house, 2.1, 2.1, 0.3, red, 0, 20.2, 0);
  cyl(house, 1.1, 1.1, 1.8, mat(0xfff0b0, { emissive: 0xffd060 }), 0, 21.2, 0);
  add(house, new THREE.ConeGeometry(1.7, 1.6, 20), red, 0, 22.9, 0);
  const beam = new THREE.PointLight(0xffdd88, 0, 120, 1);
  beam.position.y = 21.2;
  house.add(beam);
  scene.add(house);
  solid(lx, lz, 3);

  // مرسى ومراكب
  const wood = materials().wood, pz = 800, px = shore(pz);
  for (let i = 0; i < 14; i++) {
    const x = px + 4 - i * 2.6;
    box(scene, 2.5, 0.2, 3, wood, x, 1.1, pz);
    for (const s of [-1.45, 1.45]) {
      cyl(scene, 0.17, 0.17, 4.2, materials().dark, x, -0.5, pz + s, 8);
      cyl(scene, 0.2, 0.2, 0.12, materials().dark, x, 1.65, pz + s, 8);
      if (i < 13) box(scene, 2.6, 0.06, 0.06, mat(0xcdbb8f), x - 1.3, 1.5, pz + s); // حبل
    }
  }
  const boats = [[-22, 4.5, 0xb03a2e], [-30, -5, 0x2e5fa0], [-14, -7, 0xe8e0cc]].map(([dx, dz, c]) => {
    const b = new THREE.Group();
    const hull = add(b, new THREE.SphereGeometry(1, 20, 10, 0, 6.29, Math.PI / 2, Math.PI / 2), mat(c, { side: THREE.DoubleSide }), 0, 0.5, 0);
    hull.scale.set(2.6, 0.9, 1.1);
    cyl(b, 0.06, 0.06, 3, wood, 0, 1.8, 0, 8);
    b.position.set(px + dx, 0.15, pz + dz);
    scene.add(b);
    return b;
  });

  // كوخ ومرسى صغير على البحيرة
  const cx = 82, cz = 262, cabin = new THREE.Group();
  cabin.position.set(cx, groundAt(cx, cz) + 0.1, cz);
  const win = buildCabin(cabin).glass;
  bench(cabin, -4.5, 3.5, 0.6);
  campfire(cabin, -5.5, 6);
  scene.add(cabin);
  solid(cx, cz, 3.4);
  let dock = 92;
  while (dock < 150 && groundAt(dock, 250) > 0.6) dock += 2;
  for (let i = 0; i < 7; i++) box(scene, 2, 0.2, 2.4, wood, dock - 4 + i * 2.05, 0.7, 250);

  // مخيم القمة وعمود المشاهدة
  const end = road[road.length - 1], sx = end.x + 8, sz = end.z + 24, camp = new THREE.Group();
  camp.position.set(sx, groundAt(sx, sz), sz);
  for (const [x, z, c] of [[0, 0, 0xd35400], [6, 3, 0x2e7d5b]]) {
    buildTent(camp, c, x, z);
    solid(sx + x, sz + z, 1.6);
  }
  campfire(camp, 2.5, 4.5);
  bench(camp, 0.5, 6.5, Math.PI);
  cyl(camp, 0.1, 0.1, 9, wood, -4, 4.5, 2, 8);
  box(camp, 2.4, 1.3, 0.05, mat(0xc0392b), -2.8, 8.2, 2);
  scene.add(camp);

  return {
    solids,
    update(t, day) {
      beam.intensity = (1 - day) * 150;
      win.emissiveIntensity = (1 - day) * 2;
      boats.forEach((b, i) => {
        b.position.y = 0.15 + Math.sin(t * 1.3 + i * 2) * 0.12;
        b.rotation.z = Math.sin(t + i) * 0.06;
      });
    },
  };
}
