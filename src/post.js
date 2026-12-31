// التدرج اللوني والتوهج الخفيف
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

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
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 2 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(Grade);
  composer.addPass(grade);
  addEventListener("resize", () => composer.setSize(innerWidth, innerHeight));
  camera.layers.enable(1);

  return {
    composer,
    render(time) {
      // الدفا أقوى وقت العصر
      const elev = Math.sin(((time - 6) / 12) * Math.PI);
      const low = THREE.MathUtils.smoothstep(elev, -0.05, 0.15) * (1 - THREE.MathUtils.smoothstep(elev, 0.35, 0.8));
      grade.uniforms.warm.value = 0.35 + 0.65 * low;
      composer.render();
    },
  };
}
