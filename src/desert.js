// الصحرا: مدقات من غير أسفلت، صخور بركانية، شجيرات ناشفة، وغبار ورا العربية
import * as THREE from "three";
import { branches, allRoadPoints, groundAt, surface } from "./world.js";
import { desertAt, DESERT } from "./network.js";
import { materials } from "./kit.js";

const rand = (a, b) => a + Math.random() * (b - a);
const hash = (n) => ((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1;
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash(a * 57 + b * 131);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
};
const bell = (d, w) => Math.exp(-(d * d) / (w * w));
const HALF = 3.8;

function trackMaterial() {
  const map = materials().gravel.map;
  const m = new THREE.MeshStandardMaterial({ map, color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = "attribute vec2 track; varying vec2 vT;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvT = track;");
    s.fragmentShader = `varying vec2 vT;
      float dn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        #define H(q) fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453)
        return mix(mix(H(i), H(i + vec2(1,0)), f.x), mix(H(i + vec2(0,1)), H(i + 1.0), f.x), f.y); }
      ` + s.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
        float l = vT.y, a = abs(l);
        float ragged = (dn(vT * 0.9) - 0.5) * 1.3 + (dn(vT * 4.0) - 0.5) * 0.4;
        if (a + ragged > 3.45) discard;
        float grain = dot(diffuseColor.rgb, vec3(0.333));
        vec3 sand = vec3(0.34, 0.19, 0.095) * (0.8 + grain * 0.9);
        float rut = 1.0 - smoothstep(0.22, 0.5, abs(a - 0.95));
        sand = mix(sand, sand * vec3(1.3, 1.27, 1.2), rut * (0.5 + 0.5 * dn(vT * vec2(0.3, 2.0))));
        // خطوط الكاوتش
        float lines = sin(l * 58.0 + dn(vT * 0.4) * 3.0) * 0.5 + 0.5;
        float tread = step(0.5, fract(vT.x * 3.2 + abs(a - 0.95) * 2.5));
        sand *= 1.0 - rut * (0.14 * lines + 0.12 * tread);
        sand *= 0.85 + 0.3 * dn(vT * vec2(0.12, 0.7));
        sand = mix(sand, vec3(0.45, 0.36, 0.27), smoothstep(0.68, 0.85, dn(vT * 0.22 + 9.0)) * 0.45);
        diffuseColor.rgb = sand;`);
  };
  return m;
}

function ribbon(scene, path, mat) {
  const curve = new THREE.CatmullRomCurve3(path), pts = curve.getSpacedPoints(Math.ceil(curve.getLength() / 0.6));
  const COLS = 32, CHUNK = 60, meshes = [];
  const paved = allRoadPoints.filter((p) => !desertAt(p.x, p.z));
  for (let from = 0; from < pts.length - 1; from += CHUNK) {
    const part = pts.slice(from, from + CHUNK + 1), pos = [], uv = [], info = [], ix = [];
    part.forEach((p, i) => {
      const k = from + i, a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, pts.length - 1)];
      const side = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize(), s = k * 0.6;
      const near = paved.reduce((d, q) => Math.min(d, (q.x - p.x) ** 2 + (q.z - p.z) ** 2), 1e9) ** 0.5;
      const fade = THREE.MathUtils.smoothstep(near, 5.5, 12);
      for (let c = 0; c <= COLS; c++) {
        const l = (c / COLS) * 2 * HALF - HALF, al = Math.abs(l);
        const edge = THREE.MathUtils.smoothstep(al, 2.9, HALF);
        // أخدودين خفاف، وحرف تراب متكوم على الجنبين
        let h = -0.07 * bell(al - 0.95, 0.3) + 0.11 * bell(al - 2.85, 0.28) * noise(s * 0.4, Math.sign(l) * 9);
        h += (noise(s * 1.1, l * 1.4) - 0.5) * 0.05;
        const y = THREE.MathUtils.lerp(0.19, THREE.MathUtils.lerp(0.3, 0.14, edge) + h, fade);
        const x = p.x + side.x * l, z = p.z + side.z * l;
        pos.push(x, p.y + y, z);
        uv.push(x / 3, z / 3);
        info.push(s, l);
      }
      if (i)
        for (let c = 0; c < COLS; c++) {
          const q = (i - 1) * (COLS + 1) + c, r = q + COLS + 1;
          ix.push(q, q + 1, r, q + 1, r + 1, r);
        }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("track", new THREE.Float32BufferAttribute(info, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}

// صخرة غير منتظمة
function rockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.7 + hash(Math.round(v.x * 9) * 7 + Math.round(v.y * 9) * 13 + Math.round(v.z * 9) * 29) * 0.6;
    p.setXYZ(i, v.x * k, v.y * k * 0.7, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

// شجيرة ناشفة كروية من عيدان رفيعة
function bushGeo() {
  const pos = [], nor = [], v = new THREE.Vector3();
  for (let i = 0; i < 240; i++) {
    v.randomDirection();
    v.y = Math.abs(v.y) * 0.8;
    const len = rand(0.45, 1), tip = v.clone().multiplyScalar(len), base = v.clone().multiplyScalar(len * rand(0.1, 0.45));
    const side = new THREE.Vector3(-v.z, rand(-0.3, 0.3), v.x).normalize().multiplyScalar(0.022);
    for (const p of [base.clone().add(side), base.clone().sub(side), tip]) {
      pos.push(p.x, p.y, p.z);
      nor.push(v.x * 0.4, 1, v.z * 0.4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

function place(scene, geo, mat, list, shadow, solid) {
  if (!list.length) return;
  const im = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D();
  list.forEach((o, i) => {
    d.position.set(o.x, o.y, o.z);
    d.rotation.set(o.t ?? 0, o.r, 0);
    d.scale.set(o.s, o.sy ?? o.s, o.s);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    im.setColorAt(i, o.c);
  });
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.userData.keep = true;
  if (solid) im.userData.solid = "rock";
  scene.add(im);
}

export function createDesert(scene) {
  const tracks = branches.filter((b) => b.type === "sand");
  const mat = trackMaterial(), meshes = tracks.flatMap((b) => ribbon(scene, b.path, mat));
  const pts = tracks.flatMap((b) => b.path);
  const gap = (x, z) => pts.reduce((d, p) => Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2), 1e9) ** 0.5;
  const rocks = [], bushes = [], tufts = [];
  const col = (h, s, l) => new THREE.Color().setHSL(h + rand(-0.015, 0.015), s, l * rand(0.8, 1.2));
  const rock = (x, z, size, dark) => {
    if (desertAt(x, z) < 0.6 || gap(x, z) < 3.2 + size) return;
    rocks.push({ x, y: groundAt(x, z) + size * 0.2, z, r: rand(0, 6), t: rand(-0.4, 0.4), s: size, sy: size * rand(0.6, 1.1), c: dark ? col(0.05, 0.12, 0.07) : col(0.06, 0.34, 0.2) });
  };
  // حصى وصخور على أطراف المدق
  for (const b of tracks)
    b.path.forEach((p, i) => {
      const n = b.path[i + 1];
      if (!n) return;
      const s = new THREE.Vector3(n.z - p.z, 0, p.x - n.x).normalize();
      for (const side of [-1, 1])
        for (let k = 0; k < 9; k++) {
          const off = (3.2 + Math.random() ** 2 * 4) * side;
          rock(p.x + s.x * off + rand(-1.5, 1.5), p.z + s.z * off + rand(-1.5, 1.5), 0.05 + Math.random() ** 4 * 0.6, Math.random() < 0.4);
        }
    });
  // شجيرات على حرف المدق
  for (const p of pts)
    for (let k = 0; k < 3; k++) {
      const a = rand(0, 6.28), r = rand(4.8, 14), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (desertAt(x, z) < 0.5 || gap(x, z) < 4.6 || Math.random() < 0.4) continue;
      const y = groundAt(x, z);
      if (k === 0) bushes.push({ x, y, z, r: rand(0, 6), s: rand(0.45, 1), c: col(0.095, 0.42, 0.24) });
      else tufts.push({ x, y: y - 0.03, z, r: rand(0, 6), s: rand(0.45, 0.95), c: col(0.11, 0.6, 0.32) });
    }
  // كتل صخر بركاني، وشجيرات وحشائش ناشفة في مجموعات
  const [cx, cz, inner] = DESERT;
  const spot = () => {
    const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * (inner + 70);
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  };
  for (let i = 0; i < 340; i++) {
    const [x, z] = spot(), dark = Math.random() < 0.75;
    for (let k = 0; k < 16; k++) rock(x + rand(-7, 7), z + rand(-7, 7), 0.2 + Math.random() ** 3 * 1.5, dark);
  }
  for (let i = 0; i < 1800; i++) {
    const [x, z] = spot();
    for (let k = 0; k < 5; k++) {
      const px = x + rand(-6, 6), pz = z + rand(-6, 6);
      if (desertAt(px, pz) < 0.5 || gap(px, pz) < 4.6) continue;
      const y = groundAt(px, pz);
      if (k < 2) bushes.push({ x: px, y, z: pz, r: rand(0, 6), s: rand(0.5, 1.15), c: Math.random() < 0.5 ? col(0.1, 0.45, 0.3) : col(0.08, 0.2, 0.2) });
      else tufts.push({ x: px, y: y - 0.03, z: pz, r: rand(0, 6), s: rand(0.5, 0.95), c: col(0.11, 0.55, 0.36) });
    }
  }
  const stone = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  const dry = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
  place(scene, rockGeo(), stone, rocks, true, true);
  place(scene, bushGeo(), dry, bushes, true);
  const straw = bushGeo().scale(0.55, 0.85, 0.55);
  place(scene, straw, dry, tufts, false);

  // لافتة عند أول المدق
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#7a5a34"; g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#fff3d6"; g.font = "bold 60px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "rtl";
  g.fillText("مدق الصحرا ⬅", 256, 66);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), side: THREE.DoubleSide }));
  const sx = -84, sz = 729, sy = groundAt(sx, sz);
  face.position.set(sx, sy + 2.6, sz);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), materials().dark);
  post.position.set(sx, sy + 1.3, sz - 0.1);
  scene.add(face, post);

  // غبار ورا العربية على الرمل
  const dc = document.createElement("canvas");
  dc.width = dc.height = 64;
  const dg = dc.getContext("2d"), grad = dg.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, "rgba(255,255,255,.85)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  dg.fillStyle = grad;
  dg.fillRect(0, 0, 64, 64);
  const dustMap = new THREE.CanvasTexture(dc), back = new THREE.Vector3();
  const puffs = Array.from({ length: 40 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustMap, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false;
    scene.add(s);
    return { s, age: 9 };
  });
  let next = 0, wait = 0;

  return {
    meshes,
    update(dt, car, speed, day) {
      const p = car.position;
      wait -= dt;
      if (wait <= 0 && Math.abs(speed) > 3 && desertAt(p.x, p.z) > 0.3) {
        wait = 0.06;
        const q = puffs[next++ % puffs.length];
        back.set(rand(-1.1, 1.1), 0.5, speed > 0 ? 2.3 : -2.3);
        car.localToWorld(q.s.position.copy(back));
        q.age = 0;
        q.power = Math.min(1, Math.abs(speed) / 16);
      }
      for (const q of puffs) {
        if (q.age > 2.2) { q.s.visible = false; continue; }
        q.age += dt;
        q.s.visible = true;
        q.s.position.y += dt * 0.6;
        q.s.scale.setScalar(1 + q.age * 2.6);
        q.s.material.opacity = 0.34 * q.power * Math.max(0, 1 - q.age / 2.2);
        q.s.material.color.setRGB(0.78, 0.62, 0.45).multiplyScalar(0.12 + day * 0.88);
      }
    },
  };
}
