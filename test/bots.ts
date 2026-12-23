import { angDiff, rng } from '../src/core/math';
import { Game, NOTHING, type Input } from '../src/sim/game';

export type Bot = (g: Game, dt: number) => Input;
/** bot que camina hacia donde tira la cometa y toca lo que hace falta */
export function walker(o: { run?: number; end?: 'botas' | 'fuego' | 'lluvia'; suelta?: boolean; tunel?: boolean; slow?: number; look?: boolean } = {}): Bot {
  let was = false; const suelta = (i: Input, ground: boolean) => { if (ground && was) i.jump = false; was = i.jump; return i; };
  return (g) => {
    const i: Input = { ...NOTHING }, b = g.beat, p = g.p;
    if (g.sit > 0.5 || g.leaving) return i;
    let goal = b.goal, target: [number, number] | null = null;
    const seek = (id: string) => { const q = g.inter.find(k => k.id.startsWith(id) && k.on && !k.done); if (q) target = [q.x, q.z]; };
    if (g.scene.id === 'vuelta' && b.id === 'elegir') { if (o.end === 'fuego') return i; seek('botas'); }
    else if (b.id === 'soltar-o-aferrarse') { if (o.suelta) { i.touch = Math.floor(g.t * 4) % 2 === 0; return i; } target = [0, -240]; }
    else if (b.id === 'humo-o-lluvia' && o.end === 'lluvia') goal = [26, -186];
    else if (b.want === 'ojos') { i.eyes = true; return i; }
    else if (b.want) seek(b.want);
    if (b.id === 'filo-o-tunel' && o.tunel && p.z > -100) goal = [-13, -122];
    let dx = 0, dz = 0;
    if (target) { dx = target[0] - p.x; dz = target[1] - p.z; } else if (goal) { const d = g.guide(goal); dx = d.x; dz = d.z; if (o.tunel && p.z < -86 && p.z > -100 && b.id === 'filo-o-tunel' || o.end === 'lluvia' && b.id === 'humo-o-lluvia') { dx = goal[0] - p.x; dz = goal[1] - p.z; } } else return i;
    const want = Math.atan2(-dx, -dz); i.dyaw = Math.max(-0.12, Math.min(0.12, angDiff(p.yaw, want)));
    if (o.look !== false) i.dpitch = (0 - p.pitch) * 0.05;
    const dist = Math.hypot(dx, dz);
    if (!target || dist > 1.0) i.mz = Math.abs(angDiff(p.yaw, want)) < 1.2 ? -1 : 0;
    if (o.slow && Math.sin(g.t * 0.35) > 1 - 2 * o.slow) i.mz = 0;
    i.run = (o.run ?? 0) > 0.5;
    // salta si adelante falta el suelo o hay un escalón
    const f = 1.1, ax = p.x - Math.sin(p.yaw) * f, az = p.z - Math.cos(p.yaw) * f, ah = g.level.floor(ax, az, p.y + 0.6);
    if (i.mz && (ah < p.y - 1.2 || g.level.waterAt(ax, az) !== null && ah < p.y + 1)) i.jump = true;
    if (!p.ground) i.jump = true;
    if (target && g.hot && b.want && g.hot.id.startsWith(b.want)) i.touch = true;
    return suelta(i, p.ground);
  };
}
/** dedos al azar: cambia de idea todo el tiempo */
export function chaos(seed: number): Bot {
  const r = rng(seed); let cur: Input = { ...NOTHING }, until = 0; const lazy = r();
  return g => {
    if (g.total > until) {
      until = g.total + r() * 4;
      const go = r() > lazy * 0.5;
      cur = { mx: go ? r() * 2 - 1 : 0, mz: go ? r() * 1.6 - 1.2 : 0, run: r() > 0.5, jump: r() > 0.7, touch: r() > 0.6, eyes: r() > 0.9, dyaw: r() > 0.6 ? (r() - 0.5) * 0.12 : 0, dpitch: (r() - 0.5) * 0.02 };
    }
    return cur;
  };
}
export function play(bot: Bot, o: { seed?: number; dt?: number; from?: number; limit?: number; flags?: Record<string, number>; each?: (g: Game) => void } = {}) {
  const g = new Game(o.seed ?? 1, o.from ?? 0, undefined, o.flags), dt = o.dt ?? 1 / 30, times: Record<string, number> = {}, limit = o.limit ?? 3600;
  while (!g.over && g.total < limit) {
    g.step(dt, bot(g, dt)); times[g.scene.id] = (times[g.scene.id] ?? 0) + dt; o.each?.(g); g.events.length = 0;
    const p = g.p; if (!Number.isFinite(p.x + p.y + p.z + p.yaw + g.kite.x)) throw new Error('NaN en ' + g.scene.id + '/' + g.beat.id);
  }
  return { g, times };
}

