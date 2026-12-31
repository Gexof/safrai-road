// قرية ألبية شرق طريق Duffey: الطريق وشكل الأرض. من غير استيراد عشان network و world يستخدموه
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const CHURCH = { x: 950, z: -736 };
export const VILLAGE_SPAWN = { x: 690, z: -722 };

// [x, z, y]. الطرفين من غير ارتفاع عشان يلزقوا في طريق Duffey: حلقة من غير نهاية مقطوعة
export const villageBranch = {
  type: "asphalt", half: 4.5, pts: [
    [545, -662], [600, -670, 17], [655, -700, 15], [715, -736, 14], [785, -748, 14], [850, -736, 14], [905, -745, 14.3], // الشارع الرئيسي
    [935, -790, 15], [928, -850, 15.3], [868, -882, 15], [782, -866, 14.5], [700, -850, 14], [630, -815, 13], [585, -772, 12.5], [532, -762],
  ],
};

export function villageHeight(x, z, h) {
  const w = smooth(560, 640, x) * smooth(-1120, -1040, z) * (1 - smooth(-540, -450, z));
  if (w <= 0) return h;
  let t = 14 + 0.6 * Math.sin(x * 0.05) * Math.cos(z * 0.045);
  const wave = 0.75 + 0.25 * Math.sin(x * 0.045 + Math.sin(z * 0.02) * 2);
  t += 19 * smooth(-650, -545, z) * wave; // تل الجنوب
  t += 18 * smooth(-915, -1020, z) * wave; // تل الشمال
  t += 27 * smooth(980, 1060, x) * (1 - smooth(1070, 1140, x)); // السفح ورا الكنيسة
  t -= 10 * smooth(1070, 1140, x);
  return h + (t - h) * w;
}
