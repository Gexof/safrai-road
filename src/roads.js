import * as THREE from "three";
import { road, branches, groundAt } from "./world.js";
import { segDist, river } from "./network.js";
import { materials } from "./kit.js";

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
const loader = new THREE.TextureLoader();
function tex(file, srgb, rx = 1, ry = 1) {
  const t = loader.load("/textures/" + file);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function box(scene, w, h, d, m, pos, yaw, pitch = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.copy(pos);
  b.rotation.set(pitch, yaw, 0, "YXZ");
  b.castShadow = b.receiveShadow = true;
  scene.add(b);
  return b;
}
function sign(scene, text, x, z, yaw) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#1f5e3a"; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "#fff"; g.lineWidth = 8; g.strokeRect(8, 8, 496, 112);
  g.fillStyle = "#fff"; g.font = "bold 58px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "rtl";
  g.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const y = groundAt(x, z);
  box(scene, 0.15, 3, 0.15, mat(0x777777), new THREE.Vector3(x, y + 1.5, z), yaw);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), mat(0xffffff, { map: t, side: THREE.FrontSide }));
  face.position.set(x, y + 3.2, z);
  face.rotation.y = yaw;
  scene.add(face);
}

export function createRoads(scene, meshes) {
  // خامة الأسفلت نفسها اللي على الطريق الرئيسي
  const asphalt = mat(0x9a9a9a, {
    map: tex("asphalt_02_diff_1k.jpg", true), normalMap: tex("asphalt_02_nor_gl_1k.jpg"),
    roughnessMap: tex("asphalt_02_rough_1k.jpg"), side: THREE.DoubleSide,
  });
  const dirt = mat(0x8a6f4d, { normalMap: tex("asphalt_02_nor_gl_1k.jpg"), side: THREE.DoubleSide, roughness: 1 });
  branches.forEach((b, i) => {
    meshes[i].material = b.type === "asphalt" ? asphalt : dirt;
    meshes[i].receiveShadow = true;
    if (b.type !== "asphalt") {
      meshes[i].position.y = -0.04; // المدق تحت الأسفلت عند التقاطع
      return;
    }
    // خط متقطع في النص
    const dv = [], di = [];
    for (let k = 0; k < b.path.length - 1; k += 4) {
      const p = b.path[k], n = b.path[k + 1], s = new THREE.Vector3(n.z - p.z, 0, p.x - n.x).normalize().multiplyScalar(0.1);
      const at = dv.length / 3;
      for (const q of [p, n]) dv.push(q.x + s.x, q.y + 0.25, q.z + s.z, q.x - s.x, q.y + 0.25, q.z - s.z);
      di.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.Float32BufferAttribute(dv, 3));
    dg.setIndex(di);
    dg.computeVertexNormals();
    scene.add(new THREE.Mesh(dg, mat(0xe6e3d8, { side: THREE.DoubleSide })));
    for (const side of [-1, 1]) {
      const v = [], ix = [];
      b.path.forEach((p, k) => {
        const n = b.path[Math.min(k + 1, b.path.length - 1)], m = b.path[Math.max(k - 1, 0)];
        const s = new THREE.Vector3(n.z - m.z, 0, m.x - n.x).normalize();
        for (const o of [b.half - 0.35, b.half - 0.2]) v.push(p.x + s.x * o * side, p.y + 0.24, p.z + s.z * o * side);
        if (k) { const a = k * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      const edge = new THREE.Mesh(g, mat(0xe6e3d8, { side: THREE.DoubleSide }));
      edge.userData.clip = true;
      scene.add(edge);
    }
  });

  // الكباري: أي جزء من طريق معدّي فوق النهر
  const planks = mat(0xffffff, { map: tex("hardwood2_diffuse.jpg", true), bumpMap: tex("hardwood2_bump.jpg"), bumpScale: 0.6 });
  const concrete = mat(0xb9b4aa);
  const solids = [];
  const up = (p, dy) => new THREE.Vector3(p.x, p.y + dy, p.z);
  for (const [path, half, wood] of [[road, 5, false], ...branches.map((b) => [b.path, b.half, b.type === "dirt"])]) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      if (segDist((a.x + b.x) / 2, (a.z + b.z) / 2, river) > 19) continue;
      const d = b.clone().sub(a), len = d.length(), yaw = Math.atan2(d.x, d.z), pitch = -Math.asin(d.y / len);
      const mid = a.clone().add(b).multiplyScalar(0.5), side = new THREE.Vector3(d.z, 0, -d.x).normalize();
      const m = wood ? planks : concrete;
      box(scene, half * 2 + 0.8, 0.5, len + 0.15, m, up(mid, -0.16), yaw, pitch);
      if (wood) box(scene, half * 2, 0.06, len - 0.25, m, up(mid, 0.25), yaw, pitch); // ألواح
      for (const s of [-1, 1]) {
        const edge = mid.clone().addScaledVector(side, (half + 0.2) * s);
        box(scene, 0.18, 0.18, len + 0.15, m, up(edge, 1.15), yaw, pitch);
        box(scene, 0.22, 1.2, 0.22, m, up(edge, 0.6), yaw);
        solids.push({ x: edge.x, y: edge.y - 0.5, z: edge.z, r: 0.25 });
        if (i % 3 === 0) box(scene, 0.6, mid.y + 4, 0.6, m, new THREE.Vector3(edge.x, (mid.y - 4) / 2, edge.z), yaw);
      }
    }
  }

  // صخور على منحدرات الممر، بنفس موديل وخامة صخور اللعبة
  const rock = scene.children.find((o) => o.isInstancedMesh && o.userData.solid === "rock");
  if (rock) {
    const places = [];
    const pass = branches[0];
    for (let k = 8; k < pass.path.length - 8; k += 2) {
      const p = pass.path[k], n = pass.path[k + 1];
      const s = new THREE.Vector3(n.z - p.z, 0, p.x - n.x).normalize();
      for (const side of [-1, 1]) {
        const off = (8 + Math.random() * 18) * side, x = p.x + s.x * off, z = p.z + s.z * off, y = groundAt(x, z);
        if (y > 3 && Math.random() < 0.6) places.push([x, y, z, 0.4 + Math.random() ** 2 * 2.2]);
      }
    }
    const im = new THREE.InstancedMesh(rock.geometry, rock.material, places.length);
    const d = new THREE.Object3D();
    places.forEach(([x, y, z, sc], i) => {
      d.position.set(x, y + sc * 0.15, z);
      d.rotation.set(0, i * 2.4, 0);
      d.scale.setScalar(sc);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    });
    im.userData.solid = "rock";
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
  }

  // الدرابزين ما يقفلش مداخل الطرق المتفرعة
  const mouths = branches.flatMap((b) => b.path);
  for (const rail of scene.userData.solidMeshes ?? []) {
    rail.updateMatrixWorld(true);
    const src = rail.geometry.index ? rail.geometry.toNonIndexed() : rail.geometry;
    const pos = src.attributes.position, keep = [], v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i).applyMatrix4(rail.matrixWorld);
      if (!mouths.some((p) => Math.hypot(p.x - v.x, p.z - v.z) < 6.5 && Math.abs(p.y - v.y) < 4)) keep.push(i, i + 1, i + 2);
    }
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(src.attributes))
      g.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap((i) => Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c))), a.itemSize));
    rail.geometry = g;
  }

  tunnel(scene, branches[0], solids);
  const falls = waterfall(scene);

  // لافتات التقاطعات
  sign(scene, "⬅ الممر الجبلي", 441, -126, 0.6);
  sign(scene, "⬅ كوبري الخشب", -87, 201, 0);
  sign(scene, "طريق البحيرة ⬅", -76, 398, 0);
  return { solids, update: falls };
}

