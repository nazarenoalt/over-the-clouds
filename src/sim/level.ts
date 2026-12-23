import { clamp, lerp, rng, type Rng } from '../core/math';

export type PathPt = [x: number, z: number, y: number, w: number];
export interface Near { d: number; s: number; x: number; z: number; y: number; w: number; side: number }

/** Camino suave: línea central con altura y ancho. Da forma al terreno y guía a la cometa. */
export class Route {
  p: PathPt[] = []; cum: number[] = [0]; len = 0;
  constructor(ctrl: PathPt[]) {
    const g = (i: number) => ctrl[clamp(i, 0, ctrl.length - 1)];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        this.p.push([0, 1, 2, 3].map(j => j >= 2
          ? lerp(b[j], c[j], t2 * (3 - 2 * t) * 0.5 + t * 0.5)
          : 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)) as PathPt);
      }
    }
    this.p.push(ctrl[ctrl.length - 1]);
    for (let i = 1; i < this.p.length; i++)
      this.cum.push(this.cum[i - 1] + Math.hypot(this.p[i][0] - this.p[i - 1][0], this.p[i][1] - this.p[i - 1][1]));
    this.len = this.cum[this.cum.length - 1];
  }
  near(x: number, z: number): Near {
    let best = 1e18, bi = 0, bt = 0;
    const P = this.p;
    for (let i = 0; i < P.length - 1; i++) {
      const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
      const ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    const a = P[bi], b = P[bi + 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const cx = a[0] + dx * bt, cz = a[1] + dz * bt;
    return { d: Math.sqrt(best), s: lerp(this.cum[bi], this.cum[bi + 1], bt), x: cx, z: cz, y: lerp(a[2], b[2], bt), w: lerp(a[3], b[3], bt), side: Math.sign(dx * (z - cz) - dz * (x - cx)) || 1 };
  }
  at(s: number) {
    s = clamp(s, 0, this.len);
    let i = 0; while (i < this.cum.length - 2 && this.cum[i + 1] < s) i++;
    const t = clamp((s - this.cum[i]) / (this.cum[i + 1] - this.cum[i] || 1)), a = this.p[i], b = this.p[i + 1];
    return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), y: lerp(a[2], b[2], t), w: lerp(a[3], b[3], t), yaw: Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])) };
  }
}

export interface Prop { k: string; x: number; y: number; z: number; r?: number; s?: number; v?: number; id?: string }
export interface Solid { x: number; z: number; r: number }
/** superficie plana y circular donde se puede pararse (piedra, tronco, losa flotante) */
export interface Pad { x: number; z: number; r: number; y: number }
export interface Stream { pts: [x: number, z: number, y: number, w: number][]; speed: number }
export interface Pool { x: number; z: number; y: number; r: number; id: string; mirror: 'tormenta' | 'sol' | 'igual' | 'niño' }

export interface LevelDef {
  id: string;
  box: [x0: number, z0: number, x1: number, z1: number];
  routes: Route[];
  height(x: number, z: number): number;
  /** altura del techo de cueva, o nada si hay cielo */
  roof?(x: number, z: number, g: number): number | null;
  grass?(x: number, z: number): number;
  /** cuánta lluvia cae en cada punto (1 por defecto) */
  rainAt?(x: number, z: number): number;
  tint(x: number, z: number, y: number, slope: number, near: Near): [number, number, number];
  props(b: Builder): void;
  /** color de las formaciones de piedra */
  piedra?: [number, number, number];
  streams?: Stream[]; pools?: Pool[];
  /** cuánto se puede caer por debajo del camino antes de que el viento te levante */
  drop?: number;
  /** hacia dónde sale el sol, en grados desde el norte: justo donde la sierra se abre */
  alba?: number;
  kind?: 'cueva' | 'nube' | 'adentro' | 'aire';
  far?: number;
  floorOnly?: boolean;
}

