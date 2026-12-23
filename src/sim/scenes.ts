import { clamp, ease, fbm, lerp, noise, ridge, smooth } from '../core/math';
import type { Beat, Env, Game, Psy, SceneDef } from './game';
import { Route, type LevelDef, type Near, type PathPt, type Stream, type Builder } from './level';

// ───────── utilidades de terreno ─────────
type RGB = [number, number, number];
const hex = (h: number): RGB => [16, 8, 0].map(b => (((h >> b) & 255) / 255) ** 2.2) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const C = {
  pasto: hex(0x9aa257), pasto2: hex(0x6f8447), seco: hex(0xc9ae66), tierra: hex(0xb98a5a), roca: hex(0xa39a8e), roca2: hex(0x7d7a85),
  hoja: hex(0x7a6a45), musgo: hex(0x5e7a4a), cueva: hex(0xa7795b), cueva2: hex(0x6d4c58), nube: hex(0xf3ebe4), nube2: hex(0xd7cbe0),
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
  let best = 1e9, y = 0, w = 1;
  for (let i = 0; i < s.pts.length - 1; i++) {
    const a = s.pts[i], b = s.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < best) { best = d; y = lerp(a[2], b[2], t); w = lerp(a[3], b[3], t); }
  }
  return { d: best, y, w };
}
const carve = (g: number, s: Stream, x: number, z: number, bank = 0.9) => {
  const q = streamDist(s, x, z);
  g = Math.min(g, q.y + 0.35 + Math.max(0, q.d - q.w * 1.2) * bank + noise(x * 0.3, z * 0.3) * 0.2);
  return lerp(g, q.y - 0.55, smooth(q.w * 1.25, q.w * 0.6, q.d));
};
/** bóveda de cueva sobre una ruta, entre dos z */
const vault = (r: Route, zNear: number, zFar: number, H: number, reach = 13) => (x: number, z: number): number | null => {
  if (z > zNear || z < zFar) return null;
  const n = r.near(x, z), e = n.d - n.w; if (e > reach) return null;
  const h = H + n.w * 0.5, k = clamp(n.d / (n.w + 1.4));
  return n.y - 0.6 + (h + 0.6) * Math.sqrt(1 - k * k * 0.985) + fbm(x * 0.35, z * 0.35, 3) * 1.1 * (1 - k * 0.5) - (e > 1 ? (e - 1) * 1.5 : 0);
};
const dist = (g: Game, x: number, z: number) => Math.hypot(g.p.x - x, g.p.z - z);
const flowers = (g: Game, k = 'flor') => { let i = 0; for (const p of g.level.props) if (p.k === k) g.thing('flor' + i, p.x, p.z, { again: true, y: p.y + 0.5, r: 1.7 }), p.id = 'flor' + i++; };

// ───────── 0 y 9 · el claro ─────────
const claroRoute = () => new Route([[0, 74, 1.4, 4], [3, 48, 0.8, 4], [-1, 24, 0.1, 6], [0, 0, 0, 11], [2, -22, 0.2, 6], [-4, -48, 1.4, 4.2], [2, -76, 3, 4.5], [0, -108, 5, 5]]);
export const PIT = { x: 0, z: 0 }, POOL0 = { x: 3.7, z: -3.4, r: 1.9 };
function claro(final: boolean): LevelDef {
  const R = claroRoute();
  return {
    id: final ? 'claro2' : 'claro', box: [-58, -114, 58, 80], routes: [R], far: 1,
    height(x, z) {
      const n = R.near(x, z), e = Math.max(0, n.d - n.w);
      let g = n.y + fbm(x * 0.12, z * 0.12, 3) * 0.7 * smooth(0, 8, n.d) * smooth(1, 6, Math.hypot(x, z)) + smooth(0, 22, e) * (3 + fbm(x * 0.05, z * 0.05) * 4) + smooth(16, 40, e) * 13;
      const d = Math.hypot(x - POOL0.x, z - POOL0.z); g -= 0.34 * smooth(POOL0.r + 0.9, POOL0.r - 0.7, d);
      return g;
    },
    grass: (x, z) => { const n = R.near(x, z); return smooth(1.6, 3.6, Math.hypot(x, z)) * smooth(POOL0.r, POOL0.r + 0.8, Math.hypot(x - POOL0.x, z - POOL0.z)) * (0.35 + 0.65 * smooth(0.8, 2.6, n.d)) * (1 - smooth(6, 20, n.d - n.w) * 0.6); },
    tint: (x, z, _y, sl, n) => {
      const f = fbm(x * 0.09, z * 0.09, 3);
      let c = mix(C.pasto, C.seco, clamp(0.45 + f)); c = mix(c, C.hoja, smooth(2, 9, n.d - n.w));
      c = mix(c, C.tierra, 0.8 * smooth(1.6, 0.4, n.d + f)); c = mix(c, C.tierra, smooth(3, 1.4, Math.hypot(x, z)));
      return mix(c, C.roca, smooth(0.8, 1.3, sl));
    },
    pools: [{ ...POOL0, y: 0.1, id: 'charco', mirror: final ? 'igual' : 'tormenta' }],
    props(b) {
      b.add('hoguera', 0, 0, { id: 'hoguera' }); b.solid(0, 0, 0.55);
      b.add('botas', 1.75, 0.75, { id: 'botas', r: -0.5 }); b.add('taza', -1.25, 1.2, { id: 'taza' });
      b.add('tronco', -3.1, 0.2, { r: 0.25, s: 1 }); b.solid(-3.1, 0.7, 0.55); b.solid(-3, -0.4, 0.55);
      b.add('tocon', -3.4, -3.8, { id: 'tocon' }); b.solid(-3.4, -3.8, 0.35);
      if (final) { b.add('botitas', 2.5, 0.95, { id: 'botitas', r: -0.3 }); b.add('remendado', -2.6, -0.5, { id: 'remendado' }); }
      b.scatter('molle', 110, 1.2, 42, { s: [0.8, 1.7], solid: 0.35, where: (x, z) => Math.hypot(x, z) > 13 });
      b.scatter('tabaquillo', 60, 0.8, 26, { s: [0.8, 1.4], solid: 0.35, where: (x, z) => Math.hypot(x, z) > 12.5 });
      b.scatter('roca', 34, -1, 30, { s: [0.3, 1.5], where: (x, z, n) => Math.hypot(x, z) > 7 && n.d > 2.6 });
      b.scatter('flor', final ? 12 : 5, -4, 2, { s: [0.8, 1.2], where: (x, z, n) => Math.hypot(x, z) > 5 && n.d > 1.2 });
    },
  };
}

