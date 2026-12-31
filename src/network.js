import * as THREE from "three";

import { duffeyBranch } from "./duffeyMap.js";
import { villageBranch } from "./villageMap.js";

// ---------- الطرق المتفرعة والنهر ----------
// كل نقطة [x, z, y] بإحداثيات العالم
export const branchDefs = [
  { type: "asphalt", half: 4.2, pts: [ // الممر الجبلي، حلقة بترجع للطريق الرئيسي
    [448, -140], [468, -129, 41], [502, -108, 36.5], [540, -80, 32], [650, -140, 33], [770, -100, 37], [830, 20, 40], [760, 115, 30],
    [640, 160, 18], [440, 180, 10], [260, 200, 6], [110, 340, 5], [-20, 370], [-92, 385]] },
  { type: "dirt", half: 3, pts: [ // مدق الغابة وكوبري الخشب
    [-95, 190], [-20, 185, 4], [40, 160, 3.2], [75, 120, 3.2], [130, 60, 4], [230, 10, 9], [330, -30, 17], [440, -25, 26], [505, -30, 31], [534, -50, 32], [540, -80]] },
  { type: "asphalt", half: 5, pts: [ // دوران على القمة: الطريق يلف ويرجع من غير ما يقطع أي طريق
    [308, -280], [340, -262, 73.6], [370, -270, 73], [374, -300, 73], [350, -316, 73.4], [328, -302, 73.6], [325, -279, 73.8], [340, -262, 73.6]] },
  { type: "asphalt", half: 5, pts: [ // لفة في أول الطريق الساحلي بدل النهاية المقطوعة
    [-77, 1190], [-62, 1248, 3], [0, 1262, 4], [42, 1205, 4], [20, 1110, 4], [-40, 1055, 3.5], [-105, 1000]] },
];
branchDefs.push(duffeyBranch); // طريق Duffey Lake
// منطقة الصحرا: [المركز x، z، نص القطر الكامل، نهاية الانتقال]
export const DESERT = [700, 830, 330, 470];
export function desertAt(x, z) {
  const [cx, cz, inner, outer] = DESERT;
  const t = Math.max(0, Math.min(1, (outer - Math.hypot(x - cx, z - cz)) / (outer - inner)));
  return t * t * (3 - 2 * t);
}
// أرض الصحرا: سهل بتموجات، تلال بركانية غامقة، وهضاب وجبال على الأطراف
export function desertHeight(x, z) {
  let h = 7 + 1.4 * Math.sin(x * 0.019 + Math.sin(z * 0.013) * 2) * Math.cos(z * 0.023) + 0.5 * Math.sin((x - z) * 0.08);
  for (const [px, pz, top, r] of [[610, 830, 22, 36], [820, 900, 30, 48], [700, 700, 17, 30], [760, 1130, 26, 45], [520, 940, 14, 28]])
    h += top * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / (r * r));
  return h;
}
export function desertRange(x, z) {
  let h = 0;
  // [x, z, ارتفاع، عرض، مسطّح القمة]
  for (const [px, pz, top, r, flat] of [[1130, 700, 105, 150, 0], [1130, 1080, 90, 140, 1], [760, 1260, 80, 130, 1], [1060, 450, 70, 110, 0]]) {
    const d = Math.hypot(x - px, z - pz) / r;
    if (d < 2.5) h = Math.max(h, flat ? top * 0.65 / (1 + Math.exp((d - 0.8) * 11)) : top * Math.exp(-d * d * 1.6));
  }
  if (h < 1) return h;
  return h * (0.82 + 0.18 * Math.sin(x * 0.05 + Math.sin(z * 0.03) * 2) + 0.07 * Math.sin((x + z) * 0.16));
}
// مدق الدخول من الطريق الرئيسي، وحلقة جوه الصحرا
branchDefs.push(
  { type: "sand", half: 3.4, pts: [[-80, 720], [30, 705, 5], [160, 690, 6.5], [270, 730, 7.5], [360, 770, 7.5]] },
  { type: "sand", half: 3.4, pts: [[360, 770, 7.5], [415, 742, 7.5], [450, 695, 7.5], [530, 678, 7.8], [570, 628, 8], [650, 618, 8], [705, 662, 7.8], [790, 655, 7.5], [830, 715, 7.5], [908, 738, 7.5], [892, 815, 7.5], [945, 890, 7.5], [925, 965, 7.8], [848, 985, 8], [805, 1042, 8], [715, 1025, 8], [640, 1060, 8], [565, 1012, 7.5], [545, 960, 7.5], [462, 940, 7.5], [425, 862, 7.5], [360, 770, 7.5]] },
);

branchDefs.push(villageBranch); // القرية الألبية (في الآخر عشان ترتيب الفروع التانية ما يتغيرش)

export const river = [[600, 20], [500, 45], [400, 75], [300, 90], [210, 160], [150, 250], [60, 150], [0, 110], [-80, 95], [-170, 100], [-260, 90]];
export const PEAKS = [[690, -10, 95, 75], [950, -70, 135, 120], [690, -285, 90, 90], [900, 200, 110, 100], [590, 265, 65, 70], [620, 45, 40, 45]];

export function segDist(x, z, line) {
  let d = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return d;
}

// جبال بقمم وأخاديد مش تلال ملسا
export function mountains(x, z) {
  let h = 0;
  for (const [px, pz, top, r] of PEAKS) {
    const d = ((x - px) ** 2 + (z - pz) ** 2) / (r * r);
    if (d < 9) h = Math.max(h, top * Math.exp(-d));
  }
  if (h < 0.5) return h;
  const ridge = (s) => 1 - Math.abs(Math.sin(x * s + Math.sin(z * s * 0.7) * 1.8) * Math.cos(z * s * 0.9 - Math.sin(x * s * 0.6)));
  return h * (0.72 + 0.3 * ridge(0.035) + 0.14 * ridge(0.09));
}