export class Builder {
  props: Prop[] = []; solids: Solid[] = []; pads: Pad[] = [];
  constructor(public lv: Level, public r: Rng) {}
  add(k: string, x: number, z: number, o: Partial<Prop> = {}) {
    const p: Prop = { k, x, z, y: this.lv.ground(x, z), ...o };
    this.props.push(p); return p;
  }
  solid(x: number, z: number, r: number) { this.solids.push({ x, z, r }); }
  pad(x: number, z: number, r: number, y: number, k = 'losa', v = 0) { this.pads.push({ x, z, r, y }); this.props.push({ k, x, z, y, s: r, v, r: this.r() * 6 }); }
  /** reparte cosas al azar fuera (o dentro) del camino */
  scatter(k: string, n: number, min: number, max: number, o: { s?: [number, number]; solid?: number; maxSlope?: number; where?: (x: number, z: number, n: Near) => boolean } = {}) {
    const [x0, z0, x1, z1] = this.lv.def.box;
    let left = n, tries = n * 14;
    while (left > 0 && tries-- > 0) {
      const x = lerp(x0 + 2, x1 - 2, this.r()), z = lerp(z0 + 2, z1 - 2, this.r());
      const q = this.lv.near(x, z), e = q.d - q.w;
      if (e < min || e > max) continue;
      if (this.lv.slope(x, z) > (o.maxSlope ?? 1.1)) continue;
      if (this.lv.roofAt(x, z) !== null && !k.startsWith('hongo') && k !== 'roca') continue;
      if (o.where && !o.where(x, z, q)) continue;
      const s = lerp(o.s?.[0] ?? 0.8, o.s?.[1] ?? 1.3, this.r());
      this.add(k, x, z, { s, r: this.r() * 6.28, v: Math.floor(this.r() * 1000) });
      if (o.solid) this.solid(x, z, o.solid * s);
      left--;
    }
  }
}

/** Nivel horneado: alturas en una grilla de 1 m que comparten la física y el dibujo. */
export class Level {
  nx: number; nz: number; x0: number; z0: number;
  g: Float32Array; r: Float32Array | null = null;
  props: Prop[] = []; solids: Solid[] = []; pads: Pad[] = [];
  constructor(public def: LevelDef, seed = 7) {
    const [x0, z0, x1, z1] = def.box;
    this.x0 = x0; this.z0 = z0; this.nx = x1 - x0 + 1; this.nz = z1 - z0 + 1;
    this.g = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.g[j * this.nx + i] = def.height(x0 + i, z0 + j);
    if (def.roof) {
      this.r = new Float32Array(this.nx * this.nz);
      for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
        const k = j * this.nx + i, v = def.roof(x0 + i, z0 + j, this.g[k]);
        this.r[k] = v === null ? NaN : v;
      }
    }
    const b = new Builder(this, rng(seed));
    def.props(b);
    this.props = b.props; this.solids = b.solids; this.pads = b.pads;
  }
  private sample(a: Float32Array, x: number, z: number) {
    const fx = clamp(x - this.x0, 0, this.nx - 1.001), fz = clamp(z - this.z0, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * this.nx + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + this.nx] * (1 - u) + a[k + this.nx + 1] * u) * v;
  }
  ground(x: number, z: number) { return this.sample(this.g, x, z); }
  /** suelo contando piedras y losas; `from` evita subirse de golpe a algo alto */
  floor(x: number, z: number, from = 1e9) {
    let y = this.ground(x, z);
    for (const p of this.pads) if (p.y > y && p.y <= from + 0.45 && (x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r) y = p.y;
    return y;
  }
  roofAt(x: number, z: number): number | null {
    if (!this.r) return null;
    const v = this.sample(this.r, x, z);
    return Number.isNaN(v) ? null : v;
  }
  slope(x: number, z: number) {
    const e = 0.7;
    return Math.hypot(this.ground(x + e, z) - this.ground(x - e, z), this.ground(x, z + e) - this.ground(x, z - e)) / (2 * e);
  }
  /** punto más cercano entre todas las rutas, midiendo desde el borde del camino */
  near(x: number, z: number): Near & { route: number } {
    let best: (Near & { route: number }) | null = null;
    this.def.routes.forEach((r, i) => { const n = r.near(x, z); if (!best || n.d - n.w < best.d - best.w) best = { ...n, route: i }; });
    return best!;
  }
  waterAt(x: number, z: number): number | null {
    for (const s of this.def.streams ?? []) for (let i = 0; i < s.pts.length - 1; i++) {
      const a = s.pts[i], b = s.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)), w = lerp(a[3], b[3], t);
      if ((x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2 < w * w) return lerp(a[2], b[2], t);
    }
    for (const p of this.def.pools ?? []) if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r) return p.y;
    return null;
  }
}