const s0: SceneDef = {
  id: 'claro', place: 'claro', veil: 'papel', spawn: { x: 0.9, z: 6.4, yaw: 0.02 },
  start: { psy: psy(0.05, 0.02, 0, 0.02), env: env({ hora: 16.6, frente: 0.35, niebla: 0.22, viento: 0.04 }) },
  level: () => claro(false),
  init(g) {
    g.kite.state = 'atado'; Object.assign(g.flags, { kx: -2.3, ky: 3.2, kz: -6.4, cometa: 0 });
    g.kite.x = -2.3; g.kite.y = 3.2; g.kite.z = -6.4;
    g.thing('tocon', -3.4, -3.8, { r: 3, y: 0.8 });
    g.thing('botas', 1.75, 0.75, { r: 2, again: true, y: 0.4 }); g.thing('taza', -1.25, 1.2, { r: 1.7, again: true, y: 0.3 });
    g.thing('charco', POOL0.x, POOL0.z, { r: 2.9, again: true, y: 0.1 });
    flowers(g);
  },
  beats: () => [
    { id: 'algo-no-encaja', max: 80, want: 'tocon', done: g => g.touched('tocon'), exit(g) { g.auto('tocon'); g.flags.cometa = 1; g.kite.state = 'mano'; g.emit('hilo'); } },
    { id: 'tira', max: 16, goal: [0, -20], done: g => g.p.z < -16, psy: psy(0.07, 0.04, 0, 0.03) },
    { id: 'salir-del-bosque', max: 85, goal: [0, -106], done: g => g.p.z < -92, env: { frente: 0.6, viento: 0.2 }, psy: psy(0.1, 0.06, 0, 0.04) },
  ],
};

// ───────── 1 · la sierra ─────────
const sierraR = () => new Route([[0, 10, 0, 6], [3, -28, 1, 15], [-6, -68, 2.2, 19], [0, -98, 1.6, 13], [8, -130, 4, 16], [-4, -168, 8, 14], [2, -204, 12, 9], [0, -234, 14, 4.6], [0, -246, 14, 3.4], [0, -270, 13.6, 3.2]]);
const arroyo1: Stream = { speed: 1, pts: [[-60, -78, 3.2, 3.2], [-22, -91, 1.6, 3], [0, -98, 1.0, 2.9], [22, -103, 0.4, 3], [60, -116, -1, 3.6]] };
const arroyo2: Stream = { speed: 1.5, pts: [[-60, -170, 13, 1.4], [-20, -180, 9.6, 1.2], [2, -186, 9.0, 1.1], [24, -184, 7.6, 1.4], [60, -176, 4, 2]] };
const s1: SceneDef = {
  id: 'sierra', place: 'sierra', veil: 'papel', spawn: { x: 0, z: 4, yaw: 0 },
  start: { psy: psy(0.1, 0.08, 0, 0.05), env: env({ hora: 17.2, frente: 0.85, niebla: 0.2, viento: 0.3 }) },
  level() {
    const R = sierraR();
    return {
      id: 'sierra', box: [-60, -274, 60, 18], routes: [R], streams: [arroyo1, arroyo2], far: 1,
      height(x, z) {
        const n = R.near(x, z), e = Math.max(0, n.d - n.w);
        let g = n.y + fbm(x * 0.06, z * 0.06) * 2.2 * smooth(1, 14, n.d) * smooth(-232, -200, z) + smooth(0, 34, e) * (16 + ridge(x * 0.03, z * 0.03) * 22);
        g += smooth(-222, -244, z) * smooth(0, 5, e) * 10;
        return carve(carve(g, arroyo1, x, z), arroyo2, x, z, 1.1);
      },
      roof: vault(R, -243, -274, 3.2),
      grass: (x, z) => { const q = Math.min(streamDist(arroyo1, x, z).d - 3.4, streamDist(arroyo2, x, z).d - 1.6), n = R.near(x, z); return smooth(0, 1.5, q) * smooth(-236, -222, z) * (0.3 + 0.7 * smooth(0.5, 2, n.d)) * (1 - smooth(6, 22, n.d - n.w)); },
      tint: (x, z, _y, sl, n) => {
        const f = fbm(x * 0.05, z * 0.05, 3);
        let c = mix(C.seco, C.pasto, clamp(0.5 + f * 1.4)); c = mix(c, C.tierra, 0.7 * smooth(1.5, 0.3, n.d + f));
        c = mix(c, C.roca, smooth(0.55, 1, sl)); return mix(c, C.roca2, smooth(-214, -240, z) * 0.7);
      },
      props(b) {
        for (const [x, z] of [[0.5, -95.2], [-0.4, -96.9], [0.6, -98.6], [-0.3, -100.3]]) b.pad(x, z, 0.72, 1.3, 'piedra');
        b.scatter('roca', 90, 0, 36, { s: [0.4, 2.6], maxSlope: 2 }); b.scatter('roca', 22, -9, -1, { s: [0.3, 0.9], where: (x, z, n) => n.d > 2.5 });
        b.scatter('pampa', 120, -12, 8, { s: [0.8, 1.5], where: (x, z, n) => n.d > 1.8 });
        b.scatter('tabaquillo', 34, 0, 24, { s: [0.7, 1.3], solid: 0.3, maxSlope: 1.4 });
        b.scatter('flor', 16, -14, 0, { where: (x, z, n) => n.d > 1.4 && n.d < 7 });
      },
    };
  },
  init(g) { flowers(g); g.foxAt(7, -92); },
  beats: () => [
    { id: 'abrirse', max: 70, goal: [-4, -66], done: g => g.p.z < -34 },
    { id: 'huyen', max: 14, goal: [-4, -66], enter(g) { g.emit('bandada'); g.fox.on = true; g.foxAt(4, g.p.z - 34); g.foxTo(2.5, g.p.z - 9, 1); }, env: { frente: 1, viento: 0.45 }, psy: psy(0.13, 0.12, 0, 0.07) },
    { id: 'duda', max: 12, pull: false, tick(g) { if (g.bt > 1 && dist(g, g.fox.x, g.fox.z) < 5) g.fox.pose = 'pie'; }, exit(g) { g.foxTo(5, -90, 0); } },
    { id: 'arroyo', max: 70, goal: [0, -112], done: g => g.p.z < -106, tick(g) { if (g.p.z < -80 && g.fox.tz > -100) g.foxTo(5, -110, 1); } },
    { id: 'primeras-gotas', max: 70, goal: [2, -200], done: g => g.p.z < -178, env: { tormenta: 0.22, gota: 0.25, viento: 0.6, hora: 18.1, mojado: 0.25, rayos: 0.35 }, psy: psy(0.16, 0.18, 0.05, 0.1),
      tick(g) { if (g.fox.z > g.p.z - 7) g.foxTo(lerp(4, 2, clamp(-g.p.z / 200)), g.p.z - 13); } },
    { id: 'boca', max: 70, goal: [0, -266], done: g => g.p.z < -254, enter(g) { g.foxTo(1.5, -240, 1); }, env: { tormenta: 0.34, gota: 0.42, viento: 0.75, mojado: 0.5 }, tick(g) { if (g.p.z < -230) g.foxTo(0, -266, 1); } },
  ],
};

