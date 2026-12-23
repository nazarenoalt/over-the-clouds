import { clamp, lerp, rng, smooth, type Rng } from '../core/math';

/** Toda la materia sonora se calcula acá, número por número: no hay ninguna grabación. */
export const SR = 44100, REF = 294; const T = Math.PI * 2;
export type Onda = Float32Array<ArrayBuffer>;
const onda = (s: number): Onda => new Float32Array(Math.round(s * SR));

// ───────── materia prima ─────────
function blanco(n: number, r: Rng) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r() * 2 - 1; return o; }
function rosa(n: number, r: Rng) {
  const o = new Float32Array(n); let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0;
  for (let i = 0; i < n; i++) { const w = r() * 2 - 1; a = 0.99886 * a + w * 0.0555179; b = 0.99332 * b + w * 0.0750759; c = 0.969 * c + w * 0.153852; d = 0.8665 * d + w * 0.3104856; e = 0.55 * e + w * 0.5329522; f = -0.7616 * f - w * 0.016898; o[i] = (a + b + c + d + e + f + g + w * 0.5362) * 0.11; g = w * 0.115926; }
  return o;
}
function marron(n: number, r: Rng) { const o = new Float32Array(n); let y = 0; for (let i = 0; i < n; i++) { y = (y + 0.02 * (r() * 2 - 1)) / 1.02; o[i] = y * 3.5; } return o; }
/** filtro de dos polos, sobre la misma onda */
function filtra(a: Float32Array, tipo: 'grave' | 'agudo' | 'banda', f: number, q = 0.707) {
  const w = T * Math.min(f, SR * 0.45) / SR, s = Math.sin(w), c = Math.cos(w), al = s / (2 * q), a0 = 1 + al; let b0, b1, b2;
  if (tipo === 'grave') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; } else if (tipo === 'agudo') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); } else { b0 = al; b1 = 0; b2 = -al; }
  b0 /= a0; b1 /= a0; b2 /= a0; const a1 = -2 * c / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; a[i] = y; } return a;
}
function pico(a: Onda, v = 0.9) { let m = 1e-9; for (const x of a) m = Math.max(m, Math.abs(x)); const k = v / m; for (let i = 0; i < a.length; i++) a[i] *= k; return a; }
function cuerpo(a: Onda, v: number) { let s = 0; for (const x of a) s += x * x; const k = v / Math.sqrt(s / a.length + 1e-12); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * k); return a; }
/** une el final con el principio para que la vuelta no se note */
function lazo(a: Float32Array, k: number): Onda { const n = a.length - k, o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = i < k ? a[i] * Math.sqrt(i / k) + a[n + i] * Math.sqrt(1 - i / k) : a[i]; return o; }
function suma(o: Float32Array, b: Float32Array, k: number, i0 = 0) { for (let i = 0; i < b.length && i + i0 < o.length; i++) o[i + i0] += b[i] * k; return o; }

/** burbuja: un silbidito que sube y se apaga (gotas, arroyo) */
function burbuja(o: Float32Array, t: number, f: number, dur: number, amp: number, sube: number) {
  const n = o.length, i0 = Math.floor(t * SR), m = Math.min(n, Math.floor(dur * 7 * SR)), k = Math.exp(-1 / (dur * SR)); let e = amp, ph = 0;
  for (let i = 0; i < m; i++) { ph += T * f * (1 + sube * i / m * 2) / SR; o[(i0 + i) % n] += Math.sin(ph) * e * Math.min(1, i / 30); e *= k; }
}
/** golpecito: un chasquido que hace sonar un cuerpo chico */
function tic(o: Float32Array, t: number, f: number, dur: number, amp: number, r: Rng) {
  const n = o.length, i0 = Math.floor(t * SR), R = Math.exp(-1 / (dur * SR)), c = 2 * R * Math.cos(T * f / SR), R2 = R * R, m = Math.min(n, Math.floor(dur * 7 * SR)), w = Math.max(3, Math.floor(SR * 0.0007)); let y1 = 0, y2 = 0; const g = amp * (1 - R) * 6;
  for (let i = 0; i < m; i++) { const x = i < w ? (r() * 2 - 1) * g : 0, y = x + c * y1 - R2 * y2; y2 = y1; y1 = y; o[(i0 + i) % n] += y; }
}
/** suma de modos: así suenan las cosas que vibran */
function modos(s: number, f: number, L: [mult: number, amp: number, dur: number][], ataque = 0.002) {
  const o = onda(s);
  for (const [m, a, d] of L) { const w = T * f * m / SR; if (w > 2.9) continue; const c = 2 * Math.cos(w), k = Math.exp(-1 / (d * SR)), K = k * k; let y1 = Math.sin(-w) * a, y2 = Math.sin(-2 * w) * a; const n = Math.min(o.length, Math.floor(d * 8 * SR)); for (let i = 0; i < n; i++) { const y = c * k * y1 - K * y2; y2 = y1; y1 = y; o[i] += y; } }
  const q = Math.floor(ataque * SR), z = Math.floor(0.05 * SR); for (let i = 0; i < q; i++) o[i] *= smooth(0, 1, i / q); for (let i = 0; i < z; i++) o[o.length - 1 - i] *= i / z; return o;
}

