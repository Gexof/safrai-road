import * as THREE from "three";
import { Sky } from "three/addons/objects/Sky.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildWorld, height, road, surface, branches } from "./world.js";
import { applyTerrain } from "./terrain.js";
import { createPlaces } from "./places.js";
import { createAtmosphere } from "./atmosphere.js";
import { tent as buildTent, campfire } from "./kit.js";
import { cleanJunctions } from "./junctions.js";
import { createRoads } from "./roads.js";
import { createRegions, tracks } from "./regions.js";
import { optimizeInstances } from "./optimize.js";
import { createPhysics } from "./physics.js";
import { rigCar } from "./carParts.js";
import { createScenery } from "./scenery.js";
import { createGfx } from "./gfx.js";
import { createBody, updateBody } from "./body.js";
import { createCharacter, updateCharacter } from "./character.js";
import { updateWeather } from "./weather.js";
import { createHud } from "./hud.js";
import { createControls } from "./controls.js";
import { createMudRoads } from "./mudroads.js";
import { createDesert } from "./desert.js";
import { createRoadside } from "./roadside.js";
import { snapshot, mergeStatic, throttleReflection, adaptiveResolution } from "./perf.js";
import { createPost } from "./post.js";
import { createAudio } from "./audio.js";
import { createDirt } from "./dirt.js";
import { createDuffey, loadTrees } from "./duffey.js";
import { LOOKOUT } from "./duffeyMap.js";
import { createVillage } from "./village.js";
import { VILLAGE_SPAWN } from "./villageMap.js";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.localClippingEnabled = true;
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();

const USE_RIG = true;
const hero = USE_RIG ? createCharacter(scene, renderer) : null;
const playerBody = createBody(scene);
playerBody.root.visible = false;

scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
  new RoomEnvironment(),
  0.04,
).texture;
scene.fog = new THREE.Fog(0xaac8dd, 150, 900);
const camera = new THREE.PerspectiveCamera(
  70,
  innerWidth / innerHeight,
  0.1,
  3000,
);
camera.rotation.order = "YXZ";
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const sky = new Sky();
sky.scale.setScalar(2000);
Object.assign(sky.material.uniforms.turbidity, { value: 3 });
sky.material.uniforms.rayleigh.value = 2.2;
sky.material.uniforms.mieCoefficient.value = 0.004;
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -75,
  right: 75,
  top: 75,
  bottom: -75,
  far: 520,
});
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
const ambient = new THREE.HemisphereLight(0xcfe6ff, 0x5a4a30, 1);
scene.add(sky, sun, sun.target, ambient);
const solid = buildWorld(scene);