// ───────── 2 · la cueva de las manos ─────────
const manosR = () => new Route([[0, 10, 0, 3.4], [0, -10, -0.5, 3], [6, -30, -1.6, 6], [2, -52, -2.2, 3], [-8, -70, -2.8, 7], [-3, -95, -2.2, 3], [4, -115, -1.2, 6.5], [0, -138, 0.4, 3], [0, -152, 1, 3.4], [0, -172, 1.6, 4]]);
export const PANELS = [{ x: 11.6, z: -31, r: -Math.PI / 2 }, { x: -14.4, z: -71, r: Math.PI / 2 }, { x: 10, z: -116, r: -Math.PI / 2 }];
const s2: SceneDef = {
  id: 'manos', place: 'cueva', veil: 'negro', spawn: { x: 0, z: 4, yaw: 0 },
  start: { psy: psy(0.16, 0.14, 0.05, 0.1), env: env({ hora: 18.4, tormenta: 0.4, gota: 0.45, frente: 1, niebla: 0.3, viento: 0.2, mojado: 0.35, rayos: 0.1 }) },
  level() {
    const R = manosR(), v = vault(R, 20, -158, 2.6, 12);
    return {
      id: 'manos', kind: 'cueva', box: [-34, -180, 34, 18], routes: [R], far: 1,
      height(x, z) { const n = R.near(x, z), e = Math.max(0, n.d - n.w); return n.y + fbm(x * 0.3, z * 0.3, 3) * 0.3 * smooth(0.5, 3, n.d) + smooth(0, 6.5, e) * 11 + smooth(8, 0, z) * 0 + smooth(4, 12, z) * 9 + ridge(x * 0.2, z * 0.2) * 1.2 * smooth(0, 2, e) - 0.35 * smooth(2.6, 1.2, Math.hypot(x + 5, z + 74)); },
      roof: v,
      grass: (x, z) => smooth(-160, -166, z) * 0.6,
      tint: (x, z, y, _s, n) => mix(mix(C.cueva, C.cueva2, clamp(0.5 + fbm(x * 0.12, z * 0.12 + y * 0.3, 3))), C.tierra, smooth(2, 0.5, n.d) * 0.6),
      pools: [{ x: -5, z: -74, r: 1.9, y: -2.86, id: 'ojo', mirror: 'niño' }],
      props(b) {
        PANELS.forEach((p, i) => b.add('panel', p.x, p.z, { r: p.r, v: i, id: 'panel' + i }));
        b.scatter('hongo', 60, -1.6, 0.3, { s: [0.5, 1.4], where: (_x, z) => z > -150 });
        b.scatter('hongoAlto', 26, -1.2, 0.2, { s: [0.7, 1.6], where: (_x, z) => z > -150 });
        b.scatter('roca', 34, -1.2, 0.6, { s: [0.3, 0.9] });
      },
    };
  },
  init(g) {
    PANELS.forEach((p, i) => { const f = 1.2; g.thing('panel' + i, p.x - Math.sin(p.r + Math.PI) * -0 + (p.r < 0 ? -f : f) * 0.4, p.z, { r: 3.6, y: g.level.ground(p.x, p.z) + 1.3 }); });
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
const filoR = () => new Route([[0, 10, 0, 4], [0, -10, 1, 4.4], [4, -38, 5, 4.6], [-2, -68, 9, 5], [2, -92, 12, 6], [10, -114, 15, 2.8], [14, -146, 20, 2.6], [9, -178, 25, 2.8], [0, -206, 28.5, 6], [-4, -234, 31.5, 5], [0, -258, 33.5, 3.6], [0, -290, 33.5, 3.4]]);
const tunelR = () => new Route([[0, -90, 11.9, 4], [-9, -103, 13, 3], [-14, -122, 15, 2.8], [-14, -158, 20.5, 3.4], [-11, -186, 25.6, 2.8], [-2, -204, 28.3, 4]]);
const GAPS = [[-117, -120.4], [-137, -140.6], [-161, -164.6]];
const s3: SceneDef = {
  id: 'cornisa', place: 'sierra', veil: 'blanco', spawn: { x: 0, z: 4, yaw: 0 },
  start: { psy: psy(0.26, 0.26, 0.08, 0.18), env: env({ hora: 18.8, tormenta: 0.55, gota: 0.6, frente: 1, niebla: 0.4, viento: 0.7, mojado: 0.7, rayos: 0.8 }) },
  level() {
    const A = filoR(), B = tunelR(), va = vault(A, -254, -300, 3.2), vb = vault(B, -106, -182, 2.4, 11);
    return {
      id: 'cornisa', box: [-52, -298, 56, 18], routes: [A, B], drop: 6, far: 1,
      height(x, z) {
        const n = nearAll([A, B], x, z), e = Math.max(0, n.d - n.w), right = n.route === 0 && x > n.x && z > -250;
        let g = n.y + fbm(x * 0.2, z * 0.2, 3) * 0.5 * smooth(0.6, 3, n.d);
        g += right ? -30 * smooth(0, 14, e) - e * 0.5 + ridge(x * 0.06, z * 0.06) * 9 * smooth(3, 12, e) : (15 + ridge(x * 0.05, z * 0.05) * 14) * smooth(0, 11, e);
        if (n.route === 0) for (const [a, b] of GAPS) if (z < a + 0.6 && z > b - 0.6 && x > 3) g = Math.min(g, n.y - 15 * smooth(a + 0.6, a - 0.6, z) * smooth(b - 0.6, b + 0.6, z));
        return g;
      },
      roof: (x, z) => va(x, z) ?? (x < 1 && nearAll([A, B], x, z).route === 1 ? vb(x, z) : null),
      grass: (x, z) => { const n = nearAll([A, B], x, z); return n.route === 1 && z < -104 && z > -186 ? 0 : 0.55 * smooth(0.6, 1.6, n.d) * smooth(6, 1, n.d - n.w) * smooth(-250, -238, z); },
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.07, z * 0.07, 3); let c = mix(C.pasto2, C.pizarra, clamp(0.45 + f)); c = mix(c, C.piedraMojada, 0.75 * smooth(1.8, 0.5, n.d)); return mix(c, mix(C.pizarra, C.pizarra2, clamp(0.5 + f)), smooth(0.6, 1.1, sl)); },
      props(b) {
        b.scatter('roca', 70, 0, 26, { s: [0.5, 2.4], maxSlope: 3 }); b.scatter('tabaquillo', 30, 0, 8, { s: [0.55, 1], solid: 0.25, maxSlope: 2.4, where: (x, _z, n) => x < n.x });
        b.scatter('pampa', 40, -2, 3, { s: [0.6, 1.1], where: (x, z, n) => n.d > 1.6 }); b.scatter('flor', 14, -3, 1, { where: (_x, _z, n) => n.d > 1 });
        for (let i = 0; i < 26; i++) { const q = B.at(18 + i * 3), sd = i % 2 ? 1 : -1; b.add(i % 3 ? 'hongo' : 'hongoAlto', q.x + sd * (q.w - 0.5), q.z, { s: 0.7 + b.r(), v: i, r: i }); }
      },
    };
  },
  init(g) { flowers(g); g.foxAt(1.5, -16); g.foxTo(4, -40); },
  beats: () => [
    { id: 'llueve', max: 75, goal: [2, -92], done: g => g.p.z < -84, tick(g) { if (g.fox.z > g.p.z - 8) g.foxTo(lerp(g.p.x, 2, 0.5), Math.max(-90, g.p.z - 15)); } },
    { id: 'filo-o-tunel', max: 90, goal: [0, -210], done: g => g.p.z < -203, env: { tormenta: 0.72, gota: 0.85, viento: 0.9, rayos: 1.2, hora: 19.2 }, psy: psy(0.34, 0.36, 0.14, 0.26),
      enter(g) { g.foxTo(11, -115.5, 0); },
      tick(g) { const n = g.level.near(g.p.x, g.p.z); if (g.p.z < -108) g.flags[n.route ? 'tunel' : 'filo'] = 1; if (g.p.z < -112 && g.fox.z > g.p.z - 5) { const q = g.level.def.routes[0].at(g.level.def.routes[0].near(g.p.x, g.p.z).s + 12); g.foxTo(q.x - 0.8, q.z, 1); } } },
    { id: 'arriba', max: 60, goal: [0, -286], done: g => g.p.z < -266, env: { tormenta: 0.85, gota: 1, rayos: 1.5, hora: 19.8 }, enter(g) { g.foxAt(-2, g.p.z - 9); g.foxTo(0, -282, 1); } },
  ],
};

