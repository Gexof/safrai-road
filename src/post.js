// التدرج اللوني والتوهج الخفيف وغبار الهوا
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { road, branches } from "./world.js";

const Grade = {
  uniforms: { tDiffuse: { value: null }, warm: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float warm; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float mid = 1.0 - abs(l * 2.0 - 1.0);
      c = mix(c, vec3(l), 0.12 * mid);                                   // تشبّع أهدى في النص
      c *= mix(vec3(1.0), vec3(1.07, 1.01, 0.9), warm);
      c += vec3(0.05, 0.028, -0.025) * smoothstep(0.4, 1.0, l) * warm;  // هاي لايت دافي
      c = c * 0.965 + vec3(0.03, 0.028, 0.032) * (1.0 - l);              // ضل مرفوع سنّة
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);
      vec2 d = vUv - 0.5;
      c *= 1.0 - 0.32 * smoothstep(0.18, 0.62, dot(d, d));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createPost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(Grade);
  composer.addPass(grade);
  addEventListener("resize", () => composer.setSize(innerWidth, innerHeight));
  camera.layers.enable(1);

  // غبار خفيف قريب من الأرض على طول الطريق
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const haze = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0xffd2a0, transparent: true, opacity: 0, depthWrite: false });
  const spots = [road, ...branches.map((b) => b.path)].flatMap((p) => p.filter((_, i) => i % 3 === 0));
  const puffs = Array.from({ length: 90 }, () => {
    const s = new THREE.Sprite(haze);
    scene.add(s);
    return s;
  });
  let next = 0;

  return {
    render(time, t) {
      // أقوى وقت العصر، ويختفي بالليل
      const elev = Math.sin(((time - 6) / 12) * Math.PI);
      const low = THREE.MathUtils.smoothstep(elev, -0.05, 0.15) * (1 - THREE.MathUtils.smoothstep(elev, 0.35, 0.8));
      const rain = window.weather?.().rain ?? 0;
      haze.opacity = (0.015 + 0.075 * low) * (1 - rain);
      grade.uniforms.warm.value = 0.35 + 0.65 * low;
      if ((next -= 1) <= 0) {
        next = 30;
        const near = spots.filter((p) => Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 130 && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) > 14);
        puffs.forEach((s, i) => {
          const p = near[Math.floor((i / puffs.length) * near.length)];
          s.visible = !!p;
          if (!p) return;
          s.position.set(p.x + Math.sin(i * 7.3) * 7, p.y + 1 + (i % 3) * 0.5, p.z + Math.cos(i * 3.1) * 7);
          s.scale.set(16 + (i % 5) * 3, 3.5 + (i % 4), 1);
        });
      }
      for (let i = 0; i < puffs.length; i += 3) puffs[i].position.y += Math.sin(t * 0.4 + i) * 0.002;
      composer.render();
    },
  };
}
