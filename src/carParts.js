import * as THREE from "three";

export const WHEEL_RATIO = 2.6; // لفّة الدركسيون بالنسبة للعجل

// بيعمل محور في نص كل قطعة عشان تلف حوالين نفسها
export function rigCar(model) {
  const holder = new THREE.Group();
  holder.add(model);
  holder.updateMatrixWorld(true);

  function pivot(name) {
    const part = model.getObjectByName(name);
    if (!part) {
      console.warn("مش لاقي", name);
      return null;
    }
    const box = new THREE.Box3().setFromObject(part);
    const p = new THREE.Group();
    box.getCenter(p.position);
    p.rotation.order = "YXZ";
    p.userData.size = box.getSize(new THREE.Vector3());
    holder.add(p);
    p.updateMatrixWorld(true);
    p.attach(part);
    return p;
  }

  let wheelNames = ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"];
  if (wheelNames.some((n) => !model.getObjectByName(n))) {
    const all = [];
    model.traverse((o) => {
      if (/wheel|tyre|tire/i.test(o.name) && !/spare|steer/i.test(o.name))
        all.push(o);
    });
    const found = all
      .filter((o) => {
        for (let p = o.parent; p; p = p.parent)
          if (all.includes(p)) return false;
        return true;
      })
      .map((o) => ({
        name: o.name,
        p: new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()),
      }));
    console.log(
      "العجل اللي لقيته:",
      found.map((f) => f.name).join(", ") || "مفيش",
    );
    if (found.length === 4) {
      const byZ = [...found].sort((a, b) => a.p.z - b.p.z);
      const pair = (a, b) => (a.p.x > b.p.x ? [a, b] : [b, a]);
      const [fL, fR] = pair(byZ[0], byZ[1]),
        [rL, rR] = pair(byZ[2], byZ[3]);
      wheelNames = [fL.name, fR.name, rL.name, rR.name];
    }
  }
  const wheels = wheelNames.map(pivot);
  const steering = pivot("Steering_Wheel");
  const axis = new THREE.Vector3(0, 0, 1);
  if (steering) {
    const s = steering.userData.size;
    const tilt = Math.atan2(s.z, s.y); // ميل عمود الدركسيون
    axis.set(0, Math.sin(tilt), Math.cos(tilt));
  }
  let spin = 0;

  return {
    object: holder,
    update(dt, speed, steer) {
      spin -= (speed / 0.45) * dt;
      wheels.forEach((w, i) => w && w.rotation.set(spin, i < 2 ? steer : 0, 0));
      steering?.quaternion.setFromAxisAngle(axis, steer * WHEEL_RATIO);
    },
  };
}
