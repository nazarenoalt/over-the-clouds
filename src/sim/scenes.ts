import { bollo, angDiff, clamp, ease, fbm, lerp, noise, ridge, rng, smooth } from '../core/math';
import type { Beat, Env, Game, Psy, SceneDef } from './game';
import { Route, type Builder, type LevelDef, type Near, type Stream } from './level';

// ───────── utilidades de terreno ─────────
type RGB = [number, number, number];
const hex = (h: number): RGB => [16, 8, 0].map(b => (((h >> b) & 255) / 255) ** 2.2) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const C = {
  pasto: hex(0x9aa257), pasto2: hex(0x6f8447), seco: hex(0xc9ae66), tierra: hex(0xb98a5a), roca: hex(0xa39a8e), roca2: hex(0x7d7a85),
  hoja: hex(0x7a6a45), musgo: hex(0x5e7a4a), cueva: hex(0xa7795b), cueva2: hex(0x6d4c58), nube: hex(0xf3ebe4), nube2: hex(0xd7cbe0), nube3: hex(0x7f8ccf),
  pizarra: hex(0x6b7390), pizarra2: hex(0x474d6e), negro: hex(0x0b0d1c), lavado: hex(0x8fae5a), piedraMojada: hex(0x8c8597),
};
const psy = (respira = 0, fluye = 0, curva = 0, separa = 0, deshace = 0): Psy => ({ respira, fluye, curva, separa, deshace });
const env = (o: Partial<Env>): Env => ({ tormenta: 0, hora: 16.5, niebla: 0.25, viento: 0.15, frente: 0, rayos: 0, mojado: 0, gota: 0, ...o });

function nearAll(routes: Route[], x: number, z: number): Near & { route: number } {
  let b: any = null;
  routes.forEach((r, i) => { const n = r.near(x, z); if (!b || n.d - n.w < b.d - b.w) b = { ...n, route: i }; });
  return b;
}
function streamDist(s: Stream, x: number, z: number) {
  let best = 1e9, y = 0, w = 1, p = 0;
  for (let i = 0; i < s.pts.length - 1; i++) {
    const a = s.pts[i], b = s.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < best) { best = d; y = lerp(a[2], b[2], t); w = lerp(a[3], b[3], t); p = smooth(0.4, 1.1, (a[2] - b[2]) / (Math.hypot(dx, dz) || 1)); }
  }
  return { d: best, y, w, p };
}
const carve = (g: number, s: Stream, x: number, z: number, bank = 0.9) => {
  const q = streamDist(s, x, z);
  g = Math.min(g, q.y + 0.35 + q.p * 0.7 + Math.max(0, q.d - q.w * 1.2) * bank + noise(x * 0.3, z * 0.3) * 0.2);
  return lerp(g, q.y - 0.55 - q.p * 1.1, smooth(q.w * 1.25, q.w * 0.6, q.d));
};
/** piedras a los costados de cada salto de agua */
function salto(b: Builder, s: Stream) {
  const r = rng(Math.round(s.pts[0][1] * 7 + 999)); // azar propio: no mueve las demás piedras
  for (let i = 0; i < s.pts.length - 1; i++) { const a = s.pts[i], c = s.pts[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; if ((a[2] - c[2]) / L < 0.45) continue; const nx = -(c[1] - a[1]) / L, nz = (c[0] - a[0]) / L;
    for (const t of [0.15, 0.55, 0.95]) for (const sd of [-1, 1]) { const w = lerp(a[3], c[3], t), e = 0.5 + r() * 0.75, d = (w * 1.12 + e * 0.75) * sd, x = lerp(a[0], c[0], t) + nx * d, z = lerp(a[1], c[1], t) + nz * d; if (b.lv.near(x, z).d < b.lv.near(x, z).w + e * 0.4) continue; b.add('roca', x, z, { s: e, r: r() * 6, v: Math.floor(r() * 1000), y: Math.min(lerp(a[2], c[2], t), asiento(b, x, z, e)) - e * 0.12 }); } }
}
/** bóveda de cueva sobre una ruta, entre dos z: donde se angosta, es una grieta alta */
const vault = (r: Route, zNear: number, zFar: number, H: number, reach = 13) => (x: number, z: number): number | null => {
  if (z > zNear || z < zFar) return null;
  const n = r.near(x, z), e = n.d - n.w; if (e > reach) return null;
  const h = lerp(Math.max(H + 2, 5), H + n.w * 0.5, smooth(1.7, 4.2, n.w)), k = clamp(n.d / (n.w + 1.4));
  return n.y - 0.6 + (h + 0.6) * Math.sqrt(1 - k * k * 0.985) + fbm(x * 0.35, z * 0.35, 3) * 1.1 * (1 - k * 0.5) - (e > 1 ? (e - 1) * 1.5 : 0);
};

// ───────── el sendero de sierra ─────────
/** la altura sube de a hojas: terrazas de piedra */
const terraza = (h: number, paso: number, k: number) => { const t = h / paso, i = Math.floor(t), f = t - i; return (i + lerp(f, smooth(0.5, 1, f), k)) * paso; };
type Lado = [z: number, izq: number, der: number];
/** Qué hay a cada lado mientras se avanza: 1 pared, 0 ladera suave, −1 barranco. La tabla va de atrás hacia adelante. */
const lados = (T: Lado[]) => (z: number, side: number) => {
  let i = 0; while (i < T.length - 2 && z < T[i + 1][0]) i++;
  const a = T[i], b = T[i + 1], c = side > 0 ? 2 : 1; return lerp(a[c], b[c], smooth(0, 1, (a[0] - z) / (a[0] - b[0] || 1)));
};
/** Relieve de caminata: una huella angosta tallada entre crestas y barrancos. Más lejos el mundo queda abajo: cuanto más se sube, más se ve. */
function sierra(n: Near, x: number, z: number, k: number, alto = 13, hondo = 30, valle = -10) {
  const e = Math.max(0, n.d - n.w), up = Math.max(0, k), dn = Math.max(0, -k), q = fbm(x * 0.11, z * 0.11, 3), r = ridge(x * 0.045, z * 0.045, 4), R = ridge(x * 0.022 + 7, z * 0.022, 4);
  // contrafuertes: la pared avanza y se mete como los pliegues de una hoja
  const f = noise(x * 0.21 + 3, z * 0.21) * 0.6 + noise(x * 0.47, z * 0.47 + 9) * 0.3, pl = Math.sign(f) * smooth(0.08, 0.3, Math.abs(f)) * 1.5;
  const pared = smooth(0.1, 7 + q * 4, e + pl * smooth(0.4, 2.4, e)) * alto * (0.62 + r * 1.05), caida = smooth(0.4, 8.5 + q * 4, e) * hondo * (0.75 + r * 0.45), loma = smooth(0, 22, e) * (3 + q * 4);
  const h = n.y + fbm(x * 0.4, z * 0.4, 2) * 0.17 * smooth(0.3, 1.4, n.d) + up * terraza(pared, 2.8, 0.8) - dn * terraza(caida, 3.4, 0.7) + (1 - up - dn) * loma;
  const V = n.y * 0.4 + valle + terraza(R * 30, 3.2, 0.6); return lerp(h, dn > 0.3 ? Math.min(V, h + 6) : V, smooth(12 + q * 7, 36, e));
}
/** un arroyo que baja siguiendo el terreno: puntos [x, z, ancho, altura?]; la altura se fija donde cruza el sendero */
function cauce(h: (x: number, z: number) => number, pts: [x: number, z: number, w: number, y?: number][], speed: number): Stream {
  const P: { x: number; z: number; w: number; y?: number }[] = [];
  pts.forEach((a, i) => { const b = pts[i + 1]; P.push({ x: a[0], z: a[1], w: a[2], y: a[3] }); if (!b) return; const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let k = 1; k < n; k++) { const t = k / n; P.push({ x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), w: lerp(a[2], b[2], t) }); } });
  const f = P.findIndex(q => q.y !== undefined), d = (i: number, j: number) => Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z);
  for (let i = f + 1; i < P.length; i++) { const m = P[i - 1].y! - 0.05 * d(i, i - 1); P[i].y = P[i].y !== undefined ? Math.min(P[i].y!, m) : Math.min(m, h(P[i].x, P[i].z) - 0.3); }
  for (let i = f - 1; i >= 0; i--) { const l = d(i, i + 1), y = P[i + 1].y!; P[i].y = clamp(h(P[i].x, P[i].z) - 0.3, y + 0.05 * l, y + 2.4 * l); }
  return { speed, pts: P.map(q => [q.x, q.z, q.y!, q.w]) };
}
/** punto del camino a la altura de cierto z */
const en = (R: Route, z: number, dx = 0): [number, number] => { let b = R.p[0]; for (const q of R.p) if (Math.abs(q[1] - z) < Math.abs(b[1] - z)) b = q; return [b[0] + dx, b[1]]; };
/** la altura más baja debajo de una piedra: ninguna flota en una ladera */
const asiento = (b: Builder, x: number, z: number, r: number) => { let y = b.lv.ground(x, z); for (let i = 0; i < 8; i++) y = Math.min(y, b.lv.ground(x + Math.cos(i * 0.785) * r * 0.85, z + Math.sin(i * 0.785) * r * 0.85)); return y; };
/** Torres, lajas y agujas a los costados, según lo que haya de cada lado; escalones donde sube; mojones para no perderse. */
function formar(b: Builder, R: Route, L: (z: number, s: number) => number, z0: number, z1: number, o: { dens?: number; alto?: number; no?: (x: number, z: number, r: number) => boolean; pasos?: boolean } = {}) {
  const r = b.r, D = o.dens ?? 1, A = o.alto ?? 1, otros = b.lv.def.routes;
  const libre = (x: number, z: number, rad: number, mar: number) => !otros.some(q => { const n = q.near(x, z); return n.d - n.w < rad * 0.92 + mar; }) && !o.no?.(x, z, rad) && !(b.lv.waterAt(x, z) !== null);
  for (let s = 1; s < R.len; s += 2.1 + r() * 1.9) {
    const q = R.at(s); if (q.z > z0 || q.z < z1) continue;
    for (const sd of [-1, 1]) {
      const k = L(q.z, sd), cx = Math.cos(q.yaw) * sd, cz = -Math.sin(q.yaw) * sd;
      const put = (kind: string, h: number, base: number, off: number, hundir: number, solido = 0.86) => { const rad = base * h, d = q.w + off + rad, x = q.x + cx * d, z = q.z + cz * d; if (!libre(x, z, rad, Math.min(0.3, off * 0.5))) return; b.add(kind, x, z, { s: h, r: r() * 6.28, v: Math.floor(r() * 1000), y: asiento(b, x, z, rad) - h * hundir }); if (solido) b.solid(x, z, rad * solido); };
      if (k > 0.35) {
        if (r() < 0.62 * D) put('torre', lerp(3.2, 7.6, r() ** 1.4) * A, 0.3, 0.35 + r() * 0.9, 0.12);
        if (r() < 0.42 * D) put('lajas', lerp(1.1, 2.6, r()), 0.75, 0.3 + r() * 0.4, 0.2);
        if (r() < 0.34 * D) put('torre', lerp(8, 15, r()) * A, 0.3, 3.2 + r() * 4, 0.2);
      } else if (k < -0.35) {
        if (r() < 0.26 * D) put('lajas', lerp(0.7, 1.5, r()), 0.75, 0.25, 0.25);
        if (r() < 0.10 * D) put('hongoPiedra', lerp(2.4, 4.2, r()), 0.26, 0.5, 0.1);
        if (r() < 0.20 * D) put('aguja', lerp(16, 34, r()), 0.13, 4 + r() * 13, 0.05, 0);
      } else if (r() < 0.36 * D) r() < 0.5 ? put('lajas', lerp(0.8, 2.6, r()), 0.75, 0.5 + r() * 3, 0.2) : put('torre', lerp(2.4, 6.5, r()) * A, 0.3, 0.8 + r() * 5, 0.12);
    }
  }
  if (o.pasos !== false) for (let s = 1; s < R.len - 1; s += 0.66) { const a = R.at(s - 0.6), c = R.at(s + 0.6), q = R.at(s); if (q.z > z0 || q.z < z1) continue; if ((c.y - a.y) / 1.2 < 0.2 && (c.y - a.y) / 1.2 > -0.2) continue; const j = (r() - 0.5) * 0.3; b.add('peldano', q.x + Math.cos(q.yaw) * j, q.z - Math.sin(q.yaw) * j, { r: q.yaw + (r() - 0.5) * 0.2, s: Math.min(1.15, q.w * 0.62) * (0.85 + r() * 0.3), v: Math.floor(r() * 1000) }); }
  for (let s = 9, i = 0; s < R.len; s += 21 + r() * 9, i++) { const q = R.at(s), sd = i % 2 ? 1 : -1, d = q.w * 0.92, x = q.x + Math.cos(q.yaw) * d * sd, z = q.z - Math.sin(q.yaw) * d * sd; if (q.z > z0 || q.z < z1 || q.w > 5 || o.no?.(x, z, 0.3) || b.lv.waterAt(x, z) !== null) continue; b.add('mojon', x, z, { s: 0.8 + r() * 0.5, r: r() * 6, v: i }); }
}
/** el suelo de un charco: chato, apenas bajo el agua, hasta pasar la orilla; así ninguna loma le corta el borde */
const charcal = (y: number, x: number, z: number, P: { x: number; z: number; r: number; y: number }) => lerp(y, P.y - 0.07, smooth(P.r * 1.2 + 2.6, P.r * 1.2 + 1, Math.hypot(x - P.x, z - P.z)));
const dist = (g: Game, x: number, z: number) => Math.hypot(g.p.x - x, g.p.z - z);
const flowers = (g: Game, k = 'flor') => { let i = 0; for (const p of g.level.props) if (p.k === k) g.thing('flor' + i, p.x, p.z, { again: true, y: p.y + 0.5, r: 1.7 }), p.id = 'flor' + i++; };

