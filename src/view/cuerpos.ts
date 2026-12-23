import * as THREE from 'three';
import { clamp, lerp, noise, smooth } from '../core/math';
import { Escultura, juntar, type Malla, type Opc, type P3 } from './forma';

/** Personajes esculpidos: niño, adulto, zorro, botas y manos. Sin rasgos de ningún lugar: impermeable, capucha, botas de agua. */
/** el abrigo de quien creció es del color de la tormenta; el forro sigue siendo amarillo */
export const AMARILLO = 0xf6b81c, ABRIGO = 0x46548f, ROJO = 0xe23c28, PIEL = 0xcb9168, CUERO = 0x7a4a2e;
const PELO = 0x43302c, OJO = 0x1a1420, SEN = [-1, 1] as const, seno = Math.sin, PI = Math.PI;
type E = Escultura;

// ───────── botas ─────────
/** una bota apoyada en y=0 con la punta hacia -z. `f` la lleva a su lugar y tamaño */
function bota(e: E, sola: E, cor: E, f: (x: number, y: number, z: number) => P3, s: number, hex: number, borde: number, suela: number, cuero: boolean, j?: string) {
  const o = (q: Opc = {}): Opc => ({ j, ...q });
  if (!cuero) { // de goma: lisa, redonda, con el borde y la puntera más gruesos
    e.parte({ k: 0.004 * s, kj: 0.05 * s, j, c: hex, papel: 0.35, rug: undefined });
    e.cono(f(0, 0.15, 0.04), f(0, 0.335, 0.045), 0.06 * s, 0.077 * s, o({ s: [1, 1.08] })).cono(f(0, 0.075, 0.052), f(0, 0.15, 0.04), 0.062 * s, 0.058 * s, o()).cono(f(0, 0.066, 0.05), f(0, 0.06, -0.1), 0.06 * s, 0.062 * s, o({ s: [1.08, 0.96] }))
      .cono(f(0, j ? 0.36 : 0.27, 0.045), f(0, 0.52, 0.05), 0.058 * s, 0.069 * s, o({ resta: true, k: 0.004 * s, s: [1, 1.08] })).caja(f(0, 0.46, 0.045), [0.2 * s, 0.11 * s, 0.2 * s], 0.002 * s, o({ resta: true, k: 0.006 * s })).caja(f(0, -0.1, 0), [0.3 * s, 0.11 * s, 0.4 * s], 0.002 * s, o({ resta: true, k: 0.004 * s }));
    e.parte({ k: 0.006 * s, kj: 0.004 * s, j, c: borde, papel: 0.3 }).aro(18, a => f(Math.cos(a) * 0.0795, 0.342, 0.0455 + seno(a) * 0.0855), 0.0105 * s, o());
    sola.parte({ kj: 0.01 * s, j, c: suela, papel: 0.4 }).cono(f(0, 0.02, 0.052), f(0, 0.02, -0.1), 0.068 * s, 0.07 * s, o({ s: [1.08, 0.36] })).cono(f(-0.03, 0.045, -0.128), f(0.03, 0.045, -0.128), 0.026 * s, 0.026 * s, o({ s: [0.8, 0.9], k: 0.03 * s })).caja(f(0, -0.05, 0), [0.3 * s, 0.05 * s, 0.4 * s], 0.001 * s, o({ resta: true, k: 0.002 * s }));
    return;
  }
  // de cuero: gastada, con pliegues en el tobillo, lengua, cordones y taco
  const w = f(0, 0, 0), inv = (y: number) => (y - w[1]) / s;
  e.parte({ k: 0.004 * s, kj: 0.045 * s, j, c: hex, papel: 0.7, rug: (x, y, z) => { const Y = inv(y), Z = (z - w[2]) / s; return 0.0045 * s * seno(Y * 95 + seno((x - w[0]) / s * 34) * 1.2 + Z * 26) * smooth(0.06, 0.13, Y) * smooth(0.27, 0.17, Y) + noise(x / s * 34, Y * 30 + Z * 20) * 0.0025 * s; } });
  e.cono(f(0, 0.14, 0.04), f(0, 0.335, 0.047), 0.059 * s, 0.075 * s, o({ s: [1, 1.1] })).cono(f(0, 0.075, 0.055), f(0, 0.14, 0.04), 0.062 * s, 0.058 * s, o()).cono(f(0, 0.07, 0.05), f(0, 0.062, -0.095), 0.058 * s, 0.056 * s, o({ s: [1.1, 0.95] })).ovalo(f(0, 0.066, -0.115), [0.064 * s, 0.047 * s, 0.056 * s], o())
    .cono(f(0, j ? 0.36 : 0.25, 0.046), f(0, 0.52, 0.05), 0.056 * s, 0.068 * s, o({ resta: true, k: 0.004 * s, s: [1, 1.1] })).caja(f(0, 0.46, 0.045), [0.2 * s, 0.11 * s, 0.2 * s], 0.002 * s, o({ resta: true, k: 0.006 * s })).caja(f(0, -0.09, 0), [0.3 * s, 0.11 * s, 0.4 * s], 0.002 * s, o({ resta: true, k: 0.004 * s }));
  e.ovalo(f(0, 0.06, -0.14), [0.085 * s, 0.075 * s, 0.05 * s], o({ pinta: true, c: borde, borde: 0.012 * s })).ovalo(f(0, 0.07, 0.115), [0.075 * s, 0.06 * s, 0.035 * s], o({ pinta: true, c: borde, borde: 0.012 * s }));
  e.parte({ k: 0.01 * s, kj: 0.012 * s, j, c: borde, papel: 0.5 }).aro(18, a => f(Math.cos(a) * 0.077, 0.342 + 0.012 * seno(a), 0.047 + seno(a) * 0.0855), 0.0115 * s, o());
  e.parte({ k: 0.008 * s, kj: 0.01 * s, j, c: borde, papel: 0.5 }).cadena([f(0, 0.125, -0.052), f(0, 0.2, -0.026), f(0, 0.338, -0.046)], [0.026 * s, 0.03 * s, 0.027 * s], o({ s: [1, 0.3] }));
  sola.parte({ kj: 0.01 * s, j, c: suela, papel: 0.5 }).cono(f(0, 0.028, 0.055), f(0, 0.028, -0.115), 0.067 * s, 0.069 * s, o({ s: [1.1, 0.24] })).cono(f(0, 0.012, 0.06), f(0, 0.012, 0.045), 0.062 * s, 0.06 * s, o({ s: [1.05, 0.4] })).caja(f(0, -0.05, 0), [0.3 * s, 0.05 * s, 0.4 * s], 0.001 * s, o({ resta: true, k: 0.002 * s }));
  for (let i = 0; i < 5; i++) { const y = 0.135 + i * 0.044, z = lerp(-0.062, -0.036, clamp(i / 1.6)) - (i > 2 ? (i - 2) * 0.004 : 0); for (const q of SEN) cor.parte({ kj: 0, j, c: 0xd9c08d, papel: 0.1 }).cono(f(-0.034 * q, y, z + 0.006), f(0.034 * q, y + 0.026, z - 0.001), 0.0048 * s, 0.0048 * s, o()); }
  for (const q of SEN) cor.parte({ kj: 0.004 * s, j, c: 0xd9c08d, papel: 0.1 }).cadena([f(0, 0.337, -0.06), f(0.03 * q, 0.349, -0.07), f(0.052 * q, 0.325, -0.064), f(0.02 * q, 0.332, -0.064)], [0.0042 * s, 0.0042 * s, 0.004 * s, 0.0042 * s], o()).cadena([f(0, 0.337, -0.06), f(0.022 * q, 0.3, -0.066), f(0.028 * q, 0.268, -0.05)], [0.0042 * s, 0.004 * s, 0.0036 * s], o());
}
const memo = new Map<string, Malla>(), una = (k: string, f: () => Malla) => { let m = memo.get(k); if (!m) memo.set(k, m = f()); return m; };
export function mallaBota(hex: number, borde: number, suela: number, cuero: boolean, fino = 1): THREE.BufferGeometry {
  return una(`bota${hex}${cuero}${fino}`, () => { const a = new Escultura(), b = new Escultura(), c = new Escultura(), f = (x: number, y: number, z: number): P3 => [x, y, z]; bota(a, b, c, f, 1, hex, borde, suela, cuero); return juntar([a.malla(0.0092 / fino, { ao: 0.04 }), b.malla(0.0075 / fino, { ao: 0.02 }), ...(cuero ? [c.malla(0.0042 / fino, { ao: 0.006, sombra: 0.3 })] : [])]); }).geo;
}

