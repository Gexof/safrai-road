import * as THREE from "three";
import { Water } from "three/addons/objects/Water.js";
import { road, height } from "./world.js";

function canvas(n, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  draw(c.getContext("2d"), n);
  return c;
}
function texture(c, repeat = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
// Normal Mapping: خريطة نورمال من ضوضاء متكررة
function noiseNormal(n, strength, repeat) {
  const h = new Float32Array(n * n);
  for (const [cells, amp] of [[8, 1], [32, 0.5], [128, 0.25]]) {
    const g = Array.from({ length: cells * cells }, Math.random);
    const at = (x, y) => g[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * cells, v = (y / n) * cells, i = u | 0, j = v | 0, a = u - i, b = v - j;
        h[y * n + x] += amp * THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(at(i, j), at(i + 1, j), a),
          THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
      }
  }
  return texture(canvas(n, (g) => {
    const img = g.createImageData(n, n), d = new THREE.Vector3();
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const at = (i, j) => h[((j + n) % n) * n + ((i + n) % n)];
        d.set((at(x - 1, y) - at(x + 1, y)) * strength, (at(x, y + 1) - at(x, y - 1)) * strength, 1).normalize();
        img.data.set([d.x * 127 + 128, d.y * 127 + 128, d.z * 127 + 128, 255], (y * n + x) * 4);
      }
    g.putImageData(img, 0, 0);
  }), repeat);
}

