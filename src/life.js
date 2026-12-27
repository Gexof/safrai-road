// الحاجات اللي بتتحرك: عشب مع الهوا، نار ودخان، وطيور
import * as THREE from "three";
import { road, branches, groundAt } from "./world.js";
import { wind, fires } from "./kit.js";

const rand = (a, b) => a + Math.random() * (b - a);

// حزمة أنصال رفيعة مقوّسة، غامقة من تحت وفاتحة من فوق
export function clump() {
  const pos = [], col = [], nor = [], ix = [], base = new THREE.Color(0x26370f), tip = new THREE.Color(0x8ea845), c = new THREE.Color();
  for (let b = 0; b < 11; b++) {
    const a = rand(0, 6.28), ox = rand(-0.22, 0.22), oz = rand(-0.22, 0.22), h = rand(0.22, 0.55), lean = rand(0.05, 0.28), w = rand(0.012, 0.022);
    const dx = Math.cos(a), dz = Math.sin(a), start = pos.length / 3;
    for (let k = 0; k <= 3; k++) {
      const t = k / 3, bend = lean * t * t, half = w * (1 - t * 0.9);
      c.copy(base).lerp(tip, t);
      for (const s of [-1, 1]) {
        pos.push(ox + dx * bend - dz * half * s, h * t - bend * t * 0.35, oz + dz * bend + dx * half * s);
        col.push(c.r, c.g, c.b);
        nor.push(dx * 0.3, 1, dz * 0.3);
      }
      if (k) { const i = start + k * 2; ix.push(i - 2, i - 1, i, i - 1, i + 1, i); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(ix);
  return g;
}

export function swayMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.uniforms.windT = wind;
    s.vertexShader = "uniform float windT;\n" + s.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
      vec3 at = instanceMatrix[3].xyz;
      float gust = sin(windT * 1.7 + at.x * 0.13 + at.z * 0.11) + 0.4 * sin(windT * 4.3 + at.x + position.x * 8.0);
      transformed.xz += vec2(0.11, 0.06) * gust * position.y * position.y * 3.0;`);
  };
  return m;
}

export function grass(scene) {
  const spots = [];
  for (const [path, half] of [[road, 5], ...branches.map((b) => [b.path, b.half])])
    for (let i = 0; i < path.length - 1; i++) {
      const p = path[i], n = path[i + 1], s = new THREE.Vector3(n.z - p.z, 0, p.x - n.x).normalize();
      for (let k = 0; k < 30; k++) {
        const u = Math.random(), off = (half + 1.4 + Math.random() ** 1.5 * 9) * (k % 2 ? 1 : -1);
        const x = p.x + (n.x - p.x) * u + s.x * off, z = p.z + (n.z - p.z) * u + s.z * off, y = groundAt(x, z);
        // العشب بيطلع في مجموعات مش متوزع بالتساوي
        const patch = Math.sin(x * 0.21) * Math.cos(z * 0.17) + Math.sin((x + z) * 0.07);
        if (y > 2.2 && y < 55 && patch > -0.6) spots.push([x, y, z, rand(0.55, 1) + Math.max(0, patch) * 0.25]);
      }
    }
  const m = swayMaterial();
  const im = new THREE.InstancedMesh(clump(), m, spots.length);
  const d = new THREE.Object3D(), col = new THREE.Color();
  spots.forEach(([x, y, z, s], i) => {
    d.position.set(x, y - 0.03, z);
    d.rotation.set(0, i * 1.7, 0);
    d.scale.setScalar(s);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    const dry = Math.random() < 0.18;
    im.setColorAt(i, col.setRGB(dry ? 1.5 : rand(0.8, 1.15), dry ? 1.15 : rand(0.85, 1.15), dry ? 0.6 : rand(0.7, 1)));
  });
  im.receiveShadow = true;
  im.layers.set(1);
  scene.add(im);
}

function sprite(inner, outer) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  r.addColorStop(0, inner);
  r.addColorStop(1, outer);
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createLife(scene) {
  const flameTex = sprite("rgba(255,240,170,1)", "rgba(255,80,0,0)"), smokeTex = sprite("rgba(190,190,190,.5)", "rgba(190,190,190,0)");
  const emitters = [];
  let count = 0;
  function emitter(spot) {
    const e = { spot, at: spot.getWorldPosition(new THREE.Vector3()), flames: [], smoke: [] };
    const make = (map, list, n, blending) => {
      for (let i = 0; i < n; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending }));
        s.visible = false;
        scene.add(s);
        list.push(s);
      }
    };
    if (!spot.userData.smokeOnly) make(flameTex, e.flames, 6, THREE.AdditiveBlending);
    make(smokeTex, e.smoke, 6, THREE.NormalBlending);
    emitters.push(e);
  }

  // أسراب طيور بتلف فوق
  const wing = new THREE.BufferGeometry();
  wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.25, 1.1, 0, 0.1, 0, 0, 0.2], 3));
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x1d2126, side: THREE.DoubleSide });
  const flocks = [[-150, 800, 28], [-60, 250, 38], [400, -100, 90]].map(([x, z, y]) =>
    Array.from({ length: 7 }, (_, i) => {
      const bird = new THREE.Group(), left = new THREE.Mesh(wing, birdMat), right = new THREE.Mesh(wing, birdMat);
      right.scale.x = -1;
      bird.add(left, right);
      scene.add(bird);
      return { bird, left, right, x, y: y + rand(-3, 3), z, r: 26 + rand(-6, 6), a: i * 0.16 + rand(-0.05, 0.05), phase: rand(0, 6) };
    }),
  );

  return (t, day) => {
    wind.value = t;
    // النيران اللي اتسجلت بعد إنشاء المشهد
    while (count < fires.length) emitter(fires[count++]);
    for (const e of emitters) {
      e.spot.getWorldPosition(e.at);
      e.flames.forEach((s, i) => {
        const k = (t * 1.6 + i / 6) % 1;
        s.visible = e.spot.visible && e.spot.parent.visible;
        s.position.set(e.at.x + Math.sin(t * 7 + i * 2) * 0.12, e.at.y + k * 1.1, e.at.z + Math.cos(t * 6 + i) * 0.12);
        s.scale.set(0.65 * (1 - k) + 0.1, 0.95 * (1 - k) + 0.1, 1);
        s.material.opacity = 1 - k;
      });
      e.smoke.forEach((s, i) => {
        const k = (t * 0.22 + i / 6) % 1;
        s.visible = e.spot.parent.visible;
        s.position.set(e.at.x + k * k * 2.2 + Math.sin(t + i) * 0.2, e.at.y + 0.6 + k * 4.5, e.at.z + k * 0.8);
        s.scale.setScalar(0.4 + k * 2);
        s.material.opacity = Math.sin(k * Math.PI) * 0.45;
        s.material.color.setScalar(0.2 + day * 0.8);
      });
    }
    for (const flock of flocks)
      for (const b of flock) {
        const a = b.a + t * 0.16, flap = Math.sin(t * 7 + b.phase) * 0.6;
        b.bird.position.set(b.x + Math.cos(a) * b.r, b.y + Math.sin(t + b.phase), b.z + Math.sin(a) * b.r);
        b.bird.rotation.y = -a;
        b.left.rotation.z = flap;
        b.right.rotation.z = -flap;
        b.bird.visible = day > 0.25;
      }
  };
}