// ───────── 4 · el refugio y el fuego ─────────
const refR = () => new Route([[0, 10, 0, 4], [3, -18, -1, 5], [-4, -46, -2, 5], [0, -74, -1.2, 9], [0, -86, -1, 11], [4, -108, -1, 6]]);
export const TREE = { x: 0, z: -90.5 }, PIT2 = { x: 0, z: -83 };
const RAMAS: [number, number][] = [[4.6, -79.4], [-5.2, -85.6], [5.8, -87.6]];
const s4: SceneDef = {
  id: 'refugio', place: 'bosque', veil: 'negro', spawn: { x: 0, z: 5, yaw: 0 },
  start: { psy: psy(0.36, 0.34, 0.12, 0.26), env: env({ hora: 20.4, tormenta: 0.95, gota: 1, frente: 1, niebla: 0.5, viento: 0.8, mojado: 1, rayos: 1.3 }) },
  level() {
    const R = refR();
    return {
      id: 'refugio', box: [-46, -124, 46, 18], routes: [R], far: 1,
      height(x, z) { const n = R.near(x, z), e = Math.max(0, n.d - n.w), rt = Math.hypot(x - TREE.x, z - TREE.z); return n.y + fbm(x * 0.13, z * 0.13, 3) * 0.7 * smooth(0.6, 4, n.d) * smooth(4, 9, Math.hypot(x - PIT2.x, z - PIT2.z)) + smooth(0, 20, e) * (3 + fbm(x * 0.06, z * 0.06) * 4) + smooth(14, 32, e) * 14 + 0.9 * smooth(6, 3, rt) * (0.6 + 0.4 * Math.sin(Math.atan2(x - TREE.x, z - TREE.z) * 7)); },
      rainAt: (x, z) => smooth(10.5, 15, Math.hypot(x - TREE.x, z - TREE.z - 2)),
      grass: (x, z) => { const n = R.near(x, z); return 0.5 * smooth(0.6, 2, n.d) * smooth(8, 13, Math.hypot(x - TREE.x, z - TREE.z)) * smooth(10, 0, n.d - n.w); },
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.1, z * 0.1, 3); let c = mix(C.musgo, C.hoja, clamp(0.5 + f)); c = mix(c, C.tierra, 0.6 * smooth(1.6, 0.4, n.d)); c = mix(c, C.tierra, 0.7 * smooth(6, 2, Math.hypot(x - PIT2.x, z - PIT2.z))); return mix(c, C.roca2, smooth(0.9, 1.4, sl)); },
      props(b) {
        b.add('arbolazo', TREE.x, TREE.z, { id: 'arbolazo', y: b.lv.ground(TREE.x, TREE.z) - 1.2 }); b.solid(TREE.x, TREE.z, 3.1);
        b.add('hoguera', PIT2.x, PIT2.z, { id: 'hoguera' }); b.solid(PIT2.x, PIT2.z, 0.55);
        b.add('tronco', -3.1, -82.8, { r: 0.25, s: 1 }); b.solid(-3.1, -82.4, 0.55); b.solid(-3, -83.3, 0.55);
        RAMAS.forEach(([x, z], i) => b.add('rama', x, z, { id: 'rama' + i, r: i * 2 }));
        const far = (x: number, z: number) => Math.hypot(x - TREE.x, z - TREE.z) > 13;
        b.scatter('molle', 90, 1, 30, { s: [1, 2], solid: 0.4, where: far }); b.scatter('tabaquillo', 70, 0.6, 22, { s: [1, 1.8], solid: 0.4, where: far });
        b.scatter('roca', 30, -1, 20, { s: [0.3, 1.4], where: (x, z, n) => far(x, z) && n.d > 2.6 }); b.scatter('hongo', 26, -3, 4, { s: [0.4, 0.9], where: (_x, _z, n) => n.d > 2 });
      },
    };
  },
  init(g) { RAMAS.forEach(([x, z], i) => g.thing('rama' + i, x, z, { r: 2.3 })); g.thing('hoguera', PIT2.x, PIT2.z, { on: false, r: 2.8 }); g.thing('zorro', 0, 0, { on: false, r: 2.4, again: true }); g.flags.fuego = 0; g.kite.lit = 0; },
  beats: () => [
    { id: 'correr', max: 70, goal: [1.5, -78], done: g => g.p.z < -74.5 },
    { id: 'ramas', max: 55, want: 'rama', pull: false, done: g => RAMAS.every((_, i) => g.touched('rama' + i)), env: { rayos: 0.7 }, psy: psy(0.42, 0.4, 0.14, 0.3),
      tick(g) { RAMAS.forEach(([x, z], i) => { if (dist(g, x, z) < 1 || g.bt > 32 + i * 7) g.auto('rama' + i); }); }, exit(g) { RAMAS.forEach((_, i) => g.auto('rama' + i)); } },
    { id: 'baja-el-rayo', max: 9, pull: false, enter(g) { g.bolt(g.kite.x + 2, g.p.y + 42, g.kite.z - 6, 1); g.emit('electrizar'); }, tick(g, dt) { g.kite.lit = ease(g.kite.lit, g.bt > 1.6 ? 1 : 0, 0.8, dt); } },
    { id: 'prender', max: 26, want: 'hoguera', goal: [0.6, -80.8], enter(g) { g.inter.find(i => i.id === 'hoguera')!.on = true; }, done: g => g.touched('hoguera'), exit(g) { g.auto('hoguera'); g.emit('fuego'); } },
    { id: 'abrigo', max: 34, pull: false, env: { tormenta: 0.7, viento: 0.4, rayos: 0.35 }, psy: psy(0.24, 0.24, 0.06, 0.16),
      enter(g) { g.fox.wet = 1; g.foxAt(9, -72); g.foxTo(2.9, -82.4); },
      tick(g, dt) { g.flags.fuego = ease(g.flags.fuego, 1, 0.5, dt); g.kite.lit = ease(g.kite.lit, 0.25, 0.4, dt); const a = g.inter.find(i => i.id === 'zorro')!; a.x = g.fox.x; a.z = g.fox.z; a.on = g.bt > 9;
        if (g.bt > 8 && g.bt < 11) { if (g.fox.pose !== 'sacude') g.emit('sacude', { x: g.fox.x, y: g.fox.y, z: g.fox.z }); g.fox.pose = 'sacude'; g.fox.wet = 1 - (g.bt - 8) / 3; } else if (g.bt >= 11) g.fox.pose = 'echado'; } },
    { id: 'pesan-los-ojos', max: 34, want: 'ojos', pull: false, psy: psy(0.5, 0.5, 0.2, 0.3), done: g => g.eyesTime > 2.5, tick(g) { if (g.bt > 26) g.forceEyes = 1; }, exit(g) { g.forceEyes = 1; } },
    { id: 'adentro', max: 4, pull: false },
  ],
};

