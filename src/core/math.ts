export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** acercamiento exponencial, independiente del paso de tiempo */
export const ease = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const angDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export type Rng = () => number;
export function rng(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function h2(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** ruido de valor suave, -1..1 */
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x: number, y: number, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y);
    const nx = x * 1.6 + y * 1.2; y = -x * 1.2 + y * 1.6; x = nx; a *= 0.5;
  }
  return s;
}
export function ridge(x: number, y: number, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise(x, y)); s += a * n * n;
    const nx = x * 1.6 + y * 1.2; y = -x * 1.2 + y * 1.6; x = nx; a *= 0.5;
  }
  return s;
}
/** copos: lomas redondas que se tocan, 0..1 */
export function bollo(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y); let v = 0;
  for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) {
    const a = h2(p, q), b = h2(p + 57, q - 31), d = Math.hypot(x - p - 0.2 - 0.6 * a, y - q - 0.2 - 0.6 * b) / (0.66 + 0.3 * h2(p - 13, q + 71));
    if (d < 1) v = Math.max(v, Math.sqrt(1 - d * d) * (0.55 + 0.45 * b));
  }
  return v;
}
