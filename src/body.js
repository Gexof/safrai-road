import * as THREE from "three";

// جسم اللاعب: أصل المجموعة عند الورك
const SHIRT = 0x2f6f6a, SKIN = 0xc98d63, PANTS = 0x8a7a5c, SHOE = 0x3a2a1e;
const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .85 });

function box(parent, w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
// أنبوبة مخروطية (أعرض عند المفصل، أرفع عند الطرف) عشان الشكل ما يبقاش صندوق
function tube(parent, rTop, rBot, h, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 6), mat(color));
  m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
function joint(parent, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g;
}

// كف مبطّط بإبهام وصوابع بتلف على الطارة
function hand(parent, s) {
  const g = new THREE.Group(); parent.add(g);
  const skin = mat(SKIN);
  const add = (geo, x, y, z, rx) => {
    const m = new THREE.Mesh(geo, skin);
    m.position.set(x, y, z); if (rx) m.rotation.x = rx;
    m.castShadow = true; g.add(m); return m;
  };
  const palm = add(new THREE.CapsuleGeometry(0.03, 0.05, 6, 14), 0, -0.035, 0);
  palm.scale.set(1, 1, 0.62); // الكف مبطّط مش كورة
  const f1 = add(new THREE.CapsuleGeometry(0.016, 0.028, 4, 10), 0, -0.062, 0.004);
  f1.rotation.x = -0.6;
  const f2 = add(new THREE.CapsuleGeometry(0.014, 0.022, 4, 10), 0, -0.084, 0.022);
  f2.rotation.x = -1.35;
  const th = add(new THREE.CapsuleGeometry(0.0135, 0.03, 4, 10), -s * 0.03, -0.03, 0.016);
  th.rotation.set(-0.9, 0, -s * 0.55);
  return g;
}

export function createBody(scene) {
  const root = new THREE.Group();
  scene.add(root);

  const hips = joint(root, 0, 0, 0);
  const pelvis = box(hips, .30, .18, .20, PANTS, 0, -.05, .08);
  const seam = box(hips, .05, .07, .20, 0x17130e, 0, -.09, -.02); // خط غامق بين الفخذين

  const chest = joint(hips, 0, .1, .12);
  // الجذع مخرّط: عريض عند الكتفين وبيضيق عند الوسط، والبطن قصير
  const torso = [
    box(chest, .36, .16, .20, SHIRT, 0, .24, 0), // كتفين
    box(chest, .33, .16, .19, SHIRT, 0, .09, 0), // صدر
    box(chest, .27, .12, .17, SHIRT, 0, -.05, .005), // وسط
  ];
  for (const s of [-1, 1]) torso.push(tube(chest, .075, .06, .16, SHIRT, s * .2, .26, 0)); // كم قصير

  const arms = {};
  for (const s of [-1, 1]) {
    const shoulder = joint(chest, s * .19, .28, 0);
    const upper = tube(shoulder, .027, .023, .28, SKIN, 0, -.14, 0);
    const elbow = joint(shoulder, 0, -.28, 0);
    const forearm = tube(elbow, .023, .017, .26, SKIN, 0, -.13, 0); // ساعد مخرّط
    const wrist = joint(elbow, 0, -.26, 0);
    hand(wrist, s); // كف وإبهام وصوابع
    arms[s < 0 ? "L" : "R"] = { shoulder, elbow, wrist, upper, forearm };
  }

  const legs = {};
  for (const s of [-1, 1]) {
    const hip = joint(hips, s * .115, -.1, -.02);
    tube(hip, .085, .07, .42, PANTS, 0, -.21, 0); // فخذ
    const knee = joint(hip, 0, -.42, 0);
    tube(knee, .066, .05, .42, PANTS, 0, -.21, 0); // سمانة
    const ankle = joint(knee, 0, -.42, 0);
    box(ankle, .115, .11, .25, SHOE, 0, -.055, -.06); // جزمة
    legs[s < 0 ? "L" : "R"] = { hip, knee, ankle };
  }

  return { root, hips, chest, torso, arms, legs, pelvis, seam, phase: 0 };
}