// ───────── personas ─────────
export interface PersonOpts { h: number; coat: number; boot: number; leg: number; hood: boolean; kid: boolean }
export interface Medidas { k: number; hip: number; sh: number; hd: number; w: number; leg: number }
/** la cabeza sin pelo: la piel de la cara y dónde se apoyan los rasgos */
function cabeza(piel: E, g: boolean, hd: number) {
  const H = (x: number, y: number, z: number): P3 => [x * hd, y * hd, z * hd], V = (a: number, b: number) => g ? a : b;
  piel.parte({ j: 'neck', c: PIEL, papel: 0.08, kj: 0.28 * hd }).ovalo(H(0, 0.99, 0.0), H(0.82, 0.95, 0.85)).ovalo(H(0, g ? 0.6 : 0.5, -0.24), H(g ? 0.62 : 0.55, g ? 0.49 : 0.5, 0.58)).cono(H(0, -0.3, 0.05), H(0, 0.4, 0), V(0.4, 0.45) * hd, V(0.4, 0.43) * hd);
  if (!g) for (const s of SEN) piel.ovalo(H(s * 0.85, 0.9, 0.06), H(0.1, 0.23, 0.15), { k: 0.05 * hd, rot: [0.15, s * 0.3, 0] });
  for (const s of SEN) piel.ovalo(H(s * 0.4, g ? 0.64 : 0.68, -0.5), H(0.28, g ? 0.25 : 0.2, g ? 0.26 : 0.22), { k: 0.22 * hd }).ovalo(H(s * 0.46, 0.63, -0.72), H(0.22, 0.15, 0.2), { pinta: true, c: g ? 0xdb7f60 : 0xc88560, borde: 0.3 * hd });
  if (!g) piel.cono(H(0, 0.98, -0.8), H(0, 0.76, -0.88), 0.055 * hd, 0.085 * hd, { k: 0.1 * hd }).ovalo(H(0, 0.12, -0.6), H(0.6, 0.5, 0.5), { pinta: true, c: 0xa9765a, borde: 0.4 * hd }); // un poco de sombra en el mentón
  else piel.ovalo(H(0, 0.8, -0.85), H(0.1, 0.085, 0.115), { k: 0.1 * hd });
  piel.ovalo(H(0, 0.79, -0.95), H(0.13, 0.1, 0.1), { pinta: true, c: 0xd98a66, borde: 0.14 * hd });
  const en = (x: number, y: number, hondo = 0): P3 => { const q = piel.toca('neck', H(x, y, -2.2), [0, 0, 1]); return [q[0], q[1], q[2] + hondo * hd]; };
  return { en, oy: g ? 0.98 : 1.0, oe: g ? 1 : 0.76, ox: g ? 0.315 : 0.29 };
}
/** la boca y las cejas: `inquieto` mira lo que no entiende; `contento` sonríe con ganas */
export function mallaCara(o: PersonOpts, m: Medidas, marco: (j: string) => THREE.Matrix4, animo: 'contento' | 'inquieto'): Malla {
  return una(`cara${animo}${o.kid}${o.h}`, () => {
    const { hd } = m, g = o.kid, piel = new Escultura(marco), det = new Escultura(marco), { en, oy } = cabeza(piel, g, hd), ce = g ? 0 : -0.045, by = g ? 0.447 : 0.41, C = animo === 'contento', R = (...q: number[]) => q.map(v => v * hd);
    for (const s of SEN) { const Y = C ? [0.262, 0.318, 0.24] : [0.325, 0.275, 0.165]; det.parte({ j: 'neck', c: PELO, papel: 0, kj: 0.02 * hd }).cadena([0.17, 0.31, 0.46].map((x, i) => en(s * x, oy + Y[i] + ce)), g ? R(0.022, 0.03, 0.014) : R(0.03, 0.036, 0.016)); }
    const boca = det.parte({ j: 'neck', c: 0x7c372c, papel: 0, kj: 0.02 * hd }); if (C) boca.cadena([[-0.275, 0.135], [-0.15, 0.024], [0, -0.018], [0.15, 0.024], [0.275, 0.135]].map(([x, y]) => en(x, by + y)), R(0.015, 0.027, 0.032, 0.027, 0.015)); else boca.cadena([[-0.12, -0.012], [0, 0.022], [0.12, -0.012]].map(([x, y]) => en(x, by + y)), R(0.017, 0.022, 0.017));
    return det.malla(0.003 * (g ? 1 : 1.3), { ao: 0.004, sombra: 0.1, nitido: true });
  });
}
/** marco(j): dónde está cada hueso en la pose de esculpir (brazos abiertos) */
export function mallaPersona(o: PersonOpts, m: Medidas, marco: (j: string) => THREE.Matrix4): Malla {
  return una(`persona${o.kid}${o.coat}${o.h}`, () => {
    const { k, sh, hd, w, leg } = m, N = () => new Escultura(marco), tela = N(), piel = N(), mano = N(), det = N(), pelo = N(), pie = N(), suela = N(), cor = N(), cap = N(), c2 = new THREE.Color(o.coat).multiplyScalar(0.72).getHex(), H = (x: number, y: number, z: number): P3 => [x * hd, y * hd, z * hd], g = o.kid, V = (a: number, b: number) => g ? a : b;
    // el impermeable: campana con pliegues que caen
    const caer = (x: number, y: number, z: number) => { const a = Math.atan2(x, -z), q = smooth(0.16, -0.24, y / k); return k * V(1, 0.42) * (0.0105 * seno(a * 7 + seno(y / k * 5) * 0.8) * q + 0.004 * seno(a * 15 + 2 + y / k * 7) * q); };
    tela.parte({ j: 'chest', c: o.coat, kj: 0.055 * k, rug: caer })
      .cono([0, sh - 0.02 * k, 0.004 * k], [0, 0.17 * k, 0], 0.062 * w, 0.112 * w, { s: [1, 0.82] }).cono([-0.082 * w, sh - 0.052 * k, 0], [0.082 * w, sh - 0.052 * k, 0], 0.05 * k, 0.05 * k).cono([0, 0.19 * k, 0], [0, -0.02 * k, 0], 0.114 * w, 0.134 * w, { s: [1, 0.84] })
      .cono([0, 0.05 * k, 0], [0, V(-0.15, -0.115) * k, 0], V(0.136, 0.13) * w, V(0.186, 0.138) * w, { j: 'hips', s: [1, 0.88] });
    if (!g) tela.cono([-0.098 * w, sh - 0.064 * k, 0.004 * k], [0.098 * w, sh - 0.064 * k, 0.004 * k], 0.056 * k, 0.056 * k).ovalo([0, 0.2 * k, 0.012 * k], [0.132 * w, 0.1 * k, 0.096 * w]);
    for (const [n, s] of [['L', -1], ['R', 1]] as const) tela.ovalo([s * 0.035 * w, V(-0.1, -0.075) * k, -0.02 * k], [V(0.095, 0.066) * w, V(0.075, 0.06) * k, V(0.12, 0.082) * w], { j: 'leg' + n, k: V(0.09, 0.05) * k });
    tela.caja([0, V(-0.46, -0.417) * k, 0], [0.5 * k, 0.27 * k, 0.5 * k], 0.002, { j: 'hips', resta: true, k: 0.008 * k }).cono([0, -0.3 * k, 0], [0, V(-0.06, -0.03) * k, 0], V(0.182, 0.142) * w, 0.1 * w, { j: 'hips', resta: true, k: 0.01 * k, s: [1, 0.88] });
    // tapeta y bolsillos
    tela.parte({ j: 'chest', c: o.coat, k: 0.012 * k, kj: 0.02 * k, papel: 0.8 }).cadena([[0, 0.27 * k, -0.083 * w], [0, 0.1 * k, -0.106 * w], [0, -0.05 * k, -0.119 * w], [0, V(-0.2, -0.15) * k, V(-0.15, -0.121) * w]], [0.015 * k, 0.016 * k, 0.017 * k, 0.018 * k], { s: [1.5, 0.55] });
    for (const s of SEN) tela.parte({ j: 'hips', c: c2, k: 0.006 * k, kj: 0.005 * k, papel: 0.8 }).caja([s * 0.095 * w, -0.012 * k, -0.118 * w], [0.036 * k, 0.012 * k, 0.012 * k], 0.006 * k, { rot: [0.18, s * -0.55, 0] });
    for (let i = 0; i < 3; i++) det.parte({ j: 'chest', c: 0x4a3524, papel: 0.1 }).ovalo([0.001, (0.225 - i * 0.115) * k, -(0.1 + i * 0.0165) * w - 0.004 * k], [0.0135 * k, 0.0135 * k, 0.007 * k]);
    // mangas
    for (const [n, s] of [['L', -1], ['R', 1]] as const) {
      tela.parte({ j: 'fore' + n, c: o.coat, k: 0.03 * k, kj: 0.03 * k, rug: (x, y, z) => k * 0.0052 * seno(y / k * 118 + seno(Math.atan2(x, z) * 2) * 1.3) * (smooth(-0.075, -0.02, y / k) * smooth(0.085, 0.02, y / k) + 0.55 * smooth(-0.07, -0.115, y / k)) })
        .cono([-s * 0.008 * k, 0, 0], [0, -0.17 * k, 0], 0.054 * w, 0.046 * w, { j: 'arm' + n }).cono([0, 0, 0], [0, -0.13 * k, 0], 0.047 * w, 0.057 * w)
        .caja([0, -0.255 * k, 0], [0.12 * k, 0.12 * k, 0.12 * k], 0.002, { resta: true, k: 0.004 * k }).cono([0, -0.2 * k, 0], [0, -0.1 * k, 0], 0.05 * w, 0.028 * w, { resta: true, k: 0.006 * k });
      tela.parte({ j: 'fore' + n, c: V(c2, AMARILLO), k: 0.004 * k, kj: 0.004 * k, papel: 0.6 }).aro(14, a => [Math.cos(a) * 0.0545 * w, -0.131 * k, seno(a) * 0.0545 * w], V(0.0085, 0.0125) * k);
      // manos chicas, el pulgar hacia adelante
      mano.parte({ j: 'fore' + n, c: PIEL, papel: 0.12, kj: 0.016 * k }).cono([0, -0.1 * k, 0], [0, -0.15 * k, 0], 0.019 * k, 0.018 * k).ovalo([0, -0.163 * k, 0], [0.0165 * k, 0.03 * k, 0.026 * k]);
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 0.0125 * k, l = [0.046, 0.05, 0.047, 0.038][i] * k; mano.parte({ j: 'fore' + n, c: PIEL, papel: 0.12, k: 0.005 * k, kj: 0.006 * k }).cadena([[0, -0.182 * k, z], [-s * 0.004 * k, -0.182 * k - l * 0.5, z * 1.1], [-s * 0.013 * k, -0.182 * k - l * 0.92, z * 1.05]], [0.0088 * k, 0.0082 * k, 0.0068 * k]); }
      mano.parte({ j: 'fore' + n, c: PIEL, papel: 0.12, k: 0.008 * k, kj: 0.008 * k }).cadena([[0, -0.15 * k, -0.018 * k], [-s * 0.006 * k, -0.176 * k, -0.037 * k], [-s * 0.01 * k, -0.2 * k, -0.041 * k]], [0.0115 * k, 0.0098 * k, 0.0078 * k]);
      det.parte({ j: 'fore' + n, c: ROJO, papel: 0.1, kj: 0.002 * k }).aro(14, a => [Math.cos(a) * 0.0212 * k, -0.1405 * k, seno(a) * 0.0228 * k], V(0.0036, 0.0046) * k);
      // piernas y botas
      pie.parte({ j: 'leg' + n, c: o.leg, papel: 0.7, kj: 0.03 * k, rug: (x, y, z) => k * 0.003 * seno(y / k * 90 + Math.atan2(x, z) * 2) }).cono([0, 0.01 * k, 0], [0, -leg + 0.02 * k, 0], V(0.057, 0.068) * w, V(0.045, 0.058) * w).cono([0, 0, 0], [0, -leg * 0.62, 0], V(0.045, 0.057) * w, V(0.03, 0.05) * w, { j: 'shin' + n });
      const bs = (o.kid ? 0.76 : 0.86) * (o.kid ? k : k / 1.4 * 1.15), y0 = -leg - 0.02 * k; bota(pie, suela, cor, (x, y, z) => [x * bs, y * bs + y0, z * bs], bs, o.boot, o.kid ? 0xffcf4a : 0x5a3420, o.kid ? 0xefe4c8 : 0x2e211e, !o.kid, 'shin' + n);
    }
    // la capucha, con su punta y su borde grueso
    if (g) cap.parte({ j: 'neck', c: o.coat, k: 0.035 * k, kj: 0.3 * hd, papel: 0.9, rug: (x, y, z) => { const q = Math.hypot(x, z) / hd; return (hd * 0.03 * seno(Math.atan2(x, z) * 7 + y / hd * 1.5) * smooth(0.7, -0.2, y / hd) + hd * 0.016 * seno(y / hd * 7 + x / hd * 2) * smooth(0.1, 0.9, z / hd)) * smooth(0.35, 0.85, q); } })
      .ovalo(H(0, 1.03, 0.14), H(1.17, 1.24, 1.18)).cadena([H(0, 1.75, 0.5), H(0, 2.2, 0.98), H(0, 2.22, 1.42)], [hd * 0.62, hd * 0.27, hd * 0.08]).cono(H(0, -0.2, 0.02), H(0, 0.4, 0.05), 0.076 * k, 0.086 * k).ovalo([0, -0.062 * k, 0.002 * k], [0.142 * w, 0.058 * k, 0.108 * w], { k: 0.075 * k }).ovalo(H(0, 0.95, -0.66), H(0.93, 1.06, 1.3), { resta: true, k: 0.05 * hd }).ovalo(H(0, 1, -0.02), H(0.98, 1.1, 0.98), { resta: true, k: 0.05 * hd });
    if (g) cap.parte({ j: 'neck', c: o.coat, k: 0.05 * hd, kj: 0.03 * hd, papel: 0.4 }).aro(26, a => { const s = seno(a); return H(Math.cos(a) * (0.955 - 0.1 * Math.max(0, -s) ** 2), 0.95 + s * 1.09, -0.62 + 0.2 * Math.max(0, -s) ** 1.5 + 0.06 * Math.max(0, s)); }, 0.085 * hd);
    else { // ya no la necesita puesta: cae sobre la espalda y muestra el forro amarillo
      const at = (a: number) => Math.max(0, seno(a)), del = (a: number) => Math.max(0, -seno(a)) ** 2;
      cap.parte({ j: 'chest', c: o.coat, k: 0.03 * k, kj: 0.035 * k, papel: 0.9, rug: (x, y, z) => k * 0.0035 * seno(Math.atan2(x, z) * 9 + y / k * 20) }).aro(22, a => [Math.cos(a) * (0.083 + 0.014 * at(a)) * w, sh + (-0.02 + 0.03 * at(a) - 0.05 * del(a)) * k, 0.01 * k + seno(a) * (0.078 + 0.03 * at(a)) * w], 0.024 * k).ovalo([0, sh - 0.042 * k, 0.094 * k], [0.092 * w, 0.07 * k, 0.046 * k]);
      cap.parte({ j: 'chest', c: AMARILLO, k: 0.006 * k, kj: 0.03 * k, papel: 0.7 }).aro(22, a => [Math.cos(a) * (0.066 + 0.012 * at(a)) * w, sh + (0.001 + 0.034 * at(a) - 0.052 * del(a)) * k, 0.008 * k + seno(a) * (0.067 + 0.028 * at(a)) * w], 0.0185 * k);
    }
    // la cara: poca cosa, tranquila. La boca y las cejas van aparte, en `mallaCara`
    const { en, oy, oe, ox } = cabeza(piel, g, hd), oj = [en(-ox, oy, 0.035), en(ox, oy, 0.035)];
    SEN.forEach((s, i) => { det.parte({ j: 'neck', c: OJO, papel: 0 }).ovalo(oj[i], H(0.102 * oe, 0.15 * oe, 0.06), { rot: [-0.05, s * -0.38, 0] }); const br = en(s * ox + 0.03, oy + 0.062 * oe, 0); det.parte({ j: 'neck', c: 0xffffff, papel: 0 }).ovalo([br[0], br[1], br[2] - 0.02 * hd], H(0.026 * oe + 0.004, 0.03 * oe + 0.004, 0.016)); });
    if (!g) { // el pelo suelto, corrido por el viento, con una mecha clara
      const hebra = (x: number, y: number, z: number) => hd * 0.022 * seno(Math.atan2(x, z) * 15 + y / hd * 2.6 + seno(y / hd * 3)) * smooth(0.25, 0.7, Math.hypot(x, z) / hd);
      pelo.parte({ j: 'neck', c: PELO, papel: 0.7, kj: 0.16 * hd, rug: hebra }).ovalo(H(0, 1.22, 0.1), H(0.94, 0.9, 1)).ovalo(H(0, 0.72, 0.42), H(0.8, 0.86, 0.62)).ovalo(H(0, 0.6, -0.74), H(0.92, 0.86, 0.86), { resta: true, k: 0.1 * hd }).ovalo(H(0, 0.35, 0.1), H(1.2, 0.42, 0.3), { resta: true, k: 0.12 * hd });
      for (const s of SEN) pelo.cadena([H(s * 0.62, 1.7, -0.3), H(s * 0.88, 1.28, -0.24), H(s * 0.9, 0.98, -0.1)], [0.2 * hd, 0.16 * hd, 0.05 * hd], { k: 0.12 * hd });
      for (let i = -3; i <= 3; i++) { const q = Math.abs(i + 0.6); pelo.parte({ j: 'neck', c: i === 2 ? 0xa89a94 : PELO, papel: 0.5, k: 0.05 * hd, kj: 0.05 * hd }).cadena([H(0.12 + i * 0.12, 2.0 - 0.03 * i * i, 0.02), H(0.1 + i * 0.21, 1.83 - 0.036 * i * i, -0.52 + q * 0.035), H(-0.04 + i * 0.28, 1.52 - (i & 1) * 0.08 - q * 0.085, -0.78 + q * 0.08)], [0.2 * hd, 0.17 * hd, 0.04 * hd], { s: [1, 0.6] }); }
    } else {
    pelo.parte({ j: 'neck', c: PELO, papel: 0.6, kj: 0.1 * hd }).ovalo(H(0, 1.12, 0.07), H(0.88, 0.9, 0.9)).ovalo(H(0, 0.7, -0.8), H(0.86, 0.78, 0.78), { resta: true, k: 0.06 * hd });
    for (let i = -3; i <= 3; i++) { const q = Math.abs(i); pelo.parte({ j: 'neck', c: PELO, papel: 0.5, k: 0.05 * hd, kj: 0.05 * hd }).cadena([H(i * 0.15 + 0.04, 1.8, -0.36), H(i * 0.2, 1.58, -0.7 + q * 0.03), H(i * 0.235 + 0.06, 1.3 - (i & 1) * 0.05 - q * 0.06, -0.8 + q * 0.055)], [0.16 * hd, 0.135 * hd, 0.035 * hd], { s: [1, 0.55] }); }
    }
    const f = o.kid ? 1 : 1.3; return juntar([tela.malla(0.0128 * f, { ao: 0.06 * k, kw: 0.03 * k }), piel.malla(0.0088 * f, { ao: 0.03 * k }), mano.malla(0.0054 * f, { ao: 0.014 * k }), det.malla(0.003 * f, { ao: 0.004, sombra: 0.1, nitido: true }), pelo.malla(0.0082 * f, { ao: 0.03 * k }), pie.malla(0.0115 * f, { ao: 0.04 * k, kw: 0.02 * k }), suela.malla(0.0085 * f, { ao: 0.02 * k }), cap.malla(0.0088 * f * (hd / k / 0.115 * 0.6 + 0.4), { ao: 0.045 * k }), ...(o.kid ? [] : [cor.malla(0.0045, { ao: 0.006, sombra: 0.3 })])]);
  });
}