// ───────── 0 y 9 · el claro ─────────
const claroRoute = () => new Route([[1, 78, 15, 2.2], [6, 64, 11.6, 1.8], [-4, 50, 7.8, 1.7], [3, 36, 4.4, 1.8], [-1, 22, 1.3, 3], [0, 8, 0, 9.5], [0, -4, 0, 9.5], [2, -17, 0.7, 3], [7, -28, 3, 1.7], [-1, -40, 6, 1.7], [-9, -54, 9.6, 1.9], [-3, -70, 13.4, 1.7], [6, -84, 17, 1.8], [1, -98, 20, 2.1], [0, -110, 21.5, 2.4]]);
const claroL = lados([[80, 0.9, -0.8], [60, 0.9, -0.8], [48, -0.8, 0.9], [34, 0.8, 0.8], [20, 0.25, 0.3], [-9, 0.22, 0.3], [-19, 0.95, 0.95], [-29, 0.95, -0.9], [-46, 0.9, -0.95], [-60, -0.9, 0.9], [-78, 0.9, -0.7], [-94, 1, 0.8], [-114, 1, 1]]);
export const PIT = { x: 0, z: 0 }, POOL0 = { x: 3.7, z: -3.4, r: 1.9 }, TRONCO = { x: -3.1, z: 0.2, r: -0.42 };
function claro(final: boolean): LevelDef {
  const R = claroRoute();
  return {
    id: final ? 'claro2' : 'claro', box: [-58, -114, 58, 82], routes: [R], far: 1, ...(final && { alba: 13 }), drop: 6, piedra: mix(C.roca, C.seco, 0.18),
    height(x, z) {
      const n = R.near(x, z), g = sierra(n, x, z, claroL(z, n.side), 11, 24) + fbm(x * 0.12, z * 0.12, 3) * 0.6 * smooth(1, 8, n.d) * smooth(1, 6, Math.hypot(x, z));
      return g - 0.34 * smooth(POOL0.r + 0.9, POOL0.r - 0.7, Math.hypot(x - POOL0.x, z - POOL0.z));
    },
    grass: (x, z) => { const n = R.near(x, z); return smooth(1.6, 3.6, Math.hypot(x, z)) * smooth(1.35, 2.3, Math.hypot(x - TRONCO.x, z - TRONCO.z)) * smooth(POOL0.r, POOL0.r + 0.8, Math.hypot(x - POOL0.x, z - POOL0.z)) * (0.06 + 0.94 * smooth(0.7, 2.3, n.d)) * (1 - smooth(6, 24, n.d - n.w) * 0.6); },
    tint: (x, z, _y, sl, n) => {
      const f = fbm(x * 0.09, z * 0.09, 3);
      let c = mix(C.pasto, C.seco, clamp(0.45 + f)); c = mix(c, C.hoja, smooth(4, 14, n.d - n.w) * 0.7);
      c = mix(c, C.tierra, 0.85 * smooth(1.35, 0.35, n.d + f * 0.7)); c = mix(c, C.tierra, smooth(3, 1.4, Math.hypot(x, z)));
      return mix(c, mix(C.roca, C.seco, 0.25), smooth(0.75, 1.25, sl));
    },
    pools: [{ ...POOL0, y: 0.1, id: 'charco', mirror: final ? 'igual' : 'tormenta' }],
    props(b) {
      b.add('hoguera', 0, 0, { id: 'hoguera' }); b.solid(0, 0, 0.55);
      b.add('botas', 1.75, 0.75, { id: 'botas', r: -0.5 }); b.add('taza', -1.25, 1.2, { id: 'taza' });
      b.add('tronco', TRONCO.x, TRONCO.z, { r: TRONCO.r, s: 1 }); for (const k of [-0.62, 0, 0.62]) b.solid(TRONCO.x + Math.sin(TRONCO.r) * k, TRONCO.z + Math.cos(TRONCO.r) * k, 0.42);
      b.add('tocon', -3.4, -3.8, { id: 'tocon' }); b.solid(-3.4, -3.8, 0.35);
      if (final) { b.add('botitas', 2.5, 0.95, { id: 'botitas', r: -0.3 }); b.add('remendado', -2.6, -0.5, { id: 'remendado' }); }
      const p = R.at(R.near(...en(R, -21.5)).s); b.add('arco', p.x, p.z, { r: p.yaw, s: 1 });
      for (const sd of [-1, 1]) b.solid(p.x + Math.cos(p.yaw) * 3.75 * sd, p.z - Math.sin(p.yaw) * 3.75 * sd, 1.8);
      const lejos = (x: number, z: number) => Math.hypot(x, z) > 11, sin = (x: number, z: number, r = 0) => Math.hypot(x, z) < 11.5 + r || Math.hypot(x - p.x, z - p.z) < 6 + r;
      formar(b, R, claroL, 80, -112, { no: sin });
      // alrededor del claro, un anfiteatro de piedra
      for (let i = 0; i < 15; i++) { const a = 0.55 + i / 15 * 6.283, d = 13.5 + b.r() * 4, x = Math.sin(a) * d, z = 2 + Math.cos(a) * d * 1.1, n = R.near(x, z), h = 2.4 + b.r() * 4.6; if (n.d - n.w < h * 0.3 + 0.6) continue; b.add(i % 3 ? 'torre' : 'lajas', x, z, { s: i % 3 ? h : h * 0.5, r: b.r() * 6, v: i, y: asiento(b, x, z, h * 0.28) - h * 0.05 }); b.solid(x, z, h * 0.27); }
      b.scatter('molle', 80, 1.2, 40, { s: [0.8, 1.7], solid: 0.35, where: (x, z) => Math.hypot(x, z) > 13 });
      b.scatter('tabaquillo', 70, 0.8, 26, { s: [0.8, 1.4], solid: 0.35, where: (x, z) => Math.hypot(x, z) > 12.5 });
      b.scatter('roca', 34, -1, 30, { s: [0.3, 1.2], where: (x, z, n) => lejos(x, z) && n.d > 1.8 });
      b.scatter('flor', final ? 16 : 6, -4, 2, { s: [0.8, 1.2], where: (x, z, n) => Math.hypot(x, z) > 5 && n.d > 1.2 });
    },
  };
}

const s0: SceneDef = {
  id: 'claro', place: 'claro', veil: 'papel', spawn: { x: 0.9, z: 6.4, yaw: 0.02 },
  start: { psy: psy(0.05, 0.02, 0, 0.02), env: env({ hora: 16.6, frente: 0.35, niebla: 0.22, viento: 0.04 }) },
  level: () => claro(false),
  init(g) {
    g.kite.state = 'atado'; Object.assign(g.flags, { kx: -2.3, ky: 3.2, kz: -6.4, ax: -3.4, ay: g.level.ground(-3.4, -3.8) + 0.38, az: -3.8, cometa: 0 });
    g.kite.x = -2.3; g.kite.y = 3.2; g.kite.z = -6.4;
    g.thing('tocon', -3.4, -3.8, { r: 3, y: g.level.ground(-3.4, -3.8) + 0.42, arrima: 0.95 });
    g.thing('botas', 1.75, 0.75, { r: 2, again: true, y: 0.4 }); g.thing('taza', -1.25, 1.2, { r: 1.7, again: true, y: 0.3 });
    g.thing('charco', POOL0.x, POOL0.z, { r: 2.9, again: true, y: 0.1 });
    flowers(g);
  },
  beats: g => { const R = g.level.def.routes[0]; return [
    { id: 'algo-no-encaja', max: 80, want: 'tocon', done: g => g.touched('tocon'), exit(g) { g.auto('tocon'); g.flags.cometa = 1; g.kite.state = 'mano'; g.emit('hilo'); } },
    { id: 'tira', max: 18, goal: en(R, -24), done: g => g.p.z < -20, psy: psy(0.07, 0.04, 0, 0.03) },
    { id: 'salir-del-bosque', max: 95, goal: en(R, -108), done: g => g.p.z < -95, env: { frente: 0.6, viento: 0.2 }, psy: psy(0.1, 0.06, 0, 0.04) },
  ]; },
};

