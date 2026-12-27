import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { createArms, updateArms } from "./arms.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

// شخصية tevy Casual Walker (CC0 1.0) - https://tevy.dev/models/casual-walker
const URL_CHAR = "/models/tevy-casual-walker.glb";
const byName = (bones, n) => bones.find((b) => b.name === n);
const tmpV = new THREE.Vector3();

export function createCharacter(scene, renderer) {
  const rig = { ready: false, root: null, bones: {}, mixer: null, act: {}, eyeOffset: 1.62, mode: "" };
  const loader = new GLTFLoader();
  loader.setKTX2Loader(new KTX2Loader().setTranscoderPath("/basis/").detectSupport(renderer));
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(URL_CHAR, (g) => {
    const root = g.scene;
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    scene.add(root);
    let bones = [];
    root.traverse((o) => { if (o.isSkinnedMesh && !bones.length) bones = o.skeleton.bones; });
    const names = ["hips", "spine", "spine1", "chest", "neck", "head", "shoulder_L", "upperarm_L",
      "forearm_L", "hand_L", "shoulder_R", "upperarm_R", "forearm_R", "hand_R",
      "thigh_L", "calf_L", "foot_L", "thigh_R", "calf_R", "foot_R"];
    for (const n of names) rig.bones[n] = byName(bones, n);
    // الرأس يتصغّر لصفر عشان ما يحجبش الكاميرا في المنظر الأول
    // نخفي الراس بقص كل اللي فوق مستوى الكاميرا في مادة الشخصية بس
    rig.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.6);
    root.traverse((o) => {
      if (o.isMesh) {
        o.material.clippingPlanes = [rig.clip];
        o.material.clipShadows = true;
        o.material.side = THREE.DoubleSide; // جوه الهودي يبان قماش مش فاضي
        rig.mesh = o;
      }
    });
    rig.arms = createArms(scene, root);
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    rig.bones.head.getWorldPosition(v);
    rig.eyeOffset = v.y - root.position.y;
    rig.mixer = new THREE.AnimationMixer(root);
    for (const c of g.animations) rig.act[c.name.toLowerCase()] = rig.mixer.clipAction(c);
    rig.act.idle?.play();
    rig.act.walk?.play();
    if (rig.act.walk) rig.act.walk.setEffectiveWeight(0);
    rig.root = root;
    rig.ready = true;
  });
  return rig;
}

export function updateCharacter(rig, dt, st) {
  if (!rig.ready) return;
  const { root, bones, mixer, act } = rig;
  if (rig.clip) rig.clip.constant = st.camera.position.y - 0.20; // نقطع الراس والرقبة عند خط الكتف
  rig.arms.root.visible = false;
  if (st.driving) {
    root.visible = false;
    rig.last = null;
    updateArms(rig.arms, st.car, st.eye, st.steer);
    return;
  }
  root.visible = true;
  // سرعة المشي من حركة اللاعب نفسه مش من العربية
  rig.last ??= st.me.clone();
  const walked = Math.min(Math.hypot(st.me.x - rig.last.x, st.me.z - rig.last.z) / Math.max(dt, 0.001), 6);
  rig.last.copy(st.me);
  rig.gait = THREE.MathUtils.lerp(rig.gait ?? 0, walked, 0.2);
  mixer.update(dt);
  const moving = Math.min(rig.gait / 3, 1);
  if (act.walk) { act.walk.setEffectiveWeight(moving); act.walk.timeScale = Math.max(0.8, rig.gait / 2.2); act.idle?.setEffectiveWeight(1 - moving); }
  {
    if (rig.mode !== "walk") {
      rig.mode = "walk";
      for (const n of ["hips", "spine", "thigh_L", "thigh_R", "calf_L", "calf_R", "foot_L", "foot_R"]) {
        if (bones[n]) bones[n].rotation.set(0, 0, 0);
      }
    }
    root.position.set(st.camera.position.x, st.camera.position.y - rig.eyeOffset, st.camera.position.z);
    root.rotation.set(0, st.yaw + Math.PI, 0);
    root.updateMatrixWorld(true);
    // تصحيح: خلي عظمة الراس بالظبط عند الكاميرا
    rig.bones.head.getWorldPosition(tmpV);
    root.position.y += st.camera.position.y - tmpV.y - 0.10; // الكاميرا عند العين، عظمة الراس تحتها بـ10سم
    root.position.x += Math.sin(st.yaw) * 0.09;
    root.position.z += Math.cos(st.yaw) * 0.09;
  }
}