// ───────── 5 · adentro ─────────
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
      props(b) { BOTAS.forEach(([x, z], i) => { b.add('botaza', x, z, { s: 1, v: i, r: i ? -0.12 : 0.1, id: 'botaza' + i }); b.solid(x, z + 2, 9.5); b.solid(x, z - 5, 8); }); },
    };
  },
  init(g) { g.kite.state = 'ido'; g.thing('grande', GRANDE.x, GRANDE.z + 3.4, { r: 5.5, y: 2.4 }); g.flags.levanta = 0; g.flags.nube = 0; g.flags.figura = 0; g.grav = 0.7; g.eyes = 0; },
  beats: () => [
    { id: 'chispas', max: 9, pull: false },
    { id: 'cometa-de-luz', max: 24, goal: [0, -30], enter(g) { g.flags.figura = 1; g.emit('figura', { id: 'cometa' }); }, done: g => g.p.z < -20 && g.bt > 12, psy: psy(0.6, 0.7, 0.3, 0.45) },
    { id: 'niño-que-corre', max: 26, goal: [0, -52], enter(g) { g.flags.figura = 2; g.emit('figura', { id: 'niño' }); }, done: g => g.p.z < -40 && g.bt > 13 },
    { id: 'zorro-de-luz', max: 40, goal: [0, -98], enter(g) { g.flags.figura = 3; g.emit('figura', { id: 'zorro' }); }, done: g => g.p.z < -88 && g.bt > 12 },
    { id: 'alguien', max: 40, goal: [0, -109], want: 'grande', enter(g) { g.flags.figura = 4; g.emit('figura', { id: 'grande' }); }, done: g => g.touched('grande') && g.bt > 6, exit(g) { g.auto('grande'); }, psy: psy(0.45, 0.6, 0.2, 0.3), env: { tormenta: 0.25 } },
    { id: 'levanta-la-cabeza', max: 13, pull: false, tick(g, dt) { g.flags.levanta = ease(g.flags.levanta, 1, 0.35, dt); } },
    { id: 'la-nube-se-abre', max: 15, pull: false, enter(g) { g.emit('abrir'); }, tick(g, dt) { g.flags.nube = ease(g.flags.nube, 1, 0.28, dt); }, env: { tormenta: 1, viento: 1, gota: 0.8 }, psy: psy(0.8, 0.9, 0.5, 0.7, 0.3) },
  ],
};