// ───────── el mundo ─────────
function lluvia(tipo: 'fina' | 'gruesa' | 'hojas' | 'capucha', seed: number) {
  const r = rng(seed), S = 6.5, o = onda(S), [porS, lo, hi, dur, cola, aire] = ({ fina: [170, 2200, 9500, 0.004, 3, 0.22], gruesa: [520, 800, 7000, 0.005, 2.6, 0.5], hojas: [260, 330, 2600, 0.009, 2.4, 0.2], capucha: [21, 170, 900, 0.013, 1.7, 0] } as const)[tipo];
  for (let i = 0; i < porS * S; i++) { const f = lo * (hi / lo) ** r(), a = 0.12 + 0.88 * r() ** cola; tic(o, r() * S, f, dur * (0.5 + r()), a, r); if (tipo !== 'capucha' && r() < 0.05) burbuja(o, r() * S, f * 0.45, 0.012, a * 0.16, 0.5); }
  if (aire) { const k = Math.floor(0.4 * SR), h = lazo(filtra(filtra(rosa(o.length + k, r), 'agudo', tipo === 'gruesa' ? 420 : tipo === 'hojas' ? 300 : 1500), 'grave', tipo === 'gruesa' ? 7000 : 9000), k); suma(o, cuerpo(h, 0.12), aire * 3); }
  return cuerpo(o, tipo === 'capucha' ? 0.07 : 0.16);
}
function viento(seed: number) { const r = rng(seed), k = SR; return cuerpo(lazo(rosa(9 * SR + k, r), k), 0.2); }
function rumor() { const r = rng(91), k = SR, a = filtra(marron(10 * SR + k, r), 'grave', 150); return cuerpo(lazo(filtra(a, 'agudo', 24), k), 0.24); }
function arroyo() {
  const r = rng(12), S = 6, o = onda(S); for (let i = 0; i < 125 * S; i++) burbuja(o, r() * S, 290 * 6.2 ** r(), 0.006 + r() * 0.022, 0.08 + r() ** 2, 0.15 + r() * 0.7);
  const k = SR / 2 | 0; suma(o, cuerpo(lazo(filtra(rosa(o.length + k, r), 'banda', 520, 0.5), k), 0.2), 1.4); return cuerpo(o, 0.17);
}
function cascada() { const r = rng(44), k = SR; const a = lazo(filtra(rosa(7 * SR + k, r), 'grave', 2600), k), b = lazo(filtra(marron(7 * SR + k, r), 'grave', 300), k); suma(a, b, 1.4); return cuerpo(a, 0.2); }
function fuego() {
  const r = rng(5), S = 7, o = onda(S); let t = 0;
  while (t < S) { t += -Math.log(1 - r()) / 8; const a = 0.1 + 0.9 * r() ** 4; tic(o, t % S, 900 + r() * 4200, 0.0016 + r() * 0.004, a * 1.5, r); if (r() < 0.16) for (let k = 0; k < 6; k++) tic(o, (t + r() * 0.09) % S, 1500 + r() * 4000, 0.0015, a * 0.7, r); if (r() < 0.05) tic(o, t % S, 180 + r() * 160, 0.03, 0.8, r); }
  const k = SR / 2 | 0, h = lazo(filtra(marron(o.length + k, r), 'grave', 380), k); for (let i = 0; i < h.length; i++) h[i] *= 0.7 + 0.3 * Math.sin(i / SR * T * 3 / S * 5) * Math.sin(i / SR * T * 2 / S); suma(o, cuerpo(h, 0.1), 0.7); return pico(o, 0.8);
}
function cigarra() { const r = rng(8), S = 6, o = blanco(S * SR, r) as Onda; filtra(o, 'banda', 5400, 9); filtra(o, 'banda', 5700, 5); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] *= (0.45 + 0.55 * Math.max(0, Math.sin(T * 84 * t)) ** 0.6) * (0.35 + 0.65 * (0.5 - 0.5 * Math.cos(T * t / S)) * (0.8 + 0.2 * Math.sin(T * 3 * t / S))); } return cuerpo(o, 0.1); }
function grillo() { const o = onda(4), r = rng(19); for (let t = 0.05; t < 3.8; t += 0.52 + r() * 0.12) for (let k = 0; k < 3; k++) { const i0 = Math.floor((t + k * 0.034) * SR), m = Math.floor(0.021 * SR); for (let i = 0; i < m; i++) o[(i0 + i) % o.length] += Math.sin(T * 4250 * i / SR) * Math.sin(Math.PI * i / m) ** 1.5; } return cuerpo(o, 0.06); }
/** pajaritos: cada variante es una frase corta inventada */
function pajaro(v: number) {
  const r = rng(700 + v * 31), o = onda(1.9), n = 2 + Math.floor(r() * 5), base = 2100 + r() * 1900, trino = r() < 0.35; let t = 0.02, ph = 0;
  for (let k = 0; k < n; k++) { const d = trino ? 0.05 : 0.06 + r() * 0.13, f0 = base * (0.85 + r() * 0.4), f1 = f0 * (0.68 + r() * 0.75), m = Math.floor(d * SR), i0 = Math.floor(t * SR), a = 0.5 + r() * 0.5; for (let i = 0; i < m && i + i0 < o.length; i++) { const x = i / m; ph += T * (lerp(f0, f1, x) + Math.sin(x * Math.PI) * base * 0.12) / SR; o[i0 + i] += (Math.sin(ph) + 0.12 * Math.sin(2 * ph)) * a * Math.sin(Math.PI * x) ** 0.8; } t += d + (trino ? 0.025 : 0.03 + r() * 0.13); }
  return pico(o, 0.5);
}
function aleteo() { const r = rng(61), S = 3.4, o = onda(S); for (let b = 0; b < 16; b++) { const hz = 7.5 + r() * 4, t0 = r() * 0.9, d = 1.2 + r() * 1.3, f = 500 + r() * 900; for (let t = 0; t < d; t += 1 / hz) { const e = Math.sin(Math.PI * t / d); for (let k = 0; k < 5; k++) tic(o, Math.min(S - 0.1, t0 + t + r() * 0.03), f * (0.7 + r()), 0.006, e * 0.5, r); } } return pico(o, 0.7); }
function trueno(v: number) {
  const r = rng(300 + v * 7), S = 9, o = onda(S), b = marron(o.length, r), env = new Float32Array(o.length); let t = 0.02;
  while (t < S - 1.5) { const a = Math.exp(-t / 2.5) * (0.35 + 0.65 * r()), up = 0.02 + r() * 0.13, dn = 0.25 + r() * 1.0, i0 = Math.floor(t * SR), m = Math.floor((up + dn * 4) * SR); for (let i = 0; i < m && i + i0 < env.length; i++) { const x = i / SR; env[i + i0] += a * (x < up ? x / up : Math.exp(-(x - up) / dn)); } t += 0.12 + r() * 0.75; }
  let ph = 0; for (let i = 0; i < o.length; i++) { const x = i / SR; ph += T * (34 + 30 * Math.exp(-x / 0.7)) / SR; o[i] = b[i] * env[i] * 1.2 + Math.sin(ph) * 0.34 * Math.exp(-x / 2.2) * Math.min(1, x / 0.05); }
  if (v < 2) { const c = blanco(Math.floor(0.7 * SR), r); filtra(c, 'agudo', 500); for (let i = 0; i < c.length; i++) c[i] *= Math.exp(-i / SR / 0.11) * (0.4 + 0.6 * Math.abs(Math.sin(i * 0.004 + Math.sin(i * 0.0011) * 3))); suma(o, c, 0.32); }
  for (let i = 0; i < SR; i++) o[o.length - 1 - i] *= i / SR; return pico(o, 0.95);
}
type Suelo = 'pasto' | 'piedra' | 'agua' | 'nube' | 'hondo';
function paso(s: Suelo, v: number) {
  const r = rng(900 + v * 17 + s.length * 101), o = onda(s === 'agua' ? 0.55 : 0.34), n = o.length;
  const soplo = (f: number, q: number, sube: number, baja: number, a: number, t0 = 0) => { const b = filtra(blanco(n, r), 'banda', f, q), i0 = Math.floor(t0 * SR); for (let i = 0; i + i0 < n; i++) { const x = i / SR; o[i + i0] += b[i] * a * (x < sube ? x / sube : Math.exp(-(x - sube) / baja)); } };
  const golpe = (f0: number, f1: number, d: number, a: number) => { let ph = 0; for (let i = 0; i < n; i++) { const x = i / SR; ph += T * lerp(f1, f0, Math.exp(-x / 0.02)) / SR; o[i] += Math.sin(ph) * Math.exp(-x / d) * a * Math.min(1, x / 0.002); } };
  if (s === 'pasto') { soplo(1500 + r() * 900, 0.8, 0.018, 0.034, 1.2); soplo(3200 + r() * 1500, 1.2, 0.03, 0.03, 0.7, 0.03); golpe(120, 74, 0.028, 0.34); for (let k = 0; k < 5; k++) tic(o, 0.01 + r() * 0.09, 1400 + r() * 2600, 0.003, 0.5 * r(), r); }
  if (s === 'piedra') { golpe(190, 92, 0.026, 0.6); soplo(1900 + r() * 700, 1.1, 0.002, 0.012, 1.3); for (let k = 0; k < 9; k++) tic(o, 0.004 + r() * 0.07, 1800 + r() * 4200, 0.0022, 0.7 * r() ** 2, r); }
  if (s === 'agua') { soplo(900 + r() * 500, 0.6, 0.012, 0.07, 1.1); soplo(3600, 0.7, 0.03, 0.09, 0.5); for (let k = 0; k < 9; k++) burbuja(o, 0.02 + r() * 0.2, 380 + r() * 900, 0.012 + r() * 0.014, 0.34 * r(), 0.8); }
  if (s === 'nube') { soplo(420 + r() * 120, 0.5, 0.05, 0.07, 1.4); golpe(80, 52, 0.05, 0.2); }
  if (s === 'hondo') { golpe(150, 98, 0.07, 0.6); burbuja(o, 0.004, 300 + r() * 60, 0.03, 0.4, 0.4); }
  for (let i = 0; i < 400; i++) o[n - 1 - i] *= i / 400; return pico(o, 0.8);
}
function sacude() { const r = rng(33), o = onda(1.5); for (let t = 0.02, k = 0; t < 1.05; t += 0.062, k++) { const e = Math.sin(Math.PI * Math.min(1, t / 1.05)) ** 0.6; for (let i = 0; i < 9; i++) tic(o, t + r() * 0.02, (k % 2 ? 420 : 640) * (0.7 + r() * 0.8), 0.007, e, r); for (let i = 0; i < 6; i++) tic(o, t + r() * 0.2, 2500 + r() * 4500, 0.002, e * 0.5 * r(), r); } return pico(o, 0.7); }
function latido() { const o = onda(0.8); for (const [t, a] of [[0, 1], [0.23, 0.62]]) { let ph = 0; const i0 = Math.floor(t * SR); for (let i = 0; i + i0 < o.length; i++) { const x = i / SR; ph += T * (44 + 34 * Math.exp(-x / 0.025)) / SR; o[i0 + i] += Math.sin(ph) * a * Math.exp(-x / 0.075) * Math.min(1, x / 0.006); } } return pico(o, 0.9); }
function papel() { const r = rng(77), o = onda(1.5); for (let i = 0; i < 420; i++) { const t = r() ** 0.8 * 1.3; tic(o, t, 1100 + r() * 5200, 0.002 + r() * 0.002, (0.2 + r() ** 3) * Math.sin(Math.PI * t / 1.4), r); } const h = filtra(blanco(o.length, r), 'banda', 2600, 0.7); for (let i = 0; i < h.length; i++) h[i] *= Math.sin(Math.PI * i / h.length) ** 2 * (0.5 + 0.5 * Math.sin(i * 0.002 + 4 * Math.sin(i * 0.0003))); suma(o, h, 0.25); return pico(o, 0.55); }
function flameo() { const r = rng(78), S = 5, o = onda(S); let t = 0; while (t < S) { t += (1 / 19) * (0.6 + r() * 0.9); const a = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.51) * Math.sin(t * 1.256)); for (let k = 0; k < 5; k++) tic(o, (t + r() * 0.008) % S, 600 + r() * 2300, 0.004, a * (0.4 + r() * 0.6), r); } return cuerpo(o, 0.08); }
function aliento() { const r = rng(3), S = 4.6, o = onda(S), a = filtra(rosa(o.length, r), 'banda', 1250, 0.8), b = filtra(rosa(o.length, r), 'banda', 640, 0.7); for (let i = 0; i < o.length; i++) { const t = i / SR, u = clamp((t - 0.15) / 1.5), v = clamp((t - 2) / 2); o[i] = a[i] * Math.sin(Math.PI * u) ** 2 * 0.55 + b[i] * Math.max(0, Math.sin(Math.PI * v ** 0.7)) ** 1.6; } return pico(o, 0.4); }
/** el canto de los hongos: dos tonos casi iguales que laten */
function canto() { const S = 4, o = onda(S); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] = Math.sin(T * REF * t) * 0.5 + Math.sin(T * (REF + 0.5) * t) * 0.4 + Math.sin(T * REF * 2 * t) * 0.08 + Math.sin(T * (REF * 3 + 0.25) * t) * 0.05; } return cuerpo(o, 0.14); }

