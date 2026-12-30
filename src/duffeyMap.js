// Duffey Lake Road (Highway 99, BC): أرقام المكان وشكل أرضه. من غير أي استيراد عشان network و world يستخدموه
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bell = (x, z, cx, cz, r) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

export const LAKE = { x: 250, z: -990, rx: 300, rz: 108 };
export const LOOKOUT = { x: 250, z: -606 };

// [x, z, y] بإحداثيات العالم. أول نقطة بتلزق لوحدها في الطريق الرئيسي
export const duffeyBranch = {
  type: "asphalt", half: 5, pts: [
    [154, -448], [105, -495, 29], [62, -555, 25], [42, -650, 21], [45, -755, 18], [62, -842, 16],
    [105, -892, 14.5], [150, -880, 14], [174, -838, 13], // الدوران لفوق الذراع الشمال
    [182, -780, 11], [192, -728, 9], [217, -699, 8], [250, -688, 7.8], [283, -699, 7.6], [308, -728, 7], // منحنى U
    [318, -780, 6], [322, -835, 5], [332, -882, 4], [358, -908, 3],
    // تكملة الطريق: على شط البحيرة وبعدين يطلع يرجع للطريق الرئيسي
    [418, -886, 4], [486, -842, 7], [532, -762, 12], [545, -662, 19], [532, -560, 27], [508, -476, 40], [478, -404, 49], [437, -383],
  ],
};

export function duffeyHeight(x, z, h) {
  const w = smooth(-70, 30, x) * (1 - smooth(480, 580, x)) * (1 - smooth(-600, -500, z));
  if (w <= 0) return h;
  let t = z > -760 ? 7 + 7 * smooth(-760, -580, z) : 3.5 + 3.5 * smooth(-920, -760, z);
  t += 1.3 * Math.sin(x * 0.07 + Math.sin(z * 0.04) * 2) * Math.cos(z * 0.06);
  t += 40 * bell(x, z, LOOKOUT.x, LOOKOUT.z, z < LOOKOUT.z ? 31 : 55); // ربوة المطلة: منحدر صخري ناحية المنظر
  t += 6 * bell(x, z, 250, -790, 40); // التبة اللي جوه الـ U
  t += 30 * bell(x, z, 408, -755, 52) + 24 * bell(x, z, 108, -735, 36); // المنحدرات على الجنبين
  const d = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  t = -9 + (t + 9) * smooth(0.95, 1.2, d);
  return h + (t - h) * w;
}