// ───────── 6 · el corazón de la tormenta ─────────
const cumR = () => new Route([[0, 10, 0, 4], [0, -10, 1, 4], [-6, -32, 6, 4.4], [2, -56, 12, 4.2], [9, -80, 18, 3.8], [4, -104, 25, 3.4], [-6, -128, 31, 3.6], [-2, -150, 37, 3.4], [6, -172, 44, 3.6], [0, -196, 51, 4.4], [0, -214, 55, 8], [0, -236, 55.3, 10]]);
export const POOL6 = { x: 0, z: -221, r: 2.7 };
const LOSAS = [[-95, -112], [-151, -167]];
const s6: SceneDef = {
  id: 'corazon', place: 'cumbre', veil: 'negro', spawn: { x: 0, z: 5, yaw: 0 },
  start: { psy: psy(0.6, 0.65, 0.3, 0.5, 0.12), env: env({ hora: 22, tormenta: 1, gota: 1, frente: 1, niebla: 0.55, viento: 1, mojado: 1, rayos: 1.8 }) },
  level() {
    const R = cumR(), a = vault(R, -58, -76, 2.8, 9), b = vault(R, -124, -140, 2.8, 9);
    return {
      id: 'corazon', box: [-54, -250, 54, 18], routes: [R], drop: 7, far: 1,
      height(x, z) {
        const n = R.near(x, z), e = Math.max(0, n.d - n.w), cave = Math.max(smooth(-52, -58, z) * smooth(-82, -76, z), smooth(-118, -124, z) * smooth(-146, -140, z));
        let g = n.y + fbm(x * 0.22, z * 0.22, 3) * 0.5 * smooth(0.6, 3, n.d) * smooth(-205, -190, z);
        g += lerp(-34 * smooth(0, 16, e) - e * 0.4 + ridge(x * 0.07, z * 0.07) * 13 * smooth(2, 12, e), 10 * smooth(0, 6, e), cave);
        for (const [p, q] of LOSAS) g -= 20 * smooth(p + 0.8, p - 0.8, z) * smooth(q - 0.8, q + 0.8, z) * (1 - cave);
        return g - 0.5 * smooth(POOL6.r + 0.8, POOL6.r - 0.8, Math.hypot(x - POOL6.x, z - POOL6.z));
      },
      roof: (x, z) => a(x, z) ?? b(x, z),
      grass: (x, z) => 0.25 * smooth(0.6, 1.8, R.near(x, z).d) * smooth(-90, -50, z),
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.08, z * 0.08, 3); return mix(mix(C.pizarra, C.pizarra2, clamp(0.5 + f)), C.piedraMojada, 0.8 * smooth(1.8, 0.4, n.d) * smooth(1.2, 0.6, sl)); },
      pools: [{ ...POOL6, y: 55.05, id: 'cumbre', mirror: 'sol' }],
      props(b) {
        for (const [p, q] of LOSAS) for (let z = p - 1.4, i = 0; z > q + 0.6; z -= 2.75, i++) { const c = R.at(R.near(0, z).s), n = R.near(c.x, z); b.pad(n.x + (i % 2 ? 0.55 : -0.55), z, 1.45, n.y + 0.1 + (i % 2) * 0.12, 'losa', i); }
        b.scatter('roca', 80, 0.2, 24, { s: [0.5, 2.6], maxSlope: 4 });
        for (let i = 0; i < 22; i++) { const z = i < 11 ? -60 - i * 1.4 : -126 - (i - 11) * 1.2, n = R.near(0, z), q = R.at(n.s); b.add('hongo', q.x + (i % 2 ? 1 : -1) * (q.w - 0.4), q.z, { s: 0.6 + b.r(), v: i, r: i }); }
      },
    };
  },
  init(g) { g.kite.state = 'mano'; g.kite.lit = 0.6; g.flags.gigante = 0; g.thing('hilo', 0, 0, { on: false, r: 4 }); },
  beats: () => [
    { id: 'subir', max: 60, goal: [8, -72], done: g => g.p.z < -58 },
    { id: 'respiro', max: 45, goal: [4, -96], done: g => g.p.z < -88, enter(g) { g.flags.gigante = 1; g.emit('figura', { id: 'gigante' }); } },
    { id: 'losas', max: 60, goal: [-6, -128], done: g => g.p.z < -124, psy: psy(0.8, 0.8, 0.5, 0.65, 0.25) },
    { id: 'respiro2', max: 45, goal: [-2, -148], done: g => g.p.z < -144 },
    { id: 'losas2', max: 70, goal: [0, -198], done: g => g.p.z < -192, psy: psy(0.9, 0.95, 0.65, 0.8, 0.38), env: { rayos: 2.4 } },
    { id: 'cumbre', max: 45, goal: [0.4, -216.5], done: g => dist(g, POOL6.x, POOL6.z) < 5.2, env: { viento: 1 } },
    { id: 'soltar-o-aferrarse', max: 48, want: 'hilo', pull: false, enter(g) { g.inter.find(i => i.id === 'hilo')!.on = true; },
      tick(g) { const i = g.inter.find(q => q.id === 'hilo')!; i.x = g.p.x - Math.sin(g.p.yaw) * 0.6; i.z = g.p.z - Math.cos(g.p.yaw) * 0.6; i.y = g.p.y + 1; if (dist(g, POOL6.x, POOL6.z) < 1.9) g.touch(i); },
      done: g => g.touched('hilo') || g.p.z < -230.5, exit(g) { g.inter.find(i => i.id === 'hilo')!.on = false; if (g.touched('hilo')) { g.flags.solto = 1; g.kite.state = 'ido'; g.flags.kx = 6; g.emit('soltar'); } else { g.flags.solto = 0; g.emit('aferrar'); } } },
    { id: 'hacia-el-charco', max: 22, goal: [POOL6.x, POOL6.z], done: g => !g.flags.solto || dist(g, POOL6.x, POOL6.z) < 1.7 },
    { id: 'cruce', max: 5, pull: false, enter(g) { if (g.flags.solto) { g.p.vx = (POOL6.x - g.p.x) * 0.6; g.p.vz = (POOL6.z - g.p.z) * 0.6; } }, tick(g, dt) { g.carry = ease(g.carry, g.flags.solto ? -1.5 : 7, 0.9, dt) || 0.001; }, env: { niebla: 1 }, psy: psy(1, 1, 0.8, 0.9, 0.55) },
  ],
};

