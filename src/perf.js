// الأداء: دمج القطع الثابتة، انعكاس أخف للمية، ودقة بتتظبط حسب الجهاز
import * as THREE from "three";
import { segDist, river } from "./network.js";

const CELL = 110, MAX_VERTS = 2500;

// خامتين ليهم نفس الشكل بالظبط يتعاملوا كخامة واحدة
function signature(m) {
  // اللي بيتغير وقت اللعب (شبابيك، لمبات) أو ليه شيدر خاص بيفضل لوحده
  if (m.isShaderMaterial || m.transparent || (m.emissive && m.emissive.getHex() !== 0)) return m.uuid;
  return [m.type, m.color?.getHex(), m.map?.uuid, m.normalMap?.uuid, m.bumpMap?.uuid, m.roughnessMap?.uuid,
    m.roughness, m.metalness, m.side, m.alphaTest, m.vertexColors, m.flatShading, m.polygonOffset,
    m.customProgramCacheKey?.(), m.onBeforeCompile?.toString().length].join("|");
}

// الحاجات اللي بتتحرك أو بتتخفي وقت اللعب: بنصوّر الحالة مرتين ونقارن
export function snapshot(scene) {
  const state = new Map();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => state.set(o, o.matrixWorld.elements.join() + o.visible));
  return state;
}

export function mergeStatic(scene, before, exclude) {
  scene.updateMatrixWorld(true);
  const changed = new Set();
  for (const [o, s] of before) if (o !== scene && s !== o.matrixWorld.elements.join() + o.visible) changed.add(o);
  const groups = new Map();
  const visit = (o) => {
    // اللي مكنش موجود وقت الصورة الأولى اتضاف بعدين (طيور ودخان)
    if (!before.has(o) || changed.has(o) || exclude.has(o) || !o.visible || o.isSkinnedMesh) return;
    for (const child of o.children) visit(child);
    if (!o.isMesh || o.isInstancedMesh || o.children.length || Array.isArray(o.material)) return;
    const g = o.geometry, p = g.attributes.position;
    if (!p || p.count > MAX_VERTS || g.morphAttributes.position || o.matrixWorld.determinant() < 0) return;
    // خصائص خاصة بالشيدر (مسار، أخدود...) ما تتدمجش
    if (Object.keys(g.attributes).some((k) => !["position", "normal", "uv", "color"].includes(k))) return;
    const at = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    if (!g.boundingSphere) g.computeBoundingSphere();
    at.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
    const key = [signature(o.material), Math.floor(at.x / CELL), Math.floor(at.z / CELL), o.castShadow, o.receiveShadow, o.layers.mask, o.renderOrder].join("#");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  };
  visit(scene);

  const merged = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const material = list[0].material, names = ["position", "normal", "uv"];
    if (material.vertexColors) names.push("color");
    const data = Object.fromEntries(names.map((n) => [n, []]));
    for (const mesh of list) {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(mesh.matrixWorld);
      const count = g.attributes.position.count;
      for (const n of names) {
        const a = g.attributes[n], size = n === "uv" ? 2 : 3;
        for (let i = 0; i < count; i++)
          for (let c = 0; c < size; c++) data[n].push(a ? a.getComponent(i, c) : n === "color" ? 1 : 0);
      }
      mesh.removeFromParent();
    }
    const geo = new THREE.BufferGeometry();
    for (const n of names) geo.setAttribute(n, new THREE.Float32BufferAttribute(data[n], n === "uv" ? 2 : 3));
    geo.computeBoundingSphere();
    const out = new THREE.Mesh(geo, material);
    out.castShadow = list[0].castShadow;
    out.receiveShadow = list[0].receiveShadow;
    out.layers.mask = list[0].layers.mask;
    out.renderOrder = list[0].renderOrder;
    out.matrixAutoUpdate = false;
    scene.add(out);
    merged.push({ mesh: out, shadow: out.castShadow });
  }
  return {
    count: merged.length,
    update(camera) {
      for (const { mesh, shadow } of merged) {
        const s = mesh.geometry.boundingSphere;
        const d = Math.hypot(s.center.x - camera.position.x, s.center.z - camera.position.z) - s.radius;
        mesh.visible = d < 430; // بعد كده الضباب مغطيها
        mesh.castShadow = shadow && d < 90;
      }
    },
  };
}

// انعكاس البحر بيعيد رسم المشهد كله، فبنحدّثه على قد الحاجة
export function throttleReflection(water, camera) {
  if (!water) return;
  const render = water.onBeforeRender;
  let frame = 0;
  water.onBeforeRender = function (...args) {
    const { x, z } = camera.position;
    const nearWater = x < -20 || segDist(x, z, river) < 70;
    // جنب المية: فريم ويسيب فريم. جوه البر: كل نص ثانية تقريبًا
    if (frame++ % (nearWater ? 2 : 30) !== 0) return;
    render.apply(this, args);
  };
}

// لو الجهاز مش لاحق، بنقلل الدقة سنّة بسنّة، ولو فيه فرصة بنرجّعها
export function adaptiveResolution(renderer, composer) {
  const max = Math.min(devicePixelRatio, 1.25), min = Math.min(0.7, max);
  let ratio = max, frames = 0, start = performance.now();
  const apply = () => {
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
  };
  apply();
  return () => {
    frames++;
    const now = performance.now();
    if (now - start < 2000) return;
    const fps = (frames * 1000) / (now - start);
    frames = 0;
    start = now;
    if (document.hidden) return;
    const next = fps < 42 ? Math.max(min, ratio - 0.1) : fps > 57 ? Math.min(max, ratio + 0.05) : ratio;
    if (Math.abs(next - ratio) > 0.001) {
      ratio = next;
      apply();
    }
  };
}