const boxMats = new Map();
function box(parent, w, h, d, color, x, y, z) {
  let mat = boxMats.get(color);
  if (!mat)
    boxMats.set(color, (mat = new THREE.MeshStandardMaterial({ color })));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function group(x, z) {
  const g = new THREE.Group();
  g.position.set(x, height(x, z), z);
  scene.add(g);
  return g;
}

const start = road[40];
const car = group(start.x, start.z);
car.rotation.order = "YXZ";
const physics = createPhysics(car, solid, start);
const body = new THREE.Group();
car.add(body);
box(body, 2.4, 0.7, 4.4, 0x4f6b3a, 0, 1, 0);
box(body, 2.45, 0.1, 2.6, 0xd8c79a, 0, 2.9, 0.6);
box(body, 2.2, 0.3, 0.4, 0x222222, 0, 1.5, -0.7);
for (const x of [-1.15, 1.15])
  for (const z of [-0.7, 1.8]) box(body, 0.1, 1.55, 0.1, 0x222222, x, 2.1, z);
for (const x of [-1.2, 1.2])
  for (const z of [-1.5, 1.5]) box(body, 0.4, 1, 1, 0x111111, x, 0.5, z);

let rig;
new GLTFLoader().load(
  "/models/car.glb",
  ({ scene: model }) => {
    const size = new THREE.Box3()
      .setFromObject(model)
      .getSize(new THREE.Vector3());
    model.scale.setScalar(4.4 / Math.max(size.x, size.z));
    model.rotation.y = Math.PI;
    model.traverse((o) => {
      o.castShadow = true;
    });
    rig = rigCar(model);
    body.clear();
    body.add(rig.object);
  },
  undefined,
  () => {},
);

const pumpAt = road[150];
const station = group(pumpAt.x + 12, pumpAt.z);
box(station, 8, 0.4, 8, 0xc0392b, 0, 5, 0);
box(station, 0.3, 5, 0.3, 0xdddddd, 3, 2.5, 0);
box(station, 0.8, 2, 1, 0xf4f0e6, 0, 1, 0);

let scenery; // بيتحمّل في الخلفية من غير ما يوقّف اللعبة
let desert, forest, land, places, net, spots, mood, duffey, village;
const blocked = new Map(); // شجر وصخور بتمنع المشي
Promise.all([createScenery(scene, renderer, solid[0]), loadTrees()]).then(([s, trees]) => {
  scenery = s;
  land = applyTerrain(solid[0], tracks);
  places = createRegions(scene);
  net = createRoads(scene, solid.slice(2));
  spots = createPlaces(scene);
  createRoadside(scene, { branchMeshes: solid.slice(2), clearings: spots.clearings });
  const dirtAt = branches.findIndex((b) => b.type === "dirt");
  const mud = createMudRoads(scene, { dirtMesh: solid[2 + dirtAt], clearings: spots.clearings });
  physics.addStatic(mud.meshes.map((mesh) => ({ mesh }))); // العربية تحس بالأخاديد
  desert = createDesert(scene);
  branches.forEach((b, i) => b.type === "sand" && (solid[2 + i].visible = false));
  physics.addStatic(desert.meshes.map((mesh) => ({ mesh })));
  cleanJunctions(scene);
  duffey = createDuffey(scene, trees); // قبل optimizeInstances عشان الشجر يتقسّم مربعات
  village = createVillage(scene);
  forest = optimizeInstances(scene, spots.clearings);
  forest.solids.push(...spots.solids);
  mood = createAtmosphere({ scene, renderer, camera, car });
  forest.solids.push(...net.solids);
  forest.solids.push(...places.solids);
  forest.solids.push(...duffey.solids);
  forest.solids.push(...village.solids);
  physics.addStatic(forest.solids);
  physics.addStatic(
    (scene.userData.solidMeshes ?? []).map((mesh) => ({ mesh })),
  );
  for (const o of forest.solids) {
    const k = Math.floor(o.x / 8) + "," + Math.floor(o.z / 8);
    blocked.has(k) ? blocked.get(k).push(o) : blocked.set(k, [o]);
  }
});
function hitsSolid(x, z) {
  const cx = Math.floor(x / 8),
    cz = Math.floor(z / 8);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const o of blocked.get(cx + i + "," + (cz + j)) ?? [])
        if (Math.hypot(x - o.x, z - o.z) < o.r + 0.3) return true;
  return false;
}

const animals = Array.from({ length: 20 }, () => {
  const a = group(20 + Math.random() * 100, Math.random() * 500 - 100);
  box(a, 0.8, 0.9, 1.8, 0x9a7048, 0, 1.4, 0);
  box(a, 0.4, 0.5, 0.7, 0x9a7048, 0, 2.2, -1);
  for (const x of [-0.3, 0.3])
    for (const z of [-0.6, 0.6]) box(a, 0.15, 1, 0.15, 0x6b4526, x, 0.5, z);
  a.userData.dir = Math.random() * 6;
  return a;
});
const dolphins = Array.from({ length: 5 }, (_, i) => {
  const d = new THREE.Mesh(
    new THREE.SphereGeometry(1),
    new THREE.MeshStandardMaterial({ color: 0x6d8294 }),
  );
  d.scale.set(0.5, 0.5, 2);
  d.position.set(-290 - i * 8, 0, 100 + i * 25);
  scene.add(d);
  return d;
});

