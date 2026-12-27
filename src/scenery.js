import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { height, groundAt, road, COAST_Z } from "./world.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

// بذرة ثابتة: نفس الخريطة كل تحميل
let seed = 20261225;
function rnd() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rand = (a, b) => a + rnd() * (b - a);
const pick = (a) => a[(rnd() * a.length) | 0];

// ---------- إطار الطريق ----------
const NR = road.length;
function frame(i) {
  const k = Math.max(0, Math.min(NR - 1, i));
  const p = road[k];
  const n = road[Math.min(k + 1, NR - 1)],
    m = road[Math.max(k - 1, 0)];
  let tx = n.x - m.x,
    tz = n.z - m.z;
  const L = Math.hypot(tx, tz) || 1;
  tx /= L;
  tz /= L;
  return { p, tx, tz, sx: tz, sz: -tx };
}
const roadPts = road;
function roadDist(x, z) {
  let best = Infinity;
  for (const p of roadPts) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// ارتفاع الأرضية المرسومة فعليًا (نفس شبكة المستوى 4 متر) عشان الشجر والعشب
// ما يطفوش فوقها أو يغطسوا تحتها
const planeHeight = groundAt;
const PASS_START = road.findIndex((p) => p.z < COAST_Z) / road.length;

// ---------- الأقاليم ----------
// الطريق مقسوم أقاليم: ٠ = غابة صنوبر طويلة، ١ = ممر جبلي صخري
// الانتقال بينهم ناعم عشان مايبقاش فيه خط فاصل
const R_PASS_A = PASS_START + (1 - PASS_START) * 0.58,
  R_PASS_B = PASS_START + (1 - PASS_START) * 0.72;
function regionAt(i) {
  const t = i / Math.max(1, NR - 1);
  if (t <= R_PASS_A) return 0;
  if (t >= R_PASS_B) return 1;
  const u = (t - R_PASS_A) / (R_PASS_B - R_PASS_A);
  return u * u * (3 - 2 * u);
}

// ---------- خرائط ----------
const TEX = "/textures/";
function loadTex(file, srgb) {
  return new Promise((res) => {
    new THREE.TextureLoader().load(
      TEX + file,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        res(t);
      },
      undefined,
      () => res(null),
    );
  });
}

