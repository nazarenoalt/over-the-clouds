import { angDiff, clamp, ease, lerp, noise, rng, smooth, type Rng } from '../core/math';
import { Level, type LevelDef } from './level';
import { SCENES } from './scenes';

/** Los cinco valores de deformación que comparten todas las superficies. */
export interface Psy { respira: number; fluye: number; curva: number; separa: number; deshace: number }
/** `fin`: dónde termina, si cae en algo */
export interface Rayo { x: number; y: number; z: number; t: number; power: number; seed: number; fin?: [number, number, number] }
export interface Env { tormenta: number; hora: number; niebla: number; viento: number; frente: number; rayos: number; mojado: number; gota: number }
export interface Input { mx: number; mz: number; run: boolean; jump: boolean; touch: boolean; eyes: boolean; dyaw: number; dpitch: number }
export const NOTHING: Input = { mx: 0, mz: 0, run: false, jump: false, touch: false, eyes: false, dyaw: 0, dpitch: 0 };

export type Ev = { t: string; x?: number; y?: number; z?: number; id?: string; v?: number };
/** `arrima`: al tocarlo, un paso solo hasta quedar a esa distancia: la mano tiene que llegar */
export interface Interact { id: string; x: number; y: number; z: number; r: number; on: boolean; done: boolean; again?: boolean; arrima?: number }

export interface Beat {
  id: string;
  /** toda espera tiene límite, en segundos */
  max: number;
  done?(g: Game): boolean;
  enter?(g: Game): void;
  tick?(g: Game, dt: number): void;
  exit?(g: Game): void;
  /** hacia dónde tira la cometa */
  goal?: [number, number];
  /** el tirón a quien no hace nada; false = se deja mirar */
  pull?: boolean;
  psy?: Partial<Psy>; env?: Partial<Env>;
  /** toque pendiente: lo que puede pedir una ayuda */
  want?: string;
}
export interface SceneDef {
  id: string; level(g: Game): LevelDef; beats(g: Game): Beat[];
  spawn: { x: number; z: number; yaw: number; y?: number };
  start: { psy: Psy; env: Env };
  /** color del paso entre escenas; `salida`, si se va de otro color que como llegó */
  veil: 'negro' | 'blanco' | 'papel'; salida?: 'negro' | 'blanco' | 'papel';
  init?(g: Game): void;
  place: 'claro' | 'sierra' | 'cueva' | 'bosque' | 'adentro' | 'nube' | 'cumbre';
}

export class Player {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0; yaw = 0; pitch = 0;
  ground = true; eye = 1.15; bob = 0; step = 0; shelter = 0; inWater = false; air = 0; speed = 0; land = 0;
}

export type PoseZorro = 'pie' | 'echado' | 'sacude' | 'duerme' | 'salta' | 'sentado';
export const WALK = 2.5, RUN = 4.9;

export class Game {
  rng: Rng; idx = 0; scene!: SceneDef; level!: Level; beats: Beat[] = []; bi = 0; bt = 0; t = 0; total = 0;
  p = new Player();
  psy!: Psy; psyT!: Psy; env!: Env; envT!: Env;
  kite = { state: 'atado' as 'atado' | 'mano' | 'ido' | 'roto' | 'libre', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lit: 0, tension: 0 };
  fox = { on: false, x: 0, y: 0, z: 0, yaw: 0, sp: 0, tx: 0, tz: 0, run: 0, pose: 'pie' as PoseZorro, t: 0, wet: 0, luego: null as PoseZorro | null, mira: null as number | null };
  flags: Record<string, number> = {};
  inter: Interact[] = []; hot: Interact | null = null;
  events: Ev[] = [];
  eyes = 0; eyesT = 0; forceEyes = 0; eyesTime = 0;
  veil = 1; leaving = false; over = false; ending: 'botas' | 'fuego' | 'lluvia' | null = null;
  idle = 0; idleLook = 0; hint: string | null = null; adult = 0; sit = 0;
  /** segundos de tormenta vivida afuera y de refugio */
  lived = 0; sheltered = 0;
  bolts: Rayo[] = [];
  boltT = 8; grav = 1;
  /** velocidad vertical impuesta (caer al charco, volar con la cometa) */
  carry = 0;
  private safe = { x: 0, y: 0, z: 0 }; private lift: null | { t: number; dur: number; alto: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number } = null;
  /** 0..1 mientras trepa un borde con las manos */
  trepa = 0; private contra = 0;
  private arrimo: null | { x: number; z: number; d: number; t: number } = null;
  falls = 0; private tiron = 0; private borde = 0; private best = 1e9; private stuck = 0; pulling = 0; ghost = 0;
  private jumpWas = false; private jumpBuf = 0; private coyote = 0; private touchBuf = 0;

