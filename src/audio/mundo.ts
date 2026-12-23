import { clamp, ease, lerp, noise, smooth } from '../core/math';
import type { Ev, Game } from '../sim/game';
import type { Nombre } from './muestras';

/** lo que comparten todos los que suenan: por dónde salen, por dónde va el eco y de dónde sacan los sonidos */
export interface Mesa { ctx: BaseAudioContext; seco: AudioNode; eco: AudioNode; buf(n: Nombre): AudioBuffer; hrtf: boolean; movil: boolean; azar(): number }
interface Forma { ref?: number; roll?: number; eco?: number; lp?: number; q?: number; banda?: boolean; tono?: number; pan?: number; plano?: boolean }

/** un sonido continuo con lugar en el mundo; cuando no se oye, no gasta nada */
export class Punto {
  g: GainNode; f: BiquadFilterNode; private p: PannerNode | StereoPannerNode; private e: GainNode; private src: AudioBufferSourceNode | null = null; private callado = 0; private v = 0; private nuevo = true;
  constructor(private m: Mesa, private n: Nombre, private o: Forma = {}) {
    const c = m.ctx; this.g = c.createGain(); this.g.gain.value = 0; this.f = c.createBiquadFilter(); this.f.type = o.banda ? 'bandpass' : 'lowpass'; this.f.frequency.value = o.lp ?? 18000; this.f.Q.value = o.q ?? 0.5; this.e = c.createGain(); this.e.gain.value = o.eco ?? 0.25; this.f.connect(this.g); this.g.connect(this.e);
    if (o.pan !== undefined) { const s = c.createStereoPanner(); s.pan.value = o.pan; this.p = s; } else { const p = c.createPanner(); p.panningModel = m.hrtf && !(o.plano && (m.movil || o.ref! > 50)) ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = o.ref ?? 2; p.rolloffFactor = o.roll ?? 1; p.maxDistance = 400; this.p = p; }
    this.g.connect(this.p);
  }
  get suena() { return !!this.src; }
  pos(x: number, y: number, z: number, tc = 0.05) { const p = this.p as PannerNode, t = this.m.ctx.currentTime; if (!p.positionX) { (p as any).setPosition?.(x, y, z); return this; } if (this.nuevo) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; this.nuevo = false; } else { p.positionX.setTargetAtTime(x, t, tc); p.positionY.setTargetAtTime(y, t, tc); p.positionZ.setTargetAtTime(z, t, tc); } return this; }
  vol(v: number, tc = 0.3) {
    const t = this.m.ctx.currentTime; if (v < 0.0008) v = 0;
    if (v && !this.src) { const s = this.src = this.m.ctx.createBufferSource(); s.buffer = this.m.buf(this.n); s.loop = true; s.playbackRate.value = this.o.tono ?? 1; s.connect(this.f); s.start(t, this.m.azar() * s.buffer.duration * 0.9); this.p.connect(this.m.seco); this.e.connect(this.m.eco); }
    if (!v && !this.src) return this; if (Math.abs(v - this.v) > 0.002 || !v && this.v) { this.g.gain.setTargetAtTime(v, t, tc); if (!v) this.callado = t + tc * 7; this.v = v; }
    if (!v && this.src && t > this.callado) this.corta(); return this;
  }
  filtro(f: number, tc = 0.2) { this.f.frequency.setTargetAtTime(clamp(f, 30, 18000), this.m.ctx.currentTime, tc); return this; }
  tono(k: number, tc = 0.2) { this.src?.playbackRate.setTargetAtTime(k, this.m.ctx.currentTime, tc); return this; }
  ecoA(v: number) { this.e.gain.setTargetAtTime(v, this.m.ctx.currentTime, 0.3); }
  corta() { if (!this.src) return; try { this.src.stop(); } catch { /* ya estaba */ } this.src.disconnect(); this.src = null; this.p.disconnect(); this.e.disconnect(); this.nuevo = true; this.v = 0; }
}
/** un sonido suelto: pasa y se va */
export function golpe(m: Mesa, n: Nombre, v: number, o: Forma & { x?: number; y?: number; z?: number; t?: number; a?: [number, number, number, number] } = {}) {
  if (v < 0.001) return; const c = m.ctx, t = (o.t ?? 0) + c.currentTime + 0.004, s = c.createBufferSource(), g = c.createGain(); s.buffer = m.buf(n); s.playbackRate.value = o.tono ?? 1; g.gain.value = v; let u: AudioNode = s;
  if (o.lp) { const f = c.createBiquadFilter(); f.type = o.banda ? 'bandpass' : 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q ?? 0.5; u.connect(f); u = f; } u.connect(g);
  let p: AudioNode; if (o.x !== undefined) { const q = c.createPanner(); q.panningModel = m.hrtf ? 'HRTF' : 'equalpower'; q.distanceModel = 'inverse'; q.refDistance = o.ref ?? 2; q.rolloffFactor = o.roll ?? 1; if (q.positionX) { q.positionX.value = o.x; q.positionY.value = o.y ?? 0; q.positionZ.value = o.z ?? 0; if (o.a) { const T = t + o.a[3]; q.positionX.setValueAtTime(o.x, t); q.positionX.linearRampToValueAtTime(o.a[0], T); q.positionY.setValueAtTime(o.y ?? 0, t); q.positionY.linearRampToValueAtTime(o.a[1], T); q.positionZ.setValueAtTime(o.z ?? 0, t); q.positionZ.linearRampToValueAtTime(o.a[2], T); } } else (q as any).setPosition(o.x, o.y ?? 0, o.z ?? 0); p = q; } else { const q = c.createStereoPanner(); q.pan.value = o.pan ?? 0; p = q; }
  g.connect(p); p.connect(m.seco); const e = c.createGain(); e.gain.value = o.eco ?? 0.25; g.connect(e); e.connect(m.eco); s.start(t); s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); e.disconnect(); };
}