// ───────── los instrumentos (todos afinados en REF) ─────────
function kalimba() { const r = rng(1), o = modos(2.6, REF, [[1, 1, 0.62], [2.002, 0.1, 0.35], [3.01, 0.13, 0.16], [5.93, 0.2, 0.075], [9.2, 0.07, 0.03], [0.5, 0.05, 0.3]]); tic(o, 0, 1900, 0.002, 0.35, r); tic(o, 0.001, 420, 0.008, 0.3, r); return pico(o, 0.8); }
/** cuerda pellizcada: un soplo de ruido que da vueltas y se va redondeando */
function cuerda() { const r = rng(2), N = SR / REF | 0, o = onda(3.4), d = new Float32Array(N); let p = 0; for (let i = 0; i < N; i++) { p = p * 0.55 + (r() * 2 - 1) * 0.45; d[i] = p; } for (let i = 0; i < N; i++) d[i] -= d[(i + Math.floor(N * 0.27)) % N] * 0.6; let j = 0, ant = 0; for (let i = 0; i < o.length; i++) { const x = d[j]; o[i] = x; d[j] = (x * 0.52 + ant * 0.48) * 0.9972; ant = x; j = (j + 1) % N; } filtra(o, 'agudo', 90); for (let i = 0; i < 3000; i++) o[o.length - 1 - i] *= i / 3000; return pico(o, 0.8); }
function vidrio() { return pico(modos(5.5, REF, [[1, 1, 1.5], [1.003, 0.7, 1.7], [2.76, 0.3, 0.75], [2.768, 0.2, 0.8], [5.42, 0.14, 0.3], [8.94, 0.06, 0.12], [0.5, 0.1, 1.2]], 0.006), 0.7); }
function gota() { const o = onda(1.3); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / SR; ph += T * REF * (1 - 0.34 * Math.exp(-t / 0.014)) / SR; o[i] = (Math.sin(ph) + 0.18 * Math.sin(2 * ph) * Math.exp(-t / 0.05) + 0.1 * Math.sin(3.01 * ph) * Math.exp(-t / 0.03)) * Math.exp(-t / 0.2) * Math.min(1, t / 0.0025); } for (let i = 0; i < 2000; i++) o[o.length - 1 - i] *= i / 2000; return pico(o, 0.8); }
function campana() { return pico(modos(7, REF, [[0.5, 0.35, 2.4], [1, 1, 1.9], [1.002, 0.6, 2.1], [1.5, 0.3, 1.6], [2, 0.5, 1.3], [2.75, 0.32, 0.9], [3.5, 0.26, 0.7], [5.5, 0.2, 0.4], [6.5, 0.12, 0.3], [8.5, 0.09, 0.16]], 0.003), 0.7); }
/** soplo afinado, como el viento en la boca de una botella */
function soplo() { const r = rng(6), S = 3.6, o = onda(S); for (const [m, a, bw] of [[1, 1, 2.2], [2, 0.34, 6], [3, 0.16, 12], [1.5, 0.05, 8]]) { const w = T * REF * m / SR, R = Math.exp(-Math.PI * bw / SR), c = 2 * R * Math.cos(w), R2 = R * R, g = (1 - R) * a * 16; let y1 = 0, y2 = 0; for (let i = 0; i < o.length; i++) { const y = (r() * 2 - 1) * g + c * y1 - R2 * y2; y2 = y1; y1 = y; o[i] += y; } } const a = filtra(blanco(o.length, r), 'banda', 1500, 0.8); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] = (o[i] + a[i] * 0.05) * smooth(0, 0.45, t) * (1 - smooth(S - 1.8, S - 0.02, t)); } return pico(o, 0.7); }
function piedra() { const r = rng(9), o = modos(0.9, REF, [[1, 1, 0.09], [2.71, 0.6, 0.045], [5.15, 0.35, 0.025], [7.4, 0.2, 0.014]], 0.0008); tic(o, 0, 3200, 0.0015, 0.5, r); return pico(o, 0.8); }
/** tambor de cuero: el tono cae mientras se apaga */
function tambor() { const r = rng(10), o = onda(1.5); let ph = 0, p2 = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, f = 54 + 46 * Math.exp(-t / 0.045); ph += T * f / SR; p2 += T * f * 1.59 / SR; o[i] = (Math.sin(ph) * Math.exp(-t / 0.24) + Math.sin(p2) * 0.3 * Math.exp(-t / 0.09)) * Math.min(1, t / 0.0015); } const b = filtra(blanco(o.length, r), 'grave', 900); for (let i = 0; i < b.length; i++) o[i] += b[i] * 0.5 * Math.exp(-i / SR / 0.018); for (let i = 0; i < 3000; i++) o[o.length - 1 - i] *= i / 3000; return pico(o, 0.9); }
/** cuerda frotada: entra de a poco y tiembla */
function arco() { const S = 3.8, o = onda(S); for (let i = 0, ph = 0; i < o.length; i++) { const t = i / SR; ph += T * REF * (1 + 0.0035 * smooth(0.5, 1.4, t) * Math.sin(T * 5.1 * t)) / SR; const e = smooth(0, 0.3, t) * (1 - smooth(S - 1.5, S - 0.02, t)), b = 0.5 + 0.5 * e; let y = 0; for (let k = 1; k <= 11; k++) y += Math.sin(ph * k + k * k * 0.7) / k ** (1.35 - b * 0.35) * (k === 2 ? 0.7 : 1); o[i] = y * e; } return pico(o, 0.7); }