// ---------- الأسفلت ----------
function asphalt(scene, maps) {
  const half = 5.05;
  const v = [],
    uv = [],
    ix = [];
  let along = 0;
  for (let i = 0; i < NR; i++) {
    const { p, sx, sz } = frame(i);
    if (i) along += Math.hypot(p.x - road[i - 1].x, p.z - road[i - 1].z);
    v.push(p.x + sx * half, p.y + 0.26, p.z + sz * half);
    v.push(p.x - sx * half, p.y + 0.26, p.z - sz * half);
    uv.push(0, along / 7, 2, along / 7);
    if (i) {
      const a = i * 2;
      ix.push(a - 2, a - 1, a, a - 1, a + 1, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({
    color: 0x9a9a9a,
    map: maps.diff,
    roughnessMap: maps.rough,
    normalMap: maps.nor,
    roughness: 1,
    metalness: 0,
    normalScale: new THREE.Vector2(1.3, 1.3),
  });
  if (maps.nor) {
    maps.nor.wrapS = maps.nor.wrapT = THREE.RepeatWrapping;
    maps.nor.repeat.set(1, 1);
  }
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// شريط دهان على الطريق
function paint(scene, offset, half, dashed, color, y = 0.29) {
  const v = [],
    ix = [];
  for (let i = 0; i < NR - 1; i++) {
    if (dashed && i % 6 > 3) continue;
    const A = frame(i),
      B = frame(i + 1);
    const base = v.length / 3;
    [
      [A, A.p],
      [B, B.p],
    ].forEach(([f, p]) => {
      v.push(
        p.x + f.sx * (offset + half),
        p.y + y,
        p.z + f.sz * (offset + half),
        p.x + f.sx * (offset - half),
        p.y + y,
        p.z + f.sz * (offset - half),
      );
    });
    ix.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.72,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  mesh.userData.clip = Math.abs(offset) > 1;
  scene.add(mesh);
  return mesh;
}

// ---------- الحاجز المعدني ----------
function guardrail(scene, maps) {
  // ١) نجمع الأجزاء اللي الأرض فيها بتنزل عن الطريق
  const runs = [];
  let cur = null;
  for (let i = 0; i < NR; i++) {
    const { p, sx, sz } = frame(i);
    const dL = p.y - height(p.x + sx * 18, p.z + sz * 18);
    const dR = p.y - height(p.x - sx * 18, p.z - sz * 18);
    const side = dL >= dR ? 1 : -1;
    const drop = Math.max(dL, dR);
    if (drop > 1.2) {
      if (cur && (cur.side !== side || i - cur.last > 10)) cur = null;
      if (!cur) {
        cur = { side, last: i, pts: [] };
        runs.push(cur);
      }
      cur.last = i;
      const off = 5.0 * side;
      cur.pts.push(new THREE.Vector3(p.x + sx * off, p.y, p.z + sz * off));
    } else cur = null;
  }

  const prof = [
    [0.44, 0.56, 0.055],
    [0.56, 0.71, 0.105],
    [0.71, 0.81, 0.055],
  ];
  const v = [],
    ix = [];
  const postM = [];
  const postAt = 3.2;
  for (const run of runs) {
    if (run.pts.length < 4) continue;
    for (let i = 1; i < run.pts.length; i++) {
      const a = run.pts[i - 1],
        b = run.pts[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const L = Math.hypot(dx, dz) || 1;
      const nx = dz / L,
        nz = -dx / L; // اتجاه برّه الحاجز
      for (const [y0, y1, out] of prof) {
        const base = v.length / 3;
        v.push(
          a.x + nx * out, a.y + y0, a.z + nz * out,
          a.x + nx * out, a.y + y1, a.z + nz * out,
          b.x + nx * out, b.y + y0, b.z + nz * out,
          b.x + nx * out, b.y + y1, b.z + nz * out,
        );
        ix.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    // أعمدة
    let acc = 0;
    for (let i = 1; i < run.pts.length; i++) {
      const a = run.pts[i - 1],
        b = run.pts[i];
      acc += Math.hypot(b.x - a.x, b.z - a.z);
      if (acc >= postAt) {
        acc = 0;
        postM.push({ x: b.x, y: b.y, z: b.z, r: Math.atan2(b.x - a.x, b.z - a.z) });
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xb3b8bb,
    metalness: 0.2,
    roughness: 0.5,
    roughnessMap: maps.metalRough,
    side: THREE.DoubleSide,
    envMapIntensity: 0.7,
  });
  const rail = new THREE.Mesh(g, railMat);
  (scene.userData.solidMeshes ??= []).push(rail);
    rail.castShadow = true;
  rail.receiveShadow = true;
  scene.add(rail);

  const postGeo = new THREE.BoxGeometry(0.12, 0.92, 0.14);
  const posts = new THREE.InstancedMesh(postGeo, railMat, Math.max(1, postM.length));
  const mtx = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0),
    sc = new THREE.Vector3(1, 1, 1),
    pos = new THREE.Vector3();
  postM.forEach((s, i) => {
    q.setFromAxisAngle(up, s.r);
    pos.set(s.x, s.y + 0.38, s.z);
    mtx.compose(pos, q, sc);
    posts.setMatrixAt(i, mtx);
  });
  posts.instanceMatrix.needsUpdate = true;
  posts.castShadow = true;
  posts.receiveShadow = true;
  posts.count = postM.length;
  scene.add(posts);
  return { rail, posts: postM.length, runs: runs.filter((r) => r.pts.length >= 4).length };
}

// ---------- الغابة ----------
const VAR = ["JAK", "JHN", "JSG"];
// مقاطع الطريق: كل مقطع غابة بشكل مختلف عشان الرحلة تحس إنها بتعدي على غابات مش غابة واحدة
const STRETCH = [
  { v: ["JAK", "JAK", "JAK", "JHN"], h: 0.82, sat: -0.12, lig: -0.02, d: 1.2 }, // صنوبر قصير كثيف غامق
  { v: ["JHN", "JHN", "JAK", "JSG"], h: 1.02, sat: -0.04, lig: 0.02, d: 0.95 },
  { v: ["JSG", "JSG", "JAK", "JHN"], h: 0.92, sat: 0.06, lig: 0.05, d: 1.05 }, // فاتح مشمس
  { v: ["JAK", "JHN", "JHN", "JSG"], h: 1.08, sat: -0.08, lig: -0.05, d: 0.85 }, // عالي متفرق
];
function stretchIndex(i) {
  return Math.min(STRETCH.length - 1, Math.max(0, Math.floor((i / Math.max(1, NR - 1)) * STRETCH.length)));
}
function pickStretch(i) {
  const st = STRETCH[stretchIndex(i)];
  return st.v[Math.floor(rnd() * st.v.length)];
}

function forestSpots() {
  const spots = [];
  const add = (x, z, v, s, w = 0, si = 0) => {
    if (z > COAST_Z) return; // الساحل مفتوح ونخيل
    const h = planeHeight(x, z);
    if (h < 0.8) return;
    // ولا شجرة على الأسفلت: بنقيس المسافة الحقيقية لأقرب نقطة في الطريق
    const d = roadDist(x, z);
    if (d < 9) return;
    if (w > 0.3) {
      // في الممر: مفيش شجر عالي على القمة، القمة صخر
      let best = Infinity, by = 0;
      for (const p of roadPts) {
        const dd = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (dd < best) { best = dd; by = p.y; }
      }
      if (h - by > 6.5) return;
    }
    spots.push({ x, z, h, v, s: s * STRETCH[si].h, w, r: rand(0, 6.28), d, st: si });
  };
  // ١) حيطة الغابة على حرف الطريق (٧-٢٦ متر)
  for (let i = 3; i < NR - 3; i += 2) {
    const { p, sx, sz } = frame(i);
    const w = regionAt(i);
    // في الممر الشجر بيقل جدًا، وفي الغابة بيفضل حيطة
    const si = stretchIndex(i);
    const nNear = w > 0.5 ? 0 : Math.round((rnd() < 0.5 ? 4 : 3) * (1 - 0.86 * w) * STRETCH[si].d);
    for (const side of [1, -1]) {
      const n = nNear;
      for (let k = 0; k < n; k++) {
        const off = rand(9.5, 30) * (1 - 0.3 * w);
        add(
          p.x + sx * off * side + rand(-2.2, 2.2),
          p.z + sz * off * side + rand(-2.2, 2.2),
          pickStretch(i),
          rand(0.9, 1.25),
          w,
          si,
        );
      }
    }
  }
  // ٢) الصف الوسط (٢٦-٧٠ متر)
  for (let i = 0; i < NR; i += 4) {
    const { p, sx, sz } = frame(i);
    const w = regionAt(i);
    for (const side of [1, -1]) {
      const si2 = stretchIndex(i);
      const n = w > 0.45 ? 0 : Math.round((rnd() < 0.55 ? 2 : 1) * (1 - 0.8 * w) * STRETCH[si2].d);
      for (let k = 0; k < n; k++) {
        const off = rand(26, 72);
        add(p.x + sx * off * side + rand(-4, 4), p.z + sz * off * side + rand(-4, 4), pickStretch(i), rand(0.85, 1.3), w, si2);
      }
    }
  }
  // ٢ب) في الممر: مجموعات صغيرة، عشان الشجر يبقى حائط بعيد مش وحدات على القمة
  for (let i = 0; i < NR; i += 6) {
    const w = regionAt(i);
    if (w < 0.45) continue;
    if (rnd() > 0.42) continue;
    const { p, sx, sz } = frame(i);
    const side = rnd() < 0.5 ? 1 : -1;
    const off0 = rand(20, 42);
    const n = 5 + ((rnd() * 5) | 0);
    for (let k = 0; k < n; k++) {
      const off = off0 + rand(-4, 4);
      add(
        p.x + sx * off * side + rand(-4, 4),
        p.z + sz * off * side + rand(-4, 4),
        pickStretch(i),
        rand(0.75, 1.05),
        w * 0.7,
        stretchIndex(i),
      );
    }
  }
  // ٣) البعيد (٧٠-١٨٠ متر) بيخف
  for (let n = 0; n < 190; n++) {
    const x = rand(-140, 400),
      z = rand(-400, 400);
    const d = roadDist(x, z);
    if (d < 70 || d > 250) continue;
    add(x, z, pick(VAR), rand(0.9, 1.35));
  }
  return spots;
}

function plantForest(scene, gltf) {
  const foliageMats = [];
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const spots = forestSpots();
  const byVar = new Map(VAR.map((v) => [v, []]));
  spots.forEach((s) => byVar.get(s.v).push(s));

  const tall = { JAK: 17, JHN: 15, JSG: 20 };
  let trees = 0,
    tris = 0;
  for (const v of VAR) {
    const list = byVar.get(v);
    if (!list.length) continue;
    const parts = [];
    root.traverse((o) => {
      if (o.isMesh && (o.name || "").startsWith(v + "_")) parts.push(o);
    });
    if (!parts.length) continue;
    const box = new THREE.Box3();
    parts.forEach((o) => box.expandByObject(o));
    const hh = Math.max(0.5, box.max.y - box.min.y);
    const k0 = tall[v] / hh;
    // الجذع العريان: بنطول الجذع ونرفع الورق لفوق عشان الشجرة تبان عمودية
    // مش حيطة ورق من الأرض، زي الريفيرنس
    const trunkPart = parts.find((p) => /_Trunk$/.test(p.name));
    const hTrunk = trunkPart ? new THREE.Box3().setFromObject(trunkPart).max.y : hh;
    let yLeaf = Infinity;
    parts.forEach((p) => {
      if (/_Trunk$/.test(p.name)) return;
      const bb = new THREE.Box3().setFromObject(p);
      if (bb.min.y < yLeaf) yLeaf = bb.min.y;
    });
    const lift = Number.isFinite(yLeaf) ? Math.max(0, 0.12 * hTrunk - yLeaf) : 0;
    // الموديل بيتصدّر وفيه النكهات جنب بعضها، فبنوسّط كل نوع على الأصل
    // بدل ما الشجرة تطلع مزحولة عن مكانها
    const bc = box.getCenter(new THREE.Vector3());

    const mtx = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0),
      pos = new THREE.Vector3(),
      sc = new THREE.Vector3();

    // الشجر القريب بس هو اللي بيعمل ظل (البعيد مش محتاج وبيكلّف كتير)
    const near = list.filter((s) => roadDist(s.x, s.z) <= 34);
    const far = list.filter((s) => roadDist(s.x, s.z) > 34);
    for (const part of parts) {
      const geo = part.geometry
        .clone()
        .applyMatrix4(part.matrixWorld)
        .translate(-bc.x, -box.min.y, -bc.z);
        if (/_Trunk$/.test(part.name)) {
        geo.scale(1, (hTrunk + lift) / Math.max(0.1, hTrunk), 1);
      } else if (lift > 0) {
        geo.translate(0, lift, 0);
        geo.scale(0.97, 0.98, 0.97);
      }
      const mat = part.material.clone();
      if (!/_Trunk$/.test(part.name)) foliageMats.push(mat);
      if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
      if (mat.alphaTest) mat.alphaTest = 0.38;
      mat.side = THREE.DoubleSide;
      mat.shadowSide = THREE.DoubleSide;
      for (const [group, shadow] of [[near, true], [far, false]]) {
        if (!group.length) continue;
        const im = new THREE.InstancedMesh(geo, mat, group.length);
        const tint = new THREE.Color();
        const eul = new THREE.Euler();
        group.forEach((s, i) => {
          const w = s.w || 0;
          const k = k0 * s.s * (1 - 0.15 * w);
          // كل شجرة ليها ميل ولفة ومقاس مختلف شوية عن اللي جنبها
          eul.set(rand(-0.04, 0.04), s.r, rand(-0.04, 0.04));
          q.setFromEuler(eul);
          pos.set(s.x, s.h - 0.25 - 0.6 * w, s.z);
          sc.set(k * rand(0.9, 1.12), k * rand(0.88, 1.18), k * rand(0.9, 1.12));
          mtx.compose(pos, q, sc);
          im.setMatrixAt(i, mtx);
          const sx2 = STRETCH[s.st || 0];
          tint.setRGB(1, 1, 1).offsetHSL(rand(-0.02, 0.02), sx2.sat + rand(-0.04, 0.06), sx2.lig + rand(-0.12, 0.04));
          im.setColorAt(i, tint);
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = shadow;
        im.receiveShadow = true;
        im.name = part.name;
        if (/_Trunk$/.test(part.name)) im.userData.solid = "trunk";
        im.frustumCulled = true;
        scene.add(im);
        const tri = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
        tris += tri * group.length;
      }
    }
    trees += list.length;
  }
  let minD = Infinity, under6 = 0;
  spots.forEach((s) => {
    const d = s.d ?? roadDist(s.x, s.z);
    if (d < minD) minD = d;
    if (d < 6) under6++;
  });
  scene.userData.jpFoliage = foliageMats;
  return { trees, tris: Math.round(tris), minRoadDist: +minD.toFixed(2), under6 };
}

// ---------- نجيلة ----------
function tuftGeo() {
  const g = new THREE.BufferGeometry();
  const v = [],
    uv = [],
    ix = [];
  for (let c = 0; c < 3; c++) {
    const a = (c / 3) * Math.PI;
    const dx = Math.cos(a) * 0.5,
      dz = Math.sin(a) * 0.5;
    const base = v.length / 3;
    v.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    ix.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

function grassTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  for (let i = 0; i < 150; i++) {
    const x0 = rand(12, 116),
      h = rand(55, 126),
      bend = rand(-14, 14);
    g.beginPath();
    g.moveTo(x0, 128);
    g.quadraticCurveTo(x0 + bend * 0.5, 128 - h * 0.6, x0 + bend, 128 - h);
    g.lineWidth = rand(1.2, 2.6);
    const v = rand(90, 165) | 0;
    g.strokeStyle = `rgb(${(v * 0.62) | 0},${v},${(v * 0.42) | 0})`;
    g.lineCap = "round";
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function grass(scene) {
  const spots = [];
  for (let i = 0; i < NR; i += 1) {
    const { p, sx, sz } = frame(i);
    if (regionAt(i) > 0.35) continue;
    for (const side of [1, -1]) {
      for (let k = 0; k < 1; k++) {
        const off = rand(6.6, 26);
        const x = p.x + sx * off * side + rand(-0.8, 0.8);
        const z = p.z + sz * off * side + rand(-0.8, 0.8);
        if (height(x, z) < 0.8) continue;
        spots.push({ x, z, y: height(x, z), s: rand(0.1, 0.2), r: rand(0, 6.28) });
      }
    }
  }
  const mat = new THREE.MeshStandardMaterial({
    map: grassTex(),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 1,
    color: 0x6d6749,
  });
  const im = new THREE.InstancedMesh(tuftGeo(), mat, spots.length);
  const mtx = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0),
    pos = new THREE.Vector3(),
    sc = new THREE.Vector3();
  spots.forEach((s, i) => {
    q.setFromAxisAngle(up, s.r);
    pos.set(s.x, s.y - 0.03, s.z);
    sc.set(s.s * 1.6, s.s, s.s * 1.6);
    mtx.compose(pos, q, sc);
    im.setMatrixAt(i, mtx);
  });
  im.instanceMatrix.needsUpdate = true;
  im.receiveShadow = true;
  im.castShadow = false;
  scene.add(im);
  return spots.length;
}

// ---------- الإضاءة ----------
function tuneLighting(scene, renderer) {
  let sun = null;
  scene.traverse((o) => {
    if (o.isDirectionalLight) {
      sun = o;
      o.shadow.camera.left = -95;
      o.shadow.camera.right = 95;
      o.shadow.camera.top = 95;
      o.shadow.camera.bottom = -95;
      o.shadow.camera.far = 520;
      o.shadow.camera.updateProjectionMatrix();
      o.shadow.mapSize.set(2048, 2048);
      o.shadow.bias = -0.0004;
      o.shadow.normalBias = 0.02;
      o.shadow.camera.near = 1;
    }
  });
  if (scene.fog) {
    scene.fog.near = 70;
    scene.fog.far = 520;
  }

  // ---------- الشمس: الهدف لازم يتحرّك مع الكاميرا، وإلا خريطة الظل تصوّر نقطة تانية ----------
}

// ---------- شجيرات تحت الشجر ----------
function understory(scene) {
  // شجيرة = كروت ورق متقاطعة
  const mkBush = () => {
    const pos = [], uv = [], nor = [], ix = [];
    const v = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = 0; i < 24; i++) {
      c.set(rand(-0.7, 0.7), rand(0, 0.9), rand(-0.7, 0.7));
      e.set(rand(-1, 1), rand(0, 6.28), rand(-1, 1));
      for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        v.set(x - 0.5, y - 0.5, 0).multiplyScalar(0.8).applyEuler(e).add(c);
        pos.push(v.x, v.y, v.z);
        uv.push(x, y);
        nor.push(c.x * 0.5, 1, c.z * 0.5);
      }
      const k = i * 4;
      ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(ix);
    return g;
  };
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const cx = cv.getContext("2d");
  for (let i = 0; i < 110; i++) {
    const a = rand(0, 6.28), d = Math.sqrt(rnd()) * 54, l = rand(170, 255) | 0;
    cx.fillStyle = `rgb(${l},${l},${l})`;
    cx.beginPath();
    cx.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rand(5, 9), rand(2.5, 4), rand(0, 3.14), 0, 6.283);
    cx.fill();
  }
  const leaf = new THREE.CanvasTexture(cv);
  const geos = [mkBush(), mkBush(), mkBush()];
  const spots = [];
  for (let i = 0; i < NR; i += 2) {
    const { p, sx, sz } = frame(i);
    if (regionAt(i) > 0.4) continue;
    for (const side of [1, -1]) {
      for (let k = 0; k < 2; k++) {
        const off = rand(6, 32);
        const x = p.x + sx * off * side + rand(-2, 2);
        const z = p.z + sz * off * side + rand(-2, 2);
        const h = planeHeight(x, z);
        if (h < 0.8 || z > COAST_Z) continue;
        spots.push({ x, z, y: h, s: rand(0.45, 1.05), r: rand(0, 6.28), g: (Math.random() * 3) | 0 });
      }
    }
  }
  const mat = new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.5, roughness: 1, side: THREE.DoubleSide });
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0),
    pos = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  let total = 0;
  for (let gi = 0; gi < geos.length; gi++) {
    const list = spots.filter((s) => s.g === gi);
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(geos[gi], mat, list.length);
    list.forEach((s, i) => {
      q.setFromAxisAngle(up, s.r);
      // القاعدة جوّه الأرض مش طايرة فوقها
      pos.set(s.x, s.y - s.s * 0.18, s.z);
      sc.set(s.s * rand(0.95, 1.25), s.s * rand(0.85, 1.15), s.s * rand(0.95, 1.25));
      mtx.compose(pos, q, sc);
      im.setMatrixAt(i, mtx);
      col.setHSL(0.25 + rand(-0.03, 0.03), rand(0.4, 0.55), rand(0.09, 0.16));
      im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.receiveShadow = true;
    im.castShadow = true;
    scene.add(im);
    total += list.length;
  }
  return total;
}

// ---------- أرضية الغابة ----------
// ---------- صخور الممر ----------
function rocks(scene) {
  let geo = new THREE.IcosahedronGeometry(1, 4);
  const pa = geo.attributes.position;
  const tv = new THREE.Vector3(), nor = [];
  for (let i = 0; i < pa.count; i++) {
    tv.fromBufferAttribute(pa, i).normalize();
    // نفس النقطة = نفس الإزاحة، فمفيش شقوق بين المثلثات
    const k = 1 + 0.3 * Math.sin(tv.x * 3.1 + tv.y * 2.3) * Math.cos(tv.z * 3.7 - tv.x)
      + 0.1 * Math.sin(tv.x * 9 + tv.z * 7) * Math.cos(tv.y * 8);
    nor.push(tv.x, tv.y, tv.z);
    tv.multiplyScalar(k);
    pa.setXYZ(i, tv.x, tv.y * 0.85, tv.z);
  }
  geo.deleteAttribute("normal");
  geo = mergeVertices(geo); // دمج النقط المكررة عشان السطح يبقى متصل وناعم
  geo.computeVertexNormals();

  const spots = [];
  for (let i = 0; i < NR; i += 2) {
    const w = regionAt(i);
    if (w < 0.12) continue;
    const { p, sx, sz } = frame(i);
    const nb = Math.round(rand(0, 9) * w); // جلاميد
    for (let k = 0; k < nb; k++) {
      const side = rnd() < 0.5 ? 1 : -1;
      const off = rand(8.6, 95);
      const x = p.x + sx * off * side + rand(-3, 3);
      const z = p.z + sz * off * side + rand(-3, 3);
      const h = planeHeight(x, z);
      if (h < 0.6) continue;
      // ممنوع أي حجر قاعدته فوق سطح الأسفلت أو جوه ممر الطريق
      if (h > p.y - 0.25 || roadDist(x, z) < 8.2) continue;
      spots.push({ x, z, y: h, s: rand(0.5, 2.2) * (0.5 + 0.8 * w), r: rand(0, 6.28), tilt: rand(-0.45, 0.45) });
    }
    // حجر مكسر على حرف الطريق نفسه، عشان البنك ميبقاش طين أملس
    const nEdge = Math.round(rand(2, 5) * w);
    for (let k = 0; k < nEdge; k++) {
      const side = rnd() < 0.5 ? 1 : -1;
      const off = rand(8.6, 24);
      const x = p.x + sx * off * side + rand(-1.6, 1.6);
      const z = p.z + sz * off * side + rand(-1.6, 1.6);
      const h = planeHeight(x, z);
      if (h < 0.6) continue;
      spots.push({ x, z, y: h, s: rand(0.3, 0.95), r: rand(0, 6.28), tilt: rand(-0.5, 0.5) });
    }
    const ns = Math.round(rand(0, 14) * w); // حصى
    for (let k = 0; k < ns; k++) {
      const side = rnd() < 0.5 ? 1 : -1;
      const off = rand(8.6, 70);
      const x = p.x + sx * off * side + rand(-2, 2);
      const z = p.z + sz * off * side + rand(-2, 2);
      const h = planeHeight(x, z);
      if (h < 0.6) continue;
      spots.push({ x, z, y: h, s: rand(0.25, 1.0), r: rand(0, 6.28), tilt: rand(-0.5, 0.5) });
    }
  }
  // نسيج حجر خشن بالإجرائية: بقع رمادية + شقوق رفيعة، عشان الجلاميد مبقاش ورق
  const rockTex = (() => {
    const S = 256;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    g.fillStyle = "#8a8378";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const r = rand(1.5, 9);
      const l = Math.round(rand(78, 168));
      g.fillStyle = "rgba(" + l + "," + (l - 4) + "," + (l - 12) + "," + rand(0.12, 0.5).toFixed(2) + ")";
      g.beginPath();
      g.arc(rand(0, S), rand(0, S), r, 0, 6.283);
      g.fill();
    }
    g.strokeStyle = "rgba(48,44,40,0.2)";
    for (let i = 0; i < 90; i++) {
      g.lineWidth = rand(0.6, 2.0);
      g.beginPath();
      let x = rand(0, S), y = rand(0, S);
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += rand(-26, 26);
        y += rand(-26, 26);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xe6ded0,
    map: rockTex,
    bumpMap: rockTex,
    bumpScale: 0.15,
    roughness: 1.0,
    metalness: 0,
    flatShading: false,
  });
  const im = new THREE.InstancedMesh(geo, mat, spots.length);
  const mtx = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    pos = new THREE.Vector3(),
    sc = new THREE.Vector3(),
    col = new THREE.Color();
  spots.forEach((s, i) => {
    e.set(s.tilt, s.r, s.tilt * 0.7);
    q.setFromEuler(e);
    pos.set(s.x, s.y - s.s * 0.15, s.z);
    sc.set(s.s * rand(0.9, 1.2), s.s * rand(0.8, 1.1), s.s * rand(0.9, 1.2));
    mtx.compose(pos, q, sc);
    im.setMatrixAt(i, mtx);
    // مدى لون الحجر: رمادي جاف بين الغامق والمتوسط، مش أبيض ومش فحم
    col.setRGB(1, 1, 1).offsetHSL(rand(-0.03, 0.03), rand(-0.10, 0.0), rand(-0.24, -0.02));
    im.setColorAt(i, col);
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.userData.solid = "rock";
  im.castShadow = true;
  im.receiveShadow = true;
  scene.add(im);
  return spots.length;
}

// ---------- الواجهة ----------



// ---------- غطاء أرضي للممر ----------
// شبكة واحدة ماشية على شبكة الأرض نفسها، راكبة فوقها ١٢ سم،
// بتمشي على الجنبين لحد ١١٢ م وبتغطي الرملة كلها تحتـها.
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const h = (a, b) => {
    let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = h(xi, zi) * (1 - u) + h(xi + 1, zi) * u;
  const b = h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u;
  return a * (1 - v) + b * v;
}

// ---------- أثاث الطريق ----------
// جوه scenery.js نفسه: ملف واحد بيتلزق ويشتغل. لو أي موديل مش موجود، الباقي بيكمل.

const FILES = {
  guardrail: "/models/guardrail.glb",
  delineator: "/models/delineator.glb",
  kmStone: "/models/km_stone.glb",
  chevron: "/models/chevron_board.glb",
  warning: "/models/curve_warning.glb",
  roundel: "/models/speed_roundel.glb",
  boulder: "/models/boulder_01_low.glb",
};

const RAIL_LEN = 8.0; // طول قطعة الحاجز
const RAIL_OFF = 5.35; // بعد الحاجز عن مركز الطريق
const POST_OFF = 5.6; // الديلينيتور
const STONE_OFF = 6.1; // حجر الكيلو
const SIGN_OFF = 5.9; // اللوحات

function loadOne(loader, url) {
  return new Promise((res) => {
    loader.load(
      url,
      res,
      undefined,
      (e) => {
        // ممنوع الغلطة تعدي في السكوت: بنقول المسار بالظبط
        console.warn("[scenery] furniture model FAILED to load:", url, e && e.message ? "- " + e.message : "");
        res(null);
      },
    );
  });
}

// مسار الطريق بالأمتار: بنمشي عليه بالمسافة مش بفهرس النقطة
function makePath(frame, NR) {
  const pts = [];
  for (let i = 0; i < NR; i++) pts.push(frame(i));
  const dist = [0];
  for (let i = 1; i < NR; i++) {
    dist.push(dist[i - 1] + Math.hypot(pts[i].p.x - pts[i - 1].p.x, pts[i].p.z - pts[i - 1].p.z));
  }
  const total = dist[dist.length - 1];
  function at(s) {
    s = Math.max(0, Math.min(total, s));
    let lo = 0,
      hi = dist.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (dist[mid] <= s) lo = mid;
      else hi = mid;
    }
    const seg = Math.max(1e-6, dist[hi] - dist[lo]);
    const t = (s - dist[lo]) / seg;
    const a = pts[lo],
      b = pts[hi];
    let tx = a.tx + (b.tx - a.tx) * t,
      tz = a.tz + (b.tz - a.tz) * t;
    const L = Math.hypot(tx, tz) || 1;
    tx /= L;
    tz /= L;
    return {
      x: a.p.x + (b.p.x - a.p.x) * t,
      y: a.p.y + (b.p.y - a.p.y) * t,
      z: a.p.z + (b.p.z - a.p.z) * t,
      tx,
      tz,
      sx: tz,
      sz: -tx,
      i: lo,
    };
  }
  // الانحناء بالإشارة: موجب = الطريق بيلف يمين، فبرّه المنحنى على الشمال
  function curvature(s, half = 12) {
    const a = at(s - half),
      b = at(s + half);
    const cross = a.tx * b.tz - a.tz * b.tx;
    const dot = a.tx * b.tx + a.tz * b.tz;
    return Math.atan2(cross, dot) / (2 * half);
  }
  return { at, curvature, total };
}

// بناخد نسخة من هندسة كل جزء مع تحويله، ونحطها instanced
function instanceParts(root, mats, opts = {}) {
  if (!root || !mats.length) return 0;
  root.updateMatrixWorld(true);
  let parts = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const mat = o.material.clone();
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = opts.castShadow !== false;
    im.receiveShadow = true;
    im.frustumCulled = true;
    im.name = "jpFurniture";
    parts++;
  });
  return parts;
}

// نفس الحاجة، بس بترجّع الـ InstancedMesh نفسه بدل ما تحطه في المشهد
function buildInstanced(root, mats, castShadow = true) {
  const out = [];
  if (!root || !mats.length) return out;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const mat = o.material.clone();
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    // الجلاميد طلعت سودة: معدن ١ من غير خريطة بيطلع أسود
    mat.metalness = 0;
    if (mat.roughness === undefined || mat.roughness < 0.5) mat.roughness = 0.9;
    if (!mat.map && mat.color && mat.color.getHex() === 0x000000) mat.color.setHex(0x8d887c);
    mat.side = THREE.DoubleSide;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    im.name = "jpFurniture";
    out.push(im);
  });
  return out;
}

const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler(),
  P = new THREE.Vector3(),
  S = new THREE.Vector3();

// yaw بحيث المحور المحلي +X يمشي مع الطريق
const yawAlong = (tx, tz) => Math.atan2(-tz, tx);
// yaw بحيث الوش المحلي +Z يبص على العربية الجاية
const yawFacing = (tx, tz) => Math.atan2(-tx, -tz);

function place(x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
  E.set(0, yaw, 0);
  Q.setFromEuler(E);
  P.set(x, y, z);
  S.set(sx, sy, sz);
  return new THREE.Matrix4().compose(P, Q, S);
}

async function addFurniture(scene, ctx) {
  const { frame, planeHeight, regionAt, NR } = ctx;
  const path = makePath(frame, NR);
  const loader = new GLTFLoader();
  const names = Object.keys(FILES);
  const loaded = {};
  const res = await Promise.all(names.map((n) => loadOne(loader, FILES[n])));
  names.forEach((n, i) => (loaded[n] = res[i]));
  const missing = names.filter((n) => !loaded[n]);
  console.info(
    "[scenery] furniture models:",
    names.map((n) => n + (loaded[n] ? " ok" : " MISSING(" + FILES[n] + ")")).join(" | "),
  );
  if (missing.length) console.warn("[scenery] furniture: " + missing.length + " model(s) missing, using fallbacks where possible");
  // لو حجر الجلاميد ناقص، بنبني صخرة إجرائية عشان المشهد ما يفقدش عنصر كامل
  if (!loaded.boulder) {
    const bg = new THREE.IcosahedronGeometry(1, 1);
    const bp = bg.attributes.position;
    const bv = new THREE.Vector3();
    for (let i = 0; i < bp.count; i++) {
      bv.fromBufferAttribute(bp, i);
      bv.multiplyScalar(1 + (Math.random() - 0.5) * 0.5);
      bv.y *= 0.8;
      bp.setXYZ(i, bv.x, bv.y, bv.z);
    }
    bg.computeVertexNormals();
    const grp = new THREE.Group();
    grp.add(
      new THREE.Mesh(
        bg,
        new THREE.MeshStandardMaterial({ color: 0x8d887c, roughness: 0.95, metalness: 0, flatShading: true }),
      ),
    );
    loaded.boulder = { scene: grp };
    console.warn("[scenery] boulder: using procedural fallback rock");
  }

  const groundAt = (x, z) => planeHeight(x, z);
  const counts = {};

  // ---- ١) الحاجز: قطع ٨ متر على برّه المنحنيات ----
  if (loaded.guardrail && !ctx.noGuardrail) {
    const mats = [];
    const step = 2;
    let s = 10;
    while (s < path.total - 10) {
      const k = path.curvature(s, 14);
      if (Math.abs(k) > 0.0055) {
        const p = path.at(s);
        const side = k > 0 ? 1 : -1; // برّه المنحنى
        const x = p.x + p.sx * RAIL_OFF * side,
          z = p.z + p.sz * RAIL_OFF * side;
        const yaw = yawAlong(p.tx, p.tz);
        // القطعة لازم تبدأ من مكانها وتمشي مع الطريق
        mats.push(place(x, groundAt(x, z) + 0.06, z, yaw));
        s += RAIL_LEN;
      } else {
        s += step;
      }
    }
    for (const im of buildInstanced(loaded.guardrail.scene, mats)) scene.add(im);
    counts.guardrail = mats.length;
    // الحاجز القديم البسيط بيختفي لو الحاجز الحقيقي اتحمّل
    scene.traverse((o) => {
      if (o.name === "jpLegacyRail") o.visible = false;
    });
  }

  // ---- ٢) الديلينيتور كل ٢٥ متر ----
  if (loaded.delineator) {
    const mats = [];
    for (let s = 12; s < path.total - 12; s += 25) {
      const p = path.at(s);
      for (const side of [1, -1]) {
        const x = p.x + p.sx * POST_OFF * side,
          z = p.z + p.sz * POST_OFF * side;
        mats.push(place(x, groundAt(x, z), z, yawFacing(p.tx, p.tz)));
      }
    }
    for (const im of buildInstanced(loaded.delineator.scene, mats)) scene.add(im);
    counts.delineator = mats.length;
  }

  // ---- ٣) حجر الكيلو كل ١٠٠ متر ----
  if (loaded.kmStone) {
    const mats = [];
    for (let s = 30; s < path.total - 20; s += 100) {
      const p = path.at(s);
      const x = p.x - p.sx * STONE_OFF,
        z = p.z - p.sz * STONE_OFF;
      mats.push(place(x, groundAt(x, z), z, yawFacing(p.tx, p.tz)));
    }
    for (const im of buildInstanced(loaded.kmStone.scene, mats)) scene.add(im);
    counts.kmStone = mats.length;
  }

  // ---- ٤) اللوحات: شيفرون على المنحنى الضيق، تحذير قبله، راوندل على المستقيم ----
  const bends = [];
  {
    let s = 15;
    while (s < path.total - 15) {
      const k = path.curvature(s, 12);
      if (Math.abs(k) > 0.016) {
        let a = s;
        while (a < path.total - 15 && Math.abs(path.curvature(a, 12)) > 0.016) a += 4;
        bends.push({ s0: s, s1: a, side: path.curvature(s, 12) > 0 ? 1 : -1 });
        s = a + 20;
      } else s += 6;
    }
  }
  if (loaded.chevron) {
    const mats = [];
    for (const b of bends) {
      const p = path.at((b.s0 + b.s1) / 2);
      for (let n = -1; n <= 1; n++) {
        const s = (b.s0 + b.s1) / 2 + n * 7;
        if (s < 5 || s > path.total - 5) continue;
        const q = path.at(s);
        const x = q.x + q.sx * SIGN_OFF * b.side,
          z = q.z + q.sz * SIGN_OFF * b.side;
        mats.push(place(x, groundAt(x, z), z, yawFacing(q.tx, q.tz)));
      }
    }
    for (const im of buildInstanced(loaded.chevron.scene, mats)) scene.add(im);
    counts.chevron = mats.length;
  }
  if (loaded.warning) {
    // اللوحة في الموديل واطية (٠.٢٦–١.٠٦ م) على عمود ١.٣٦ م، فبترفع لفوق العمود
    loaded.warning.scene.traverse((o) => {
      if (o.isMesh && o.name !== "warn_post") {
        o.position.y += 0.5;
        o.scale.x *= 0.85;
      }
    });
    const mats = [];
    for (const b of bends) {
      const s = b.s0 - 45;
      if (s < 8) continue;
      const q = path.at(s);
      const x = q.x + q.sx * SIGN_OFF * b.side,
        z = q.z + q.sz * SIGN_OFF * b.side;
      mats.push(place(x, groundAt(x, z), z, yawFacing(q.tx, q.tz)));
    }
    for (const im of buildInstanced(loaded.warning.scene, mats)) scene.add(im);
    counts.warning = mats.length;
  }
  if (loaded.roundel) {
    const mats = [];
    let s = 60;
    while (s < path.total - 40) {
      const k = path.curvature(s, 30);
      if (Math.abs(k) < 0.003) {
        const p = path.at(s);
        const x = p.x - p.sx * SIGN_OFF,
          z = p.z - p.sz * SIGN_OFF;
        mats.push(place(x, groundAt(x, z), z, yawFacing(p.tx, p.tz)));
        s += 240;
      } else s += 15;
    }
    for (const im of buildInstanced(loaded.roundel.scene, mats)) scene.add(im);
    counts.roundel = mats.length;
  }

  // ---- ٥) جلاميد على البنوك في الممر ----
  if (loaded.boulder) {
    const mats = [];
    let s = 20;
    let n = 0;
    while (s < path.total - 20) {
      const p = path.at(s);
      if (regionAt(p.i) > 0.3) {
        for (let k = 0; k < 3; k++) {
          const side = n % 2 ? 1 : -1;
          const off = 9 + Math.random() * 34;
          const x = p.x + p.sx * off * side + (Math.random() - 0.5) * 6;
          const z = p.z + p.sz * off * side + (Math.random() - 0.5) * 6;
          const sc = 0.7 + Math.random() * 1.5;
          mats.push(
            place(x, groundAt(x, z) - sc * 0.25, z, Math.random() * 6.28, sc, sc, sc),
          );
          n++;
        }
      }
      s += 11;
    }
    for (const im of buildInstanced(loaded.boulder.scene, mats)) scene.add(im);
    counts.boulder = mats.length;
  }

  scene.userData.jpFurniture = counts;
  return counts;
}

export async function createScenery(scene, renderer, ground) {
  const OFF = new URLSearchParams(location.search);
  const [diff, rough, nor, metalDiff, metalRough, gltf] = await Promise.all([
    loadTex("asphalt_02_diff_1k.jpg", true),
    loadTex("asphalt_02_rough_1k.jpg", false),
    loadTex("asphalt_02_nor_gl_1k.jpg", false),
    Promise.resolve(null),
    loadTex("metal_plate_rough.jpg", false),
    new Promise((res) =>
      new GLTFLoader().load("/models/conifer.glb", res, undefined, () => res(null)),
    ),
  ]);

  asphalt(scene, { diff, rough, nor });
  if (!OFF.has("nopaint")) {
    paint(scene, -4.45, 0.09, false, 0xe0b420); // خط أصفر على الحرف
    paint(scene, 4.45, 0.09, false, 0xe6e3d8); // خط أبيض على الحرف المقابل
    paint(scene, 0, 0.07, true, 0xdedbd0); // خط منتصف متقطّع
  }

  // خطوط world.js البيضاء (y + 0.23) بتطلع من تحت الأسفلت عند المنحنى: نخفيها وخطوطي هي المرجع
  scene.traverse((o) => {
    if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xe8e6da)
      o.visible = false;
  });

  const rail = guardrail(scene, { metalDiff, metalRough });
  const f = gltf ? plantForest(scene, gltf) : { trees: 0, tris: 0 };
  const g = grass(scene);
  const u = OFF.has("nounderstory") ? 0 : understory(scene);
  const rk = OFF.has("nostones") ? 0 : rocks(scene);
  const coverN = 0;
  tuneLighting(scene, renderer);

  scene.userData.jpTrees = {
    trees: f.trees,
    tris: f.tris,
    minRoadDist: f.minRoadDist,
    under6: f.under6,
    posts: rail.posts,
    railRuns: rail.runs,
    grass: g,
    understory: u,
    rocks: rk,
    cover: coverN,
  };
  try {
    if (OFF.has("nofurn")) throw new Error("off");
    scene.userData.jpFurniture = await addFurniture(scene, {
      frame,
      planeHeight,
      regionAt,
      NR,
      noGuardrail: true,
    });
  } catch (e) {
    console.warn("furniture skipped:", e && e.message);
  }

  // ---------- تشخيص الظل: أي ميش المفروض يستقبل ظل ----------
  const fixed = [], noCast = [];
  scene.traverse((o) => {
    if (!(o.isMesh || o.isInstancedMesh)) return;
    if (o.material && (o.material.isSpriteMaterial || o.material.isShaderMaterial)) return;
    if (o.receiveShadow === false) {
      o.receiveShadow = true;
      fixed.push(o.name || o.type);
    }
    if ((o.isInstancedMesh || o.geometry?.attributes?.position?.count > 200) && o.castShadow === false && o.name !== "jpFurniture")
      noCast.push(o.name || o.type);
  });
  console.info(
    "[scenery] shadow audit: meshes=" +
      (() => { let n = 0; scene.traverse((o) => { if (o.isMesh || o.isInstancedMesh) n++; }); return n; })() +
      " receiveShadow_fixed=" + (fixed.length ? fixed.join(",") : "none") +
      " castShadow_off=" + (noCast.length ? noCast.slice(0, 8).join(",") : "none"),
  );

  renderer.info.autoReset = true;

  // ---------- السما والبحر والنجوم (من النسخة اللي قبل كده) ----------
  const cvs = (size, draw, rep = 1) => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    draw(c.getContext("2d"), size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    t.anisotropy = 8;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const sea = scene.children.find((o) => o.geometry?.parameters?.width === 3000);
  const waves = cvs(256, (g, n) => {
    const img = g.createImageData(n, n), k = (Math.PI * 2) / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        img.data[i] = 128 + 40 * Math.sin(k * (3 * x + 2 * y)) + 25 * Math.sin(k * (7 * x - 5 * y));
        img.data[i + 1] = 128 + 40 * Math.cos(k * (2 * x - 4 * y)) + 25 * Math.sin(k * (6 * x + 8 * y));
        img.data[i + 2] = 255;
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  });
  if (sea) {
    sea.material.normalMap = waves;
    // الضباب كان بيحوّل البحر لضباب أبيض على ٣٠٠-٤٠٠ متر: نفصله ونخلي اللون هو اللي بيقرّب المسافة
    sea.material.fog = false;
    sea.material.color.set(0x2a6f96);
    sea.material.roughness = 0.55;
    // ضباب أفق خاص بالبحر: يمتزج بلون السما تدريجيًا مع البعد، والماء القريب يفضل أزرق
    const hazeU = { value: new THREE.Color(0xc6dae6) };
    sea.material.onBeforeCompile = (sh) => {
      sh.uniforms.uHaze = hazeU;
      sh.vertexShader = "varying float vSeaDist;\n" + sh.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\n  vSeaDist = -mvPosition.z;",
      );
      sh.fragmentShader = "uniform vec3 uHaze;\nvarying float vSeaDist;\n" + sh.fragmentShader.replace(
        "#include <dithering_fragment>",
        "#include <dithering_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, smoothstep(220.0, 1300.0, vSeaDist));",
      );
    };
    scene.userData.seaHaze = hazeU;
    sea.material.needsUpdate = true;
  }

  const puff = cvs(256, (g, n) => {
    g.clearRect(0, 0, n, n);
    // سحابة مبنية من بفات صغيرة متراكمة على قاعدة مسطحة،
    // عشان تبان كتلة ليها شكل مش بقعة بيضة مدورة
    for (let i = 0; i < 90; i++) {
      const u = Math.random();
      const cx = n * (0.1 + 0.8 * u);
      const bulge = Math.sin(Math.PI * u);
      const cy = n * (0.72 - 0.34 * Math.random() * bulge);
      const r = n * (0.05 + Math.random() * 0.1) * (0.45 + 0.75 * bulge);
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, "rgba(255,255,255,0.30)");
      gr.addColorStop(0.55, "rgba(255,255,255,0.13)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, r, 0, 6.29);
      g.fill();
    }
  });
  puff.wrapS = puff.wrapT = THREE.ClampToEdgeWrapping;
  const cloudMats = [0.0, 0.06, 0.12].map(
    (g) =>
      new THREE.SpriteMaterial({
        map: puff,
        fog: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.55,
        color: new THREE.Color(1 - g * 0.25, 1 - g * 0.2, 1 - g * 0.05),
      }),
  );
  const clouds = Array.from({ length: 32 }, (_, i) => {
    const s = new THREE.Sprite(cloudMats[i % 3]);
    s.position.set(rand(-900, 900), rand(190, 340), rand(-900, 900));
    const w = rand(220, 460);
    s.scale.set(w, w * rand(0.34, 0.5), 1);
    scene.add(s);
    return s;
  });

  const starTex = cvs(64, (g, n) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, n, n);
    g.fillStyle = "#fff";
    for (let i = 0; i < 40; i++) {
      const r = Math.random() * 1.4 + 0.3;
      g.beginPath();
      g.arc(Math.random() * n, Math.random() * n, r, 0, 6.29);
      g.fill();
    }
  });
  const starMat = new THREE.PointsMaterial({
    size: 3.2, map: starTex, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: false,
  });
  const starPos = [];
  for (let i = 0; i < 1500; i++) {
    const u = rand(0, 6.283), v = rand(0.03, 1);
    const r = 1500;
    starPos.push(Math.cos(u) * Math.sqrt(1 - v * v) * r, v * r, Math.sin(u) * Math.sqrt(1 - v * v) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  const oldSky = scene.children.find((o) => o.material?.uniforms?.sunPosition);
  if (oldSky) oldSky.visible = false;
  const skyU = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 top, low; varying vec3 p;
        void main(){
          gl_FragColor = vec4(mix(low, top, pow(max(normalize(p).y, 0.0), 0.55)), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(dome);
  const dayTop = new THREE.Color(0x3f78b4), dayLow = new THREE.Color(0xc6dae6),
    nightTop = new THREE.Color(0x050a1c), nightLow = new THREE.Color(0x17233f);

  const sun = scene.children.find((o) => o.isDirectionalLight);
  const hemi = scene.children.find((o) => o.isHemisphereLight);
  const noon = new THREE.Color(0xfff2dd), dusk = new THREE.Color(0xff9a4d), haze = new THREE.Color(0xf2a878);
  let last = 0;

  return {
    update(t, day) {
      const dt = t - last;
      last = t;
      const warm = 1 - Math.abs(day * 2 - 1);
      // شمس قوية وظل غامق بدل الإضاءة المسطّحة
      if (sun) {
        sun.color.copy(noon).lerp(dusk, 0.22 + warm * 0.5);
        sun.intensity = day * 3.4;
        // شمس واطية: زاوية ٢٢ درجة، فظل الحاجز والديلينيتور والشجر يبان على الأسفلت
        const tgt = sun.target ? sun.target.position : null;
        // ١٥ درجة ارتفاع، والسمت عمودي على متوسط اتجاه الطريق عشان الظل يقطع الأسفلت
        if (tgt) sun.position.set(tgt.x - 0.626 * 150, tgt.y + 0.6 * 150, tgt.z + 0.736 * 150);
      }
      // الليل: الضوء اللي تحت والضباب لازم يبردوا مع الساعة زي الشمس
      const night = Math.min(1, Math.max(0, 1 - day * 1.9));
      const nightHaze = new THREE.Color(0x0e1626);
      const hemiDay = new THREE.Color(0x9a8660), hemiNight = new THREE.Color(0x101820);
      // الورق يبرد بالليل بنفس عامل الساعة، والنهار يفضل زي ما هو
      const fol = scene.userData.jpFoliage;
      if (fol) for (let i = 0; i < fol.length; i++) fol[i].color.setScalar(0.3 + 0.7 * day);
      if (hemi) {
        hemi.intensity = 0.35 + day * 1.0;
        hemi.groundColor.copy(hemiDay).lerp(hemiNight, night);
        if (hemi.color) hemi.color.lerp(new THREE.Color(0x0d1420), night * 0.85);
      }
      if (scene.fog) {
        // منظور جوي: المسافة تغسل في لون الأفق
        scene.fog.near = 80;
        scene.fog.far = 620;
        scene.fog.color.lerp(haze, (0.12 + warm * 0.55) * Math.min(1, day * 2.2));
        if (day > 0.4) scene.fog.color.copy(skyU.low.value);
        scene.fog.color.lerp(nightHaze, night);
      }
      const cg = [0.0, 0.06, 0.12];
      cloudMats.forEach((m, i) => {
        m.color.setScalar(0.12 + day * 0.88);
        m.color.lerp(haze, warm * 0.6);
        m.color.multiplyScalar(1 - cg[i] * 0.3);
        m.opacity = 0.44 + 0.3 * day;
      });
      skyU.top.value.copy(nightTop).lerp(dayTop, day);
      skyU.low.value.copy(nightLow).lerp(dayLow, day).lerp(haze, warm * 0.8 * day);
      if (scene.userData.seaHaze) scene.userData.seaHaze.value.copy(skyU.low.value);
      starMat.opacity = 1 - day;
      stars.visible = day < 0.9;
      waves.offset.set(t * 0.012, t * 0.02);
      for (const c of clouds) {
        c.position.x += dt * 3;
        if (c.position.x > 900) c.position.x = -900;
      }
    },
  };
}
