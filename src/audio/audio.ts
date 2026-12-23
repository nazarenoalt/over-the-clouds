import { clamp, ease, lerp, smooth } from '../core/math';
import type { Ev, Game } from '../sim/game';
import type { Ajustes } from '../view/view';
import { eco, muestra, SR, type Lugar, type Nombre } from './muestras';
import { Mundo, type Mesa } from './mundo';
import { Musica } from './musica';
export { siguiente } from './muestras';

/** Consola: junta el mundo, la música y el eco de cada lugar, y cuida que nada lastime los oídos. */
export class Sonido {
  ctx: BaseAudioContext | null = null; mundo!: Mundo; musica!: Musica; private mesa!: Mesa; private bufs = new Map<Nombre, AudioBuffer>(); private ecos = new Map<Lugar, AudioBuffer>();
  private seco!: GainNode; private lpMundo!: BiquadFilterNode; private aEco!: GainNode; private vuelve!: GainNode; private mus!: GainNode; private vol!: GainNode; private cueva: { in: GainNode } | null = null; private lugar: { in: GainNode; n: ConvolverNode; k: Lugar } | null = null; private nivel = 0.8; private esc = -1; t = 0; private pausa = false; private mundoV = 1; private tLat = 0; private latido = 0;
  constructor(private movil = false, private semilla = 1) {}
  /** sólo se puede llamar después de un toque o un clic: así lo piden los navegadores */
  start(v: number, ctx?: BaseAudioContext) { if (!this.ctx) { try { this.montar(ctx ?? new (window.AudioContext ?? (window as any).webkitAudioContext)({ latencyHint: 'interactive' })); } catch { this.ctx = null; return; } } (this.ctx as AudioContext).resume?.().catch?.(() => {}); this.volume(v); this.pausa = false; }
  private montar(c: BaseAudioContext) {
    this.ctx = c; let s = this.semilla >>> 0; const azar = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    this.vol = c.createGain(); this.vol.gain.value = 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 7; lim.ratio.value = 14; lim.attack.value = 0.004; lim.release.value = 0.24; const techo = c.createWaveShaper(), cu = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); cu[i] = Math.sign(x) * (a < 0.68 ? a : 0.68 + 0.25 * Math.tanh((a - 0.68) / 0.25)); } techo.curve = cu; const baja = c.createGain(); baja.gain.value = 0.74; /* el limitador del navegador sube todo por su cuenta: esto lo compensa */ lim.connect(baja); baja.connect(techo); techo.connect(this.vol); this.vol.connect(c.destination);
    this.seco = c.createGain(); this.lpMundo = c.createBiquadFilter(); this.lpMundo.type = 'lowpass'; this.lpMundo.frequency.value = 18000; this.lpMundo.Q.value = 0.3; this.seco.connect(this.lpMundo); this.lpMundo.connect(lim); this.aEco = c.createGain(); this.vuelve = c.createGain(); this.vuelve.gain.value = 0.5; this.vuelve.connect(lim); this.mus = c.createGain(); this.mus.gain.value = 0.9; this.mus.connect(lim);
    this.mesa = { ctx: c, seco: this.seco, eco: this.aEco, hrtf: true, movil: this.movil, azar, buf: n => { let b = this.bufs.get(n); if (!b) { const o = muestra(n); b = c.createBuffer(1, o.length, SR); b.copyToChannel(o, 0); this.bufs.set(n, b); } return b; } }; this.mundo = new Mundo(this.mesa); this.musica = new Musica(this.mesa, this.mus, this.movil ? 7 : 11);
  }
  private camara(k: Lugar) { const c = this.ctx!, n = c.createConvolver(), g = c.createGain(); let b = this.ecos.get(k); if (!b) { const [l, r] = eco(k, c.sampleRate, this.movil); b = c.createBuffer(2, l.length, c.sampleRate); b.copyToChannel(l, 0); b.copyToChannel(r, 1); this.ecos.set(k, b); } n.buffer = b; g.gain.value = 0; this.aEco.connect(g); g.connect(n); n.connect(this.vuelve); return { in: g, n, k }; }
  private escena(g: Game) {
    if (!this.ctx) return; const now = this.ctx.currentTime, k: Lugar = g.scene.place, v = this.lugar; this.esc = g.idx; if (v?.k !== k) { this.lugar = this.camara(k); this.lugar.in.gain.setTargetAtTime(1, now, 0.3); if (v) { v.in.gain.setTargetAtTime(0, now, 0.4); setTimeout(() => { this.aEco.disconnect(v.in); v.n.disconnect(); }, 9000); } }
    const hay = !!g.level.def.roof && k !== 'cueva'; if (hay && !this.cueva) this.cueva = this.camara('cueva'); if (!hay && this.cueva) { const q = this.cueva; q.in.gain.setTargetAtTime(0, now, 0.3); this.cueva = null; setTimeout(() => { this.aEco.disconnect(q.in); }, 6000); } this.mundo.escena(g);
  }
  scene(_g: Game) {}
  pause(b: boolean) { if (!this.ctx || b === this.pausa) return; this.pausa = b; const c = this.ctx as AudioContext, now = c.currentTime; if (b) { this.vol.gain.setTargetAtTime(0, now, 0.08); setTimeout(() => { if (this.pausa) c.suspend?.(); }, 450); } else { c.resume?.(); this.vol.gain.setTargetAtTime(this.nivel, now, 0.15); } }
  home() { if (!this.ctx) return; this.esc = -1; this.musica.menu(); }
  volume(v: number) { this.nivel = v * v * 1.05; if (this.ctx && !this.pausa) this.vol.gain.setTargetAtTime(this.nivel, this.ctx.currentTime, 0.1); }
  event(e: Ev, g: Game) { if (!this.ctx) return; if (e.t === 'escena') this.escena(g); this.mundo.event(e, g); this.musica.event(e, g); }
  update(dt: number, g: Game, a: Ajustes, modo: string) {
    if (!this.ctx || this.pausa) return; const c = this.ctx, now = c.currentTime, p = g.p, m = this.musica; this.t += dt; m.tVista = this.t; if (this.esc < 0) this.escena(g);
    const L = c.listener, y = p.y + p.eye, cp = Math.cos(p.pitch), fx = -Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp, sp = Math.sin(p.pitch), ux = Math.sin(p.yaw) * sp, uz = Math.cos(p.yaw) * sp; if (L.positionX) { const s = (q: AudioParam, v: number) => q.setTargetAtTime(v, now, 0.025); s(L.positionX, p.x); s(L.positionY, y); s(L.positionZ, p.z); s(L.forwardX, fx); s(L.forwardY, fy); s(L.forwardZ, fz); s(L.upX, ux); s(L.upY, cp); s(L.upZ, uz); } else { (L as any).setPosition(p.x, y, p.z); (L as any).setOrientation(fx, fy, fz, ux, cp, uz); }
    const M = (m as any).ya as { mundo: number; eco: number }, ojos = g.eyes, velo = smooth(0.15, 1, g.veil), lento = g.scene.id === 'bajada' ? 0.93 * smooth(-118, -90, p.z) : 0; this.mundoV = ease(this.mundoV, m.calla > 0 ? 0.12 : M.mundo, m.calla > 0 ? 3 : 0.5, dt);
    this.seco.gain.setTargetAtTime(this.mundoV * (1 - velo * 0.9) * (1 - ojos * 0.45) * (modo === 'menu' ? 0.6 : 1), now, 0.12); this.lpMundo.frequency.setTargetAtTime(18000 * (420 / 18000) ** clamp(ojos * 0.95), now, 0.15); this.vuelve.gain.setTargetAtTime(lerp(0.34, 1, clamp(M.eco)) * 0.72, now, 0.3); this.aEco.gain.setTargetAtTime(1 - velo * 0.5, now, 0.2);
    if (this.cueva && this.lugar) { const k = this.mundo.bajoTecho; this.cueva.in.gain.setTargetAtTime(k, now, 0.15); this.lugar.in.gain.setTargetAtTime(1 - k * 0.92, now, 0.15); }
    // con los ojos cerrados se oye el propio corazón
    if (ojos > 0.6 && modo === 'juego' && (this.tLat -= dt) < 0) { this.tLat = 1.02; this.late(0.34 * ojos); }
    this.mundo.update(dt, g, lento); m.update(dt, g, a);
  }
  private late(v: number) { const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.mesa.buf('latido'); g.gain.value = v; s.connect(g); g.connect(this.mus); s.start(); s.onended = () => { s.disconnect(); g.disconnect(); }; }
}