// ───────── ecos: la forma de cada lugar ─────────
export type Lugar = 'claro' | 'sierra' | 'cueva' | 'bosque' | 'adentro' | 'nube' | 'cumbre';
const ECOS: Record<Lugar, { s: number; t60: number; brillo: number; sube: number; pre: number; denso: number; golpes: [t: number, a: number, lado: number][] }> = {
  claro: { s: 1.2, t60: 0.9, brillo: 5200, sube: 0.002, pre: 0.012, denso: 0.5, golpes: [[0.031, 0.4, -0.6], [0.047, 0.34, 0.7], [0.071, 0.26, -0.2], [0.093, 0.2, 0.4]] },
  sierra: { s: 3.4, t60: 2.2, brillo: 3400, sube: 0.05, pre: 0.05, denso: 0.32, golpes: [[0.27, 0.62, -0.8], [0.44, 0.42, 0.8], [0.86, 0.36, 0.3], [1.31, 0.22, -0.5], [1.94, 0.14, 0.7]] },
  cueva: { s: 4, t60: 3.6, brillo: 2300, sube: 0.004, pre: 0.008, denso: 1, golpes: [[0.011, 0.5, -0.5], [0.019, 0.45, 0.6], [0.034, 0.4, 0.1], [0.058, 0.3, -0.7], [0.083, 0.26, 0.5]] },
  bosque: { s: 1.8, t60: 1.3, brillo: 2700, sube: 0.012, pre: 0.015, denso: 0.7, golpes: [[0.023, 0.3, 0.6], [0.052, 0.28, -0.7], [0.088, 0.2, 0.2]] },
  adentro: { s: 6.5, t60: 7, brillo: 4200, sube: 0.3, pre: 0.03, denso: 1, golpes: [[1.1, 0.2, -0.9], [2.2, 0.16, 0.9], [3.3, 0.1, 0]] },
  nube: { s: 5.5, t60: 5.6, brillo: 1900, sube: 0.45, pre: 0.02, denso: 1, golpes: [] },
  cumbre: { s: 3.2, t60: 2.6, brillo: 3000, sube: 0.02, pre: 0.02, denso: 0.7, golpes: [[0.19, 0.4, 0.8], [0.37, 0.3, -0.8], [0.71, 0.2, 0.2]] },
};
export function eco(l: Lugar, sr: number, corto = false): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const E = ECOS[l], s = corto ? Math.min(E.s, 2.4) : E.s, n = Math.round(s * sr), out = [new Float32Array(n), new Float32Array(n)] as [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>], k60 = Math.log(1000) / (corto ? Math.min(E.t60, 2.6) : E.t60);
  out.forEach((o, c) => {
    const r = rng(1000 + c * 77 + l.length * 13); let y = 0, z = 0;
    for (let i = 0; i < n; i++) { const t = i / sr - E.pre; if (t < 0) continue; const f = E.brillo * Math.exp(-t * 0.9 / Math.max(0.6, E.t60 * 0.4)) + 260, a = 1 - Math.exp(-T * f / sr), x = r() < E.denso || t > 0.12 ? r() * 2 - 1 : 0; y += (x - y) * a; z += (y - z) * a; o[i] = z * Math.exp(-k60 * t) * Math.min(1, t / E.sube) * E.denso * Math.min(1, 0.55 / Math.sqrt(a)); }
    for (const [t, a, lado] of E.golpes) { const g = a * (c ? 0.5 + lado * 0.5 : 0.5 - lado * 0.5) * 2.6, i0 = Math.round((t + c * 0.0007) * sr), w = Math.round((0.002 + t * 0.022) * sr); for (let i = 0; i < w * 5 && i + i0 < n; i++) o[i + i0] += (r() * 2 - 1) * g * Math.exp(-i / w) * (0.35 + 0.65 * Math.exp(-t)); }
    for (let i = 0; i < sr * 0.2 && i < n; i++) o[n - 1 - i] *= i / (sr * 0.2);
  });
  return out;
}

