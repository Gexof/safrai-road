import * as THREE from "three";

const C = (h) => new THREE.Color(h);
// L: مطفي ← واطي ← عالي
const BEAM = [null,
  { intensity: 420, angle: 0.58, distance: 70, penumbra: 0.5 },
  { intensity: 1500, angle: 0.44, distance: 140, penumbra: 0.35 }];
const step = THREE.MathUtils.smoothstep;

// آخر كلمة في الإضاءة: بتشتغل بعد باقي الملفات
export function createAtmosphere({ scene, renderer, camera, car }) {
  const sun = scene.children.find((o) => o.isDirectionalLight);
  const hemi = scene.children.find((o) => o.isHemisphereLight);
  const dome = scene.children.find((o) => o.material?.uniforms?.top && o.material.uniforms.low);
  const P = {
    top: [C(0x070d22), C(0x4a5f9e), C(0x2f7fd6)],
    low: [C(0x1c2a4a), C(0xffa066), C(0xbfe0f5)],
    sun: [C(0x8fb0e8), C(0xff8f3c), C(0xfff2dd)],
    sky: [C(0x6b86c0), C(0xffc29a), C(0xcfe6ff)],
    gnd: [C(0x2a3040), C(0x8a5a3c), C(0x9a8660)],
  };
  const mix = (out, key, day, gold) => out.copy(P[key][0]).lerp(P[key][2], day).lerp(P[key][1], gold);
  const dir = new THREE.Vector3(), tmp = new THREE.Color();
  const amber = C(0xffd9a8), cool = C(0x9db4dc), bounce = C(0xb08550), horizon = C(0xf5cf98), zenith = C(0x6f93c4);
  let lamps = null;

  // فوانيس العربية الحقيقية من الموديل
  function findLamps() {
    const sides = [[], []], v = new THREE.Vector3(), glow = [];
    car.updateMatrixWorld(true);
    car.traverse((o) => {
      const name = o.material?.name;
      if (!o.isMesh || !/^(LED|Projector|Lens)$/.test(name)) return;
      const p = o.geometry.attributes.position;
      let front = false;
      for (let i = 0; i < p.count; i += 3) {
        car.worldToLocal(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
        if (v.z < -1.5 && Math.abs(v.x) > 0.35 && v.y > 0.7) {
          sides[v.x < 0 ? 0 : 1].push(v.clone());
          front = true;
        }
      }
      if (front) {
        o.material = o.material.clone();
        o.material.emissive = C(0xfff1cc);
        glow.push(o.material);
      }
    });
    if (!sides[0].length || !sides[1].length) return;
    // الكشافات القديمة كانت قدام العربية، بنشيلها
    car.children.filter((o) => o.isSpotLight).forEach((o) => car.remove(o));
    const spots = sides.map((list) => {
      const c = list.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(list.length);
      const s = new THREE.SpotLight(0xfff0cc, 0, 70, 0.58, 0.5, 1.7);
      s.position.set(c.x, c.y, c.z - 0.12);
      s.target.position.set(c.x * 1.5, c.y - 1, c.z - 18);
      car.add(s, s.target);
      return s;
    });
    lamps = { glow, spots };
  }

  return {
    update(time, lights = 0) {
      const angle = ((time - 6) / 12) * Math.PI, elev = Math.sin(angle);
      const day = step(elev, -0.12, 0.4), night = 1 - step(elev, -0.22, 0.08);
      const gold = Math.exp(-(((elev - 0.08) / 0.24) ** 2)) * 0.95;
      dir.set(Math.cos(angle) * 0.9, Math.max(elev, 0.16), 0.45);
      if (night > 0.6) dir.set(-0.4, 0.75, 0.5); // القمر
      sun.position.copy(dir.normalize()).multiplyScalar(150).add(camera.position);
      sun.target.position.copy(camera.position);
      // آخر العصر: شمس واطية دافية أقوى بكتير من نور السما
      const late = step(elev, 0.08, 0.2) * (1 - step(elev, 0.42, 0.7));
      mix(sun.color, "sun", day, gold);
      sun.color.lerp(amber, late * 0.9);
      sun.intensity = THREE.MathUtils.lerp(2.6 * step(elev, -0.05, 0.35) + gold * 1.6, 0.55, night);
      sun.intensity += late * 3.2;
      mix(hemi.color, "sky", day, gold * 0.7);
      hemi.color.lerp(cool, late);
      mix(hemi.groundColor, "gnd", day, gold * 0.6);
      hemi.groundColor.lerp(bounce, late); // ارتداد دافي من الأرض
      hemi.intensity = THREE.MathUtils.lerp(1.15, 0.85, late);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(0.82, 0.9, night) - gold * 0.08 + late * 0.14;
      if (dome) {
        mix(dome.material.uniforms.top.value, "top", day, gold * 0.6);
        mix(dome.material.uniforms.low.value, "low", day, gold);
      }
      if (dome) {
        dome.material.uniforms.low.value.lerp(horizon, late * 0.75);
        dome.material.uniforms.top.value.lerp(zenith, late * 0.5);
      }
      scene.fog.color.copy(mix(tmp, "low", day, gold * 0.85)).lerp(horizon, late * 0.65);
      if (!lamps) findLamps();
      if (lamps) {
        const beam = BEAM[lights];
        for (const m of lamps.glow) m.emissiveIntensity = beam ? 2 + lights : 0;
        for (const s of lamps.spots) {
          s.intensity = beam ? beam.intensity : 0;
          if (beam) Object.assign(s, { angle: beam.angle, distance: beam.distance, penumbra: beam.penumbra });
        }
      }
    },
  };
}