  constructor(seed = 1, start = 0, public onLevel?: (g: Game) => void, flags: Record<string, number> = {}) {
    this.rng = rng(seed);
    // Empezar por la mitad: se asume lo que ya habría pasado.
    if (start > 0) this.flags.cometa = 1;
    Object.assign(this.flags, flags);
    this.load(start);
  }

  emit(t: string, o: Partial<Ev> = {}) { if (this.events.length < 200) this.events.push({ t, ...o }); }

  load(i: number) {
    this.idx = i; this.scene = SCENES[i]; this.t = 0;
    this.inter = []; this.hot = null; this.fox.on = false; this.fox.pose = 'pie'; this.fox.wet = 0; this.fox.luego = null; this.fox.mira = null; this.arrimo = null; this.bolts = []; this.boltT = 6; this.lift = null; this.eyesT = 0; this.forceEyes = 0; this.sit = 0; this.grav = 1; this.carry = 0;
    this.level = new Level(this.scene.level(this), 11 + (this.scene.place === 'claro' ? 0 : i) * 13); // el claro del final es, piedra por piedra, el del principio
    const s = this.scene.spawn, p = this.p;
    p.x = s.x; p.z = s.z; p.yaw = s.yaw; p.pitch = 0; p.vx = p.vy = p.vz = 0;
    p.y = s.y !== undefined ? this.level.floor(s.x, s.z) + s.y : this.level.floor(s.x, s.z); p.ground = s.y === undefined;
    this.safe = { x: p.x, y: this.level.floor(p.x, p.z), z: p.z };
    this.psy = { ...this.scene.start.psy }; this.psyT = { ...this.psy };
    this.env = { ...this.scene.start.env }; this.envT = { ...this.env };
    if (this.flags.cometa && this.kite.state === 'atado') this.kite.state = 'mano';
    this.kite.x = p.x; this.kite.y = p.y + 4; this.kite.z = p.z - 4; this.kite.vx = this.kite.vy = this.kite.vz = 0;
    this.scene.init?.(this);
    this.beats = this.scene.beats(this); this.bi = -1; this.leaving = false; this.veil = 1;
    this.onLevel?.(this);
    this.emit('escena', { id: this.scene.id, v: i });
    this.next();
  }

  get beat() { return this.beats[this.bi]; }
  private next() {
    if (this.bi >= 0) this.beat.exit?.(this);
    this.bi++; this.bt = 0; this.best = 1e9; this.stuck = 0; this.tiron = 0; this.hint = null;
    if (this.bi >= this.beats.length) { this.bi = this.beats.length - 1; this.leaving = true; this.emit('salir'); return; }
    const b = this.beat;
    if (b.psy) Object.assign(this.psyT, b.psy);
    if (b.env) Object.assign(this.envT, b.env);
    b.enter?.(this); this.emit('tramo', { id: b.id });
  }