const V = <T,>(f: () => T) => f();
export class Mundo {
  private L: Record<string, Punto> = {}; private arboles: [number, number, number][] = []; private hongos: { x: number; y: number; z: number; k: number }[] = []; private fuentes: { k: string; x: number; y: number; z: number }[] = []; private boca: [number, number, number] | null = null;
  private tBoca = 0; private tGota = 1; private tAve = 2; private tZorro = 0; private tTrueno = 5; private tLenta = 0; exp = 1; bajoTecho = 0; private yaw = 0; private lado = 1; private rafaga = 0;
  constructor(private m: Mesa) {
    const P = (k: string, n: Nombre, o: Forma) => { this.L[k] = new Punto(m, n, o); };
    P('lluviaA', 'fina', { plano: true, ref: 5, eco: 0.1 }); P('lluviaB', 'gruesa', { plano: true, ref: 5, eco: 0.14 }); P('lluviaC', 'fina2', { plano: true, ref: 5, eco: 0.1 }); P('lluviaD', 'gruesa2', { plano: true, ref: 5, eco: 0.14, tono: 0.93 }); P('capA', 'capucha', { pan: -0.85, eco: 0, tono: 0.95 }); P('capB', 'capucha2', { pan: 0.85, eco: 0, tono: 1.06 }); P('hojas', 'hojas', { plano: true, ref: 6, eco: 0.12 });
    P('vientoA', 'viento', { plano: true, ref: 6, eco: 0.12, banda: true, q: 0.8, lp: 400 }); P('vientoB', 'viento', { plano: true, ref: 6, eco: 0.12, banda: true, q: 1.1, lp: 700, tono: 0.83 }); P('aullido', 'viento', { plano: true, ref: 6, eco: 0.5, banda: true, q: 11, lp: 620, tono: 1.13 });
    P('rumor', 'rumor', { ref: 80, eco: 0.1, plano: true }); P('boca', 'gruesa', { ref: 5, roll: 1.1, eco: 0.5, lp: 3000 }); P('cortina', 'gruesa2', { plano: true, ref: 7, eco: 0.2, lp: 6000 });
    P('arroyo0', 'arroyo', { ref: 2.6, roll: 1.2, eco: 0.2 }); P('arroyo1', 'arroyo', { ref: 2.6, roll: 1.2, eco: 0.2, tono: 0.86 }); P('cascada0', 'cascada', { ref: 5, roll: 1.1, eco: 0.35 }); P('cascada1', 'cascada', { ref: 5, roll: 1.1, eco: 0.35, tono: 0.9 });
    P('fuego', 'fuego', { ref: 2, roll: 1.2, eco: 0.15 }); P('charco', 'gruesa', { ref: 1.5, roll: 1.5, eco: 0.2, lp: 3600, tono: 1.12 }); P('charcoSol', 'cigarra', { ref: 1.8, roll: 1.4, eco: 0.2, lp: 7000 });
    P('cig0', 'cigarra', { plano: true, ref: 5, eco: 0.1 }); P('cig1', 'cigarra', { plano: true, ref: 5, eco: 0.1, tono: 0.93 }); P('grillo', 'grillo', { ref: 4, eco: 0.1 }); P('tela', 'flameo', { ref: 2.4, eco: 0.15, lp: 5000 }); P('zorro', 'aliento', { ref: 0.8, roll: 1.8, eco: 0.05, tono: 1.25, lp: 2600 }); P('propio', 'aliento', { pan: 0, eco: 0.05, lp: 1800 }); P('nubecita', 'fina', { plano: true, ref: 6, eco: 0.5 });
    for (let i = 0; i < 3; i++) P('hongo' + i, 'canto', { ref: 1.4, roll: 1.8, eco: 0.7, tono: [1, 1.125, 1.5][i] });
  }
  escena(g: Game) {
    for (const k in this.L) this.L[k].corta(); const P = g.level.props; this.boca = null; this.tBoca = 0; this.tAve = 1.5; this.tTrueno = 6; this.exp = 1; this.bajoTecho = g.level.roofAt(g.p.x, g.p.z) !== null ? 1 : 0;
    this.arboles = P.filter(p => p.k === 'molle' || p.k === 'tabaquillo').map(p => [p.x, p.y + 3, p.z]); this.hongos = P.filter(p => p.k === 'hongoAlto' || p.k === 'hongo').map((p, i) => ({ x: p.x, y: p.y + 0.6, z: p.z, k: i })); this.fuentes = P.filter(p => ['hoguera', 'cascada', 'botaza'].includes(p.k)).map(p => ({ k: p.k, x: p.x, y: p.y, z: p.z }));
  }
  calla() { for (const k in this.L) this.L[k].vol(0, 0.5); }