const HIP_DROP = { walk: 0.95, drive: 0.32 };
const HIP_BACK = { walk: 0, drive: -0.12 };
const DOWN = new THREE.Vector3(0, -1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const grip = [new THREE.Vector3(), new THREE.Vector3()];

function aim(j, worldDir) {
  j.parent.getWorldQuaternion(q1);
  const align = new THREE.Quaternion().setFromUnitVectors(DOWN, v3.copy(worldDir).normalize());
  j.quaternion.copy(q1.invert().multiply(align));
}

// نقطتي القبض على الطارة نفسها، فوق شوية عند ١٠ و٢ عشان يبانوا في المنظر العادي
const RIM_SPREAD = 0.87; // ٥٠ درجة من فوق
const RIM_FOLLOW = 0.5; // أقصى لفّة تتبعها الإيد، بعدها بتفضل في مكانها
function gripPoints(car, steer) {
  const pivot = car.getObjectByName("Steering_Wheel")?.parent;
  if (!pivot?.userData.size) return;
  const { x, y, z } = pivot.userData.size;
  const tilt = Math.atan2(z, y);
  const r = x * 0.47;
  const turn = Math.max(-RIM_FOLLOW, Math.min(RIM_FOLLOW, steer * 5));
  const center = car.worldToLocal(pivot.getWorldPosition(new THREE.Vector3()));
  // الحساب في إحداثيات العربية نفسها، فمش بيعتمد على محاور الموديل
  for (const [i, s] of [[0, 1], [1, -1]]) {
    const th = Math.PI / 2 + s * RIM_SPREAD + turn;
    const h = r * Math.sin(th);
    v1.set(r * Math.cos(th), h * Math.cos(tilt), -h * Math.sin(tilt)).add(center);
    grip[i].copy(car.localToWorld(v1));
  }
}

export function updateBody(rig, dt, st) {
  const { root, chest, torso, arms, legs } = rig;
  const t = st.time;
  const moving = Math.min(Math.abs(st.speed) / 7, 1);
  rig.phase += Math.abs(st.speed) * dt * 2.4;

  // في وضع المشي بقى فيه rig، فالجسم البدائي يختفي تمامًا
  if (st.hideWalk) { root.visible = false; return; }
  // الجسم ما يبانش غير لما اللاعب يبص تحت
  root.visible = st.driving || st.pitch < -0.6;
  if (!root.visible) return;

  if (st.driving) {
    root.position.copy(st.car.localToWorld(v1.copy(st.eye).setZ(st.eye.z + HIP_BACK.drive)));
    root.position.y -= HIP_DROP.drive;
    root.quaternion.copy(st.car.quaternion);
    chest.position.y = -0.18;
    chest.rotation.set(-0.25, 0, 0);
    torso.forEach((m) => (m.visible = false)); // الجذع مش بيبان في الكابينة
    rig.pelvis.visible = false; // الحوض بيتشال، كان بيلتحم مع الفخذين ويبقوا بقعة واحدة
    rig.seam.visible = true; // الخط الغامق بين الفخذين يفضل باين
    legs.L.hip.position.set(-0.115, -0.1, -0.02);
    legs.R.hip.position.set(0.115, -0.1, -0.02);
    // نفس هندسة المشي: فخذ لقدّام، ركبة تتني والسمانة تنزل ناحية الدواسات
    for (const [i, s] of [[-1, "L"], [1, "R"]]) {
      legs[s].hip.visible = false; // الحجر مش بيبان في الكابينة، بيعمل بقعة
      legs[s].hip.rotation.set(-1.52, 0, i * 0.1);
      legs[s].knee.rotation.set(1.45, 0, 0);
      legs[s].ankle.rotation.set(-0.2, 0, 0);
    }
    gripPoints(st.car, st.steer);
    root.updateMatrixWorld(true);
    for (const [i, s] of [[0, "L"], [1, "R"]]) {
      const arm = arms[s];
      // كل إيد ليها نقطتها: الشمال شمال واليمين يمين
      const rim = grip[i].clone();
      arm.upper.visible = true; // العضد يرجع يبان عشان فيه كوع حقيقي
      arm.shoulder.position.set((i ? 1 : -1) * 0.13, 0.26, 0.08); // الكتف جوّه وقدّام شوية عشان الإيد توصل للطارة
      root.updateMatrixWorld(true);
      const sh = root.worldToLocal(arm.shoulder.getWorldPosition(new THREE.Vector3()));
      const target = root.worldToLocal(rim.clone());
      const dirToRim = target.clone().sub(sh).normalize();
      const wristTarget = target.clone().addScaledVector(dirToRim, -0.05); // الكف يعدّي شوية على الطارة
      const to = wristTarget.clone().sub(sh);
      const dist = Math.min(to.length(), 0.55);
      const dir = to.normalize();
      const L1 = 0.28, L2 = 0.26;
      const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
      const h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
      const pole = new THREE.Vector3(i ? 0.7 : -0.7, -0.8, -0.1).normalize(); // الكوع لبرّه ولتحت
      const elbow = sh.clone().addScaledVector(dir, a).addScaledVector(pole, h);
      aim(arm.shoulder, elbow.clone().sub(sh).applyQuaternion(root.quaternion));
      root.updateMatrixWorld(true);
      const elbW = arm.elbow.getWorldPosition(new THREE.Vector3());
      const wtW = wristTarget.clone().applyQuaternion(root.quaternion).add(root.position);
      aim(arm.elbow, wtW.clone().sub(elbW));
      root.updateMatrixWorld(true);
      // طول الساعد يتظبط عشان الكف يقعد على الطارة بالظبط
      const L = Math.min(Math.max(arm.elbow.getWorldPosition(new THREE.Vector3()).distanceTo(wtW), 0.2), 0.32);
      arm.wrist.position.y = -L;
      arm.forearm.scale.y = L / 0.26;
      arm.forearm.position.y = -L / 2;
      // الكف يتلف على الطارة: الصوابع تنزل على الناحية التانية
      aim(arm.wrist, new THREE.Vector3(0, -0.6, 0.8).applyQuaternion(st.car.quaternion));
      root.updateMatrixWorld(true);
    }
  } else {
    root.position.copy(st.camera.position);
    root.position.y -= HIP_DROP.walk + Math.sin(rig.phase * 2) * 0.03 * moving;
    root.quaternion.setFromEuler(new THREE.Euler(0, st.yaw, 0));
    // ميل خفيف لقدّام عشان البصر لتحت يشوف الصدر والبطن وأول الفخذ
    torso.forEach((m) => (m.visible = true));
    rig.pelvis.visible = true; rig.seam.visible = true;
    // الرجل تتقدّم شوية في وضع المشي عشان تبان تحت الجذع في المنظر لتحت
    legs.L.hip.position.z = 0.26; legs.R.hip.position.z = 0.26;
    legs.L.hip.position.x = -0.115; legs.R.hip.position.x = 0.115;
    chest.position.y = 0.1;
    // ميل لقدّام وقت ما يبص تحت بس، عشان يشوف رجله مش صدره
    // كل ما يبص تحت أكتر، يبقى الجسم مايل لقدّام أكتر عشان الفخذين يبانوا مش الجذع
    const d = Math.min(1, Math.max(0, (-st.pitch - 0.6) / 0.85));
    chest.rotation.set(-0.35 - 0.6 * d + Math.sin(t * 1.6) * 0.01, 0, Math.sin(rig.phase) * 0.04 * moving);
    torso[2].visible = d < 0.45; // تحت خالص: نشيل آخر صندوق من القميص عشان الفخذين يبانوا
    for (const [i, s] of [[-1, "L"], [1, "R"]]) {
      const leg = legs[s], arm = arms[s];
      arm.upper.visible = true;
      arm.shoulder.position.x = i * 0.19;
      const swing = Math.sin(rig.phase + (i < 0 ? 0 : Math.PI));
      leg.hip.rotation.set(swing * 0.5 * moving, 0, 0);
      leg.knee.rotation.set(Math.max(0, -swing) * 0.8 * moving, 0, 0);
      leg.ankle.rotation.set(-swing * 0.15 * moving, 0, 0);
      arm.shoulder.rotation.set(-swing * 0.4 * moving - 0.1, 0, i * 0.1);
      arm.elbow.rotation.set(-0.3 - 0.15 * moving, 0, 0);
      arm.wrist.rotation.set(0.1, 0, 0);
    }
  }
}