  thing(id: string, x: number, z: number, o: Partial<Interact> = {}) {
    const i: Interact = { id, x, z, y: this.level.ground(x, z) + 0.4, r: 2.4, on: true, done: false, ...o };
    this.inter.push(i); return i;
  }
  touched(id: string) { return !!this.inter.find(i => i.id === id)?.done; }
  touch(i: Interact) {
    if (i.done && !i.again) return;
    i.done = true; if (i.arrima && Math.hypot(i.x - this.p.x, i.z - this.p.z) < i.r + 0.6) this.arrimo = { x: i.x, z: i.z, d: i.arrima, t: 1.2 };
    this.emit('tocar', { id: i.id, x: i.x, y: i.y, z: i.z });
  }
  /** lo que el jugador no hizo, pasa igual */
  auto(id: string) { const i = this.inter.find(q => q.id === id); if (i && !i.done) this.touch(i); }

  bolt(x: number, y: number, z: number, power = 1, fin?: [number, number, number]) {
    this.bolts.push({ x, y, z, t: 0, power, seed: this.rng() * 1000, fin });
    this.emit('rayo', { x, y, z, v: power });
  }
  /** `luego`: qué hace al llegar, y hacia dónde se queda mirando */
  foxTo(x: number, z: number, run = 0, luego: PoseZorro | null = null, mira: number | null = null) { const f = this.fox; f.tx = x; f.tz = z; f.run = run; f.luego = luego; f.mira = mira; if (f.pose !== 'salta') f.pose = 'pie'; }
  foxAt(x: number, z: number) { const f = this.fox; f.on = true; f.x = f.tx = x; f.z = f.tz = z; f.y = this.level.floor(x, z); f.sp = 0; }

  step(dt: number, inp: Input) {
    if (this.over) return;
    this.t += dt; this.total += dt; this.bt += dt;
    // velo entre escenas
    if (this.leaving) {
      this.veil += dt / 2.6;
      if (this.veil >= 1) {
        this.veil = 1;
        if (this.idx + 1 >= SCENES.length) { this.over = true; this.emit('fin', { id: this.ending ?? 'fuego' }); return; }
        this.load(this.idx + 1); return;
      }
    } else this.veil = Math.max(0, this.veil - dt / 3.2);

    const moving = Math.hypot(inp.mx, inp.mz) > 0.1;
    this.idle = moving || inp.jump || inp.touch || inp.eyes ? 0 : this.idle + dt;
    this.idleLook = inp.dyaw || inp.dpitch ? 0 : this.idleLook + dt;

    this.walk(dt, inp, moving);
    this.moveKite(dt); this.moveFox(dt);

    // ojos
    this.eyesT = Math.max(inp.eyes ? 1 : 0, this.forceEyes);
    this.eyes = clamp(this.eyes + Math.sign(this.eyesT - this.eyes) * dt / (this.eyesT ? 1.5 : 1.1));
    if (Math.abs(this.eyes - this.eyesT) < 0.02) this.eyes = this.eyesT;
    this.eyesTime = this.eyes > 0.9 ? this.eyesTime + dt : 0;

    // cosas tocables
    this.hot = null; let bd = 1e9; const p = this.p, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const i of this.inter) {
      if (!i.on || (i.done && !i.again)) continue;
      const dx = i.x - p.x, dz = i.z - p.z, d = Math.hypot(dx, dz);
      if (d > i.r) continue;
      const facing = d < 0.9 ? 1 : (dx * fx + dz * fz) / d;
      if (facing < 0.35) continue;
      const q = d + (1 - facing) * 2; if (q < bd) { bd = q; this.hot = i; }
    }
    this.touchBuf = inp.touch ? 0.25 : this.touchBuf - dt;
    if (this.touchBuf > 0 && this.hot) { this.touch(this.hot); this.touchBuf = 0; }
    else if (inp.touch && !this.hot) this.emit('palma', { x: p.x + fx, y: p.y + 1, z: p.z + fz });