// Interior Mapping: غرفة وهمية ورا الشباك من غير أي موديل
const interiorMaterial = () => new THREE.ShaderMaterial({
  uniforms: { night: { value: 0 } },
  vertexShader: `varying vec2 vUv; varying vec3 vDir;
    void main(){
      vUv = uv;
      vec3 cam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
      vDir = position - cam;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `uniform float night; varying vec2 vUv; varying vec3 vDir;
    void main(){
      vec3 p = vec3(fract(vUv.x * 2.0) * 2.0 - 1.0, vUv.y * 2.0 - 1.0, 1.0);
      vec3 d = normalize(vDir * vec3(2.0 / 1.5, 1.0, 1.0));
      d.z = min(d.z, -0.001);
      vec3 k = abs(1.0 / d) - p / d;
      float t = min(min(k.x, k.y), k.z);
      vec3 h = p + d * t;
      vec3 col = vec3(0.55, 0.42, 0.28);
      if (t == k.y) col = d.y > 0.0 ? vec3(0.8) : vec3(0.25, 0.17, 0.1);
      else if (t == k.z) { col = vec3(0.7, 0.6, 0.45);
        if (h.y < 0.3 && fract(h.y * 2.5) < 0.55) col = 0.5 + 0.4 * cos(floor(h.x * 7.0) + vec3(0.0, 2.0, 4.0)); }
      col *= 0.55 + 0.35 * h.z;
      col = mix(col, col * vec3(1.8, 1.4, 0.8), night);
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
});

// GPU Particles: الحركة كلها في الـ vertex shader
function particles(count, color, size, motion) {
  const seed = new Float32Array(count * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(seed, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, tint: { value: new THREE.Color(color) } },
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float time; varying float fade;
      void main(){
        vec3 s = position, p;
        ${motion}
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = min(${size.toFixed(1)} * 30.0 / -mv.z, 12.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 tint; varying float fade;
      void main(){
        if (length(gl_PointCoord - 0.5) > 0.5) discard;
        gl_FragColor = vec4(tint, fade);
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}

const radial = (inner) => texture(canvas(128, (g) => {
  const r = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  r.addColorStop(0, inner);
  r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
}));

export function createGfx({ scene, renderer, camera, car, tent, ground, asphalt }) {
  camera.layers.enable(1); // النجيلة في طبقة ١ عشان ما تتعكسش في المية

  // PBR + Normal Mapping
  Object.assign(ground.material, { normalMap: noiseNormal(256, 2.5, 200), roughness: 0.95 });
  ground.material.needsUpdate = true;
  // الأسفلت متاخد بعد ما scenery يبدّل خامته
  let road_ = false;
  const asphaltNormal = noiseNormal(256, 4, 1);
  asphaltNormal.repeat.set(30, 6);

  // Planar Reflections: المية بتعكس المشهد
  const oldSea = scene.children.find((o) => o.geometry?.parameters?.width === 3000);
  if (oldSea) oldSea.visible = false;
  const water = new Water(new THREE.PlaneGeometry(3000, 3000), {
    textureWidth: 512, textureHeight: 512,
    waterNormals: noiseNormal(256, 3, 1),
    sunColor: 0xfff2dd, waterColor: 0x0b4a63, distortionScale: 2.5, fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.size.value = 4;
  // انعكاس أهدى عشان لون المية يبان
  water.material.fragmentShader = water.material.fragmentShader
    .replace("float rf0 = 0.3;", "float rf0 = 0.04;")
    .replace("vec3 albedo =", "reflectance *= 0.45; vec3 albedo =")
    .replace("+ scatter )", "+ scatter + waterColor )");
  scene.add(water);

  // Image-Based Lighting: البيئة متولّدة من لون السما نفسه
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envU = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } };
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.ShaderMaterial({
    uniforms: envU, side: THREE.BackSide,
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 top, low; varying vec3 p;
      void main(){ float y = normalize(p).y;
        gl_FragColor = vec4(y > 0.0 ? mix(low, top, sqrt(y)) * 1.3 : low * 0.35, 1.0); }`,
  })));
  let envTarget, envDay = -1;

  // Contact Shadows (تقريب خفيف): ضل ناعم تحت العربية
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: radial("rgba(0,0,0,.75)"), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  blob.position.y = 0.06;
  car.add(blob);

  // كشافات العربية
  const lights = [-0.7, 0.7].map((x) => {
    const spot = new THREE.SpotLight(0xfff0c0, 0, 60, 0.45, 0.6, 1);
    spot.position.set(x, 1.1, -2.3);
    spot.target.position.set(x, 0, -18);
    car.add(spot, spot.target);
    return spot;
  });

  // محل جنب محطة البنزين (Interior Mapping)
  const p = road[150], sx = p.x + 12, sz = p.z - 9;
  const shop = new THREE.Group();
  shop.position.set(sx, height(sx, sz), sz);
  shop.rotation.y = -Math.PI / 2;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(7, 3.6, 4), new THREE.MeshStandardMaterial({ color: 0xd9c3a0, roughness: 0.9 }));
  wall.position.y = 1.8;
  wall.castShadow = true;
  const windowMat = interiorMaterial();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(6, 2), windowMat);
  glass.position.set(0, 1.5, 2.01);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 0.2), new THREE.MeshStandardMaterial({ color: 0x552200, emissive: 0xff8a20 }));
  sign.position.set(0, 3.1, 2.1);
  shop.add(wall, glass, sign);
  scene.add(shop);

  const sparks = particles(150, 0xffa030, 3, `
    float a = fract(s.y + time * (0.4 + s.x * 0.5));
    p = vec3((s.x - 0.5) * a + sin(time * 3.0 + s.z * 30.0) * 0.1, a * 2.5, (s.z - 0.5) * a);
    fade = 1.0 - a;`);
  sparks.position.set(3, 0.4, 0);
  tent.add(sparks);
  // Clearcoat على دهان العربية
  let painted = false;
  function paintCar() {
    car.traverse((o) => {
      const m = o.material;
      if (!m?.isMeshPhysicalMaterial || !m.clearcoat) return;
      m.clearcoat = 1;
      m.clearcoatRoughness = 0.06;
      m.roughness = Math.min(m.roughness, 0.4);
      painted = true;
    });
  }

  return {
    update(dt, t, day, sunDir) {
      const night = 1 - day;
      if (!road_ && asphalt.material.map) {
        Object.assign(asphalt.material, { normalMap: asphaltNormal, roughness: 0.75 });
        asphalt.material.needsUpdate = true;
        road_ = true;
      }
      if (!painted) paintCar();
      if (Math.abs(day - envDay) > 0.08) {
        envDay = day;
        envU.top.value.set(0x050a1c).lerp(new THREE.Color(0x2f7fd6), day);
        envU.low.value.set(0x17233f).lerp(new THREE.Color(0xbfe0f5), day);
        const next = pmrem.fromScene(envScene);
        scene.environment = next.texture;
        envTarget?.dispose();
        envTarget = next;
      }
      water.material.uniforms.time.value = t * 0.5;
      water.material.uniforms.sunDirection.value.copy(sunDir);
      water.material.uniforms.sunColor.value.setScalar(day);
      sign.material.emissiveIntensity = 0.2 + night * 2;
      for (const l of lights) l.intensity = night * 70;
      windowMat.uniforms.night.value = night;
      sparks.material.uniforms.time.value = t;
    },
  };
}