const tent = new THREE.Group();
tent.visible = false;
scene.add(tent);
buildTent(tent, 0xd35400);
campfire(tent, 3, 0);
const fire = new THREE.PointLight(0xff8a30, 30, 30);
fire.position.set(3, 1, 0);
tent.add(fire);
box(tent, 0.3, 0.35, 0.3, 0xff6a00, 3, 0.3, 0);

const keys = {};
let driving = false,
  speed = 0,
  yaw = 0,
  look = 0,
  pitch = 0,
  fuel = 70,
  time = 16.3; // البداية آخر العصر
const me = new THREE.Vector3(start.x + 4, 0, start.z);
yaw = Math.atan2(me.x - car.position.x, me.z - car.position.z);
const near = (p, r) => Math.hypot(me.x - p.x, me.z - p.z) < r;
const msg = document.getElementById("msg"),
  hud = document.getElementById("hud");
let msgTimer = setTimeout(() => (msg.style.display = "none"), 8000);
const say = (text) => {
  msg.textContent = text;
  msg.style.display = "block";
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => (msg.style.display = "none"), 3000);
};

addEventListener("keyup", (e) => {
  keys[e.code] = false;
});
// V: منظر من ورا (3rd person)، وعجلة الماوس تقرّب وتبعّد
let third = false,
  zoom = 1,
  follow = null;
const orbit = new THREE.Vector3(),
  focus = new THREE.Vector3(),
  forward = new THREE.Vector3(),
  orbitE = new THREE.Euler(0, 0, 0, "YXZ");
addEventListener("wheel", (e) => {
  zoom = THREE.MathUtils.clamp(zoom + Math.sign(e.deltaY) * 0.1, 0.6, 2);
});
function thirdPerson(dt) {
  let heading = yaw;
  if (driving) {
    // اتجاه العربية، والكاميرا بتلحقه بنعومة
    forward.set(0, 0, -1).applyQuaternion(car.quaternion);
    const target = Math.atan2(-forward.x, -forward.z);
    follow ??= target;
    follow += Math.atan2(Math.sin(target - follow), Math.cos(target - follow)) * Math.min(1, dt * 4);
    heading = follow + look;
    focus.copy(car.position).y += 1.8;
  } else {
    follow = null;
    focus.set(me.x, surface(me.x, me.z) + 1.4, me.z);
  }
  orbitE.set(THREE.MathUtils.clamp(pitch - 0.2, -1.2, 0.25), heading, 0);
  orbit.set(0, 0, (driving ? 8.5 : 4) * zoom).applyEuler(orbitE).add(focus);
  orbit.y = Math.max(orbit.y, surface(orbit.x, orbit.z) + 0.5); // ما تنزلش تحت الأرض
  camera.position.copy(orbit);
  camera.lookAt(focus);
}
addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (e.repeat) return;
  if (e.code === "KeyG" && !driving) {
    // انتقال سريع لمطلة Duffey Lake
    me.set(LOOKOUT.x, 0, LOOKOUT.z);
    yaw = 0;
    pitch = -0.26;
  }
  if (e.code === "KeyB" && !driving) {
    // انتقال سريع للقرية
    me.set(VILLAGE_SPAWN.x, 0, VILLAGE_SPAWN.z);
    yaw = -1.1;
    pitch = 0.05;
  }
  if (e.code === "KeyV") {
    third = !third;
    follow = null;
    look = 0;
    pitch = 0;
  }
  if (e.code === "KeyE") {
    if (driving && near(station.position, 10) && fuel < 99) {
      fuel = 100;
      say("Tank filled");
    } else if (driving && Math.abs(speed) < 3) {
      driving = false;
      speed = 0;
      look = 0;
      me.x -= Math.cos(yaw) * 2.5;
      me.z += Math.sin(yaw) * 2.5;
    } else if (!driving && near(car.position, 5)) {
      driving = true;
      yaw = car.rotation.y;
      look = 0;
      pitch = -0.06; // بصة خفيفة لتحت عشان الدركسيون والإيدين يبانوا
    }
  }
  if (e.code === "KeyT" && !driving) {
    const x = me.x - Math.sin(yaw) * 5,
      z = me.z - Math.cos(yaw) * 5;
    tent.position.set(x, height(x, z), z);
    tent.visible = true;
  }
  if (e.code === "KeyR" && !driving && tent.visible && near(tent.position, 8)) {
    time = 6.5;
    say("Good morning");
  }
});
renderer.domElement.addEventListener("click", () =>
  renderer.domElement.requestPointerLock(),
);
addEventListener("mousemove", (e) => {
  if (!document.pointerLockElement) return;
  if (driving) look -= e.movementX * 0.002;
  else yaw -= e.movementX * 0.002;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.002, -1.2, 1.2);
});