// ───────── la caja de sonidos: se llena de a uno, entre cuadro y cuadro ─────────
/** en el orden en que se van a oír */
export const RECETAS = {
  kalimba, cuerda, viento: () => viento(31), flameo, cigarra, gruesa: () => lluvia('gruesa', 23), pasto0: () => paso('pasto', 0), pasto1: () => paso('pasto', 1), pasto2: () => paso('pasto', 2), pajaro0: () => pajaro(0),
  pajaro1: () => pajaro(1), pajaro2: () => pajaro(2), pajaro3: () => pajaro(3), pajaro4: () => pajaro(4), trueno2: () => trueno(2), gota, papel, campana, vidrio, tambor, latido, aliento, rumor, aleteo,
  piedra0: () => paso('piedra', 0), piedra1: () => paso('piedra', 1), piedra2: () => paso('piedra', 2), arroyo, agua0: () => paso('agua', 0), agua1: () => paso('agua', 1), agua2: () => paso('agua', 2),
  fina: () => lluvia('fina', 21), fina2: () => lluvia('fina', 22), gruesa2: () => lluvia('gruesa', 24), capucha: () => lluvia('capucha', 26), capucha2: () => lluvia('capucha', 27), lito: piedra, soplo, arco, canto, cascada,
  trueno0: () => trueno(0), trueno1: () => trueno(1), hojas: () => lluvia('hojas', 25), sacude, fuego, hondo0: () => paso('hondo', 0), hondo1: () => paso('hondo', 1), hondo2: () => paso('hondo', 2), nube0: () => paso('nube', 0),
  nube1: () => paso('nube', 1), nube2: () => paso('nube', 2), grillo,
};
export type Nombre = keyof typeof RECETAS;
const caja = new Map<Nombre, Onda>();
/** un solo número roto dejaría muda a toda la consola: acá no pasa ninguno */
function sana(o: Onda) { for (let i = 0; i < o.length; i++) if (!Number.isFinite(o[i])) o[i] = 0; return o; }
export const NOMBRES = Object.keys(RECETAS) as Nombre[];
export function muestra(n: Nombre): Onda { let o = caja.get(n); if (!o) caja.set(n, o = sana(RECETAS[n]())); return o; }
/** prepara el siguiente sonido que falte; devuelve cuánto va, de 0 a 1 */
export function siguiente(): number { const n = NOMBRES.find(k => !caja.has(k)); if (n) muestra(n); return caja.size / NOMBRES.length; }