// ───────── 1 · la sierra ─────────
const sierraR = () => new Route([[0, 12, 0, 2.2], [1, -2, 0.6, 1.9], [7, -16, 3, 1.7], [3, -30, 6.4, 1.8], [-3, -43, 9, 3.2], [-9, -57, 10.4, 1.8], [-5, -72, 8.6, 1.7], [3, -84, 5.6, 1.9], [0, -98, 3.4, 2.4], [2, -110, 5.4, 2], [11, -121, 9.4, 1.7], [9, -134, 13.2, 1.7], [-4, -142, 16.6, 1.7], [-10, -154, 20.4, 1.8], [-3, -167, 24, 1.8], [6, -178, 26.6, 1.9], [2, -190, 28.6, 2], [-5, -203, 31.6, 1.7], [0, -217, 34.4, 1.8], [3, -230, 36, 2.2], [0, -245, 36.4, 2.3], [0, -270, 36, 2.4]]);
const sierraL = lados([[18, 1, 1], [-5, 1, 0.8], [-15, 1, -0.95], [-36, 0.9, -1], [-46, 0.4, -1], [-56, -0.95, 0.9], [-74, -0.9, 0.95], [-84, 0.9, 0.95], [-108, 0.95, 0.7], [-116, 0.9, -0.95], [-129, 0.9, -0.9], [-138, -0.95, 0.9], [-157, -0.95, 0.9], [-167, 0.85, -0.6], [-181, 0.95, -0.95], [-197, 0.9, -0.95], [-207, -0.85, -0.95], [-224, -0.7, -0.9], [-236, 0.95, 0.95], [-276, 1, 1]]);
const s1: SceneDef = {
  id: 'sierra', place: 'sierra', veil: 'papel', spawn: { x: 0.4, z: 4, yaw: 0 },
  start: { psy: psy(0.1, 0.08, 0, 0.05), env: env({ hora: 17.2, frente: 0.85, niebla: 0.2, viento: 0.3 }) },
  level() {
    const R = sierraR(), base = (x: number, z: number) => { const n = R.near(x, z), e = Math.max(0, n.d - n.w); return sierra(n, x, z, sierraL(z, n.side), 13, 34) + smooth(-226, -244, z) * smooth(0, 5, e) * smooth(24, 12, e) * 9; };
    const arroyo1 = cauce(base, [[-19, -88, 1.7], [-12, -93, 2], [0, -98, 2.7, 2.7], [13, -103, 2.5], [30, -109, 2.6], [60, -118, 3]], 1.5), arroyo2 = cauce(base, [[-15, -183, 0.9], [-7, -186, 1], [2.6, -187.5, 1.1, 27.7], [9, -188, 1.2], [20, -187, 1.4], [60, -178, 2]], 1.8);
    return {
      id: 'sierra', box: [-60, -274, 60, 18], routes: [R], streams: [arroyo1, arroyo2], far: 1, drop: 6, piedra: C.roca,
      height(x, z) {
        return carve(carve(base(x, z), arroyo1, x, z, 1.5), arroyo2, x, z, 1.7);
      },
      roof: vault(R, -243, -274, 3.2),
      grass: (x, z) => { const q = Math.min(streamDist(arroyo1, x, z).d - 3.2, streamDist(arroyo2, x, z).d - 1.6), n = R.near(x, z); return smooth(0, 1.5, q) * smooth(-240, -226, z) * (0.06 + 0.94 * smooth(0.6, 2.2, n.d)) * (1 - smooth(10, 30, n.d - n.w)); },
      tint: (x, z, _y, sl, n) => {
        const f = fbm(x * 0.05, z * 0.05, 3);
        let c = mix(C.seco, C.pasto, clamp(0.5 + f * 1.4)); c = mix(c, C.tierra, 0.85 * smooth(1.25, 0.3, n.d + f * 0.7));
        c = mix(c, C.roca, smooth(0.7, 1.15, sl)); return mix(c, C.roca2, smooth(-218, -240, z) * 0.7);
      },
      props(b) {
        for (const [x, z] of [[0.7, -95.4], [-0.3, -97.1], [0.6, -98.8], [-0.1, -100.5]]) b.pad(x, z, 0.72, 3.02, 'piedra');
        salto(b, arroyo1); salto(b, arroyo2);
        formar(b, R, sierraL, 14, -240, { no: (x, z, r) => Math.min(streamDist(arroyo1, x, z).d - 3.4, streamDist(arroyo2, x, z).d - 1.8) < r });
        b.scatter('roca', 60, 0, 30, { s: [0.4, 2], maxSlope: 2 }); b.scatter('pampa', 110, -1, 14, { s: [0.8, 1.5], where: (x, z, n) => n.d > 1.5 });
        b.scatter('tabaquillo', 46, 0.2, 24, { s: [0.7, 1.3], solid: 0.3, maxSlope: 1.4 });
        b.scatter('flor', 18, -1.2, 1.4, { where: (_x, _z, n) => n.d > 1 });
      },
    };
  },
  init(g) { flowers(g); const q = en(g.level.def.routes[0], -90); g.foxAt(q[0], q[1]); },
  beats: g => { const R = g.level.def.routes[0], ad = (q: Game, m: number) => R.at(R.near(q.p.x, q.p.z).s + m); return [
    { id: 'abrirse', max: 70, goal: en(R, -45), done: g => g.p.z < -37 },
    { id: 'huyen', max: 14, goal: en(R, -58), enter(g) { g.emit('bandada'); const a = ad(g, 32), c = ad(g, 7.5); g.foxAt(a.x, a.z); g.foxTo(c.x + 0.8, c.z, 1); }, env: { frente: 1, viento: 0.45 }, psy: psy(0.13, 0.12, 0, 0.07) },
    { id: 'duda', max: 12, pull: false, tick(g) { if (g.bt > 1 && dist(g, g.fox.x, g.fox.z) < 4) g.fox.pose = 'pie'; }, exit(g) { const q = en(R, -88); g.foxTo(q[0], q[1], 0); } },
    { id: 'arroyo', max: 75, goal: en(R, -112), done: g => g.p.z < -106, tick(g) { if (g.p.z < -76 && g.fox.tz > -100) { const q = en(R, -111); g.foxTo(q[0], q[1], 1); } } },
    { id: 'primeras-gotas', max: 90, goal: en(R, -200), done: g => g.p.z < -182, env: { tormenta: 0.22, gota: 0.25, viento: 0.6, hora: 18.1, mojado: 0.25, rayos: 0.35 }, psy: psy(0.16, 0.18, 0.05, 0.1),
      tick(g) { if (g.fox.z > g.p.z - 5) { const q = ad(g, 12); g.foxTo(q.x, q.z); } } },
    { id: 'boca', max: 75, goal: [0, -266], done: g => g.p.z < -254, enter(g) { const q = en(R, -240); g.foxTo(q[0], q[1], 1); }, env: { tormenta: 0.34, gota: 0.42, viento: 0.75, mojado: 0.5 }, tick(g) { if (g.p.z < -230) g.foxTo(0, -266, 1); } },
  ]; },
};