const gfx = createGfx({
  scene,
  renderer,
  camera,
  car,
  tent,
  ground: solid[0],
  asphalt: solid[1],
});

const post = createPost(renderer, scene, camera);
// بعد ما كل حاجة تتحمّل وتتحرك شوية، ندمج الثابت
let merged, before, readyFrames = 0;
const tune = adaptiveResolution(renderer, post.composer);
function optimizeScene() {
  if (merged || !mood) return;
  const step = readyFrames++;
  if (step === 1) {
    before = snapshot(scene);
    // الحاجات اللي بتظهر وتختفي حسب المكان تتعلّم عليها
    const away = { position: new THREE.Vector3(-5000, 0, 5000) };
    duffey?.update(away);
    village?.update(away, 1);
  }
  if (step === 90) {
    const exclude = new Set([car, tent, playerBody.root]);
    merged = mergeStatic(scene, before, exclude);
    throttleReflection(scene.children.find((o) => o.isWater), camera);
    before = null;
  }
}
const clock = new THREE.Clock(),
  hudUi = createHud(),
  controls = createControls({ car }),
  audio = createAudio(),
  dirt = createDirt(scene, car, body),
  seat = new THREE.Vector3(),
  sunDir = new THREE.Vector3();
const eye = new THREE.Vector3(-0.34, 1.36, 0.15),
  lookQ = new THREE.Quaternion(),
  lookE = new THREE.Euler();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0),
    r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  speed = physics.update(dt, {
    gas: driving && fuel > 0 && controls.state.engine ? f : 0,
    steer: driving ? -r : 0,
    brake: !driving || keys.Space || !controls.state.engine,
    reset: driving && keys.KeyF,
  });

  rig?.update(dt, speed, physics.steer);
  controls.update(dt);
  if (driving && f && !controls.state.engine && !controls.state.starting) say("Press K to start the engine");

  if (driving) {
    fuel = Math.max(0, fuel - Math.abs(speed) * dt * 0.006);
    yaw = car.rotation.y;
    me.copy(car.position);
    car.updateMatrixWorld();
    camera.position.copy(car.localToWorld(seat.copy(eye)));
    camera.quaternion
      .copy(car.quaternion)
      .multiply(lookQ.setFromEuler(lookE.set(pitch, look, 0, "YXZ")));
  } else {
    const x = me.x + (-Math.sin(yaw) * f + Math.cos(yaw) * r) * 4 * dt;
    const z = me.z + (-Math.cos(yaw) * f - Math.sin(yaw) * r) * 4 * dt;
    if (surface(x, z) > -0.8 && !hitsSolid(x, z)) me.set(x, 0, z);
    camera.position.set(me.x, surface(me.x, me.z) + 1.8, me.z);
    camera.rotation.set(pitch, yaw, 0);
  }
  if (USE_RIG) {
    updateCharacter(hero, dt, {
      pitch,
      yaw,
      speed,
      driving,
      car,
      camera,
      me,
      eye,
      steer: physics.steer,
    });
    updateBody(playerBody, dt, {
      time,
      eye,
      pitch,
      yaw,
      speed,
      driving,
      car,
      camera,
      steer: physics.steer,
      hideWalk: true,
    });
  }
  if (third) {
    // الدراعين بتوع المنظر الداخلي ما يبانوش من بره، والراس ترجع تبان
    if (hero?.ready) {
      hero.arms.root.visible = false;
      if (hero.clip) hero.clip.constant = 1e6;
    }
    thirdPerson(dt);
  }

  // العصر الذهبي بيعدّي أبطأ عشان تلحق تستمتع بيه
  time = (time + (dt / 20) * (time > 15.5 && time < 17.8 ? 0.2 : 1)) % 24;
  const angle = ((time - 6) / 12) * Math.PI,
    day = THREE.MathUtils.clamp(Math.sin(angle) * 2 + 0.2, 0, 1);
  sunDir.set(Math.cos(angle), Math.sin(angle), 0.3).normalize();
  sky.material.uniforms.sunPosition.value.copy(sunDir);
  sun.position.copy(sunDir).multiplyScalar(150).add(camera.position);
  sun.target.position.copy(camera.position);
  sun.intensity = day * 3.2;
  ambient.intensity = 0.55 + day * 0.7;
  renderer.toneMappingExposure = 0.55 + day * 0.45;
  scene.fog.color.set(0x0a1020).lerp(new THREE.Color(0xaac8dd), day);
  for (const a of animals) {
    a.userData.dir += (Math.random() - 0.5) * dt * 2;
    a.rotation.y = a.userData.dir;
    a.position.x -= Math.sin(a.userData.dir) * dt;
    a.position.z -= Math.cos(a.userData.dir) * dt;
    a.position.y = height(a.position.x, a.position.z);
  }
  dolphins.forEach((d, i) => {
    const t = clock.elapsedTime * 1.5 + i;
    d.position.y = Math.sin(t) * 3 - 1;
    d.rotation.x = -Math.cos(t) * 0.8;
  });
  dirt.update(dt, speed);
  audio.update(dt, {
    me,
    car,
    tent,
    speed,
    driving,
    time,
    fuel,
    engine: controls.state.engine,
    starting: controls.state.starting > 0,
    wipers: controls.state.wipers,
    wiperPhase: controls.state.wiperPhase,
    gas: driving && f !== 0,
    moving: f !== 0 || r !== 0,
  });
  hudUi.update({
    me,
    car,
    yaw,
    driving,
    time,
    fuel,
    speed,
    station,
    tent,
    spots,
    lights: controls.state.lights,
    engine: controls.state.engine,
    wipers: controls.state.wipers,
  });
  scenery?.update(clock.elapsedTime, day);
  forest?.update(camera);
  land?.update(camera);
  duffey?.update(camera);
  village?.update(camera, day);
  places?.update(clock.elapsedTime, day);
  net?.update(clock.elapsedTime, day);
  gfx.update(dt, clock.elapsedTime, day, sunDir);
  spots?.update(
    clock.elapsedTime,
    THREE.MathUtils.clamp(Math.sin(angle) * 2 + 0.2, 0, 1),
  );
  desert?.update(dt, car, speed, THREE.MathUtils.clamp(Math.sin(angle) * 2 + 0.2, 0, 1));
  mood?.update(time, controls.state.lights);
  updateWeather({
    scene,
    renderer,
    camera,
    sun,
    ambient,
    car,
    sky,
    surface,
    driving,
    time,
    dt,
  });
  optimizeScene();
  merged?.update(camera);
  tune();
  post.render(time, clock.elapsedTime);
});
