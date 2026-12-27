import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";

const STEP = 1 / 60;

export function createPhysics(car, meshes, start) {
  let world,
    body,
    vehicle,
    acc = 0,
    steer = 0,
    speed = 0;
  const prevP = new THREE.Vector3(),
    prevQ = new THREE.Quaternion();
  const curP = new THREE.Vector3(),
    curQ = new THREE.Quaternion(),
    forward = new THREE.Vector3();

  function place(p) {
    body.setTranslation({ x: p.x, y: p.y + 0.5, z: p.z }, true);
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    prevP.copy(body.translation());
    curP.copy(prevP);
    prevQ.identity();
    curQ.identity();
  }

  RAPIER.init().then(() => {
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = STEP;
    for (const m of meshes) {
      const g = m.geometry;
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          new Float32Array(g.attributes.position.array),
          new Uint32Array(g.index.array),
        ),
      );
    }
    body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setAngularDamping(0.5)
        // مركز ثقل واطي عشان العربية ما تتقلبش بسهولة
        .setAdditionalMassProperties(
          1200,
          { x: 0, y: 0.6, z: 0 },
          { x: 2100, y: 2400, z: 800 },
          { x: 0, y: 0, z: 0, w: 1 },
        ),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.1, 0.45, 2.1)
        .setTranslation(0, 1.2, 0)
        .setDensity(0),
      body,
    );
    vehicle = world.createVehicleController(body);
    [
      [-1, -1.45],
      [1, -1.45],
      [-1, 1.45],
      [1, 1.45],
    ].forEach(([x, z], i) => {
      vehicle.addWheel(
        { x, y: 0.7, z },
        { x: 0, y: -1, z: 0 },
        { x: 1, y: 0, z: 0 },
        0.35,
        0.45,
      );
      vehicle.setWheelSuspensionStiffness(i, 24);
      vehicle.setWheelSuspensionCompression(i, 4);
      vehicle.setWheelSuspensionRelaxation(i, 5);
      vehicle.setWheelMaxSuspensionTravel(i, 0.3);
      vehicle.setWheelMaxSuspensionForce(i, 100000);
      vehicle.setWheelFrictionSlip(i, 2);
    });
    place(start);
  });

  function step({ gas, steer: turn, brake }) {
    const v = body.linvel();
    forward.set(0, 0, -1).applyQuaternion(curQ);
    speed = forward.dot(v);
    const target = (turn * 0.55) / (1 + Math.abs(speed) * 0.08);
    steer += (target - steer) * 0.12;
    const braking = brake || (gas < 0 && speed > 1) || (gas > 0 && speed < -1);
    let force = 0;
    if (!braking && gas > 0 && speed < 25) force = 1500;
    if (!braking && gas < 0 && speed > -7) force = -900;
    for (let i = 0; i < 4; i++) {
      vehicle.setWheelEngineForce(i, force);
      vehicle.setWheelBrake(i, braking ? 30 : gas ? 0 : 2);
      vehicle.setWheelSteering(i, i < 2 ? steer : 0);
    }
    vehicle.updateVehicle(STEP);
    world.step();
    prevP.copy(curP);
    prevQ.copy(curQ);
    curP.copy(body.translation());
    curQ.copy(body.rotation());
  }

  const pending = [];
  function addPending() {
    while (pending.length) {
      const o = pending.pop();
      if (o.mesh) {
        const g = o.mesh.geometry.clone().applyMatrix4(o.mesh.matrixWorld);
        const n = g.attributes.position.count;
        world.createCollider(RAPIER.ColliderDesc.trimesh(
          new Float32Array(g.attributes.position.array),
          g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i)));
      } else {
        const d = o.ball ? RAPIER.ColliderDesc.ball(o.r) : RAPIER.ColliderDesc.cylinder(2, o.r);
        world.createCollider(d.setTranslation(o.x, o.ball ? o.y : o.y + 2, o.z));
      }
    }
  }

  return {
    // تصادم الشجر والصخور والدرابزين
    addStatic(list) {
      pending.push(...list);
    },
    get steer() {
      return steer;
    },
    update(dt, input) {
      if (!body) return 0;
      if (pending.length) addPending();
      if (input.reset || curP.y < -1.5) {
        let best = start,
          d = Infinity;
        for (const m of [meshes[1]]) {
          const a = m.geometry.attributes.position;
          for (let i = 0; i < a.count; i += 2) {
            const p = new THREE.Vector3()
              .fromBufferAttribute(a, i)
              .add(new THREE.Vector3().fromBufferAttribute(a, i + 1))
              .multiplyScalar(0.5);
            if (p.distanceTo(curP) < d) {
              d = p.distanceTo(curP);
              best = p;
            }
          }
        }
        place(best);
      }
      acc += dt;
      while (acc >= STEP) {
        step(input);
        acc -= STEP;
      }
      // تنعيم بين خطوتين فيزيكس عشان الشاشات السريعة ما تقطّعش
      car.position.lerpVectors(prevP, curP, acc / STEP);
      car.quaternion.slerpQuaternions(prevQ, curQ, acc / STEP);
      return speed;
    },
  };
}