// ───────── 2 · la cueva de las manos ─────────
const manosR = () => new Route([[0, 10, 0, 2.3], [0, -2, -0.2, 1.9], [1, -14, -0.8, 1.6], [6, -30, -1.6, 5.6], [4, -44, -2, 1.7], [1, -54, -2.3, 1.6], [-8, -70, -2.8, 6.6], [-5, -86, -2.5, 1.7], [-1, -98, -2.1, 1.6], [4, -115, -1.2, 6.2], [2, -130, -0.2, 1.7], [0, -140, 0.5, 1.7], [0, -152, 1, 2], [0, -172, 1.6, 2.4]]);
export const PANELS = [{ x: 11.6, z: -31, r: -Math.PI / 2 }, { x: -14.4, z: -71, r: Math.PI / 2 }, { x: 10, z: -116, r: -Math.PI / 2 }];
const s2: SceneDef = {
  id: 'manos', place: 'cueva', veil: 'negro', spawn: { x: 0, z: 4, yaw: 0 },
  start: { psy: psy(0.16, 0.14, 0.05, 0.1), env: env({ hora: 18.4, tormenta: 0.4, gota: 0.45, frente: 1, niebla: 0.3, viento: 0.2, mojado: 0.35, rayos: 0.1 }) },
  level() {
    const R = manosR(), v = vault(R, 20, -158, 2.6, 12);
    return {
      id: 'manos', kind: 'cueva', box: [-34, -180, 34, 18], routes: [R], far: 1, piedra: mix(C.cueva, C.cueva2, 0.35),
      height(x, z) { const n = R.near(x, z), e = Math.max(0, n.d - n.w), an = smooth(4.2, 1.7, n.w); return n.y + fbm(x * 0.3, z * 0.3, 3) * 0.3 * smooth(0.5, 3, n.d) + smooth(0, lerp(6.5, 3.6, an), e) * 11 + smooth(4, 12, z) * 9 + ridge(x * 0.2, z * 0.2) * 1.2 * smooth(0, 2, e) - 0.35 * smooth(2.6, 1.2, Math.hypot(x + 5, z + 74)); },
      roof: v,
      grass: (_x, z) => smooth(-160, -166, z) * 0.6,
      tint: (x, z, y, _s, n) => mix(mix(C.cueva, C.cueva2, clamp(0.5 + fbm(x * 0.12, z * 0.12 + y * 0.3, 3))), C.tierra, smooth(1.4, 0.4, n.d) * 0.6),
      pools: [{ x: -5, z: -74, r: 1.9, y: -2.86, id: 'ojo', mirror: 'niño' }],
      props(b) {
        PANELS.forEach((p, i) => b.add('panel', p.x, p.z, { r: p.r, v: i, id: 'panel' + i }));
        const lejos = (x: number, z: number) => PANELS.every(p => Math.hypot(x - p.x, z - p.z) > 4.5) && Math.hypot(x + 5, z + 74) > 3;
        // columnas de lajas que llegan hasta el techo, y lajas bajas
        for (let i = 0, t = 0; i < 26 && t < 400; t++) { const q = R.at(b.r() * R.len), sd = b.r() < 0.5 ? -1 : 1, h = 1.2 + b.r() * 3.6, rad = h * 0.3, d = q.w + 0.1 + b.r() * 0.7, x = q.x + Math.cos(q.yaw) * d * sd, z = q.z - Math.sin(q.yaw) * d * sd, n = R.near(x, z); if (q.w < 3 && n.d < rad + 1.35 || q.z < -156 || !lejos(x, z)) continue; b.add(i % 3 ? 'torre' : 'lajas', x, z, { s: i % 3 ? h : h * 0.45, r: b.r() * 6, v: i, y: asiento(b, x, z, h * 0.28) - h * 0.06 }); b.solid(x, z, rad * 0.8); i++; }
        b.scatter('hongo', 60, -1.2, 0.3, { s: [0.5, 1.4], where: (x, z) => z > -150 && lejos(x, z) });
        b.scatter('hongoAlto', 26, -0.9, 0.2, { s: [0.7, 1.6], where: (x, z) => z > -150 && lejos(x, z) });
        b.scatter('roca', 34, -0.6, 0.6, { s: [0.3, 0.8], where: lejos });
        formar(b, R, lados([[20, 1, 1], [-180, 1, 1]]), -150, -180, { no: (_x, z) => z > -156 });
      },
    };
  },
  init(g) {
    PANELS.forEach((p, i) => g.thing('panel' + i, p.x + (p.r < 0 ? -0.5 : 0.5), p.z + (i === 2 ? 0.25 : 0), { r: 3.6, y: g.level.ground(p.x, p.z) + [0.72, 1.0, 1.0][i], arrima: 1.25 }));
    g.foxAt(1, -16); g.foxTo(3, -36);
  },
  beats: () => [
    { id: 'silencio', max: 45, goal: [9.4, -30.5], done: g => dist(g, 10.5, -31) < 4.2 || g.p.z < -36 },
    { id: 'la-mano', max: 32, want: 'panel', done: g => g.touched('panel0') || g.p.z < -44, exit(g) { g.auto('panel0'); g.foxTo(-8, -66, 1); }, pull: false },
    { id: 'se-mueven', max: 9, pull: false, psy: psy(0.24, 0.24, 0.08, 0.16) },
    { id: 'segunda', max: 55, goal: [-12, -71], done: g => dist(g, -13, -71) < 4.4 || g.p.z < -84 },
    { id: 'segunda-mira', max: 20, want: 'panel', pull: false, done: g => g.touched('panel1') && g.bt > 7 || g.p.z < -84, tick(g) { if (g.bt > 11) g.auto('panel1'); }, exit(g) { g.auto('panel1'); g.foxTo(2, -112, 1); } },
    { id: 'tercera', max: 50, goal: [8.4, -116], done: g => dist(g, 9, -116) < 4.4 || g.p.z < -128, psy: psy(0.28, 0.3, 0.1, 0.2) },
    { id: 'tercera-mira', max: 20, want: 'panel', pull: false, done: g => g.touched('panel2') && g.bt > 8 || g.p.z < -128, tick(g) { if (g.bt > 10) g.auto('panel2'); }, exit(g) { g.auto('panel2'); g.foxTo(0, -160, 1); } },
    { id: 'salida', max: 55, goal: [0, -172], done: g => g.p.z < -164, env: { tormenta: 0.5, gota: 0.6, viento: 0.6 } },
  ],
};

// ───────── 3 · la cornisa y el túnel ─────────
const filoR = () => new Route([[0, 12, 0, 2.2], [1, -6, 1.4, 1.9], [6, -22, 4.4, 1.7], [3, -38, 7.4, 1.8], [-3, -54, 10.4, 1.7], [-2, -70, 13, 1.8], [2, -84, 15, 2.8], [4, -95, 16.2, 3], [10, -112, 18.6, 1.8], [13, -130, 21.6, 1.8], [14, -147, 24.4, 1.8], [11, -166, 27.6, 1.8], [8, -182, 30.4, 1.7], [1, -204, 33.6, 2.6], [-4, -222, 36, 1.8], [-2, -240, 38.2, 1.8], [0, -258, 39.5, 2.2], [0, -292, 39.5, 2.3]]);
const tunelR = () => new Route([[2, -92, 15.9, 2.4], [-8, -104, 17, 1.8], [-14, -121, 19.4, 1.7], [-16, -140, 23, 2.8], [-14, -160, 27, 1.8], [-10, -184, 31, 1.8], [-1, -203, 33.4, 2.4]]);
const filoL = lados([[18, 1, 1], [-4, 1, -0.5], [-13, 1, -1], [-48, 1, -1], [-88, 0.9, -1], [-196, 1, -1], [-205, 0.7, -1], [-214, -0.9, -1], [-240, -0.9, -1], [-249, 0.95, 0.95], [-300, 1, 1]]);
/** cortes del filo: de borde a borde, un salto caminando alcanza justo (y si no, se agarra) */
const GAPS = [[-117, -121], [-137, -141], [-161, -165]];
const s3: SceneDef = {
  id: 'cornisa', place: 'sierra', veil: 'blanco', spawn: { x: 0, z: 4, yaw: 0 },
  start: { psy: psy(0.26, 0.26, 0.08, 0.18), env: env({ hora: 18.8, tormenta: 0.55, gota: 0.6, frente: 1, niebla: 0.4, viento: 0.7, mojado: 0.7, rayos: 0.8 }) },
  level() {
    const A = filoR(), B = tunelR(), va = vault(A, -254, -300, 3.2), vb = vault(B, -106, -182, 2.4, 11);
    return {
      id: 'cornisa', box: [-52, -298, 56, 18], routes: [A, B], drop: 6, far: 1, piedra: mix(C.pizarra, C.roca2, 0.45),
      height(x, z) {
        const n = nearAll([A, B], x, z); let g = sierra(n, x, z, n.route ? 1 : filoL(z, n.side), 16, 36);
        if (n.route === 0) for (const [a, b] of GAPS) if (z < a - 0.01 && z > b + 0.01 && x > 3) g = Math.min(g, n.y - 15);
        return g;
      },
      roof: (x, z) => va(x, z) ?? (x < 1 && nearAll([A, B], x, z).route === 1 ? vb(x, z) : null),
      grass: (x, z) => { const n = nearAll([A, B], x, z); return n.route === 1 && z < -104 && z > -186 ? 0 : 0.6 * smooth(0.6, 1.4, n.d) * smooth(12, 2, n.d - n.w) * smooth(-250, -238, z); },
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.07, z * 0.07, 3); let c = mix(C.pasto2, C.pizarra, clamp(0.45 + f)); c = mix(c, C.piedraMojada, 0.8 * smooth(1.3, 0.4, n.d)); return mix(c, mix(C.pizarra, C.pizarra2, clamp(0.5 + f)), smooth(0.6, 1.1, sl)); },
      props(b) {
        const hueco = (z: number) => GAPS.some(([p, q]) => z < p + 1.4 && z > q - 1.4);
        formar(b, A, filoL, 14, -250, { dens: 1.1, no: (x, z, r) => hueco(z) && x > 6 || nearAll([A, B], x, z).route === 1 && B.near(x, z).d < 5 + r });
        b.scatter('roca', 60, 0, 26, { s: [0.5, 2], maxSlope: 3 }); b.scatter('tabaquillo', 34, 0, 9, { s: [0.55, 1], solid: 0.25, maxSlope: 2.2, where: (x, _z, n) => x < n.x });
        b.scatter('pampa', 40, -0.4, 5, { s: [0.6, 1.1], where: (_x, _z, n) => n.d > 1.4 }); b.scatter('flor', 14, -0.9, 0.8, { where: (_x, _z, n) => n.d > 1 });
        for (let i = 0; i < 26; i++) { const q = B.at(18 + i * 3), sd = i % 2 ? 1 : -1; b.add(i % 3 ? 'hongo' : 'hongoAlto', q.x + Math.cos(q.yaw) * sd * (q.w - 0.35), q.z - Math.sin(q.yaw) * sd * (q.w - 0.35), { s: 0.7 + b.r() * 0.8, v: i, r: i }); }
      },
    };
  },
  init(g) { flowers(g); g.foxAt(1.5, -16); g.foxTo(...en(g.level.def.routes[0], -40)); },
  beats: g => { const R = g.level.def.routes[0], ad = (q: Game, m: number) => R.at(R.near(q.p.x, q.p.z).s + m); return [
    { id: 'llueve', max: 80, goal: en(R, -92), done: g => g.p.z < -84, tick(g) { if (g.fox.z > g.p.z - 7) { const q = ad(g, 13); if (q.z > -91) g.foxTo(q.x, q.z); } } },
    { id: 'filo-o-tunel', max: 95, goal: en(R, -210), done: g => g.p.z < -203, env: { tormenta: 0.72, gota: 0.85, viento: 0.9, rayos: 1.2, hora: 19.2 }, psy: psy(0.34, 0.36, 0.14, 0.26),
      enter(g) { g.foxTo(...en(R, -114)); },
      tick(g) { const n = g.level.near(g.p.x, g.p.z); if (g.p.z < -108) g.flags[n.route ? 'tunel' : 'filo'] = 1; if (g.p.z < -111 && g.fox.z > g.p.z - 5) { const q = ad(g, 12); g.foxTo(q.x, q.z, 1); } } },
    { id: 'arriba', max: 65, goal: [0, -286], done: g => g.p.z < -266, env: { tormenta: 0.85, gota: 1, rayos: 1.5, hora: 19.8 }, enter(g) { const q = ad(g, 9); g.foxAt(q.x, q.z); g.foxTo(0, -282, 1); } },
  ]; },
};

