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
