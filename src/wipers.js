// المساحات: الريشة الأصلية من الموديل، بتلف من طرفها على ميل الإزاز
import * as THREE from "three";

const SWEEP = 1.45; // أقصى لفة (راديان)
const PERIOD = [0, 1.5, 0.75]; // ثانية لكل رايح جاي: عادي، سريع

// بيقسّم الخامة لقطع منفصلة (ريشة، دراع، محور)
function parts(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const p = g.attributes.position, ids = new Map(), parent = [];
  const id = (i) => {
    const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    if (!ids.has(k)) ids.set(k, parent.push(parent.length) - 1);
    return ids.get(k);
  };
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  const tri = [];
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [id(i), id(i + 1), id(i + 2)];
    parent[find(b)] = find(a);
    parent[find(c)] = find(a);
    tri.push(a);
  }
  const groups = new Map();
  tri.forEach((a, t) => {
    const k = find(a);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t * 3, t * 3 + 1, t * 3 + 2);
  });
  return [...groups.values()].map((list) => {
    const out = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const data = new Float32Array(list.length * a.itemSize);
      list.forEach((v, i) => {
        for (let c = 0; c < a.itemSize; c++) data[i * a.itemSize + c] = a.getComponent(v, c);
      });
      out.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
    }
    out.computeBoundingBox();
    return out;
  });
}

// اتجاه سطح الإزاز الأمامي
function glassNormal(root) {
  const sum = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !/glass|windscreen|windshield/i.test(o.material?.name)) return;
    const p = o.geometry.attributes.position, ix = o.geometry.index;
    const count = ix ? ix.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const at = (k) => (ix ? ix.getX(i + k) : i + k);
      a.fromBufferAttribute(p, at(0));
      b.fromBufferAttribute(p, at(1));
      c.fromBufferAttribute(p, at(2));
      if (a.z < 0.4 || Math.abs(a.x) > 0.7) continue;
      n.crossVectors(b.sub(a), c.sub(a));
      if (n.z < 0) n.negate();
      if (n.z > Math.abs(n.x) && n.z > n.length() * 0.5) sum.add(n);
    }
  });
  return sum.lengthSq() > 0 ? sum.normalize() : new THREE.Vector3(0, 0.45, 0.89).normalize();
}

// أوطى نقطة في الإزاز الأمامي قريب من x
function glassBottom(root, x) {
  let low = null;
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !/glass|windscreen|windshield/i.test(o.material?.name)) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (v.z > 0.55 && Math.abs(v.x - x) < 0.15 && v.y > 1 && (low === null || v.y < low)) low = v.y;
    }
  });
  return low;
}

export function createWipers(car) {
  let blades = null, axis = null, phase = 0;

  function setup() {
    let mesh = null;
    car.traverse((o) => {
      if (o.isMesh && o.material?.name === "Wiper") mesh = o;
    });
    if (!mesh) return;
    const all = parts(mesh.geometry);
    const found = all.filter((g) => g.boundingBox.max.x - g.boundingBox.min.x > 0.4);
    if (found.length !== 2) return console.warn("المساحات: ملقيتش ريشتين", found.length);
    axis = glassNormal(mesh.parent);
    const mat = mesh.material;
    mesh.geometry = new THREE.BufferGeometry(); // الأصلية بتتشال ونركّب المتحركة
    mesh.geometry.setAttribute("position", new THREE.Float32BufferAttribute([], 3));
    blades = found.map((g) => {
      const p = g.attributes.position, box = g.boundingBox;
      // طرف الريشة اللي ناحية عمود العربية هو المحور
      const end = new THREE.Vector3(), other = new THREE.Vector3(), v = new THREE.Vector3();
      let ne = 0, no = 0;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        if (v.x > box.max.x - 0.03) { end.add(v); ne++; }
        if (v.x < box.min.x + 0.03) { other.add(v); no++; }
      }
      end.divideScalar(ne);
      other.divideScalar(no);
      const along = other.clone().sub(end);
      const down = new THREE.Vector3().crossVectors(axis, along).normalize();
      if (down.y > 0) down.negate();
      // المحور تحت الإزاز وجوّه شوية من طرف الريشة، عشان الدراع يطلع من الكبوت
      // ننزل بالمحور لحد تحت حافة الإزاز السفلية، عشان الدراع يطلع من الكبوت
      const start = end.clone().addScaledVector(along, 0.06);
      const bottom = glassBottom(mesh.parent, start.x);
      const drop = bottom === null ? 0.14 : Math.max(0.075, (start.y - bottom + 0.008) / -down.y);
      const pivot = start.addScaledVector(down, drop);
      const group = new THREE.Group();
      group.position.copy(pivot);
      const blade = new THREE.Mesh(g, mat);
      // دراع من المحور لنص الريشة
      // نقطة الوصل من نص الريشة نفسها (هي مقوّسة مع الإزاز)
      const middle = new THREE.Vector3(), cx = (end.x + other.x) / 2;
      let nm = 0;
      for (let reach = 0.02; !nm; reach *= 2)
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i);
          if (Math.abs(v.x - cx) < reach) { middle.add(v); nm++; }
        }
      const tip = middle.divideScalar(nm).sub(pivot);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.01, tip.length()), mat);
      arm.position.copy(tip).multiplyScalar(0.5);
      arm.lookAt(tip.clone().multiplyScalar(2));
      g.translate(-pivot.x, -pivot.y, -pivot.z);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 12), mat);
      group.add(blade, arm, hub);
      mesh.add(group);
      // الإشارة اللي تخلي الطرف يطلع لفوق
      const sign = new THREE.Vector3().crossVectors(axis, along).y > 0 ? 1 : -1;
      return { group, sign };
    });
  }

  return (dt, speed) => {
    if (!blades) return setup();
    if (speed) phase = (phase + dt / PERIOD[speed]) % 1;
    else if (phase) phase = phase + dt / 1.2 >= 1 ? 0 : phase + dt / 1.2; // يكمل ويرجع مكانه
    const angle = (SWEEP * (1 - Math.cos(phase * Math.PI * 2))) / 2;
    for (const b of blades) b.group.quaternion.setFromAxisAngle(axis, b.sign * angle);
    return phase; // عشان الصوت يمشي على نفس توقيت الريشة
  };
}