// ───────── 4 · el refugio y el fuego ─────────
const refR = () => new Route([[0, 12, 0, 2.3], [2, -6, -0.4, 1.8], [7, -20, -1.4, 1.7], [-1, -34, -2, 1.7], [-7, -48, -2.2, 1.9], [-2, -62, -1.8, 2.6], [0, -76, -1.2, 8], [0, -86, -1, 10.5], [4, -108, -1, 5]]);
const refL = lados([[18, 1, 1], [-8, 0.8, 0.9], [-26, 0.9, 0.5], [-40, 0.5, 0.9], [-58, 0.6, 0.6], [-70, 0.3, 0.3], [-124, 0.3, 0.3]]);
export const TREE = { x: 0, z: -90.5 }, PIT2 = { x: 0, z: -83 }, ANCLA = { x: -1.6, z: -83.95 }; // la piedra donde descansa la cometa mientras me caliento
const RAMAS: [number, number][] = [[4.6, -79.4], [-5.2, -85.6], [5.8, -87.6]];
const s4: SceneDef = {
  id: 'refugio', place: 'bosque', veil: 'negro', spawn: { x: 0, z: 5, yaw: 0 },
  start: { psy: psy(0.36, 0.34, 0.12, 0.26), env: env({ hora: 20.4, tormenta: 0.95, gota: 1, frente: 1, niebla: 0.5, viento: 0.8, mojado: 1, rayos: 1.3 }) },
  level() {
    const R = refR();
    return {
      id: 'refugio', box: [-46, -124, 46, 18], routes: [R], far: 1, piedra: C.roca2,
      height(x, z) { const n = R.near(x, z), rt = Math.hypot(x - TREE.x, z - TREE.z); return sierra(n, x, z, refL(z, n.side), 9, 20) + fbm(x * 0.13, z * 0.13, 3) * 0.5 * smooth(0.6, 4, n.d) * smooth(4, 9, Math.hypot(x - PIT2.x, z - PIT2.z)) + 0.9 * smooth(6, 3, rt) * (0.6 + 0.4 * Math.sin(Math.atan2(x - TREE.x, z - TREE.z) * 7)); },
      rainAt: (x, z) => smooth(10.5, 15, Math.hypot(x - TREE.x, z - TREE.z - 2)),
      grass: (x, z) => { const n = R.near(x, z); return 0.55 * smooth(0.6, 1.5, n.d) * smooth(8, 13, Math.hypot(x - TREE.x, z - TREE.z)) * smooth(14, 2, n.d - n.w) * RAMAS.reduce((v, [a, b]) => Math.min(v, smooth(0.9, 1.9, Math.hypot(x - a, z - b))), 1); },
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.1, z * 0.1, 3); let c = mix(C.musgo, C.hoja, clamp(0.5 + f)); c = mix(c, C.tierra, 0.7 * smooth(1.3, 0.35, n.d)); c = mix(c, C.tierra, 0.7 * smooth(6, 2, Math.hypot(x - PIT2.x, z - PIT2.z))); return mix(c, C.roca2, smooth(0.75, 1.3, sl)); },
      props(b) {
        b.add('arbolazo', TREE.x, TREE.z, { id: 'arbolazo', y: b.lv.ground(TREE.x, TREE.z) - 1.2 }); b.solid(TREE.x, TREE.z, 3.1);
        b.add('hoguera', PIT2.x, PIT2.z, { id: 'hoguera' }); b.solid(PIT2.x, PIT2.z, 0.55);
        b.add('roca', ANCLA.x, ANCLA.z, { s: 0.3, r: 1.1 }); b.solid(ANCLA.x, ANCLA.z, 0.25);
        RAMAS.forEach(([x, z], i) => b.add('rama', x, z, { id: 'rama' + i, r: i * 2 }));
        const far = (x: number, z: number) => Math.hypot(x - TREE.x, z - TREE.z) > 13;
        formar(b, R, refL, 14, -122, { dens: 0.8, alto: 0.8, no: (x, z, r) => Math.hypot(x - TREE.x, z - TREE.z) < 13.5 + r });
        b.scatter('molle', 70, 0.8, 30, { s: [1, 2], solid: 0.4, where: far }); b.scatter('tabaquillo', 90, 0.4, 22, { s: [1, 1.8], solid: 0.4, where: far });
        b.scatter('roca', 30, -0.8, 20, { s: [0.3, 1.2], where: (x, z, n) => far(x, z) && n.d > 1.8 }); b.scatter('hongo', 30, -1, 4, { s: [0.4, 0.9], where: (_x, _z, n) => n.d > 1.4 });
      },
    };
  },
  init(g) { RAMAS.forEach(([x, z], i) => g.thing('rama' + i, x, z, { r: 2.3, y: g.level.ground(x, z) + 0.12, arrima: 0.85 })); g.thing('hoguera', PIT2.x, PIT2.z, { on: false, r: 2.8, y: g.level.ground(PIT2.x, PIT2.z) + 0.25, arrima: 1.25 }); g.thing('zorro', 0, 0, { on: false, r: 2.4, again: true }); g.flags.fuego = 0; g.flags.baja = 0; g.flags.atando = 0; g.kite.lit = 0; },
  beats: () => [
    { id: 'correr', max: 75, goal: [1.5, -78], done: g => g.p.z < -74.5 },
    { id: 'ramas', max: 55, want: 'rama', pull: false, done: g => RAMAS.every((_, i) => g.touched('rama' + i)), env: { rayos: 0.7 }, psy: psy(0.42, 0.4, 0.14, 0.3),
      tick(g) { RAMAS.forEach(([x, z], i) => { if (dist(g, x, z) < 1 || g.bt > 32 + i * 7) g.auto('rama' + i); }); }, exit(g) { RAMAS.forEach((_, i) => g.auto('rama' + i)); } },
    { id: 'baja-el-rayo', max: 9, pull: false, enter(g) { const k = g.kite, dx = k.x - g.p.x, dz = k.z - g.p.z, d = Math.hypot(dx, dz) || 1; g.bolt(k.x + dx / d * 17, g.p.y + 40, k.z + dz / d * 17, 1, [k.x, k.y + 0.6, k.z]); g.emit('electrizar'); }, tick(g, dt) { g.kite.lit = ease(g.kite.lit, g.bt > 1.6 ? 1 : 0, 0.8, dt); } },
    { id: 'prender', max: 26, want: 'hoguera', goal: [0.6, -80.8], enter(g) { g.inter.find(i => i.id === 'hoguera')!.on = true; }, done: g => g.touched('hoguera'), exit(g) { g.auto('hoguera'); g.emit('fuego', { x: PIT2.x, y: g.level.ground(PIT2.x, PIT2.z) + 0.4, z: PIT2.z }); } },
    { id: 'abrigo', max: 34, pull: false, env: { tormenta: 0.7, viento: 0.4, rayos: 0.35 }, psy: psy(0.24, 0.24, 0.06, 0.16),
      enter(g) { g.fox.wet = 1; g.foxAt(9, -72); g.foxTo(1.75, -83.45, 0, null, 1.85); Object.assign(g.flags, { baja: 1, bx: PIT2.x + 0.1, bz: PIT2.z }); },
      // dejo la leña, la cometa baja, y la luz que juntó pasa a la madera. Después descansa ella también: queda atada a una piedra
      tick(g, dt) { g.flags.baja = g.bt < 3.4 ? 1 : 0; const k = g.kite, an = g.level.ground(ANCLA.x, ANCLA.z); if (g.bt > 4.4 && !g.flags.atando) { g.flags.atando = 1; g.emit('atar', { x: ANCLA.x, y: an + 0.2, z: ANCLA.z }); } if (g.bt > 5.2 && k.state === 'mano') { k.state = 'atado'; Object.assign(g.flags, { kx: -2.7, ky: g.level.ground(-2.7, -85) + 2.25, kz: -85, ax: ANCLA.x, ay: an + 0.2, az: ANCLA.z }); } if (g.bt > 1.9) g.flags.fuego = ease(g.flags.fuego, 1, 0.6, dt); if (g.bt > 2.6) g.kite.lit = ease(g.kite.lit, 0.25, 0.5, dt); const a = g.inter.find(i => i.id === 'zorro')!; a.x = g.fox.x; a.z = g.fox.z; a.on = g.bt > 9;
        if (g.bt > 8 && g.bt < 11) { if (g.fox.pose !== 'sacude') g.emit('sacude', { x: g.fox.x, y: g.fox.y, z: g.fox.z }); g.fox.pose = 'sacude'; g.fox.wet = 1 - (g.bt - 8) / 3; } else if (g.bt >= 11) g.fox.pose = 'echado'; } },
    { id: 'pesan-los-ojos', max: 34, want: 'ojos', pull: false, psy: psy(0.5, 0.5, 0.2, 0.3), done: g => g.eyesTime > 2.5, tick(g) { if (g.bt > 26) g.forceEyes = 1; }, exit(g) { g.forceEyes = 1; } },
    { id: 'adentro', max: 4, pull: false },
  ],
};

// ───────── 5 · adentro ─────────
/** de lejos es enorme; a medida que me acerco se va haciendo de un tamaño que puedo tocar */
export const tamaño = (d: number) => lerp(2.3, 7, smooth(2.6, 18, d));
export const GRANDE = { x: 0, z: -116 }, BOTAS = [[-15, -72], [15, -76]];
const s5: SceneDef = {
  id: 'adentro', place: 'adentro', veil: 'negro', spawn: { x: 0, z: 6, yaw: 0 },
  start: { psy: psy(0.5, 0.6, 0.2, 0.3), env: env({ hora: 0, tormenta: 0.1, niebla: 0.5, viento: 0.05, frente: 0 }) },
  level() {
    const R = new Route([[0, 14, 0, 12], [0, -60, 0, 12], [0, -76, 0, 6.5], [0, -96, 0, 12], [0, -140, 0, 16]]);
    return {
      id: 'adentro', kind: 'adentro', box: [-70, -170, 70, 26], routes: [R], floorOnly: true,
      height: () => -0.05, tint: () => C.negro, grass: () => 0,
      pools: [{ x: 0, z: -70, r: 200, y: 0, id: 'agua', mirror: 'niño' }],
      props(b) { BOTAS.forEach(([x, z], i) => { b.add('botaza', x, z, { s: 1, v: i, r: i ? -0.12 : 0.1, id: 'botaza' + i }); b.solid(x, z + 2, 9.5); b.solid(x, z - 5, 8); }); b.solid(GRANDE.x, GRANDE.z, 1); },
    };
  },
  init(g) { g.kite.state = 'ido'; g.thing('grande', GRANDE.x - 0.42, GRANDE.z + 0.8, { r: 2.9, y: 1.02, arrima: 1.15 }); /* la rodilla */ g.flags.levanta = 0; g.flags.nube = 0; g.flags.figura = 0; g.grav = 0.7; g.eyes = 0; },
  beats: () => [
    { id: 'chispas', max: 9, pull: false },
    { id: 'cometa-de-luz', max: 24, goal: [0, -30], enter(g) { g.flags.figura = 1; g.emit('figura', { id: 'cometa' }); }, done: g => g.p.z < -20 && g.bt > 12, psy: psy(0.6, 0.7, 0.3, 0.45) },
    { id: 'niño-que-corre', max: 26, goal: [0, -52], enter(g) { g.flags.figura = 2; g.emit('figura', { id: 'niño' }); }, done: g => g.p.z < -40 && g.bt > 13 },
    { id: 'zorro-de-luz', max: 40, goal: [0, -98], enter(g) { g.flags.figura = 3; g.emit('figura', { id: 'zorro' }); }, done: g => g.p.z < -88 && g.bt > 12 },
    { id: 'alguien', max: 44, goal: [-0.25, -114], want: 'grande', enter(g) { g.flags.figura = 4; g.emit('figura', { id: 'grande' }); }, done: g => g.touched('grande') && g.bt > 6, exit(g) { g.auto('grande'); }, psy: psy(0.45, 0.6, 0.2, 0.3), env: { tormenta: 0.25 } },
    { id: 'levanta-la-cabeza', max: 13, pull: false, tick(g, dt) { g.flags.levanta = ease(g.flags.levanta, 1, 0.35, dt); if (g.idleLook > 0.5) { const p = g.p; p.pitch = ease(p.pitch, 0.42, 0.7, dt); p.yaw += angDiff(p.yaw, Math.atan2(p.x - GRANDE.x, p.z - GRANDE.z)) * (1 - Math.exp(-0.9 * dt)); } } }, // la mirada sube con la cabeza de él
    { id: 'la-nube-se-abre', max: 15, pull: false, enter(g) { g.emit('abrir'); }, tick(g, dt) { g.flags.nube = ease(g.flags.nube, 1, 0.28, dt); if (g.idleLook > 0.5) g.p.pitch = ease(g.p.pitch, 0.5, 0.6, dt); }, env: { tormenta: 1, viento: 1, gota: 0.8 }, psy: psy(0.8, 0.9, 0.5, 0.7, 0.3) },
  ],
};