// ───────── zorro ─────────
export function mallaZorro(marco: (j: string) => THREE.Matrix4): Malla {
  return una('zorro', () => {
    const RO = 0xdb5a2e, OS = 0x2f2329, CR = 0xf8ead3, N = () => new Escultura(marco), cu = N(), ca = N(), de = N(), co = N();
    // el pelo: mechones finos que siguen el cuerpo
    const pelo = (A: number) => (x: number, y: number, z: number) => -A * Math.abs(seno(y * 58 + Math.abs(x) * 30 + z * 13 + noise(z * 17, y * 9 + 3) * 2.6)) * (0.55 + 0.45 * noise(z * 21 + 5, y * 26));
    cu.parte({ j: 'body', c: RO, kj: 0.07, rug: pelo(0.007) }).cono([0, 0.012, -0.12], [0, 0.004, 0.1], 0.112, 0.094, { s: [0.9, 1.08] }).cono([0, 0.004, 0.1], [0, 0.018, 0.22], 0.094, 0.108, { s: [0.92, 1.06] }).ovalo([0, 0.03, 0.27], [0.08, 0.085, 0.075])
      .ovalo([0, -0.005, 0], [0.104, 0.138, 0.13], { j: 'chest' }).ovalo([0, -0.045, -0.085], [0.07, 0.095, 0.07], { j: 'chest' });
    cu.cadena([[0, -0.03, 0.03], [0, 0.07, -0.025], [0, 0.17, -0.085]], [0.108, 0.088, 0.064], { j: 'neck' });
    cu.ovalo([0, -0.115, 0.05], [0.055, 0.05, 0.27], { pinta: true, c: CR, borde: 0.012, dientes: 0.03 }).ovalo([0, -0.06, -0.12], [0.068, 0.13, 0.085], { j: 'chest', pinta: true, c: CR, borde: 0.01, dientes: 0.03 }).ovalo([0, 0.055, -0.115], [0.062, 0.13, 0.055], { j: 'neck', pinta: true, c: CR, borde: 0.01, dientes: 0.03, rot: [0.5, 0, 0] });
    // patas: hombro, codo, muñeca; las de atrás con su muslo
    for (const n of ['FL', 'FR', 'BL', 'BR']) {
      const b = n[0] === 'B', s = n[1] === 'L' ? -1 : 1;
      cu.parte({ j: 'l' + n, c: RO, k: 0.045, kj: 0.03, rug: (x, y, z) => -0.004 * Math.abs(seno(y * 70 + z * 30 + x * 20)) * smooth(-0.2, -0.05, y) });
      if (b) cu.ovalo([-s * 0.006, -0.015, 0.0], [0.046, 0.098, 0.082], { rot: [0.25, 0, 0] }).cadena([[0, -0.06, 0.005], [0, -0.14, 0.032], [0, -0.215, 0.012]], [0.05, 0.033, 0.024]); else cu.ovalo([-s * 0.004, 0.0, 0.012], [0.04, 0.085, 0.058]).cadena([[0, -0.05, 0.008], [0, -0.13, 0.012], [0, -0.22, 0]], [0.04, 0.028, 0.0225]);
      cu.cadena(b ? [[0, 0.005, 0.012], [0, -0.1, 0.012], [0, -0.205, 0]] : [[0, 0, 0], [0, -0.11, 0.002], [0, -0.205, 0]], [0.0235, 0.0185, 0.0185], { j: 's' + n }).cono([0, -0.214, 0.002], [0, -0.222, -0.034], 0.021, 0.0205, { j: 's' + n, s: [1.12, 0.8] });
      cu.ovalo([0, b ? -0.2 : -0.18, -0.01], [0.07, b ? 0.14 : 0.185, 0.1], { j: 's' + n, pinta: true, c: OS, borde: 0.01, dientes: 0.026 });
      for (let i = -1; i <= 1; i++) cu.parte({ j: 's' + n, c: OS, k: 0.004, kj: 0.004 }).cono([i * 0.0115, -0.226, -0.034], [i * 0.0135, -0.231, -0.05 + Math.abs(i) * 0.006], 0.0098, 0.0088);
    }
    // la cola: un pincel enorme, con la punta clara
    co.parte({ j: 'tail', c: RO, kj: 0.06, rug: (x, y, z) => -0.014 * Math.abs(seno(Math.atan2(x, y) * 4.5 + z * 9 + noise(z * 13, x * 12) * 1.5)) * (0.7 + 0.3 * noise(z * 24, y * 20)) * smooth(-0.05, 0.12, z) }).cono([0, 0, -0.045], [0, 0.0, 0.1], 0.034, 0.056).cono([0, 0, 0.1], [0, 0, 0.2], 0.056, 0.082).cono([0, 0, 0], [0, 0.002, 0.12], 0.082, 0.096, { j: 'tail2' }).cono([0, 0, 0.12], [0, 0, 0.2], 0.096, 0.09, { j: 'tail2' }).cadena([[0, 0, 0], [0, 0.004, 0.1], [0, 0.012, 0.21], [0, 0.03, 0.29]], [0.09, 0.076, 0.04, 0.006], { j: 'tail3' });
    co.ovalo([0, 0.01, 0.24], [0.12, 0.12, 0.15], { j: 'tail3', pinta: true, c: CR, borde: 0.012, dientes: 0.045 });
    // la cabeza: cuña fina, mejillas con flecos, orejas grandes
    ca.parte({ j: 'head', c: RO, kj: 0.035, rug: (x, y, z) => -0.0028 * Math.abs(seno(z * 120 + x * 60 + noise(x * 40, y * 40) * 3)) * smooth(-0.1, 0.0, z) }).ovalo([0, 0.004, 0.0], [0.078, 0.07, 0.083]).cadena([[0, -0.01, -0.05], [0, -0.022, -0.115], [0, -0.03, -0.185]], [0.047, 0.03, 0.0175], { s: [1, 0.92] }).ovalo([0, -0.045, -0.06], [0.036, 0.022, 0.07], { k: 0.02 });
    for (const s of SEN) {
      ca.cadena([[s * 0.042, -0.02, -0.008], [s * 0.069, -0.044, 0.03], [s * 0.085, -0.084, 0.066]], [0.042, 0.032, 0.008], { s: [1, 0.75], k: 0.035 }).ovalo([s * 0.034, 0.03, -0.062], [0.02, 0.012, 0.024], { k: 0.014 });
      ca.parte({ j: 'head', c: RO, k: 0.018, kj: 0.01, papel: 0.7 }).cono([s * 0.043, 0.055, 0.016], [s * 0.074, 0.165, 0.026], 0.036, 0.0075, { s: [1, 0.55] }).cono([s * 0.047, 0.055, -0.013], [s * 0.074, 0.148, 0.008], 0.024, 0.006, { s: [1, 0.55], resta: true, k: 0.006 });
      ca.ovalo([s * 0.079, 0.172, 0.026], [0.032, 0.046, 0.04], { pinta: true, c: OS, borde: 0.008, dientes: 0.014 }).ovalo([s * 0.054, 0.092, -0.012], [0.021, 0.05, 0.016], { pinta: true, c: 0xf2cfb0, borde: 0.006 });
      ca.ovalo([s * 0.062, -0.05, -0.02], [0.05, 0.03, 0.062], { pinta: true, c: CR, borde: 0.006, dientes: 0.018 }).ovalo([s * 0.084, -0.08, 0.05], [0.032, 0.03, 0.04], { pinta: true, c: CR, borde: 0.008, dientes: 0.018 });
      de.parte({ j: 'head', c: OS, papel: 0, kj: 0.004 }).ovalo([s * 0.0435, 0.02, -0.0705], [0.0165, 0.0155, 0.0105], { rot: [0, s * -0.6, s * 0.28] }).cono([s * 0.036, 0.012, -0.084], [s * 0.028, 0.001, -0.103], 0.006, 0.0018); de.parte({ j: 'head', c: 0xd9922f, papel: 0 }).ovalo([s * 0.0465, 0.0205, -0.0772], [0.0114, 0.0112, 0.0062], { rot: [0, s * -0.6, 0] }); de.parte({ j: 'head', c: 0x0d090d, papel: 0 }).ovalo([s * 0.0484, 0.0205, -0.0812], [0.0085, 0.0099, 0.0040], { rot: [0, s * -0.6, 0] }); de.parte({ j: 'head', c: 0xffffff, papel: 0 }).ovalo([s * 0.0486 + 0.0022, 0.0252, -0.085], [0.0029, 0.0031, 0.0018]);
    }
    ca.ovalo([0, -0.052, -0.125], [0.045, 0.026, 0.095], { pinta: true, c: CR, borde: 0.006, dientes: 0.012 });
    de.parte({ j: 'head', c: 0x140e12, papel: 0, kj: 0.006 }).ovalo([0, -0.0235, -0.2015], [0.0145, 0.0115, 0.0105]); de.parte({ j: 'head', c: 0x3a2427, papel: 0, kj: 0.003 }).cadena([[-0.021, -0.0475, -0.135], [-0.009, -0.0465, -0.176], [0, -0.0425, -0.194], [0.009, -0.0465, -0.176], [0.021, -0.0475, -0.135]], [0.0012, 0.0022, 0.0024, 0.0022, 0.0012]);
    return juntar([cu.malla(0.0118, { ao: 0.045, kw: 0.026 }), co.malla(0.0125, { ao: 0.035, kw: 0.035 }), ca.malla(0.007, { ao: 0.026 }), de.malla(0.0023, { ao: 0.004, sombra: 0.1, nitido: true })]);
  });
}