// ───────── 7 · las nubes ─────────
export const HOLE = { x: 0, z: -206, r: 3.4 };
const s7: SceneDef = {
  id: 'nubes', place: 'nube', veil: 'blanco', spawn: { x: 0, z: 4, yaw: 0, y: 2 },
  start: { psy: psy(1, 1, 0.8, 0.9, 0.62), env: env({ hora: 5, tormenta: 0.1, niebla: 1, viento: 0.1 }) },
  level() {
    const R = new Route([[0, 12, 0, 9], [4, -28, 1, 10], [-6, -62, 5, 11], [0, -96, 12, 12], [6, -132, 17, 15], [0, -165, 18, 22], [0, -195, 18, 22], [0, -226, 16, 14]]);
    return {
      id: 'nubes', kind: 'nube', box: [-64, -244, 64, 22], routes: [R], far: 1,
      height(x, z) { const n = R.near(x, z), e = Math.max(0, n.d - n.w), lump = ridge(x * 0.07, z * 0.07, 3); let g = n.y + lump * 1.6 * smooth(1, 8, n.d) + smooth(0, 10, e) * (2 + lump * 5) - smooth(12, 34, e) * 13; return g - 0.4 * smooth(4.2, 2.4, Math.hypot(x + 6, z + 158)) - 0.4 * smooth(HOLE.r + 1, HOLE.r - 1, Math.hypot(x - HOLE.x, z - HOLE.z)); },
      tint: (x, z) => mix(C.nube, C.nube2, clamp(0.4 + fbm(x * 0.06, z * 0.06, 3) * 1.3)), grass: () => 0,
      pools: [{ x: -6, z: -158, r: 3, y: 17.95, id: 'cielo', mirror: 'niño' }, { ...HOLE, y: 17.6, id: 'hueco', mirror: 'tormenta' }],
      props(b) { b.scatter('flor', 14, -16, -2, { s: [1, 1.8], where: (_x, z, n) => z < -100 && n.d > 1.5 }); },
    };
  },
  init(g) { g.grav = 0.32; flowers(g); g.kite.state = g.flags.solto ? 'ido' : 'mano'; g.flags.kx = 9; g.flags.figura = 0; g.kite.lit = 0.15; },
  beats: () => [
    { id: 'todo-se-deshace', max: 45, goal: [-6, -62], done: g => g.p.z < -44, enter(g) { g.flags.figura = 5; g.emit('silencio'); } },
    { id: 'asomar', max: 70, goal: [6, -132], done: g => g.p.z < -118, env: { niebla: 0.25, hora: 5.3 }, psy: psy(0.55, 0.5, 0.25, 0.4, 0.12), enter(g) { g.emit('asomar'); } },
    { id: 'llegar-arriba', max: 40, goal: [0, -164], done: g => g.p.z < -152, env: { niebla: 0.06, hora: 5.5 }, psy: psy(0.3, 0.2, 0, 0.12, 0), exit(g) { g.foxAt(9, -178); g.fox.pose = 'echado'; } },
    { id: 'nada-que-hacer', max: 55, pull: false, done: g => g.bt > 30 && g.p.z < -190, psy: psy(0.16, 0.1, 0, 0.05, 0) },
    { id: 'volver', max: 50, goal: [HOLE.x, HOLE.z], done: g => dist(g, HOLE.x, HOLE.z) < 2.2 || g.p.z < -222, enter(g) { g.foxTo(2, -202, 0); } },
    { id: 'caer-con-la-lluvia', max: 3.5, pull: false, enter(g) { g.emit('soltarse'); }, tick(g, dt) { g.carry = ease(g.carry, -3, 1, dt) || -0.001; } },
  ],
};