// ───────── 6 · el corazón de la tormenta ─────────
const cumR = () => new Route([[0, 12, 0, 2.2], [1, -6, 1.2, 1.9], [-6, -20, 4.4, 1.8], [-4, -36, 8.4, 1.8], [4, -50, 12, 1.9], [7, -66, 15.6, 2.6], [9, -82, 19, 2.2], [5, -98, 23, 2.1], [0, -114, 26.6, 2.1], [-5, -130, 31, 2.7], [-3, -148, 36.4, 2.1], [2, -164, 41, 2.1], [6, -178, 45.4, 1.8], [1, -194, 50, 2.2], [0, -208, 54, 4.4], [0, -222, 55, 7], [0, -238, 55.3, 7.5]]);
const cumL = lados([[18, 1, 1], [-4, 0.9, -0.4], [-13, 0.9, -1], [-26, 0.8, -1], [-34, -1, -1], [-250, -1, -1]]);
export const POOL6 = { x: 0, z: -221, r: 2.7, y: 55.05 };
/** el cielo que hay del otro lado del charco: el del amanecer que todavía no llegó */
export const CALMA: Env = env({ hora: 5.42, tormenta: 0, niebla: 0.06, viento: 0.05, gota: 0, mojado: 0 });
const LOSAS = [[-95, -112], [-151, -167]];
const s6: SceneDef = {
  id: 'corazon', place: 'cumbre', veil: 'negro', salida: 'blanco', spawn: { x: 0, z: 5, yaw: 0 },
  start: { psy: psy(0.6, 0.65, 0.3, 0.5, 0.12), env: env({ hora: 22, tormenta: 1, gota: 1, frente: 1, niebla: 0.55, viento: 1, mojado: 1, rayos: 1.8 }) },
  level() {
    const R = cumR(), a = vault(R, -58, -76, 2.8, 9), b = vault(R, -124, -140, 2.8, 9);
    return {
      id: 'corazon', box: [-54, -250, 54, 18], routes: [R], drop: 7, far: 1, piedra: mix(C.pizarra, C.pizarra2, 0.4),
      height(x, z) {
        const n = R.near(x, z), cave = Math.max(smooth(-52, -58, z) * smooth(-82, -76, z), smooth(-118, -124, z) * smooth(-146, -140, z)), e = Math.max(0, n.d - n.w);
        let g = lerp(sierra(n, x, z, cumL(z, n.side), 13, 42), n.y + 10 * smooth(0, 5, e), cave);
        for (const [p, q] of LOSAS) g -= 20 * smooth(p + 0.8, p - 0.8, z) * smooth(q - 0.8, q + 0.8, z) * (1 - cave);
        return charcal(g, x, z, POOL6);
      },
      roof: (x, z) => a(x, z) ?? b(x, z),
      grass: (x, z) => { const n = R.near(x, z); return 0.3 * smooth(0.6, 1.4, n.d) * smooth(6, 1, n.d - n.w) * Math.max(smooth(-90, -50, z), smooth(-198, -206, z) * smooth(3.2, 4.2, Math.hypot(x, z + 221))); },
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.08, z * 0.08, 3); return mix(mix(C.pizarra, C.pizarra2, clamp(0.5 + f)), C.piedraMojada, 0.85 * smooth(1.6, 0.4, n.d) * smooth(1.2, 0.6, sl)); },
      pools: [{ ...POOL6, id: 'cumbre', mirror: 'sol' }],
      props(b) {
        // las del primer cruce casi se tocan; en el segundo hay que saltar de una a otra
        LOSAS.forEach(([p, q], c) => {
          for (const z of [p + 0.5, q - 0.6]) { const m = R.at(R.near(...en(R, z)).s); b.pad(m.x, z, 1.75, R.near(m.x, z).y + 0.05, 'losa', 40 + c); }
          const n = c ? 3 : 6, l = p - q; for (let i = 0; i < n; i++) { const z = c ? p + 0.5 - (l + 1.1) * (i + 1) / (n + 1) : p - 0.4 - (l - 0.6) * (i + 0.72) / (n + 0.44), m = R.at(R.near(...en(R, z)).s), y = R.near(m.x, z).y; b.pad(m.x + (i % 2 ? 0.5 : -0.5), z, c ? 1.55 : 1.45, y + 0.1 + (i % 2) * 0.12, 'losa', i + c * 7); }
        });
        formar(b, R, cumL, 14, -204, { dens: 1.25, no: (_x, z, r) => LOSAS.some(([p, q]) => z < p + 1 + r && z > q - 1 - r) });
        for (let i = 0; i < 13; i++) { const an = 0.5 + i / 13 * 6.283, d = 9.5 + b.r() * 3.5, x = Math.sin(an) * d, z = -222 + Math.cos(an) * d, h = 2 + b.r() * 5.5, n = R.near(x, z); if (n.d - n.w < h * 0.28 || z > -206) continue; b.add(i % 4 ? 'torre' : 'hongoPiedra', x, z, { s: h, r: b.r() * 6, v: i, y: asiento(b, x, z, h * 0.28) - h * 0.06 }); b.solid(x, z, h * 0.25); }
        b.scatter('roca', 60, 0.2, 24, { s: [0.5, 2.2], maxSlope: 4 });
        for (let i = 0; i < 22; i++) { const z = i < 11 ? -60 - i * 1.4 : -126 - (i - 11) * 1.2, n = R.at(R.near(...en(R, z)).s); b.add('hongo', n.x + Math.cos(n.yaw) * (i % 2 ? 1 : -1) * (n.w - 0.3), n.z, { s: 0.6 + b.r() * 0.8, v: i, r: i }); }
      },
    };
  },
  init(g) { g.kite.state = 'mano'; g.kite.lit = 0.6; g.flags.gigante = 0; g.flags.otro = 0; g.flags.iza = 0; g.flags.ku = 0; g.flags.solto = 0; g.thing('hilo', 0, 0, { on: false, r: 4 }); },
  beats: g => { const R = g.level.def.routes[0]; return [
    { id: 'subir', max: 65, goal: en(R, -72), done: g => g.p.z < -58 },
    { id: 'respiro', max: 45, goal: en(R, -96), done: g => g.p.z < -88, enter(g) { g.flags.gigante = 1; g.emit('figura', { id: 'gigante' }); } },
    { id: 'losas', max: 60, goal: en(R, -128), done: g => g.p.z < -124, psy: psy(0.8, 0.8, 0.5, 0.65, 0.25) },
    { id: 'respiro2', max: 45, goal: en(R, -148), done: g => g.p.z < -144 },
    { id: 'losas2', max: 70, goal: en(R, -198), done: g => g.p.z < -192, psy: psy(0.9, 0.95, 0.65, 0.8, 0.38), env: { rayos: 2.4 } },
    { id: 'cumbre', max: 45, goal: [0.4, -216.5], done: g => dist(g, POOL6.x, POOL6.z) < 5.2, env: { viento: 1 }, enter(g) { g.flags.gigante = 2; } },
    { id: 'soltar-o-aferrarse', max: 48, want: 'hilo', pull: false, enter(g) { g.inter.find(i => i.id === 'hilo')!.on = true; },
      tick(g) { const i = g.inter.find(q => q.id === 'hilo')!; i.x = g.p.x - Math.sin(g.p.yaw) * 0.6; i.z = g.p.z - Math.cos(g.p.yaw) * 0.6; i.y = g.p.y + 1; if (dist(g, POOL6.x, POOL6.z) < 1.9) g.touch(i); },
      done: g => g.touched('hilo') || g.p.z < -230.5, exit(g) { g.inter.find(i => i.id === 'hilo')!.on = false; if (g.touched('hilo')) { g.flags.solto = 1; g.kite.state = 'ido'; g.flags.kx = POOL6.x - g.p.x; g.flags.kd = g.p.z - POOL6.z; g.emit('soltar'); } else { g.flags.solto = 0; g.emit('aferrar'); } } },
    // se mira subir la cometa por el haz; después, el agua
    { id: 'hacia-el-charco', max: 24, goal: [POOL6.x, POOL6.z], done: g => !g.flags.solto || (g.bt > 5 && dist(g, POOL6.x, POOL6.z) < 1.7) },
    { id: 'cruce', max: 13, pull: false, enter(g) { if (g.flags.solto) { g.p.vx = (POOL6.x - g.p.x) * 0.6; g.p.vz = (POOL6.z - g.p.z) * 0.6; } },
      tick(g, dt) {
        const p = g.p, f = g.flags; if (!f.solto) { f.iza = 1; g.carry = ease(g.carry, 7, 0.9, dt) || 0.001; p.vx = (POOL6.x - p.x) * 0.5; p.vz = (POOL6.z - p.z) * 0.5; if (g.idleLook > 0.5) p.pitch = ease(p.pitch, 0.7, 0.9, dt); return; } // la cometa me levanta por el haz
        if (!f.otro) { g.carry = ease(g.carry, -1.5, 1.2, dt) || -0.001; if (p.y + p.eye < POOL6.y) { f.otro = 0.001; Object.assign(g.env, CALMA); Object.assign(g.envT, CALMA); Object.assign(g.psyT, psy(0.25, 0.3, 0, 0.2, 0)); Object.assign(g.psy, g.psyT); g.bolts = []; const k = g.kite; k.x = p.x + 12; k.y = p.y - 25; k.z = p.z - 27; k.vx = k.vz = 0; k.vy = 5; f.kx = 12; f.kd = 27; f.ku = 8; g.emit('cruzar'); } return; } // la cometa sale de entre las nubes, desde abajo
       
        // del otro lado no hay montaña: sólo cielo. La tormenta quedó arriba, del tamaño de un charco
        f.otro += dt; g.carry = ease(g.carry, -2.6, 0.8, dt); p.vz = 1.5 * smooth(0, 2, f.otro) / 0.96; p.vx = 0;
        if (g.idleLook > 0.5) { p.pitch = ease(p.pitch, f.otro < 5 ? 0.86 : -0.1, 1.1, dt); p.yaw += angDiff(p.yaw, 0) * (1 - Math.exp(-1.1 * dt)); }
      },
      done: g => g.flags.solto ? g.flags.otro > 9 : g.bt > 5, psy: psy(1, 1, 0.8, 0.9, 0.55) },
  ]; },
};