// نفق صخري فوق جزء من الممر: من برّه صخر ومن جوّه خرسانة ولمبات
function tunnel(scene, pass, solids) {
  const from = Math.floor(pass.path.length * 0.33), path = pass.path.slice(from, from + 70), R = pass.half + 1.3, N = 24;
  function shell(radius, lumpy, material) {
    const v = [], ix = [], uv = [];
    path.forEach((p, k) => {
      const n = path[Math.min(k + 1, path.length - 1)], m = path[Math.max(k - 1, 0)];
      const s = new THREE.Vector3(n.z - m.z, 0, m.x - n.x).normalize();
      for (let j = 0; j <= N; j++) {
        const a = (j / N) * Math.PI;
        const r = radius + lumpy * (1.5 + Math.sin(k * 0.45 + j * 0.55) + 0.5 * Math.cos(k * 0.8 - j * 0.9)) * Math.sin(a);
        uv.push(k / 4, j / 3);
        v.push(p.x + s.x * Math.cos(a) * r, p.y - 0.3 + Math.sin(a) * r * 0.85, p.z + s.z * Math.cos(a) * r);
        if (k && j) {
          const c = k * (N + 1) + j, b = c - N - 1;
          ix.push(b - 1, c - 1, b, b, c - 1, c);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(ix);
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return v;
  }
  const inner = shell(R, 0, mat(0xbcb6aa, { map: materials().stone.map, side: THREE.DoubleSide }));
  const stone = scene.children.find((o) => o.isInstancedMesh && o.userData.solid === "rock")?.material.map ?? null;
  const rockMat = mat(0x9a9285, { map: stone, side: THREE.DoubleSide });
  const outer = shell(R + 2.2, 0.8, rockMat);
  mountain(scene, path, R, stone);
  // قفل الفتحتين بين الغلافين
  for (const k of [0, path.length - 1]) {
    const v = [], at = (a, j) => a.slice((k * (N + 1) + j) * 3, (k * (N + 1) + j) * 3 + 3);
    for (let j = 0; j < N; j++)
      v.push(...at(inner, j), ...at(outer, j), ...at(inner, j + 1), ...at(inner, j + 1), ...at(outer, j), ...at(outer, j + 1));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    g.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: (v.length / 3) * 2 }, (_, i) => v[Math.floor(i / 2) * 3 + (i % 2)] / 3), 2));
    scene.add(new THREE.Mesh(g, rockMat));
    // قوس خرسانة حوالين المدخل
    const p = path[k], n = path[k ? k - 1 : 1];
    const arch = new THREE.Mesh(new THREE.TorusGeometry(R + 0.25, 0.45, 10, 40, Math.PI), mat(0xbdb8ae));
    arch.position.set(p.x, p.y - 0.3, p.z);
    arch.scale.y = 0.85;
    arch.rotation.y = Math.atan2(n.x - p.x, n.z - p.z);
    arch.castShadow = true;
    scene.add(arch);
    // أحجار المدخل ولافتة
    const fwd = new THREE.Vector3(n.x - p.x, 0, n.z - p.z).normalize().negate(),
      side = new THREE.Vector3(fwd.z, 0, -fwd.x), yaw = Math.atan2(fwd.x, fwd.z);
    for (let j = 0; j <= 14; j++) {
      const a = (j / 14) * Math.PI;
      const at = p.clone().addScaledVector(side, Math.cos(a) * (R + 1.05)).addScaledVector(fwd, 0.25);
      at.y += Math.sin(a) * (R + 1.05) * 0.85 - 0.3;
      box(scene, 1.15, 0.85, 0.8, materials().stone, at, yaw);
    }
    for (const s of [-1, 1]) {
      const at = p.clone().addScaledVector(side, s * (R + 0.4)).addScaledVector(fwd, 0.6);
      at.y += 0.7;
      box(scene, 0.35, 1.8, 0.1, mat(0xf2c200), at, yaw);
      for (let y = -0.6; y <= 0.6; y += 0.4)
        box(scene, 0.37, 0.16, 0.12, mat(0x1a1a1a), at.clone().setY(at.y + y), yaw);
    }
    const front = p.clone().addScaledVector(fwd, 0.75);
    sign(scene, "نفق الجبل", front.x, front.z, yaw);
    scene.children.at(-1).position.y = p.y + (R + 1.9) * 0.85;
    scene.children.at(-2).visible = false; // من غير عمود
  }
  const lamp = mat(0xfff2c8, { emissive: 0xffc860, emissiveIntensity: 2 });
  path.forEach((p, k) => {
    const n = path[Math.min(k + 1, path.length - 1)], m = path[Math.max(k - 1, 0)];
    const s = new THREE.Vector3(n.z - m.z, 0, m.x - n.x).normalize();
    if (k % 3 === 1) box(scene, 0.4, 0.15, 0.8, lamp, new THREE.Vector3(p.x, p.y - 0.45 + R * 0.85, p.z), Math.atan2(n.x - m.x, n.z - m.z));
    for (const side of [-R, R]) solids.push({ x: p.x + s.x * side, y: p.y - 0.5, z: p.z + s.z * side, r: 0.9 });
  });
}