    // tramo de historia
    const b = this.beat;
    if (!this.leaving) {
      b.tick?.(this, dt);
      if (b.goal) {
        const d = Math.hypot(b.goal[0] - p.x, b.goal[1] - p.z);
        if (d < this.best - 0.5) { this.best = d; this.stuck = 0; } else this.stuck += dt;
      }
      // ayuda corta: sólo la tecla, sólo tras un buen rato
      this.hint = this.idx === 0 && this.t > 13 && !this.flags.movio ? 'mover'
        : this.borde > 9 ? 'saltar' : b.want && this.bt > 24 ? (b.want === 'ojos' ? 'ojos' : this.hot?.id.startsWith(b.want) ? 'tocar' : null) : null;
      if (moving) this.flags.movio = 1;
      if (b.done?.(this) || this.bt > b.max) this.next();
    }

    // valores compartidos: suben y bajan de a poco
    for (const k in this.psy) (this.psy as any)[k] = ease((this.psy as any)[k], (this.psyT as any)[k], 0.22, dt);
    for (const k in this.env) (this.env as any)[k] = ease((this.env as any)[k], (this.envT as any)[k], 0.25, dt);
    if (p.shelter > 0.5) this.sheltered += dt; else this.lived += dt * this.env.tormenta;

    // relámpagos: crecen y se apagan despacio, nunca destellan
    for (const q of this.bolts) q.t += dt;
    this.bolts = this.bolts.filter(q => q.t < 5);
    this.boltT -= dt * this.env.rayos;
    if (this.boltT < 0 && this.env.rayos > 0.05) {
      this.boltT = 7 + this.rng() * 9;
      const a = p.yaw + (this.rng() - 0.5) * 2.2, d = 130 + this.rng() * 160;
      this.bolt(p.x - Math.sin(a) * d, p.y + 70, p.z - Math.cos(a) * d, 0.5 + this.rng() * 0.5);
    }
  }

  private walk(dt: number, inp: Input, moving: boolean) {
    const p = this.p, L = this.level;
    p.yaw += inp.dyaw; p.pitch = clamp(p.pitch + inp.dpitch, -1.45, 1.45);

    if (this.lift) { // una ráfaga lo levanta y lo devuelve a tierra firme, o trepa un borde con las manos
      const l = this.lift, sube = l.alto < 1; l.t += dt / l.dur; const u = smooth(0, 1, l.t), h = sube ? smooth(0, 0.7, l.t) : u, d = sube ? smooth(0.3, 1, l.t) : u;
      p.x = lerp(l.x0, l.x1, d); p.z = lerp(l.z0, l.z1, d); p.y = lerp(l.y0, l.y1, h) + Math.sin(u * Math.PI) * l.alto;
      this.trepa = sube ? Math.sin(Math.min(1, l.t) * Math.PI) : 0;
      p.vx = p.vy = p.vz = 0; p.ground = false;
      if (l.t >= 1) { this.lift = null; this.trepa = 0; p.ground = true; p.y = this.level.floor(p.x, p.z, p.y + 0.3); this.emit('caer', { v: sube ? 0.12 : 0.3 }); }
      return;
    }

    if (this.carry) { p.y += this.carry * dt; p.ground = false; p.vx *= 0.96; p.vz *= 0.96; p.x += p.vx * dt; p.z += p.vz * dt; return; }

    let mx = inp.mx, mz = inp.mz; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    if (this.sit > 0.5) mx = mz = 0;
    const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw);
    p.inWater = false;
    const wy = L.waterAt(p.x, p.z);
    if (wy !== null && p.y < wy - 0.12) p.inWater = true;
    const sp = (inp.run ? RUN : WALK) * (p.inWater ? 0.62 : 1) * (this.eyes > 0.5 ? 0.6 : 1) * lerp(1, 1.12, this.adult);
    let wx = (mx * cs + mz * sn) * sp, wz = (-mx * sn + mz * cs) * sp;

    if (this.arrimo) { const a = this.arrimo, dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz); a.t -= dt; if (moving || a.t < 0 || d < a.d + 0.02) this.arrimo = null; else { const u = Math.min(1.9, (d - a.d) * 3.5) / d; wx = dx * u; wz = dz * u; } }

    // La cometa tira: a quien no hace nada, o a quien lleva mucho sin avanzar.
    const b = this.beat, goal = b?.goal; let pull = 0;
    if (goal && !this.leaving && this.sit < 0.5 && b.pull !== false && this.eyes < 0.5) {
      pull = smooth(10, 16, this.idle);
      // a quien da vueltas sin avanzar le da un tirón largo, pero sin sacarle el control del todo
      if (this.stuck > 24 && this.tiron <= 0) this.tiron = 11;
      if (this.tiron > 0) { this.tiron -= dt; pull = Math.max(pull, moving ? lerp(0.62, 1, smooth(36, 48, this.stuck)) : 0.9); }
    }
    this.pulling = ease(this.pulling, pull, 1.5, dt);
    if (this.pulling > 0.05 && goal) {
      const d = this.guide(goal), k = this.pulling * 2.1;
      wx = lerp(wx, d.x * k, this.pulling); wz = lerp(wz, d.z * k, this.pulling);
      if (this.idleLook > 5 && (d.x || d.z)) p.yaw += angDiff(p.yaw, Math.atan2(-d.x, -d.z)) * (1 - Math.exp(-0.9 * dt)), p.pitch = ease(p.pitch, 0.04, 0.6, dt); // ya en el lugar no gira: no hay hacia dónde
      this.ghost = this.stuck > 5 && pull > 0.9 ? 1 : 0;
      if (this.pulling > 0.6 && p.ground && L.def.drop !== undefined && L.floor(p.x + d.x * 1.3, p.z + d.z * 1.3, p.y + 0.5) < p.y - 2.4) { this.carryOver(); return; }
    } else this.ghost = 0;

    // ráfagas
    if (p.shelter < 0.3 && this.env.viento > 0.5 && !this.ghost) {
      const gust = Math.max(0, noise(this.t * 0.23, 5)) * (this.env.viento - 0.5) * 1.5;
      wx += gust * 0.8; if (moving) wz += gust * 0.4;
    }
    const acc = p.ground ? 9 : 2.6;
    p.vx = ease(p.vx, wx, acc, dt); p.vz = ease(p.vz, wz, acc, dt);

    // salto; con la cometa en la mano y viento, se flota
    this.jumpBuf = inp.jump && !this.jumpWas ? 0.16 : this.jumpBuf - dt; this.jumpWas = inp.jump; this.coyote = p.ground ? 0.14 : this.coyote - dt;
    const holds = this.kite.state === 'mano', wind = holds && p.shelter < 0.5 ? clamp(this.env.viento) : 0;
    if (this.jumpBuf > 0 && this.coyote > 0 && this.sit < 0.5) {
      p.vy = 4.7 + wind * 0.9; p.ground = false; this.jumpBuf = this.coyote = 0; this.emit('saltar', { v: wind });
    }
    const G = this.grav * (inp.jump || p.vy > 0 ? 11 - wind * 4.5 : 14 - wind * 6);
    if (!p.ground) { p.vy = Math.max(p.vy - G * dt, -24); p.air += dt; }

    // mover y chocar
    const tryMove = (nx: number, nz: number) => {
      if (this.ghost) { p.x = nx; p.z = nz; return true; }
      const [x0, z0, x1, z1] = L.def.box;
      if (nx < x0 + 1.5 || nx > x1 - 1.5 || nz < z0 + 1.5 || nz > z1 - 1.5) return false;
      const g = L.floor(nx, nz, p.y), d = Math.hypot(nx - p.x, nz - p.z) || 1e-6;
      if (g > p.y + 0.02 && (g - p.y) / d > 1.25 && g - p.y > (p.ground ? 0.02 : 0.45)) return false;
      if (p.ground && L.def.drop !== undefined) { const f = L.floor(nx + (nx - p.x) / d * 0.6, nz + (nz - p.z) / d * 0.6, p.y + 0.5); if (f < p.y - 1.05) { this.borde = Math.min(this.borde + dt * 2, 20); return false; } }
      if (p.ground && L.ground(nx, nz) >= g - 0.01) { // pendiente real, para no trepar paredes de a pasitos
        const a = L.ground(nx + (nx - p.x) / d * 0.6, nz + (nz - p.z) / d * 0.6); if (a - g > 0.6 * 1.35) return false;
      }
      const r = L.roofAt(nx, nz); if (r !== null && r - g < 1.35) return false;
      p.x = nx; p.z = nz; return true;
    };
    const dx = p.vx * dt, dz = p.vz * dt; this.borde = Math.max(0, this.borde - dt * 0.7);
    if (dx || dz) {
      if (!tryMove(p.x + dx, p.z + dz)) {
        const a = tryMove(p.x + dx, p.z), c = tryMove(p.x, p.z + dz);
        this.contra += dt; if (this.contra > (p.ground ? 0.18 : 0.04) && this.trepar(wx, wz)) return;
        if (!a) p.vx *= 0.3; if (!c) p.vz *= 0.3;
      } else this.contra = 0;
    }
    // si un salto queda corto, se agarra del borde y sube
    if (!p.ground && p.vy < -0.5 && moving && this.trepar(wx, wz)) return;
    if (!this.ghost) for (const s of L.solids) {
      const ex = p.x - s.x, ez = p.z - s.z, rr = s.r + 0.3, d2 = ex * ex + ez * ez;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += ex / d * (rr - d); p.z += ez / d * (rr - d); }
    }

    const fl = L.floor(p.x, p.z, p.y + 0.1), nr = L.near(p.x, p.z), vY = L.def.drop === undefined ? undefined : nr.y - L.def.drop;
    if (p.ground) {
      if (fl < p.y - 0.55) { p.ground = false; p.vy = 0; p.air = 0; }
      else p.y = ease(p.y, fl, 22, dt);
    } else {
      p.y += p.vy * dt;
      const r = L.roofAt(p.x, p.z); if (r !== null && p.y + 1.3 > r) { p.y = Math.min(p.y, Math.max(fl, r - 1.3)); p.vy = Math.min(p.vy, 0); }
      if (p.y <= fl && L.ground(p.x, p.z) > fl - 0.02 && L.slope(p.x, p.z) > 2.2) { // sobre una pared no hay dónde pararse: resbala
        const e = 0.5, gx = L.ground(p.x + e, p.z) - L.ground(p.x - e, p.z), gz = L.ground(p.x, p.z + e) - L.ground(p.x, p.z - e), gl = Math.hypot(gx, gz) || 1;
        p.y = fl; p.vy = Math.max(p.vy, -6); p.x -= gx / gl * 1.6 * dt; p.z -= gz / gl * 1.6 * dt; p.vx = ease(p.vx, 0, 6, dt); p.vz = ease(p.vz, 0, 6, dt);
      } else if (p.y <= fl && (vY === undefined || fl > vY)) { p.y = fl; p.ground = true; p.land = clamp(-p.vy / 9); this.emit('caer', { v: p.land }); p.vy = 0; p.air = 0; }
    }
    if (p.ground) {
      if (nr.d < nr.w * 0.95 && Math.abs(fl - nr.y) < 2.5) this.safe = { x: p.x, y: fl, z: p.z };
    }
    if (vY !== undefined && p.y < vY) {
      this.falls++;
      // la segunda vez el viento lo deja del otro lado
      if (this.falls % 2 === 0) this.carryOver();
      else { const n = L.near(this.safe.x, this.safe.z), q = L.def.routes[n.route].at(n.s - 0.5); this.liftTo(q.x, q.z); }
    }

    p.land = ease(p.land, 0, 6, dt);
    const roof = L.roofAt(p.x, p.z); const cover = (L.def.rainAt ? 1 - L.def.rainAt(p.x, p.z) : 0) * 0.7;
    p.shelter = ease(p.shelter, roof !== null ? 1 : cover, 1.6, dt);
    p.eye = lerp(1.15, 1.72, this.adult) * lerp(1, 0.62, this.sit);
    p.speed = Math.hypot(p.vx, p.vz);
    if (p.ground && p.speed > 0.4) {
      p.bob += (1.1 + p.speed * 0.68) * dt * lerp(1, 0.85, this.adult); // fase del paso: caminando, casi tres por segundo
      const s = Math.floor(p.bob); if (s !== p.step) { p.step = s; this.emit('paso', { x: p.x, y: p.y, z: p.z, v: p.speed, id: p.inWater ? 'agua' : undefined }); }
    }
  }

  /** un borde del sendero, hasta la altura del pecho, se trepa solo */
  private trepar(wx: number, wz: number) {
    const p = this.p, L = this.level, w = Math.hypot(wx, wz); if (w < 0.6 || this.sit > 0.5 || p.vy > 1.5) return false;
    for (const k of [0.6, 1, 1.4]) {
      const x = p.x + wx / w * k, z = p.z + wz / w * k, f = L.floor(x, z, p.y + 1.05), up = f - p.y; if (up < 0.15 || up > (p.ground ? 1.3 : 1.55)) continue;
      const n = L.near(x, z), g = L.floor(x + wx / w * 0.5, z + wz / w * 0.5, f + 0.5); if (n.d > n.w + 0.3 || Math.abs(g - f) > 0.65) continue;
      const r = L.roofAt(x, z); if (r !== null && r - f < 1.4) continue;
      this.contra = 0; this.lift = { t: 0, dur: 0.34 + up * 0.22, alto: 0.06, x0: p.x, y0: p.y, z0: p.z, x1: x, y1: f, z1: z }; this.emit('trepar', { v: up }); return true;
    }
    return false;
  }
  private liftTo(x: number, z: number) {
    const p = this.p; this.lift = { t: 0, dur: 2.4, alto: 5, x0: p.x, y0: p.y, z0: p.z, x1: x, y1: this.level.floor(x, z), z1: z }; this.emit('rafaga');
  }
  /** una ráfaga lo cruza hasta el próximo suelo firme */
  private carryOver() {
    const L = this.level, n = L.near(this.p.x, this.p.z), m = L.near(this.safe.x, this.safe.z), k = Math.abs(n.d) < 6 ? n : m, rt = L.def.routes[k.route];
    let s = k.s + 2;
    for (let i = 0; i < 20 && L.floor(rt.at(s).x, rt.at(s).z) < rt.at(s).y - 2; i++) s++;
    const q = rt.at(s + 0.6); this.liftTo(q.x, q.z);
  }

  /** dirección unitaria para ir hacia `goal` siguiendo el camino */
  guide(goal: [number, number], p: { x: number; z: number } = this.p) {
    const dx = goal[0] - p.x, dz = goal[1] - p.z, d = Math.hypot(dx, dz) || 1;
    if (d < 9) return d < 0.8 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d };
    const R = this.level.def.routes, n = this.level.near(p.x, p.z), r = R[n.route];
    const main = R[0], gs = r.near(goal[0], goal[1]).s, dir = gs >= n.s ? 1 : -1;
    let q = r.at(n.s + dir * 3.5);
    if (n.route > 0 && n.s > r.len - 4) q = main.at(main.near(p.x, p.z).s + 4);
    const ex = q.x - p.x, ez = q.z - p.z, e = Math.hypot(ex, ez) || 1;
    return { x: ex / e, z: ez / e };
  }

  private moveKite(dt: number) {
    const k = this.kite, p = this.p, t = this.total;
    if (k.state === 'roto') return;
    let tx: number, ty: number, tz: number, f = 3;
    if (k.state === 'mano') {
      // si no hay adónde ir, o ya llegamos, se corre a un costado: alumbra sin tapar
      const go = this.beat?.goal, near = !go || Math.hypot(go[0] - p.x, go[1] - p.z) < 4.5, w = p.yaw + (this.scene.place === 'cueva' ? -1.12 : 0.62), g = go && !near ? this.guide(go) : { x: -Math.sin(w), z: -Math.cos(w) };
      const roof = this.level.roofAt(p.x + g.x * 3, p.z + g.z * 3), s = p.shelter;
      const dist = lerp(5.2, 2.7, s), sway = noise(t * 0.5, 3) * (0.5 + this.env.viento);
      tx = p.x + g.x * dist + g.z * sway * 1.3; tz = p.z + g.z * dist - g.x * sway * 1.3;
      ty = p.y + lerp(3.5 + noise(t * 0.4, 8) * 0.6 + this.env.viento * 0.6, 1.5 + Math.sin(t * 1.3) * 0.08, s);
      if (roof !== null) ty = Math.min(ty, roof - 0.7);
      ty = Math.max(ty, this.level.ground(k.x, k.z) + 1.1);
      if (this.flags.baja) { tx = this.flags.bx; tz = this.flags.bz; ty = this.level.ground(tx, tz) + 1.95; } // la cola encendida toca la leña
      if (this.flags.iza) { tx = p.x + 0.4; tz = p.z - 2.2; ty = p.y + 5.5; }
    } else if (k.state === 'atado') {
      const a = this.flags; tx = a.kx ?? 0; ty = a.ky ?? 3; tz = a.kz ?? 0;
      tx += noise(t * 0.7, 1) * 0.35; ty += noise(t * 0.6, 2) * 0.3;
    } else { // libre o ido: una mancha roja altísima, adelante
      const up = this.flags.ku || (k.state === 'libre' ? 22 : 34); f = 0.5;
      tx = p.x + (this.flags.kx ?? 6) + noise(t * 0.1, 1) * (this.flags.otro ? 3 : 9); ty = p.y + up + noise(t * 0.13, 2) * 5; tz = p.z - (this.flags.kd ?? 46) + noise(t * 0.08, 7) * 8;
    }
    k.vx = ease(k.vx + (tx - k.x) * f * dt, 0, 2.2, dt); k.vy = ease(k.vy + (ty - k.y) * f * dt, 0, 2.2, dt); k.vz = ease(k.vz + (tz - k.z) * f * dt, 0, 2.2, dt);
    const m = k.state === 'mano' ? 1 - Math.exp(-2.4 * dt) : 0;
    k.x += k.vx * dt + (tx - k.x) * m; k.y += k.vy * dt + (ty - k.y) * m; k.z += k.vz * dt + (tz - k.z) * m;
    k.tension = ease(k.tension, clamp(Math.hypot(tx - k.x, ty - k.y, tz - k.z) * 0.5 + this.env.viento * 0.4 + this.pulling * 0.4), 2, dt);
  }

  private moveFox(dt: number) {
    const f = this.fox; if (!f.on) return; f.t += dt; if (f.luego && f.pose === 'pie' && Math.hypot(f.tx - f.x, f.tz - f.z) < 0.75 && f.sp < 0.5) { f.pose = f.luego; f.luego = null; }
    let dx = f.tx - f.x, dz = f.tz - f.z; const d = Math.hypot(dx, dz); if (d > 6) { const q = this.guide([f.tx, f.tz], f); dx = q.x * d; dz = q.z * d; }
    const want = d > 0.7 && (f.pose === 'pie' || f.pose === 'salta') ? (f.run ? 5.6 : 2.7) * clamp(d / 1.5, 0.3, 1) : 0;
    f.sp = ease(f.sp, want, 3, dt);
    if (d > 0.3 && f.sp > 0.05) {
      f.yaw += angDiff(f.yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-5 * dt));
      f.x += dx / d * f.sp * dt; f.z += dz / d * f.sp * dt;
    } else if (f.pose !== 'duerme' && f.pose !== 'echado') f.yaw += angDiff(f.yaw, f.mira ?? Math.atan2(-(this.p.x - f.x), -(this.p.z - f.z))) * (1 - Math.exp(-1.5 * dt));
    f.y = ease(f.y, this.level.floor(f.x, f.z), 12, dt);
  }
}