// ───────── 7 · las nubes ─────────
export const HOLE = { x: 0, z: -206, r: 3.4, y: 17.5 }, CIELO = { x: -6, z: -158, r: 3, y: 18.35 };
const s7: SceneDef = {
  id: 'nubes', place: 'nube', veil: 'blanco', spawn: { x: 0, z: 4, yaw: 0, y: 2 },
  start: { psy: psy(0.5, 0.55, 0.1, 0.25, 0), env: env({ hora: 5.42, tormenta: 0.06, niebla: 0.42, viento: 0.1 }) },
  level() {
    const R = new Route([[0, 14, 0, 5], [3, -14, 0.8, 4], [-4, -38, 3.4, 3.4], [-2, -62, 6.6, 3], [5, -86, 10.2, 2.8], [2, -108, 13.6, 2.7], [-3, -128, 16.8, 2.6], [0, -144, 18.4, 4.4], [-1, -160, 18.6, 7.6], [1, -178, 18.3, 7.2], [0, -192, 18, 4.6], [0, -206, 17.8, 5.4], [0, -226, 16, 5]]);
    const isla = (x: number, z: number) => { const n = R.near(x, z); return smooth(-112, -130, z) * smooth(3.4, 0.8, n.d - n.w + fbm(x * 0.2, z * 0.2, 3) * 2.4) * smooth(-212, -200, z); };
    const L = lados([[20, -1, -1], [-230, -1, -1]]);
    return {
      id: 'nubes', kind: 'nube', box: [-64, -244, 64, 22], routes: [R], far: 1, drop: 7, piedra: mix(C.roca, C.nube2, 0.25),
      height(x, z) {
        const n = R.near(x, z), e = Math.max(0, n.d - n.w), k = isla(x, z), copo = bollo(x * 0.12 + 3, z * 0.12);
        let g = n.y + lerp(0.85 * copo * smooth(0.1, 2.6, n.d), fbm(x * 0.35, z * 0.35, 3) * 0.35 * smooth(0.6, 3, n.d), k);
        g += -9.8 * smooth(0, 5.5, e) + 2.4 * copo * smooth(2, 7, e) + 8 * bollo(x * 0.043, z * 0.043 + 7) * smooth(9, 26, e) - 4 * smooth(30, 60, e); // el sendero va por el lomo de la nube
        return charcal(charcal(g, x, z, CIELO), x, z, HOLE);
      },
      tint: (x, z, y, sl) => { const c = mix(C.nube3, mix(C.nube, C.nube2, 0.6 * clamp(0.3 + fbm(x * 0.06, z * 0.06, 3) * 1.3)), smooth(-13, -2.5, y - R.near(x, z).y)), f = fbm(x * 0.12, z * 0.12, 3), hondo = 1 - smooth(0.42, 0.64, bollo(x * 0.12 + 3, z * 0.12)); return mix(mix(c, C.nube3, 0.62 * hondo), mix(mix(C.pasto, C.seco, clamp(0.5 + f)), C.roca, smooth(0.5, 0.9, sl)), smooth(0.35, 0.6, isla(x, z))); },
      grass: (x, z) => 0.85 * smooth(0.55, 0.8, isla(x, z)) * smooth(0.5, 1.6, R.near(x, z).d) * smooth(3.5, 4.6, Math.hypot(x + 6, z + 158)) * smooth(4.2, 5.4, Math.hypot(x - HOLE.x, z - HOLE.z)) * smooth(1.5, 2.6, Math.hypot(x - 4.2, z + 177)),
      pools: [{ ...CIELO, id: 'cielo', mirror: 'niño' }, { ...HOLE, id: 'hueco', mirror: 'tormenta' }],
      props(b) {
        const no = (x: number, z: number, r = 0) => z > -118 || z < -196 || Math.hypot(x + 6, z + 158) < 4.5 + r || Math.hypot(x - 4.2, z + 177) < 3 + r;
        formar(b, R, L, -118, -198, { dens: 1.1, no, pasos: true });
        for (let i = 0; i < 9; i++) { const an = b.r() * 6.283, x = Math.sin(an) * 10.5, z = -172 + Math.cos(an) * 17, h = 1.8 + b.r() * 4, n = R.near(x, z); if (no(x, z, h * 0.3) || n.d < 3 || z > -140) continue; b.add('torre', x, z, { s: h, r: b.r() * 6, v: i, y: asiento(b, x, z, h * 0.28) - h * 0.05 }); b.solid(x, z, h * 0.27); }
        b.scatter('flor', 26, -11, -0.6, { s: [1, 1.7], where: (x, z, n) => z < -122 && n.d > 1.2 && !no(x, z) }); b.scatter('pampa', 18, -8, 0, { s: [0.7, 1.2], where: (x, z, n) => z < -134 && n.d > 3 && !no(x, z) }); b.scatter('tabaquillo', 5, -5, 0, { s: [0.7, 1], solid: 0.3, where: (x, z, n) => z < -140 && n.d > 5 && !no(x, z, 1) });
      },
    };
  },
  init(g) { g.grav = 0.32; flowers(g); g.kite.state = g.flags.solto ? 'ido' : 'mano'; g.flags.kx = 9; g.flags.kd = 46; g.flags.figura = 0; g.flags.otro = 0; g.flags.ku = 0; g.flags.iza = 0; g.kite.lit = 0.15; },
  beats: g => { const R = g.level.def.routes[0]; return [
    { id: 'del-otro-lado', max: 48, goal: en(R, -62), done: g => g.p.z < -48, enter(g) { g.flags.figura = 5; g.emit('silencio'); }, env: { hora: 5.4, niebla: 0.16, tormenta: 0.04 } },
    { id: 'asomar', max: 70, goal: en(R, -128), done: g => g.p.z < -114, env: { niebla: 0.1, hora: 5.4 }, psy: psy(0.4, 0.4, 0.05, 0.2, 0), enter(g) { g.emit('asomar'); } },
    { id: 'llegar-arriba', max: 40, goal: [0, -164], done: g => g.p.z < -152, env: { niebla: 0.06, hora: 5.44 }, psy: psy(0.3, 0.2, 0, 0.12, 0), exit(g) { g.foxAt(4.2, -177); g.fox.pose = 'sentado'; } },
    { id: 'nada-que-hacer', max: 55, pull: false, done: g => g.bt > 30 && g.p.z < -190, psy: psy(0.16, 0.1, 0, 0.05, 0) },
    { id: 'volver', max: 50, goal: [HOLE.x, HOLE.z], done: g => dist(g, HOLE.x, HOLE.z) < 2.2 || g.p.z < -222, enter(g) { g.foxTo(2, -202, 0); } },
    { id: 'caer-con-la-lluvia', max: 7, pull: false, env: { gota: 0.5 }, enter(g) { g.emit('soltarse'); }, tick(g, dt) { const p = g.p; g.carry = ease(g.carry, g.bt < 3 ? -3 : -4.6, 1, dt) || -0.001; p.vx = (HOLE.x - p.x) * 0.5; p.vz = (HOLE.z - p.z) * 0.5; if (g.idleLook > 0.5) p.pitch = ease(p.pitch, g.bt < 5.2 ? -0.82 : -0.5, 0.9, dt); } }, // caigo entre las hojas de la nube, a la misma velocidad que las gotas
  ]; },
};