  update(dt: number, g: Game, lento: number) {
    const L = this.L, p = g.p, e = g.env, lv = g.level, id = g.scene.id, kind = lv.def.kind, y = p.y + p.eye, techo = lv.roofAt(p.x, p.z) !== null; this.bajoTecho = ease(this.bajoTecho, techo ? 1 : 0, 2.2, dt); this.exp = ease(this.exp, 1 - p.shelter, 2.2, dt);
    const x = this.exp, bt = this.bajoTecho, gota = kind === 'adentro' ? smooth(0.2, 1, g.flags.nube ?? 0) * 0.9 : e.gota * (lv.def.rainAt ? Math.max(0.15, lv.def.rainAt(p.x, p.z)) : 1), gu = Math.max(0, noise(g.t * 0.23, 5)), viento = kind === 'nube' ? 0.16 + e.viento * 0.5 : e.viento;
    // lluvia: una alfombra alrededor, que no gira con la cabeza; cada gota gruesa pega en la capucha
    const lp = lerp(900, 15000, x), llueve = gota * (1 - lento), fin = smooth(0, 0.35, llueve) * 0.4, gru = smooth(0.2, 1, llueve), ex = 0.16 + 0.84 * x; const R = (k: string, a: number, b: number, v: number) => L[k].pos(p.x + a, y + 2.5, p.z + b, 0.1).vol(v * ex * (1 - bt * 0.75)).filtro(lp);
    R('lluviaA', -3.4, -3, fin * 0.6); R('lluviaC', 3.2, 3.4, fin * 0.6); R('lluviaB', 3.8, -2.6, gru * 0.4); R('lluviaD', -3.6, 3, gru * 0.4);
    L.capA.vol(smooth(0.05, 0.7, llueve) * x * 0.85).tono(0.9 + llueve * 0.2); L.capB.vol(smooth(0.05, 0.7, llueve) * x * 0.85).tono(1 + llueve * 0.2); const follaje = id === 'refugio' || g.scene.place === 'claro' ? 1 : 0; L.hojas.pos(p.x, y + 5, p.z - 1).vol(follaje * smooth(0, 0.6, id === 'refugio' ? e.gota : gota) * (id === 'refugio' ? 0.4 : 0.24)).filtro(lerp(2600, 9000, x));
    // viento
    const w = viento ** 1.25 * (0.35 + 0.65 * gu + 0.2 * viento) * (0.12 + 0.88 * x), an = g.t * 0.05; L.vientoA.pos(p.x + Math.sin(an) * 5 - 3, y + 1, p.z - 4, 0.2).vol(w * 0.85).filtro(200 + viento * 260 + gu * 420, 0.5); L.vientoB.pos(p.x + 5, y + 2, p.z + Math.cos(an) * 4, 0.2).vol(w * 0.62).filtro(420 + viento * 420 + gu * 700, 0.6);
    const filo = (id === 'cornisa' || id === 'corazon') && !techo ? 1 : 0; L.aullido.pos(p.x + 7, y, p.z - 3, 0.3).vol(filo * smooth(0.45, 1, viento) * (0.1 + gu * 0.55) * x).filtro(430 + gu * 420 + 40 * Math.sin(g.t * 1.1), 0.5);
    // la tormenta entera, lejos y grave: siempre viene de adelante
    L.rumor.pos(p.x * 0.6, y + (kind === 'nube' ? -70 : 26), p.z - (kind === 'nube' ? 20 : 90), 0.3).vol(kind === 'adentro' ? smooth(0, 1, g.flags.nube ?? 0) * 0.8 : kind === 'nube' ? 0.22 * smooth(6, 20, g.t) : (e.frente * 0.1 + e.tormenta * 0.4) * (1 - bt * 0.35)).filtro(lerp(70, 300, x) + e.tormenta * 120);
    // dentro de una cueva, la lluvia es un rumor que entra por la boca
    if ((this.tBoca -= dt) < 0) { this.tBoca = 0.5; this.boca = null; if (techo) { const n = lv.near(p.x, p.z), r = lv.def.routes[n.route]; for (let d = 2; d < 80 && !this.boca; d += 2) for (const s of [-1, 1]) { const q = r.at(n.s + d * s); if (n.s + d * s > 0 && n.s + d * s < r.len && lv.roofAt(q.x, q.z) === null) { this.boca = [q.x, q.y + 2, q.z]; break; } } } }
    if (this.boca) L.boca.pos(...this.boca, 0.4); L.boca.vol(this.boca ? bt * smooth(0, 0.5, e.gota) * 1.1 : 0, 0.5);
    L.cortina.vol(V(() => { if (id !== 'bajada') return 0; const q = Math.max(15, p.x), z = Math.min(-128, p.z); L.cortina.pos(q, y + 1, z, 0.3); return p.x > 13 && p.z < -122 ? 0 : 0.7 * smooth(-60, -110, p.z); }));
    // arroyos: suena el punto más cercano
    const S = lv.def.streams ?? []; for (let i = 0; i < 2; i++) { const s = S[i], q = L['arroyo' + i]; if (!s) { q.vol(0); continue; } let b = 1e9, bx = 0, by = 0, bz = 0; for (const [sx, sz, sy] of s.pts) { const d = (sx - p.x) ** 2 + (sz - p.z) ** 2; if (d < b) { b = d; bx = sx; by = sy; bz = sz; } } q.pos(bx, by, bz, 0.25).vol(b < 3600 ? 0.95 * (1 - bt * 0.6) : 0, 0.5); }
    let nc = 0; for (const f of this.fuentes) { if (f.k === 'hoguera') L.fuego.pos(f.x, f.y + 0.4, f.z).vol(id === 'claro' ? 0 : (g.flags.fuego ?? 0) * 1.7); else if (nc < 2) L['cascada' + nc++].pos(f.x * (f.k === 'botaza' ? 0.75 : 1), f.y + 3, f.z + (f.k === 'botaza' ? 5 : 0), 0.3).vol(f.k === 'botaza' ? 0.34 * smooth(0, 9, g.t) : 0.85); }
    // charcos: suena lo que muestran, no lo que hay
    let ch = 0, sol = 0; for (const q of lv.def.pools ?? []) { if (q.r > 50) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > 40) continue; if (q.mirror === 'tormenta') { ch = 1.8; L.charco.pos(q.x, q.y, q.z); if ((this.tTrueno -= dt) < 0) { this.tTrueno = 11 + this.m.azar() * 9; golpe(this.m, 'trueno2', 0.42, { x: q.x, y: q.y, z: q.z, ref: 1.6, roll: 1.3, lp: 1100, tono: 1.5, eco: 0.2 }); } } if (q.mirror === 'sol') { sol = 1; L.charcoSol.pos(q.x, q.y, q.z); } } L.charco.vol(ch); L.charcoSol.vol(sol * 1.1);
    // bichos, según la hora y el miedo que haya en el aire
    const cerca = (n: number, x0 = p.x, z0 = p.z) => { let a: [number, number, number][] = []; for (const q of this.arboles) { const d = Math.hypot(q[0] - x0, q[2] - z0); if (d < 34) a.push(q); } a = a.sort((m, n) => Math.hypot(m[0] - x0, m[2] - z0) - Math.hypot(n[0] - x0, n[2] - z0)); return a[Math.min(n, a.length - 1)]; };
    const sol2 = id === 'claro' ? 1 - smooth(0.35, 0.62, e.frente) * 0.85 : id === 'sierra' ? 0.55 * (1 - smooth(0.9, 1, e.frente)) : 0; for (const i of [0, 1]) { const q = sol2 > 0.01 ? cerca(i * 3) : null; if (q) L['cig' + i].pos(...q, 0.8); L['cig' + i].vol(q ? sol2 * 0.42 : 0, 1); } { const q = id === 'vuelta' && !g.flags.lluvia ? cerca(1) : null; if (q) L.grillo.pos(q[0], q[1] - 2.6, q[2], 0.8); L.grillo.vol(q ? 0.35 * (1 - smooth(6.5, 7, e.hora)) : 0, 1); }
    const aves = id === 'claro' ? 0.42 * (1 - smooth(0.4, 0.6, e.frente)) : id === 'sierra' ? 0.36 * (1 - smooth(0.7, 1, e.frente)) : id === 'bajada' ? 0.5 * smooth(6, 14, g.t) : id === 'vuelta' ? 0.55 : 0; if (aves && (this.tAve -= dt * aves) < 0) { this.tAve = 0.5 + this.m.azar() * 1.6; const q = cerca(Math.floor(this.m.azar() * 7)); if (q) { const v = Math.floor(this.m.azar() * 5), n = 1 + Math.floor(this.m.azar() * 2.4); for (let i = 0; i < n; i++) golpe(this.m, ('pajaro' + v) as Nombre, 0.6, { x: q[0], y: q[1] + 2, z: q[2], ref: 6, tono: 0.92 + this.m.azar() * 0.16, eco: 0.35, t: i * (1.3 + this.m.azar()) }); } }
    // gotas de cueva
    if (techo && kind === 'cueva' && (this.tGota -= dt) < 0) { this.tGota = 0.35 + this.m.azar() ** 2 * 3.2; const a = this.m.azar() * 6.283, d = 3 + this.m.azar() * 13; golpe(this.m, 'gota', 0.1 + this.m.azar() * 0.16, { x: p.x + Math.sin(a) * d, y: p.y + 0.2, z: p.z + Math.cos(a) * d, ref: 3, eco: 0.9, tono: 2 * [8, 9, 10, 12, 14, 16][Math.floor(this.m.azar() * 6)] / 8 }); }
    if (lento > 0.2 && (this.tLenta -= dt) < 0) { this.tLenta = 0.1 + this.m.azar() * 0.42; const a = this.m.azar() * 6.283, d = 0.8 + this.m.azar() * 4.5; golpe(this.m, 'gota', 0.13 * lento, { x: p.x + Math.sin(a) * d, y: p.y + 0.1, z: p.z + Math.cos(a) * d, ref: 2, eco: 0.5, tono: [4, 4.5, 5, 6, 6.75, 8, 9, 10][Math.floor(this.m.azar() * 8)] / 4 }); }
    // hongos que alumbran: se los oye brillar
    { const h = this.hongos.filter(q => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 100).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); for (let i = 0; i < 3; i++) { const q = h[i]; if (q) L['hongo' + i].pos(q.x, q.y, q.z, 0.3); L['hongo' + i].vol(q ? 0.16 : 0, 0.6); } }
    // la cometa aletea; el zorro respira cuando duerme cerca; yo también respiro cuando todo calla
    const k = g.kite; L.tela.pos(k.x, k.y, k.z, 0.06).vol(k.state === 'mano' ? (0.1 + viento * 0.75) * (0.3 + 0.7 * x) * 0.8 : k.state === 'atado' ? 0.12 : 0).tono(0.75 + k.tension * 0.45 + gu * 0.3); const f = g.fox; L.zorro.pos(f.x, f.y + 0.3, f.z).vol(!f.on ? 0 : f.pose === 'duerme' || f.pose === 'echado' ? 1.3 : f.pose === 'sentado' ? 0.7 : 0, 0.6);
    L.propio.vol(kind === 'adentro' || kind === 'cueva' && g.t < 40 ? 0.05 : g.eyes > 0.4 ? 0.12 * g.eyes : 0, 1); if (f.on && f.sp > 0.6 && (this.tZorro -= dt * f.sp) < 0) { this.tZorro = 0.42; golpe(this.m, ('pasto' + Math.floor(this.m.azar() * 3)) as Nombre, 0.15, { x: f.x, y: f.y, z: f.z, ref: 2, tono: 1.7 + this.m.azar() * 0.3, eco: 0.2 }); }
    L.nubecita.pos(0, 9, -113).vol(id === 'adentro' && g.flags.figura === 4 ? 0.7 * (1 - smooth(0.2, 1, g.flags.nube ?? 0)) : 0, 0.8);
    this.rafaga = Math.max(0, this.rafaga - dt); this.yaw = p.yaw;
  }

  event(e: Ev, g: Game) {
    const p = g.p, m = this.m, r = m.azar, kind = g.level.def.kind, n3 = (a: string) => (a + Math.floor(r() * 3)) as Nombre; const en = { x: e.x, y: e.y, z: e.z };
    switch (e.t) {
      case 'paso': { this.lado *= -1; const v = 0.15 + clamp((e.v ?? 0) / 5) * 0.2, pan = this.lado * 0.16, pasto = (g.level.def.grass?.(e.x!, e.z!) ?? 0) > 0.28, t = 0.94 + r() * 0.12; if (e.id === 'agua') { golpe(m, n3('agua'), v * 1.3, { pan, tono: t, eco: 0.3 }); break; } if (kind === 'adentro') { golpe(m, n3('hondo'), v * 0.9, { pan, tono: t, eco: 0.8 }); break; } if (kind === 'nube' && p.z > -118) { golpe(m, n3('nube'), v * 1.1, { pan, tono: t, eco: 0.5 }); break; } golpe(m, n3(pasto || g.scene.place === 'claro' || g.scene.place === 'bosque' ? 'pasto' : 'piedra'), v, { pan, tono: t * (g.adult > 0.5 ? 0.82 : 1), eco: kind === 'cueva' ? 0.7 : 0.22 }); if (g.env.mojado > 0.45 && p.shelter < 0.5) golpe(m, n3('agua'), v * 0.35, { pan, tono: 1.25 + r() * 0.3 }); break; }
      case 'caer': golpe(m, 'tambor', 0.1 + (e.v ?? 0) * 0.5, { tono: 1.15, lp: 400 }); golpe(m, n3(kind === 'adentro' ? 'hondo' : kind === 'nube' ? 'nube' : 'piedra'), 0.2 + (e.v ?? 0) * 0.4, { eco: 0.4 }); break;
      case 'saltar': golpe(m, 'papel', 0.13, { tono: 1.9, lp: 2600 }); break;
      case 'trepar': for (const [t, a] of [[0, -0.4], [0.14, 0.4], [0.34, 0]]) golpe(m, n3('piedra'), 0.24, { pan: a, tono: 0.8 + r() * 0.2, t, eco: 0.35 }); break;
      case 'rafaga': golpe(m, 'viento', 0.5, { lp: 620, banda: true, q: 1.2, tono: 1.4, eco: 0.4 }); golpe(m, 'papel', 0.2, { tono: 0.7 }); break;
      case 'rayo': { const d = Math.hypot(e.x! - p.x, e.y! - p.y, e.z! - p.z), cerca = d < 90, t = Math.min(d / 340, 2.2), q = (e.v ?? 1) * lerp(1, 0.34, smooth(30, 280, d)) * (1 - this.bajoTecho * 0.45); golpe(m, cerca ? 'trueno0' : r() < 0.5 ? 'trueno1' : 'trueno2', q * (cerca ? 0.85 : 0.8), { ...en, ref: 500, lp: lerp(6500, 520, smooth(20, 260, d)) * (1 - this.bajoTecho * 0.6), tono: 0.8 + r() * 0.3, t, eco: 0.4 }); break; }
      case 'bandada': for (let i = 0; i < 3; i++) golpe(m, 'aleteo', 0.6, { x: p.x + (i - 1) * 7, y: p.y + 10, z: p.z - 62 + i * 6, ref: 7, eco: 0.3, tono: 0.9 + i * 0.12, t: 2.6 + i * 1.5, a: [p.x + (i - 1) * 9, p.y + 13, p.z + 46, 3.6] }); for (let i = 0; i < 12; i++) golpe(m, ('pajaro' + i % 5) as Nombre, 0.4, { x: p.x + (r() - 0.5) * 24, y: p.y + 11, z: p.z - 50 + i * 8, ref: 7, tono: 1.05 + r() * 0.3, t: 2.4 + i * 0.5, eco: 0.4 }); break;
      case 'sacude': golpe(m, 'sacude', 0.6, { ...en, ref: 3 }); golpe(m, 'sacude', 0.5, { ...en, ref: 3, t: 1.25, tono: 1.1 }); break;
      case 'fuego': golpe(m, 'viento', 0.5, { x: e.x ?? 0, y: p.y, z: e.z ?? p.z - 2, lp: 500, tono: 1.3, ref: 3 }); golpe(m, 'papel', 0.4, { tono: 0.8 }); break;
      case 'soltarse': case 'cruzar': golpe(m, 'agua0', 0.8, { tono: 0.55, eco: 0.9 }); golpe(m, 'agua2', 0.5, { tono: 0.42, eco: 1, t: 0.12 }); for (let q = 0; q < 9; q++) golpe(m, 'gota', 0.24, { x: p.x + (r() - 0.5) * 6, y: p.y + 4, z: p.z + (r() - 0.5) * 6, ref: 3, t: 0.5 + q * 0.33 + r() * 0.2, tono: 0.8 + r() * 0.9, eco: 0.9 }); break;
      case 'salir': golpe(m, 'papel', g.scene.veil === 'papel' ? 0.5 : 0.24, { tono: 0.72, eco: 0.5 }); break;
      case 'escena': if (g.scene.veil === 'papel') golpe(m, 'papel', 0.4, { tono: 0.85, eco: 0.4, t: 0.4 }); break;
      case 'atar': golpe(m, 'lito', 0.3, { ...en, ref: 2, tono: 2.1 }); golpe(m, 'papel', 0.25, { ...en, ref: 2, tono: 1.4 }); break;
      case 'tocar': { const i = e.id ?? '', o = { ...en, ref: 2 }; if (i === 'taza') golpe(m, 'lito', 0.35, { ...o, tono: 5.2 }); else if (i === 'charco') { for (let q = 0; q < 4; q++) golpe(m, 'gota', 0.3, { ...o, t: q * 0.11, tono: 1.5 + r() }); } else if (i === 'botas') golpe(m, 'agua1', 0.5, { ...o, tono: 0.6 }); else if (i.startsWith('rama')) { golpe(m, 'lito', 0.5, { ...o, tono: 1.4 }); golpe(m, 'pasto1', 0.4, o); } else if (i.startsWith('panel')) { golpe(m, 'tambor', 0.7, { ...o, tono: 1.1, eco: 0.9 }); golpe(m, 'lito', 0.4, { ...o, tono: 1.5, eco: 0.9 }); } else if (i === 'zorro') golpe(m, 'aliento', 0.8, { ...o, tono: 1.7 }); else if (i === 'hoguera') golpe(m, 'papel', 0.4, o); break; }
    }
  }
}
