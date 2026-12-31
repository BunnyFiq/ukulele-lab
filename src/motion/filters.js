export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const vlen = (v) => Math.hypot(v.x, v.y, v.z);
export const vsub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