// ───────── 8 · la bajada ─────────
const bajA = () => new Route([[0, 14, 36, 3.6], [1, 0, 34.4, 3.4], [6, -14, 31, 1.9], [-4, -28, 27, 1.8], [-9, -44, 22, 1.8], [1, -58, 17.6, 1.9], [8, -72, 13, 1.9], [3, -86, 8.4, 2.3], [1, -98, 6.4, 2.6], [0, -108, 5.4, 3.2], [-10, -122, 4.2, 2], [-18, -140, 2.8, 1.9], [-12, -160, 1.8, 1.9], [-17, -184, 1, 2.1], [-15, -208, 0.5, 2.6]]);
const bajB = () => new Route([[1, -106, 5.6, 3.2], [11, -118, 4.8, 2.2], [20, -132, 3.8, 3], [24, -150, 2.9, 6], [26, -172, 2.2, 7], [25, -192, 2, 6], [24, -210, 2, 5]]);
const bajL = lados([[20, 0.7, -1], [4, 0.7, -1], [-12, 0.95, -1], [-26, 0.95, -0.9], [-36, 0.9, -1], [-50, 0.9, -0.9], [-60, -0.7, 0.9], [-74, 0.3, 0.95], [-92, 0.8, 0.9], [-104, 0.6, 0.6], [-120, 0.6, 0.4], [-216, 0.5, 0.4]]);
const s8: SceneDef = {
  id: 'bajada', place: 'sierra', veil: 'blanco', spawn: { x: 0.4, z: 4, yaw: 0, y: 13 },
  start: { psy: psy(0.2, 0.14, 0, 0.1), env: env({ hora: 5.48, tormenta: 0.1, gota: 0.12, niebla: 0.3, viento: 0.2, mojado: 0.9 }) },
  level() {
    const A = bajA(), B = bajB(), rain = (x: number, z: number) => smooth(7, 13, x) * smooth(-112, -124, z), LB = lados([[0, 0.5, 0.6], [-120, 0.5, 0.7], [-140, 0.35, 0.5], [-216, 0.35, 0.5]]);
    const base = (x: number, z: number) => { const n = nearAll([A, B], x, z); return sierra(n, x, z, n.route ? LB(z, n.side) : bajL(z, n.side), 13, 30); }, arroyo8 = cauce(base, [[-22, -68, 1.3], [-12, -76, 1.5], [0, -86, 1.8, 7.8], [6, -90, 1.9, 7.0], [24, -98, 2.1], [60, -108, 2.6]], 2);
    return {
      id: 'bajada', box: [-60, -216, 60, 22], routes: [A, B], streams: [arroyo8], far: 1, drop: 6, piedra: C.roca, rainAt: (x, z) => Math.max(0.1, rain(x, z)),
      height: (x, z) => carve(base(x, z), arroyo8, x, z, 1.5),
      grass: (x, z) => { const n = nearAll([A, B], x, z); return smooth(0, 1.4, streamDist(arroyo8, x, z).d - 2.2) * (0.08 + 0.92 * smooth(0.6, 2.1, n.d)) * (1 - smooth(10, 30, n.d - n.w)); },
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.06, z * 0.06, 3); let c = mix(C.lavado, C.pasto, clamp(0.5 + f)); c = mix(c, C.tierra, 0.75 * smooth(1.2, 0.3, n.d)); return mix(c, C.roca, smooth(0.7, 1.15, sl)); },
      props(b) {
        for (const [x, z] of [[2.6, -86.2], [3.3, -87.9], [2.4, -89.5], [2.9, -91.1]]) b.pad(x, z, 0.72, 7.75, 'piedra'); salto(b, arroyo8);
        b.add('cascada', -20, -66.5, { s: 1, r: 0.85 }); b.add('humo', -52, -211, { s: 1, id: 'humo' }); b.add('nubecita', 25, -158, { s: 14, r: 0.6, y: 2.6 });
        const no = (x: number, z: number, r: number) => streamDist(arroyo8, x, z).d - 2.4 < r;
        formar(b, A, bajL, 18, -206, { no }); formar(b, B, LB, -114, -206, { dens: 0.6, alto: 0.8, no });
        b.scatter('roca', 60, 0, 30, { s: [0.4, 1.8], maxSlope: 2 }); b.scatter('pampa', 70, -0.6, 10, { s: [0.7, 1.4], where: (_x, _z, n) => n.d > 1.5 });
        b.scatter('molle', 60, 0.8, 24, { s: [0.8, 1.6], solid: 0.35, where: (_x, z) => z < -112 }); b.scatter('tabaquillo', 56, 0.2, 20, { s: [0.7, 1.4], solid: 0.3 });
        b.scatter('flor', 44, -5, 1.6, { where: (_x, _z, n) => n.d > 1 });
      },
    };
  },
  init(g) { g.grav = 0.1; flowers(g); g.kite.state = g.flags.solto ? 'libre' : 'mano'; g.flags.kx = 5; g.kite.lit = 0; const q = en(g.level.def.routes[0], -52); g.foxAt(q[0], q[1]); },
  beats: g => { const [A, B] = g.level.def.routes; return [
    { id: 'caer-despacio', max: 16, pull: false, done: g => g.p.ground, exit(g) { g.grav = 1; } },
    { id: 'lavado', max: 95, goal: en(A, -108), env: { hora: 5.58 }, done: g => g.p.z < -101, tick(g) { if (g.fox.z > g.p.z - 8) { const q = A.at(A.near(g.p.x, g.p.z).s + 15); if (q.z > -104) g.foxTo(q.x, q.z, 1); } }, exit(g) { const q = en(B, -150); g.foxTo(q[0], q[1], 1); } },
    { id: 'humo-o-lluvia', max: 105, goal: en(A, -204), env: { hora: 5.66 }, tick(g) { if (g.fox.x > 20) g.fox.pose = 'salta'; }, done: g => g.p.z < -160,
      exit(g) { g.flags.lluvia = g.p.x > 6 ? 1 : 0; g.emit(g.flags.lluvia ? 'elige-lluvia' : 'elige-humo'); } },
    { id: 'seguir', max: 24, pull: false, done: g => g.flags.lluvia ? g.bt > 20 : g.p.z < -186 || g.bt > 12, tick(g) { if (g.flags.lluvia && g.fox.pose === 'salta' && dist(g, g.fox.x, g.fox.z) > 9) g.foxTo(g.p.x + 2, g.p.z - 3, 1); } },
  ]; },
};

// ───────── 9 · el claro, otra vez ─────────
const s9: SceneDef = {
  id: 'vuelta', place: 'claro', veil: 'papel', spawn: { x: -1.4, z: 56, yaw: 0.2 },
  start: { psy: psy(0.08, 0.05, 0, 0.03), env: env({ hora: 5.7, niebla: 0.3, viento: 0.08, mojado: 0.5 }) },
  level: () => claro(true),
  init(g) {
    const f = g.flags; f.fuego = 1; f.botitas = 0; f.figura = 0; g.kite.state = f.solto ? 'libre' : 'roto'; f.kx = -4; g.ending = null; g.adult = 0;
    if (f.lluvia) {
      g.ending = 'lluvia'; g.adult = 1; g.sit = 1; f.botitas = 1; g.p.x = 1.2; g.p.z = 1.35; g.p.y = g.level.floor(1.2, 1.35); g.p.yaw = 0.35; g.p.pitch = -0.2;
      Object.assign(g.env, { tormenta: 0.42, gota: 0.6, mojado: 1, hora: 6.2 }); Object.assign(g.envT, g.env); g.foxAt(-1.5, -1.5); g.fox.pose = 'sentado'; g.forceEyes = 0;
    } else { g.foxAt(-1.5, -1.5); g.fox.pose = 'sentado'; }
    g.thing('botas', 1.75, 0.75, { r: 2.6, on: !f.lluvia, y: 0.4, arrima: 0.85 }); g.thing('charco', POOL0.x, POOL0.z, { r: 2.9, again: true, y: 0.1 }); g.thing('zorro', -1.5, -1.5, { r: 2.3, again: true, y: g.level.ground(-1.5, -1.5) + 0.62, arrima: 0.8 });
    flowers(g);
  },
  beats(g) {
    if (g.flags.lluvia) return [
      { id: 'abrir-los-ojos', max: 16, pull: false },
      { id: 'llueve-igual', max: 34, pull: false, tick(q, dt) { q.sit = ease(q.sit, 0, 0.5, dt); if (q.sit < 0.02) q.sit = 0; if (q.idleLook > 4) { q.p.yaw = ease(q.p.yaw, -0.47, 0.35, dt); q.p.pitch = ease(q.p.pitch, -0.36, 0.35, dt); } } },
    ];
    const near = (q: Game) => Math.hypot(q.p.x, q.p.z);
    return [
      { id: 'llegar', max: 75, goal: [0.9, 3.4], done: q => near(q) < 4.2, exit(q) { if (near(q) > 6) { /* demoró: el claro igual lo espera */ } } },
      { id: 'elegir', max: 70, want: 'botas', pull: false, env: { hora: 5.82 }, done: q => q.touched('botas') || (q.idle > 13 && q.bt > 9 && near(q) < 7) || q.p.z < -40,
        exit(q) { if (q.touched('botas')) { q.ending = 'botas'; q.flags.botitas = 1; q.emit('crecer'); } else { q.ending = 'fuego'; q.emit('quedarse'); } } },
      { id: 'cambio', max: 9, pull: false,
        tick(q, dt) {
          if (q.ending !== 'botas') { if (near(q) < 7) q.sit = ease(q.sit, 1, 0.8, dt); return; }
          q.adult = clamp(q.adult + dt / 7);
          if (q.idleLook > 0.6) { const t = q.bt, d = Math.hypot(1.75 - q.p.x, 0.75 - q.p.z); if (t < 1.2) q.p.yaw += angDiff(q.p.yaw, Math.atan2(q.p.x - 1.75, q.p.z - 0.75)) * (1 - Math.exp(-3 * dt)); q.p.pitch = ease(q.p.pitch, t < 1.2 ? -Math.atan2(q.p.eye - 0.3, Math.max(d, 0.6)) : t < 6.7 ? -0.1 : -1.2, t < 1.2 ? 3 : 1.7, dt); } // las botas, las manos, los pies
        }, exit(q) { if (q.ending === 'botas') { q.adult = 1; return; } q.flags.figura = 6; const s = [[1, -1.75], [-1.95, 0.15], [0.25, 2]].sort((a, b) => a[0] * q.p.x + a[1] * q.p.z - b[0] * q.p.x - b[1] * q.p.z)[0]; q.flags.dosX = s[0]; q.flags.dosZ = s[1]; } }, // se sientan enfrente de mí, con el fuego en el medio
      { id: 'verse', max: 17, goal: [POOL0.x - 1.2, POOL0.z + 2.2], pull: g.ending !== 'fuego', done: q => q.ending === 'botas' && q.bt > 9 && q.p.z < -14,
        tick(q, dt) { if (q.ending === 'fuego' && q.idleLook > 2) { const dx = q.flags.dosX - q.p.x, dz = q.flags.dosZ - q.p.z, k = 1 - Math.exp(-0.7 * dt); q.p.yaw += angDiff(q.p.yaw, Math.atan2(-dx, -dz)) * k; q.p.pitch += (-0.04 - q.p.pitch) * k; } if (q.ending === 'botas' && dist(q, POOL0.x, POOL0.z) < 3.6 && q.idleLook > 4) { const dx = POOL0.x - q.p.x, dz = POOL0.z - q.p.z; q.p.yaw = ease(q.p.yaw, Math.atan2(-dx, -dz), 0.9, dt); q.p.pitch = ease(q.p.pitch, -0.6, 0.6, dt); } } },
      { id: 'amanece', max: 34, goal: en(g.level.def.routes[0], -100), env: { niebla: 0.2 }, enter(q) { if (q.ending === 'botas') { const z = q.inter.find(i => i.id === 'zorro')!; z.x = 0.9; z.z = -1; z.y = q.level.ground(0.9, -1) + 0.6; q.foxTo(0.9, -1, 0, 'sentado', -0.23); } }, // el zorro también se queda a verlo
        tick(q, dt) { q.envT.hora = Math.min(6.75, q.envT.hora + dt * 0.045);
        if (q.idleLook > 5 && q.bt > (q.ending === 'fuego' ? 20 : 8)) { q.p.yaw += angDiff(q.p.yaw, -0.23) * (1 - Math.exp(-0.4 * dt)); q.p.pitch = ease(q.p.pitch, 0.2, 0.4, dt); } }, // si nadie mueve la mirada, va sola hacia donde sale el sol
        done: q => q.ending === 'botas' && q.p.z < -80 },
    ] as Beat[];
  },
};

export const SCENES: SceneDef[] = [s0, s1, s2, s3, s4, s5, s6, s7, s8, s9];