// جبل فوق النفق: عشب على الأطراف وصخر على القمة
function mountain(scene, path, R, stone) {
  const N = 28, v = [], col = [], uv = [], ix = [];
  const grass = new THREE.Color(0x9fbf5a), rock = new THREE.Color(0xe6dccb), snow = new THREE.Color(0xffffff), c = new THREE.Color();
  const last = path.length - 1;
  path.forEach((p, k) => {
    const n = path[Math.min(k + 1, last)], m = path[Math.max(k - 1, 0)];
    const s = new THREE.Vector3(n.z - m.z, 0, m.x - n.x).normalize();
    const u = k / last, swell = Math.sin(Math.PI * u) ** 0.7;
    const width = R + 4 + 30 * swell, top = R + 3.2 + 24 * swell;
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * Math.PI, side = Math.cos(a);
      const bump = Math.sin(a) * swell * (3 * Math.sin(k * 0.31 + j * 0.8) + 2 * Math.cos(k * 0.67 - j * 0.45));
      const x = p.x + s.x * side * width, z = p.z + s.z * side * width;
      // الأطراف تلزق في الأرض اللي تحتها
      const foot = j === 0 || j === N ? Math.min(groundAt(x, z), p.y) - 1 : p.y - 0.3;
      const y = foot + Math.pow(Math.sin(a), 0.8) * (top + bump);
      v.push(x, y, z);
      uv.push(k / 3, j / 2);
      const h = y - p.y + Math.sin(k + j * 1.7) * 2;
      c.copy(grass).lerp(rock, THREE.MathUtils.smoothstep(h, 6, 15)).lerp(snow, THREE.MathUtils.smoothstep(h, 24, 30));
      col.push(c.r, c.g, c.b);
      if (k && j) {
        const q = k * (N + 1) + j, b = q - N - 1;
        ix.push(b - 1, q - 1, b, b, q - 1, q);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const face = mat(0xffffff, { vertexColors: true, map: stone, side: THREE.DoubleSide });
  const hill = new THREE.Mesh(g, face);
  hill.castShadow = hill.receiveShadow = true;
  scene.add(hill);
  plantOn(scene, v, N, path.length);

  // واجهة صخرية حوالين كل مدخل
  for (const k of [0, last]) {
    const fv = [], fc = [], fuv = [];
    const p = path[k], n = path[k ? k - 1 : 1];
    const t = new THREE.Vector3(n.x - p.x, 0, n.z - p.z).normalize(), s = new THREE.Vector3(t.z, 0, -t.x);
    const flip = k ? -1 : 1;
    const ring = (j) => {
      const a = (j / N) * Math.PI;
      const inner = p.clone().addScaledVector(s, Math.cos(a) * flip * (R + 0.9));
      inner.y += Math.sin(a) * (R + 0.9) * 0.85 - 0.3;
      const at = (k * (N + 1) + j) * 3;
      const outer = new THREE.Vector3(v[at], v[at + 1], v[at + 2]);
      return [inner, outer];
    };
    for (let j = 0; j < N; j++) {
      const [i0, o0] = ring(j), [i1, o1] = ring(j + 1);
      for (const q of [i0, o0, i1, i1, o0, o1]) {
        fv.push(q.x, q.y, q.z);
        fc.push(rock.r * 0.85, rock.g * 0.85, rock.b * 0.85);
        fuv.push((q.x + q.z) / 6, q.y / 6);
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute("position", new THREE.Float32BufferAttribute(fv, 3));
    fg.setAttribute("color", new THREE.Float32BufferAttribute(fc, 3));
    fg.setAttribute("uv", new THREE.Float32BufferAttribute(fuv, 2));
    fg.computeVertexNormals();
    scene.add(new THREE.Mesh(fg, face));
  }
}

// صنوبر فوق الجبل، من نفس موديلات الغابة
function plantOn(scene, v, N, rows) {
  const trunk = scene.children.find((o) => o.isInstancedMesh && /_Trunk$/.test(o.name) && o.count);
  if (!trunk) return;
  const prefix = trunk.name.replace(/_Trunk$/, "");
  const parts = ["Trunk", "Foliage", "Branches"].map((n) => scene.children.find((o) => o.name === prefix + "_" + n)).filter(Boolean);
  const spots = [];
  for (let k = 6; k < rows - 6; k += 2)
    for (let j = 3; j <= N - 3; j++)
      if (Math.random() < 0.22) spots.push((k * (N + 1) + j) * 3);
  const m = new THREE.Matrix4(), size = new THREE.Vector3(), d = new THREE.Object3D();
  trunk.getMatrixAt(0, m);
  const base = size.setFromMatrixScale(m).y;
  const scales = spots.map(() => base * (0.45 + Math.random() * 0.35));
  for (const src of parts) {
    const im = new THREE.InstancedMesh(src.geometry, src.material, spots.length);
    spots.forEach((at, i) => {
      d.position.set(v[at], v[at + 1] - 0.6, v[at + 2]);
      d.rotation.set(0, i * 2.1, 0);
      d.scale.setScalar(scales[i]);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    });
    im.userData.keep = true;
    im.castShadow = true;
    scene.add(im);
  }
}

// شلال عند منبع النهر، ماشي على ميل الجبل
function waterfall(scene) {
  const top = new THREE.Vector2(655, -2), bottom = new THREE.Vector2(596, 22), steps = 50;
  const v = [], uv = [], ix = [];
  const side = new THREE.Vector2(-(bottom.y - top.y), bottom.x - top.x).normalize();
  let level = 1e9;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, x = top.x + (bottom.x - top.x) * t, z = top.y + (bottom.y - top.y) * t;
    level = Math.min(level, Math.max(0.1, groundAt(x, z) + 0.9)); // المية ما بتطلعش لفوق
    const w = 3 + t * 4;
    v.push(x + side.x * w, level, z + side.y * w, x - side.x * w, level, z - side.y * w);
    uv.push(0, t, 1, t);
    if (i) { const a = i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  const m = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, light: { value: 1 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float time, light; varying vec2 u;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p);
        return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + 1.0), f.x), f.y); }
      void main(){
        float foam = n(vec2(u.x * 22.0, u.y * 14.0 - time * 9.0)) * 0.65 + n(vec2(u.x * 7.0, u.y * 30.0 - time * 16.0)) * 0.35;
        float edge = smoothstep(0.0, 0.2, u.x) * smoothstep(1.0, 0.8, u.x);
        gl_FragColor = vec4(mix(vec3(0.3, 0.55, 0.68), vec3(1.0), foam) * light, edge * (0.6 + 0.4 * foam));
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Mesh(g, m));
  return (t, day) => {
    m.uniforms.time.value = t;
    m.uniforms.light.value = 0.15 + day * 0.85;
  };
}