/** cosas que cualquiera se pararía a mirar, en el orden en que aparecen: [escena/momento, nombre, qué mira, opciones] */
type Mira = { t: string; n: string; a: (g: Game) => [number, number, number]; en?: [x: number, z: number, d: number]; si?: (g: Game) => boolean; dur?: number; antes?: boolean; tol?: number; fin?: string; /** no mueve la vista: mira lo que el cuento muestra solo */ libre?: boolean };
const suelo = (g: Game, x: number, z: number, y = 0): [number, number, number] => [x, g.level.floor(x, z) + y, z], zorro = (g: Game): [number, number, number] => [g.fox.x, g.fox.y + 0.35, g.fox.z], cometa = (g: Game, y = 0): [number, number, number] => [g.kite.x, g.kite.y + y, g.kite.z];
const tocado = new WeakMap<Game, Map<string, number>>();
/** segundos desde que se tocó algo; -1 si todavía no */
const hace = (g: Game, id: string) => { let m = tocado.get(g); if (!m) tocado.set(g, m = new Map()); const k = g.scene.id + id; if (!g.touched(id)) return -1; if (!m.has(k)) m.set(k, g.total); return g.total - m.get(k)!; };
const solo = (t: string, n: string, si: (g: Game) => boolean, o: Partial<Mira> = {}): Mira => ({ t, n, a: g => delante(g, 5, 0), si, dur: 0.4, libre: true, ...o });
const delante = (g: Game, d: number, y: number): [number, number, number] => [g.p.x, g.p.y + g.p.eye + y, g.p.z - d];
const MIRADAS: Mira[] = [
  { t: 'claro/algo-no-encaja', n: 'claro', a: g => suelo(g, -0.6, -6, 1.5), si: g => g.bt > 2.2 }, { t: 'claro/algo-no-encaja', n: 'fogon-y-taza', a: g => suelo(g, 0.2, 0.4, 0.1), en: [-0.1, 3.3, 0.4] }, { t: 'claro/algo-no-encaja', n: 'botas', a: g => suelo(g, 1.75, 0.75, 0.3), en: [1.3, 2.3, 0.4] },
  { t: 'claro/algo-no-encaja', n: 'charco', a: g => suelo(g, 3.7, -3.2), en: [3.2, -0.5, 0.4] }, { t: 'claro/algo-no-encaja', n: 'cielo-arriba-del-charco', a: g => [3.9, g.p.y + 3.6, -9], en: [3.2, -0.5, 1] }, { t: 'claro/algo-no-encaja', n: 'cometa-atada', a: g => suelo(g, -2.7, -5, 1.6), en: [-1.6, 0.2, 0.5] }, solo('claro/tira', 'agarro-la-cometa', g => g.bt > 0.12),
  { t: 'sierra/huyen', n: 'pajaros', a: g => delante(g, 26, 9), si: g => g.bt > 3.4, dur: 2.4 }, { t: 'sierra/huyen', n: 'zorro-huye', a: zorro, si: g => Math.hypot(g.fox.x - g.p.x, g.fox.z - g.p.z) < 11, dur: 1.4 }, { t: 'sierra/duda', n: 'zorro-duda', a: zorro, si: g => g.bt > 3 }, { t: 'sierra/arroyo', n: 'piedras-del-arroyo', a: g => suelo(g, 0.3, -98, 0.2), si: g => g.p.z < -92.5 && g.p.ground }, { t: 'sierra/primeras-gotas', n: 'tormenta-cerca', a: g => delante(g, 20, 5), si: g => g.p.z < -150 }, { t: 'sierra/boca', n: 'boca-de-cueva', a: g => [0, 38.6, -250], si: g => g.p.z < -231 },
  { t: 'manos/la-mano', n: 'mano-pintada', a: g => suelo(g, 11.6, -31, 1.6), si: g => g.bt > 0.4 }, solo('manos/se-mueven', 'mi-mano-y-la-pintada', g => g.bt > 0.55), { t: 'manos/se-mueven', n: 'pinturas-caminan', a: g => suelo(g, 11.6, -31, 1.6), si: g => g.bt > 4 }, { t: 'manos/segunda-mira', n: 'animal-pintado', a: g => suelo(g, -14.4, -71, 1.6), si: g => hace(g, 'panel1') > 1, dur: 1.6 }, { t: 'manos/tercera-mira', n: 'nube-pintada', a: g => suelo(g, 10, -116, 1.6), si: g => g.touched('panel2') && g.bt > 5 }, { t: 'manos/salida', n: 'afuera-llueve', a: g => [0, 3.2, -176], si: g => g.p.z < -150 },
  { t: 'cornisa/filo-o-tunel', n: 'tunel-o-filo', a: () => [-3, 19.5, -106], si: g => g.p.z < -88 }, { t: 'cornisa/filo-o-tunel', n: 'salto', a: () => [12.6, 22.4, -146], si: g => g.p.z < -133.5 && g.p.ground },
  { t: 'refugio/correr', n: 'arbol-inmenso', a: g => suelo(g, 0, -90.5, 5), si: g => g.p.z < -60 }, { t: 'refugio/ramas', n: 'ramas', a: g => { const q = g.inter.find(k => k.id.startsWith('rama') && !k.done) ?? g.inter[0]; return suelo(g, q.x, q.z, 0.1); }, en: [3.2, -78.0, 0.5], tol: 0.25, dur: 1 }, solo('refugio/ramas', 'junto-una-rama', g => ['rama0', 'rama1', 'rama2'].some(i => { const h = hace(g, i); return h > 0.75 && h < 1.4; })), { t: 'refugio/baja-el-rayo', n: 'rayo-por-el-hilo', a: g => cometa(g, 2.6), si: g => g.bt > 0.1, dur: 2.6, tol: 0.7 }, { t: 'refugio/baja-el-rayo', n: 'cometa-encendida', a: g => cometa(g, -0.7), si: g => g.bt > 4.5, tol: 0.7 }, solo('refugio/abrigo', 'dejo-la-leña', g => g.bt > 0.4), { t: 'refugio/abrigo', n: 'la-cometa-prende-la-leña', a: g => suelo(g, 0, -83, 0.9), si: g => g.bt > 1.9, dur: 0.6, tol: 0.7 }, { t: 'refugio/abrigo', n: 'me-caliento-las-manos', a: g => suelo(g, 0.1, -83, 0.35), si: g => g.bt > 7, dur: 0.8 }, { t: 'refugio/abrigo', n: 'zorro-se-sacude', a: zorro, si: g => g.bt > 8.6, dur: 1.4 }, { t: 'refugio/abrigo', n: 'zorro-se-echa', a: g => { const z = zorro(g); return [z[0] * 0.6, z[1] + 0.1, (z[2] - 83) / 2]; }, si: g => g.bt > 16 },
  { t: 'adentro/alguien', n: 'alguien-y-su-reflejo', a: () => [0, 1.6, -116], si: g => g.p.z < -100, antes: true }, solo('adentro/alguien', 'toco-a-alguien', g => hace(g, 'grande') > 1), solo('adentro/levanta-la-cabeza', 'toco-a-alguien', g => hace(g, 'grande') > 1 && hace(g, 'grande') < 2.6), solo('adentro/levanta-la-cabeza', 'me-mira', g => g.bt > 9), solo('adentro/la-nube-se-abre', 'la-nube-se-abre', g => g.bt > 1.8),
  { t: 'corazon/soltar-o-aferrarse', n: 'charco-con-sol', a: g => suelo(g, 0, -221), si: g => g.bt > 1, antes: true }, { t: 'corazon/soltar-o-aferrarse', n: 'tormenta-arriba', a: g => cometa(g), si: g => g.bt > 3, antes: true }, { t: 'corazon/hacia-el-charco', n: 'suelto-la-cometa', a: g => suelo(g, 0, -219.4, -0.2), si: g => g.bt > 0.7, tol: 0.4, dur: 0.8 }, { t: 'corazon/hacia-el-charco', n: 'la-cometa-sube', a: g => cometa(g), si: g => g.bt > 2.6, tol: 0.7, dur: 1 }, solo('corazon/cruce', 'la-tormenta-del-otro-lado', g => g.flags.otro > 3.4), solo('corazon/cruce', 'mar-de-nubes', g => g.flags.otro > 6.4),
  { t: 'nubes/asomar', n: 'tormenta-chiquita', a: () => [0, 31, 9], si: g => g.p.z < -52 }, { t: 'nubes/nada-que-hacer', n: 'reflejo-en-la-cima', a: g => suelo(g, -6, -158), en: [-3.4, -155.6, 0.7] }, { t: 'nubes/nada-que-hacer', n: 'zorro-descansa', a: zorro, en: [5.2, -173.2, 0.6] }, { t: 'nubes/volver', n: 'tormenta-abajo', a: g => suelo(g, 0, -206), si: g => g.p.z < -201.5 }, solo('nubes/caer-con-la-lluvia', 'sierras-abajo', g => g.bt > 5.7),
  { t: 'bajada/caer-despacio', n: 'caer-despacio', a: g => delante(g, 20, -9), si: g => g.bt > 1.5, dur: 1 }, { t: 'bajada/humo-o-lluvia', n: 'humo-a-lo-lejos', a: g => [-40, g.p.y + 16, -190], si: g => g.p.z < -101.6 }, { t: 'bajada/humo-o-lluvia', n: 'nubecita-que-llueve', a: g => [24, g.p.y + 8, -157], si: g => g.p.z < -102 },
  { t: 'vuelta/llegar', n: 'el-mismo-claro', a: g => suelo(g, -0.6, -6, 1.5), si: g => g.p.z < 6.8 }, { t: 'vuelta/elegir', n: 'zorro-junto-al-fuego', a: g => { const z = zorro(g); return [z[0] * 0.6, z[1], z[2] * 0.6]; }, en: [-0.4, 2.6, 0.5] }, { t: 'vuelta/elegir', n: 'charco-igual-al-cielo', a: g => suelo(g, 3.7, -3.2), en: [3.2, -0.5, 0.5] }, { t: 'vuelta/elegir', n: 'botas-otra-vez', a: g => suelo(g, 1.75, 0.75, 0.3), en: [1.3, 2.3, 0.5] },
  solo('vuelta/cambio', 'mis-manos', g => g.ending === 'botas' && g.bt > 2.2), solo('vuelta/cambio', 'mis-manos-crecen', g => g.ending === 'botas' && g.bt > 5.5), solo('vuelta/cambio', 'mis-botas', g => g.ending === 'botas' && g.bt > 8.4), { t: 'vuelta/verse', n: 'reflejo-grande', a: g => suelo(g, 3.7, -3.2), en: [3.1, -0.3, 0.6] }, { t: 'vuelta/verse', n: 'botitas', a: g => suelo(g, 0.9, 0.6, 0.1), en: [1.6, 2.6, 0.7] }, { t: 'vuelta/verse', n: 'dos-junto-al-fuego', a: g => suelo(g, g.flags.dosX, g.flags.dosZ, 1.0), si: g => g.bt > 6, fin: 'fuego' }, { t: 'vuelta/llueve-igual', n: 'salta-bajo-la-lluvia', a: g => suelo(g, 3.7, -3.2), en: [3.0, -0.5, 0.5], si: g => g.sit < 0.02, fin: 'lluvia', dur: 3 }, { t: 'vuelta/amanece', n: 'suben-con-las-chispas', a: g => suelo(g, g.flags.dosX, g.flags.dosZ, 2.6), si: g => g.bt > 3.5, fin: 'fuego' }, { t: 'vuelta/amanece', n: 'sale-el-sol', a: g => [g.p.x + 4.5, g.p.y + g.p.eye + 4.6, g.p.z - 19.5], en: [1.2, 3.4, 0.8], si: g => g.bt > 13, antes: true },
];
/** momentos que se ven igual que el anterior: ahí no hace falta otra foto */
const REPETIDOS = ['manos/segunda', 'manos/tercera'];
export type Curioso = Bot & { foto: string | null; mira(t: string): boolean };
/** juega como alguien que se detiene a mirar; cuando algo ya está bien encuadrado, lo avisa en `foto` */
export function curioso(o: Parameters<typeof walker>[0] = {}): Curioso {
  const base = walker(o), hechas = new Set<Mira>(), pide = MIRADAS.map(m => m.t); let cur: Mira | null = null, fijo = 0, desde = 0, avisada: Mira | null = null;
  const bot = ((g, dt) => {
    const t = g.scene.id + '/' + g.beat.id, p = g.p; if (cur && cur.t !== t) cur = null;
    if (!cur) { const m = MIRADAS.find(q => q.t === t && !hechas.has(q) && (!q.fin || q.fin === o.end) && !(o.end === 'fuego' && (t === 'vuelta/verse' && !q.fin || q.n === 'botas-otra-vez'))); if (m && (!m.si || m.si(g))) { cur = m; fijo = 0; desde = g.total; hechas.add(m); } }
    if (!cur || g.eyes > 0.5) { const i = base(g, dt), q = MIRADAS.find(k => k.t === t && !hechas.has(k) && (k.en || k.antes)); if (q) i.touch = false; if (q?.antes) i.mz = 0; return i; }
    if (cur.libre) { fijo += dt; if (fijo > cur.dur! * 0.6 && avisada !== cur) { avisada = cur; bot.foto = cur.n; } if (fijo > cur.dur!) cur = null; return { ...NOTHING }; }
    const i: Input = { ...NOTHING }; if (cur.en) { const dx = cur.en[0] - p.x, dz = cur.en[1] - p.z, d = Math.hypot(dx, dz); if (d > cur.en[2] && g.total - desde < 9) { const w = Math.atan2(-dx, -dz), e = angDiff(p.yaw, w); i.dyaw = Math.max(-0.12, Math.min(0.12, e)); i.dpitch = -p.pitch * 0.05; i.mz = Math.abs(e) < 0.6 ? -1 : 0; fijo = 0; return i; } }
    const [x, y, z] = cur.a(g), dx = x - p.x, dz = z - p.z, ey = angDiff(p.yaw, Math.atan2(-dx, -dz)), ep = Math.max(-1.2, Math.min(1.2, Math.atan2(y - p.y - p.eye, Math.hypot(dx, dz)))) - p.pitch; i.dyaw = ey * 0.16; i.dpitch = ep * 0.16;
    if (Math.abs(ey) + Math.abs(ep) < (cur.tol ?? 0.12)) fijo += dt; const D = cur.dur ?? 2.4; if (fijo > D * 0.6 && avisada !== cur) { avisada = cur; bot.foto = cur.n; } if (fijo > D || g.total - desde > 14) cur = null; return i;
  }) as Curioso;
  bot.foto = null; bot.mira = t => pide.includes(t) || REPETIDOS.includes(t); return bot;
}
