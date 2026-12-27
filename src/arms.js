import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { WHEEL_RATIO } from "./carParts.js";

// جسم السواق قاعد: الإيدين على الدركسيون والرجلين على الدواسات بـ IK
const HEAD = /^(head|neck|jaw|eye)/;
const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const wp = (o) => o.getWorldPosition(V());

// بنشيل الراس والرقبة بس، عشان ما يغطوش الكاميرا
function noHead(mesh) {
  const g = mesh.geometry.clone(), ids = g.attributes.skinIndex, w = g.attributes.skinWeight;
  const isHead = (v) => {
    let sum = 0;
    for (let k = 0; k < 4; k++)
      if (HEAD.test(mesh.skeleton.bones[ids.getComponent(v, k)]?.name)) sum += w.getComponent(v, k);
    return sum > 0.4;
  };
  const src = g.index.array, out = [];
  for (let i = 0; i < src.length; i += 3)
    if (!isHead(src[i]) && !isHead(src[i + 1]) && !isHead(src[i + 2])) out.push(src[i], src[i + 1], src[i + 2]);
  g.setIndex(out);
  mesh.geometry = g;
}

// بيلف عظمة (في إحداثيات العالم) بـ quaternion
function turn(bone, q) {
  const world = bone.getWorldQuaternion(Q()).premultiply(q);
  bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(world));
  bone.updateMatrixWorld(true);
}
const aim = (bone, child, target) => {
  const p = wp(bone);
  turn(bone, Q().setFromUnitVectors(wp(child).sub(p).normalize(), target.clone().sub(p).normalize()));
};
const basis = (f, s) => {
  const x = f.clone().normalize();
  const y = s.clone().addScaledVector(x, -s.dot(x)).normalize();
  return new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y));
};

// مفصلين (كتف-كوع-إيد أو ورك-ركبة-قدم) يوصلوا لهدف
function reach(top, joint, end, target, pole) {
  const a = wp(top).distanceTo(wp(joint)), b = wp(joint).distanceTo(wp(end));
  const start = wp(top), to = target.clone().sub(start);
  const d = Math.min(to.length(), (a + b) * 0.995);
  to.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  pole.addScaledVector(to, -pole.dot(to)).normalize();
  const mid = start.clone().addScaledVector(to, along).addScaledVector(pole, Math.sqrt(Math.max(a * a - along * along, 0)));
  aim(top, joint, mid);
  aim(joint, end, target);
}

export function createArms(scene, source) {
  const root = clone(source);
  const bones = {};
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) {
      noHead(o);
      o.material = o.material.clone();
      o.material.clippingPlanes = null;
      o.frustumCulled = false;
    }
  });
  root.visible = false;
  scene.add(root);
  const rest = Object.values(bones).map((b) => [b, b.quaternion.clone(), b.position.clone()]);
  return { root, bones, rest };
}

export function updateArms({ root, bones, rest }, car, eye, steer) {
  const pivot = car.getObjectByName("Steering_Wheel")?.parent;
  root.visible = !!pivot;
  if (!pivot) return;
  for (const [b, q, p] of rest) {
    b.quaternion.copy(q);
    b.position.copy(p);
  }
  car.updateMatrixWorld(true);
  root.quaternion.copy(car.quaternion).multiply(Q().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  // نحط نص المسافة بين الكتفين تحت العين
  const mid = wp(bones.upperarm_L).add(wp(bones.upperarm_R)).multiplyScalar(0.5);
  root.position.copy(car.localToWorld(V().set(eye.x, eye.y - 0.3, eye.z + 0.08))).sub(mid);
  root.updateMatrixWorld(true);

  // الحوض يقعد فوق الكرسي مش جواه، والكتاف تفضل مكانها
  const lift = (bone, dy) => {
    const p = wp(bone).add(V().set(0, dy, 0).applyQuaternion(car.quaternion));
    bone.position.copy(bone.parent.worldToLocal(p));
    bone.updateMatrixWorld(true);
  };
  // 0.95 = سطح الكرسي (0.83) + نص سُمك الفخذ
  const rise = 0.95 - car.worldToLocal(wp(bones.hips)).y;
  lift(bones.hips, rise);
  lift(bones.spine, -rise);

  const { x, y, z } = pivot.userData.size;
  const tilt = Math.atan2(z, y), r = x * 0.47;
  const follow = steer * WHEEL_RATIO; // نفس لفّة الدركسيون بالظبط
  const center = car.worldToLocal(wp(pivot));
  const dir = (a, b, c) => V().set(a, b, c).applyQuaternion(car.quaternion);

  for (const [n, s] of [["L", -1], ["R", 1]]) {
    // الرجلين: القدم عند الدواسات والركبة لفوق
    const foot = car.localToWorld(V().set(eye.x + s * 0.14, 0.58, eye.z - 0.7));
    reach(bones["thigh_" + n], bones["calf_" + n], bones["foot_" + n], foot, dir(s * 0.15, 1, -0.2));
    const th = Math.PI / 2 - s * 0.95 + follow;
    const h = r * Math.sin(th);
    const grip = car.localToWorld(V().set(r * Math.cos(th), h * Math.cos(tilt), -h * Math.sin(tilt)).add(center));
    const upper = bones["upperarm_" + n], fore = bones["forearm_" + n], hand = bones["hand_" + n];
    const fingers = dir(-s * 0.35, 0.3, -1).normalize(); // الصوابع لقدّام وناحية النص
    const wrist = grip.clone().addScaledVector(fingers, -0.07).add(dir(s * 0.025, 0, 0.015));

    reach(upper, fore, hand, wrist, dir(s * 0.7, -1, 0)); // الكوع لتحت ولبرّه

    // اتجاه الكف: الإبهام لفوق وللنص
    const f = wp(bones["middle_01_" + n]).sub(wp(hand));
    const side = wp(bones["index_01_" + n]).sub(wp(bones["pinky_01_" + n]));
    const want = basis(fingers, dir(-s * 0.5, 1, 0));
    turn(hand, Q().setFromRotationMatrix(want.multiply(basis(f, side).transpose())));

    // الصوابع تتقفل حوالين الطارة
    const inward = dir(-s, -0.2, 0);
    const axis = V().crossVectors(fingers, inward).normalize();
    for (const finger of ["index", "middle", "ring", "pinky", "thumb"])
      for (let j = 1; j <= 3; j++) {
        const bone = bones[`${finger}_0${j}_${n}`];
        if (bone) turn(bone, Q().setFromAxisAngle(axis, finger === "thumb" ? 0.2 : [0.5, 0.8, 0.6][j - 1]));
      }
  }
}