// ───────── manos en primera persona ─────────
/** dónde pasa el carrete (eje x) dentro del puño */
export const CARRETE = { y: -0.0115, z: -0.0485 };
/** mano derecha. `modo`: 'carrete' (puño con el hilo), 'abierta' */
/** el carrete: madera torneada y el hilo enrollado */
const carrete = (): Malla[] => {
  const C = CARRETE, ca = new Escultura(), e = (x: number): P3 => [x, C.y, C.z]; ca.parte({ c: 0xb98a5e, papel: 0.5, kj: 0.002 }).cono(e(-0.066), e(0.066), 0.0118, 0.0118); for (const s of SEN) ca.parte({ c: 0xdcb07a, papel: 0.4, k: 0.003, kj: 0.006 }).cono(e(s * 0.0605), e(s * 0.066), 0.0255, 0.0255, { s: [1, 1] }).caja(e(s * 0.0975), [0.03, 0.04, 0.04], 0.001, { resta: true, k: 0.003 }).caja(e(s * 0.0275), [0.0305, 0.04, 0.04], 0.001, { resta: true, k: 0.003 });
  const ro = new Escultura(); for (let i = 0; i < 6; i++) ro.parte({ c: i % 2 ? 0xf6ecd2 : 0xe9dcbb, papel: 0, k: 0.001, kj: 0.001 }).aro(16, a => [0.0362 + i * 0.0034 + 0.0008 * seno(a + i), C.y + Math.cos(a) * 0.0165, C.z + seno(a) * 0.0165], 0.0024); return [ca.malla(0.0033, { ao: 0.008 }), ro.malla(0.0019, { ao: 0.004 })];
};
/** el carrete solo, para verlo irse volando; centrado en su eje */
export const mallaCarrete = (): Malla => una('carrete', () => { const m = juntar(carrete()); m.geo.translate(0, -CARRETE.y, -CARRETE.z); return m; });
export function mallaMano(coat: number, modo: 'carrete' | 'abierta' | 'cerrada', kid: boolean): Malla {
  return una(`mano${modo}${kid}`, () => {
    const pi = new Escultura(), un = new Escultura(), ma = new Escultura(), hi = new Escultura(), puño = modo !== 'abierta', g = kid ? 1.06 : 0.94, L = kid ? 0.92 : 1.1, c2 = new THREE.Color(coat).multiplyScalar(0.7).getHex(), UÑA = 0xdaa283;
    const X = [-0.0238, -0.0079, 0.0079, 0.0226], R = [0.0074, 0.0077, 0.0074, 0.0066], l = [0.93, 1, 0.95, 0.8], kz = [-0.0285, -0.0312, -0.0295, -0.0245];
    pi.parte({ c: PIEL, papel: 0.1, kj: 0.014 }).ovalo([0.001, 0.0005, -0.006], [0.0325, 0.0128, 0.0315]).ovalo([-0.014, -0.0075, 0.003], [0.0175, 0.013, 0.024]).ovalo([0.0185, -0.0065, 0.006], [0.0125, 0.0115, 0.0225]).cono([0, -0.001, 0.02], [0, -0.0015, 0.075], 0.0185 * (kid ? 1 : 1.1), 0.0215, { s: [1.14, 0.88] });
    for (let i = 0; i < 4; i++) pi.ovalo([X[i] * 0.98, 0.0078 - Math.abs(i - 1.2) * 0.0011, kz[i]], [0.0082, 0.0066, 0.0084], { k: 0.007 }).ovalo([X[i] * 0.98, 0.013, kz[i]], [0.0075, 0.005, 0.007], { pinta: true, c: 0xc7815f, borde: 0.009 });
    const C = CARRETE, P = (gr: number, r: number, x: number): P3 => [x, C.y + r * Math.cos(gr * PI / 180), C.z - r * seno(gr * PI / 180)];
    for (let i = 0; i < 4; i++) {
      const x = X[i], r = R[i] * g, c = l[i] * L, A: P3 = [x * 0.98, 0.0045, kz[i] + 0.004]; let q: P3[], arr: P3;
      if (puño) q = [A, P(34, 0.0268, x * 0.985), P(100, 0.0252 * (0.94 + 0.06 * c), x * 0.97), P(160, 0.0225, x * 0.96)]; else q = [A, [x * 1.1, 0.0078, kz[i] - 0.0265 * c], [x * 1.19, 0.0046, kz[i] - 0.0455 * c], [x * 1.24, -0.0012, kz[i] - 0.0608 * c]];
      pi.parte({ c: PIEL, papel: 0.1, k: 0.0036, kj: 0.0045 }).cadena(q, [r * 1.08, r * 1.02, r * 0.95, r * 0.86]);
      pi.ovalo([q[1][0], q[1][1] + r * 0.7, q[1][2] - r * 0.3], [r, r * 0.6, r], { pinta: true, c: 0xca8a66, borde: 0.008 }).ovalo(q[3], [r * 1.3, r * 1.3, r * 1.3], { pinta: true, c: 0xd8896a, borde: 0.008 });
      if (!puño) { arr = [q[3][0], q[3][1] + r * 0.74, q[3][2] - r * 0.16]; un.parte({ c: UÑA, papel: 0 }).ovalo(arr, [r * 0.66, r * 0.24, r * 0.86], { rot: [-0.32, 0, 0] }); }
    }
    const pu: P3[] = puño ? [[-0.021, -0.0065, 0.008], [-0.0365, -0.0035, -0.0125], [-0.0435, 0.0055, -0.0335], [-0.0412, 0.0098, -0.0515]] : [[-0.021, -0.007, 0.008], [-0.0375, -0.0055, -0.0105], [-0.051, -0.0035, -0.0285], [-0.0572, -0.0045, -0.0445]];
    pi.parte({ c: PIEL, papel: 0.1, k: 0.009, kj: 0.006 }).cadena(pu, [0.0118 * g, 0.0101 * g, 0.0091 * g, 0.0078 * g]).ovalo(pu[3], [0.01, 0.01, 0.01], { pinta: true, c: 0xd8896a, borde: 0.01 });
    un.parte({ c: UÑA, papel: 0 }).ovalo([pu[3][0] - 0.0004, pu[3][1] + 0.0059 * g, pu[3][2] - 0.0014], [0.0053 * g, 0.0019, 0.0068 * g], { rot: [puño ? 0.12 : -0.05, 0.15, 0.12] });
    // la manga del impermeable
    const m0 = 0.05, abre = 0.0385; ma.parte({ c: coat, kj: 0.02, rug: (x, y, z) => { const a = Math.atan2(x, y); return 0.0032 * seno((z - m0) * 78 + 1.5 * seno(a + 0.7) + 0.9 * seno(a * 2 + 2)) * smooth(m0 + 0.004, m0 + 0.05, z) + 0.0016 * seno(a * 4 + z * 20); } })
      .cono([0, 0, m0 - 0.01], [0, -0.004, 0.2], abre, 0.055, { s: [1.1, 0.95] }).cono([0, -0.004, 0.2], [0, -0.01, 0.46], 0.055, 0.075, { s: [1.08, 1] }).caja([0, 0, m0 - 0.1], [0.2, 0.2, 0.1], 0.001, { resta: true, k: 0.003 }).cono([0, 0, m0 - 0.05], [0, -0.001, m0 + 0.06], 0.0355, 0.027, { resta: true, k: 0.004, s: [1.1, 0.95] });
    ma.parte({ c: kid ? c2 : AMARILLO, k: 0.004, kj: 0.003, papel: 0.7 }).aro(26, a => [Math.cos(a) * abre * (kid ? 1.085 : 1.05), seno(a) * abre * (kid ? 0.935 : 0.9), m0 + (kid ? 0.0015 : -0.001)], kid ? 0.0058 : 0.0054); // al grande le asoma apenas el forro amarillo
    // una pulsera de hilo rojo: la misma, siempre
    const z = 0.0355, rj = ROJO, w = kid ? 1 : 1.08; hi.parte({ c: rj, papel: 0, kj: 0.001 }).aro(30, a => [Math.cos(a) * 0.0226 * w, -0.0012 + seno(a) * 0.0176 * w, z + 0.0012 * seno(a * 2)], 0.0019); hi.parte({ c: rj, papel: 0, kj: 0.001 }).aro(30, a => [Math.cos(a) * 0.0225 * w, -0.0012 + seno(a) * 0.0175 * w, z + 0.0034 - 0.0012 * seno(a * 2)], 0.0017);
    hi.parte({ c: rj, papel: 0, kj: 0.002 }).ovalo([-0.006, 0.0175 * w, z + 0.0015], [0.0036, 0.003, 0.0034]).cadena([[-0.006, 0.0178 * w, z + 0.001], [-0.0115, 0.0186 * w, z - 0.006], [-0.0135, 0.0165 * w, z - 0.0125]], [0.0015, 0.0014, 0.001]).cadena([[-0.006, 0.0178 * w, z + 0.001], [-0.002, 0.0188 * w, z - 0.007], [0.0005, 0.0172 * w, z - 0.012]], [0.0015, 0.0014, 0.001]);
    const ms = [pi.malla(0.0025, { ao: 0.0085, sombra: 0.6 }), un.malla(0.00135, { ao: 0.002, sombra: 0.1 }), ma.malla(0.0068, { ao: 0.03 }), hi.malla(0.0015, { ao: 0.004, sombra: 0.5 })];
    if (modo === 'carrete') ms.push(...carrete());
    return juntar(ms);
  });
}