// ───────── 8 · la bajada ─────────
const bajA = () => new Route([[0, 12, 20, 6], [2, -22, 17, 7], [-5, -54, 12, 10], [3, -84, 7.2, 12], [0, -110, 4.4, 13], [-12, -138, 2.6, 8], [-17, -168, 1.4, 5], [-15, -206, 0.5, 4.5]]);
const bajB = () => new Route([[3, -110, 4.3, 9], [16, -132, 3.4, 9], [24, -158, 2.4, 10], [26, -186, 2, 9], [24, -210, 2, 7]]);
const arroyo8: Stream = { speed: 2, pts: [[-46, -44, 15.5, 1.6], [-26, -58, 11.4, 1.6], [-10, -72, 8.2, 1.7], [4, -90, 5.6, 2], [26, -104, 3.8, 2.2], [58, -116, 1.4, 2.6]] };
const s8: SceneDef = {
  id: 'bajada', place: 'sierra', veil: 'blanco', spawn: { x: 0, z: 4, yaw: 0, y: 13 },
  start: { psy: psy(0.2, 0.14, 0, 0.1), env: env({ hora: 6.1, tormenta: 0.12, gota: 0.12, niebla: 0.3, viento: 0.2, mojado: 0.9 }) },
  level() {
    const A = bajA(), B = bajB(), rain = (x: number, z: number) => smooth(7, 13, x) * smooth(-112, -124, z);
    return {
      id: 'bajada', box: [-60, -216, 60, 20], routes: [A, B], streams: [arroyo8], far: 1, rainAt: (x, z) => Math.max(0.1, rain(x, z)),
      height(x, z) { const n = nearAll([A, B], x, z), e = Math.max(0, n.d - n.w); return carve(n.y + fbm(x * 0.07, z * 0.07) * 1.8 * smooth(1, 10, n.d) + smooth(0, 26, e) * (13 + ridge(x * 0.04, z * 0.04) * 18), arroyo8, x, z, 1); },
      grass: (x, z) => { const n = nearAll([A, B], x, z); return smooth(0, 1.4, streamDist(arroyo8, x, z).d - 2) * (0.4 + 0.6 * smooth(0.5, 2, n.d)) * (1 - smooth(5, 18, n.d - n.w)); },
      tint: (x, z, _y, sl, n) => { const f = fbm(x * 0.06, z * 0.06, 3); let c = mix(C.lavado, C.pasto, clamp(0.5 + f)); c = mix(c, C.tierra, 0.6 * smooth(1.5, 0.3, n.d)); return mix(c, C.roca, smooth(0.6, 1.1, sl)); },
      props(b) {
        for (const [x, z] of [[0.6, -84.6], [0.9, -86.5], [0.2, -88.3]]) b.pad(x, z, 0.75, b.lv.waterAt(x, z) !== null ? b.lv.waterAt(x, z)! + 0.28 : b.lv.ground(x, z) + 0.15, 'piedra');
        b.add('cascada', -27, -57.5, { s: 1, r: 0.9 }); b.add('humo', -15, -214, { s: 1, id: 'humo' });
        b.scatter('roca', 60, 0, 30, { s: [0.4, 2.2], maxSlope: 2 }); b.scatter('pampa', 70, -10, 6, { s: [0.7, 1.4], where: (_x, _z, n) => n.d > 1.8 });
        b.scatter('molle', 60, 1, 24, { s: [0.8, 1.6], solid: 0.35, where: (_x, z) => z < -120 }); b.scatter('tabaquillo', 46, 0, 20, { s: [0.7, 1.4], solid: 0.3 });
        b.scatter('flor', 40, -11, 0, { where: (_x, _z, n) => n.d > 1.2 });
      },
    };
  },
  init(g) { g.grav = 0.1; flowers(g); g.kite.state = g.flags.solto ? 'libre' : 'mano'; g.flags.kx = 5; g.kite.lit = 0; g.foxAt(3, -60); },
  beats: () => [
    { id: 'caer-despacio', max: 16, pull: false, done: g => g.p.ground, exit(g) { g.grav = 1; } },
    { id: 'lavado', max: 90, goal: [0, -108], done: g => g.p.z < -102, tick(g) { if (g.fox.z > g.p.z - 9) g.foxTo(4, Math.max(-104, g.p.z - 16), 1); }, exit(g) { g.foxTo(24, -150, 1); } },
    { id: 'humo-o-lluvia', max: 100, goal: [-15, -204], tick(g) { if (g.fox.x > 20) g.fox.pose = 'salta'; }, done: g => g.p.z < -160,
      exit(g) { g.flags.lluvia = g.p.x > 6 ? 1 : 0; g.emit(g.flags.lluvia ? 'elige-lluvia' : 'elige-humo'); } },
    { id: 'seguir', max: 24, pull: false, done: g => g.flags.lluvia ? g.bt > 20 : g.p.z < -186 || g.bt > 12, tick(g) { if (g.flags.lluvia && g.fox.pose === 'salta' && dist(g, g.fox.x, g.fox.z) > 9) g.foxTo(g.p.x + 2, g.p.z - 3, 1); } },
  ],
};

// ───────── 9 · el claro, otra vez ─────────
const s9: SceneDef = {
  id: 'vuelta', place: 'claro', veil: 'papel', spawn: { x: 1, z: 58, yaw: 0 },
  start: { psy: psy(0.08, 0.05, 0, 0.03), env: env({ hora: 6.35, niebla: 0.3, viento: 0.08, mojado: 0.6 }) },
  level: () => claro(true),
  init(g) {
    const f = g.flags; f.fuego = 1; f.botitas = 0; f.figura = 0; g.kite.state = f.solto ? 'libre' : 'roto'; f.kx = -4; g.ending = null; g.adult = 0;
    if (f.lluvia) {
      g.ending = 'lluvia'; g.adult = 1; g.sit = 1; f.botitas = 1; g.p.x = 1.2; g.p.z = 1.35; g.p.y = g.level.floor(1.2, 1.35); g.p.yaw = 0.35; g.p.pitch = -0.2;
      Object.assign(g.env, { tormenta: 0.42, gota: 0.6, mojado: 1, hora: 6.6 }); Object.assign(g.envT, g.env); g.foxAt(-1.9, -1.7); g.fox.pose = 'duerme'; g.forceEyes = 0;
    } else { g.foxAt(-1.9, -1.7); g.fox.pose = 'duerme'; }
    g.thing('botas', 1.75, 0.75, { r: 2.6, on: !f.lluvia, y: 0.4 }); g.thing('charco', POOL0.x, POOL0.z, { r: 2.9, again: true, y: 0.1 }); g.thing('zorro', -1.9, -1.7, { r: 2.3, again: true });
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
      { id: 'elegir', max: 70, want: 'botas', pull: false, done: q => q.touched('botas') || (q.idle > 13 && q.bt > 9 && near(q) < 7) || q.p.z < -40,
        exit(q) { if (q.touched('botas')) { q.ending = 'botas'; q.flags.botitas = 1; q.emit('crecer'); } else { q.ending = 'fuego'; q.emit('quedarse'); } } },
      { id: 'cambio', max: 9, pull: false, tick(q, dt) { if (q.ending === 'botas') { q.adult = clamp(q.adult + dt / 7); } else if (near(q) < 7) q.sit = ease(q.sit, 1, 0.8, dt); }, exit(q) { if (q.ending === 'botas') q.adult = 1; else q.flags.figura = 6; } },
      { id: 'verse', max: 17, goal: [POOL0.x - 1.2, POOL0.z + 2.2], pull: g.ending !== 'fuego', done: q => q.ending === 'botas' && q.bt > 9 && q.p.z < -14,
        tick(q, dt) { if (q.ending === 'botas' && dist(q, POOL0.x, POOL0.z) < 3.6 && q.idleLook > 4) { const dx = POOL0.x - q.p.x, dz = POOL0.z - q.p.z; q.p.yaw = ease(q.p.yaw, Math.atan2(-dx, -dz), 0.9, dt); q.p.pitch = ease(q.p.pitch, -0.6, 0.6, dt); } } },
      { id: 'amanece', max: 34, goal: [0, -100], env: { hora: 7.1, niebla: 0.2 }, done: q => q.ending === 'botas' && q.p.z < -80 },
    ] as Beat[];
  },
};

export const SCENES: SceneDef[] = [s0, s1, s2, s3, s4, s5, s6, s7, s8, s9];
