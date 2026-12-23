import { clamp, ease, lerp, noise, smooth } from '../core/math';
import type { Ev, Game } from '../sim/game';
import { golpe, type Mesa } from './mundo';
import { REF, type Nombre } from './muestras';

/**
 * La música sale del hilo de la cometa: un hilo tenso al viento canta los armónicos de una nota grave, y de esos
 * armónicos están hechos todos los acordes. En calma suenan los primeros (dulces); en la tormenta, los lejanos (raros).
 * Nada está grabado: cada nota se decide mientras se juega.
 */
export const F0 = 36.708;
interface Acorde { r: number; p: number[] }
const AC: Record<string, Acorde> = {
  re: { r: 1, p: [4, 6, 9, 10, 12, 15, 18] }, sol: { r: 2 / 3, p: [6, 8, 9, 12, 15, 18, 20] }, do: { r: 8 / 9, p: [4, 6, 9, 10, 12, 15, 20] }, la: { r: 3 / 4, p: [6, 8, 9, 12, 16, 18, 24] },
  si: { r: 5 / 6, p: [4, 4.8, 6, 7.2, 9, 12, 14.4] }, mi: { r: 9 / 8, p: [3, 4.5, 6, 7.2, 9, 10.8, 13.5] },
  t1: { r: 1, p: [4, 6, 7, 9, 11, 14, 17] }, t2: { r: 8 / 9, p: [4, 6, 7, 10, 11, 13, 18] }, t3: { r: 16 / 15, p: [3, 6, 7, 9, 11, 13, 17] }, t4: { r: 3 / 4, p: [5, 7, 9, 11, 13, 16, 21] },
  a1: { r: 1, p: [7, 8, 9, 10, 11, 12, 13, 14, 16, 18] }, a2: { r: 7 / 8, p: [8, 9, 11, 13, 14, 16, 18, 21, 22, 26] }, a3: { r: 2 / 3, p: [9, 10, 12, 14, 15, 18, 21, 24, 27, 30] },
  n1: { r: 1, p: [4, 6, 8, 9, 12, 16, 18] }, n2: { r: 4 / 3, p: [3, 4.5, 6, 9, 10, 12, 13.5] },
};
type Nota = [n: number, tic: number, dura: number];
/** la canción de la cometa: al principio se oye un pedacito; entera, recién al final */
const A: Nota[] = [[12, 0, 2], [16, 2, 1], [18, 3, 1], [20, 4, 4], [18, 8, 2], [16, 10, 1], [40 / 3, 11, 1], [12, 12, 4], [12, 16, 2], [16, 18, 1], [18, 19, 1], [24, 20, 4], [20, 24, 2], [18, 26, 2], [16, 28, 4]];
const B: Nota[] = [[24, 0, 2], [20, 2, 2], [18, 4, 4], [20, 8, 2], [18, 10, 1], [16, 11, 1], [40 / 3, 12, 4], [16, 16, 2], [18, 18, 1], [20, 19, 1], [18, 20, 4], [12, 24, 2], [40 / 3, 26, 2], [16, 28, 4]];
const ARMONIA: [string, number][] = [['re', 0], ['sol', 8], ['si', 16], ['sol', 24], ['re', 28]];
const trozo = (T: Nota[], a: number, b: number): Nota[] => T.filter(n => n[1] >= a * 8 && n[1] < b * 8).map(n => [n[0], n[1] - a * 8, n[2]]);

/** cada instrumento pesa distinto: así ninguno tapa a otro */
const PESO: Partial<Record<Nombre, number>> = { arco: 0.75, cuerda: 1.6, soplo: 0.85, vidrio: 1.1 };
type Modo = 'nada' | 'pregunta' | 'andar' | 'piedras' | 'tormenta' | 'sola' | 'cancion' | 'canon' | 'gotas';
interface Toma { pad: number; brillo: number; raro: number; bajo: number; mel: number; pulso: number; hilo: number; mundo: number; eco: number; pasos: number; modo: Modo; ac: string[]; ins: Nombre; dos: Nombre; compases: number }
type Parte = Partial<Toma> & { tras?: [number, Partial<Toma>] };
const CERO: Toma = { pad: 0, brillo: 0.4, raro: 0, bajo: 0, mel: 0, pulso: 0, hilo: 0, mundo: 1, eco: 0.5, pasos: 0, modo: 'nada', ac: ['re'], ins: 'kalimba', dos: 'cuerda', compases: 4 };
const tormenta = ['t1', 't2', 't1', 't3'], dulce = ['re', 'sol', 'si', 'sol'];
/** la partitura: no dice qué notas, dice cuánto y de qué manera, escena por escena y tramo por tramo */
const PARTITURA: Record<string, { base: Partial<Toma>; tramos: Record<string, Parte> }> = {
  claro: { base: { pad: 0.16, bajo: 0.12, mel: 0.3, hilo: 0.8, eco: 0.35, pasos: 0.25, modo: 'pregunta', ac: ['re', 'sol'] }, tramos: { 'algo-no-encaja': { pad: 0.1, mel: 0.25 }, tira: { pad: 0.34, bajo: 0.3, mel: 0.7, modo: 'andar', hilo: 1.2 }, 'salir-del-bosque': { pad: 0.32, bajo: 0.3, mel: 0.6, modo: 'andar', pasos: 0.5, ac: dulce } } },
  sierra: { base: { pad: 0.3, brillo: 0.5, raro: 0.05, bajo: 0.3, mel: 0.6, pulso: 0.12, hilo: 1, pasos: 0.6, modo: 'andar', ins: 'cuerda', dos: 'kalimba', ac: ['re', 'do', 'sol', 'si'] }, tramos: { huyen: { mel: 0, pad: 0.34, bajo: 0.55, raro: 0.35, modo: 'nada', ac: ['t1'] }, duda: { mel: 0, pad: 0.16, bajo: 0.2, modo: 'nada' }, arroyo: { mel: 0.7, pulso: 0.22, pad: 0.34 }, 'primeras-gotas': { raro: 0.22, bajo: 0.5, pulso: 0.32, ac: ['re', 't1', 'sol', 'mi'] }, boca: { raro: 0.35, bajo: 0.65, pulso: 0.36, ac: ['t1', 'mi'] } } },
  manos: { base: { eco: 1, ins: 'soplo', dos: 'lito', ac: ['re', 't1'], brillo: 0.3, compases: 6 }, tramos: { silencio: {}, 'la-mano': { pad: 0.08, bajo: 0.2 }, 'se-mueven': { pad: 0.3, bajo: 0.55, pulso: 0.45, mel: 0.9, modo: 'piedras', raro: 0.25 }, segunda: { pad: 0.12, bajo: 0.25, mel: 0.12, modo: 'sola' }, 'segunda-mira': { pad: 0.34, bajo: 0.55, pulso: 0.55, mel: 0.9, modo: 'piedras', raro: 0.4 }, tercera: { pad: 0.14, bajo: 0.3, mel: 0.12, modo: 'sola' }, 'tercera-mira': { pad: 0.36, bajo: 0.5, mel: 0.7, modo: 'sola', ins: 'arco', ac: ['si', 'mi'] }, salida: { pad: 0.2, bajo: 0.5, raro: 0.3, pulso: 0.2, hilo: 0.4, ac: tormenta } } },
  cornisa: { base: { pad: 0.42, brillo: 0.55, raro: 0.4, bajo: 0.7, mel: 0.55, pulso: 0.5, hilo: 1.25, eco: 0.55, pasos: 0.7, modo: 'tormenta', ins: 'cuerda', dos: 'arco', ac: tormenta, compases: 3 }, tramos: { 'filo-o-tunel': { pulso: 0.7, mel: 0.6 }, arriba: { pulso: 0.85, bajo: 0.85, raro: 0.55, pad: 0.52 } } },
  refugio: { base: { pad: 0.3, brillo: 0.35, raro: 0.35, bajo: 0.65, mel: 0.2, pulso: 0.4, hilo: 0.8, eco: 0.45, pasos: 0.4, modo: 'sola', ins: 'campana', dos: 'kalimba', ac: ['t1', 'si', 't2', 'mi'] }, tramos: { ramas: { pulso: 0, mel: 0.1, pad: 0.16, bajo: 0.35 }, 'baja-el-rayo': { pad: 0.5, raro: 0.9, brillo: 0.95, bajo: 0.9, mel: 0, modo: 'nada', pulso: 0 }, prender: { pad: 0.1, raro: 0.1, bajo: 0.3, mel: 0, modo: 'nada', pulso: 0, ac: ['si'] }, abrigo: { mundo: 0.72, pad: 0.42, brillo: 0.5, raro: 0, bajo: 0.4, mel: 1, pulso: 0, modo: 'cancion', ins: 'kalimba', ac: dulce, hilo: 0.3 }, 'pesan-los-ojos': { pad: 0.5, brillo: 0.22, raro: 0.3, bajo: 0.5, mel: 0.3, pulso: 0, modo: 'gotas', ins: 'vidrio', hilo: 0.2, ac: ['si', 'a1'] }, adentro: { pad: 0.36, brillo: 0.1, mel: 0, modo: 'nada', pulso: 0, hilo: 0 } } },
  adentro: { base: { pad: 0.55, brillo: 0.5, raro: 0.8, bajo: 0.55, mel: 0.35, eco: 1.1, mundo: 0.8, pasos: 1, modo: 'gotas', ins: 'vidrio', dos: 'campana', ac: ['a1', 'a2', 'a3', 'a2'], compases: 3 }, tramos: { chispas: { pad: 0.04, bajo: 0.12, mel: 0, modo: 'nada' }, 'cometa-de-luz': { pad: 0.42 }, 'niño-que-corre': { mel: 0.8, brillo: 0.7, modo: 'andar', ins: 'kalimba' }, 'zorro-de-luz': { mel: 0.45, pad: 0.55 }, alguien: { pad: 0.22, bajo: 0.5, raro: 0.2, brillo: 0.28, mel: 0.9, modo: 'sola', ins: 'arco', ac: ['si', 'mi'], compases: 4 }, 'levanta-la-cabeza': { pad: 0.6, brillo: 0.75, raro: 0.1, mel: 1, modo: 'canon', ins: 'kalimba', dos: 'arco', ac: dulce }, 'la-nube-se-abre': { pad: 0.95, brillo: 1, raro: 1, bajo: 1, pulso: 0.9, mel: 0, modo: 'nada', ac: ['t1', 't3'], compases: 1 } } },
  corazon: { base: { pad: 0.62, brillo: 0.7, raro: 0.8, bajo: 0.9, mel: 0.7, pulso: 0.8, hilo: 1.35, eco: 0.65, pasos: 0.8, modo: 'tormenta', ins: 'arco', dos: 'cuerda', ac: ['t1', 't2', 't3', 't4'], compases: 2 }, tramos: { respiro: { pad: 0.3, pulso: 0.2, mel: 0.2, brillo: 0.3, bajo: 0.6, modo: 'sola' }, losas: { mel: 0.8, pulso: 0.85 }, respiro2: { pad: 0.3, pulso: 0.25, mel: 0.2, brillo: 0.3, bajo: 0.6, modo: 'sola' }, losas2: { pad: 0.85, pulso: 1, mel: 0.9, bajo: 1, raro: 1, brillo: 0.9 }, cumbre: { pad: 0.9, pulso: 0.7, mel: 0.4 }, 'soltar-o-aferrarse': { pad: 0.34, brillo: 0.8, raro: 0.05, bajo: 0.4, pulso: 0, mel: 0.8, mundo: 0.5, modo: 'pregunta', ins: 'kalimba', ac: ['re'] }, 'hacia-el-charco': { pad: 0.4, brillo: 0.9, raro: 0, bajo: 0.4, pulso: 0, mel: 0, mundo: 0.5, ac: ['re'] }, cruce: { pad: 1, brillo: 1, raro: 1, bajo: 1, pulso: 0, mel: 0, modo: 'nada', ac: ['t3'] } } },
  nubes: { base: { eco: 1, brillo: 0.4, ins: 'vidrio', dos: 'kalimba', ac: ['n1', 'n2'], compases: 4 }, tramos: { 'del-otro-lado': { mundo: 0.35, tras: [13, { pad: 0.07, mundo: 0.8, mel: 0.25, modo: 'gotas' }] }, asomar: { pad: 0.26, bajo: 0.15, mel: 0.5, modo: 'gotas', pasos: 0.3 }, 'llegar-arriba': { pad: 0.5, brillo: 0.65, bajo: 0.35, mel: 0.8, modo: 'gotas', pasos: 0.4, ac: ['n1', 'n2', 'si', 'n2'] }, 'nada-que-hacer': { pad: 0.3, brillo: 0.5, bajo: 0.22, mel: 1, modo: 'cancion', ins: 'campana', pasos: 0.3 }, volver: { pad: 0.24, bajo: 0.2, mel: 0.3, modo: 'gotas' }, 'caer-con-la-lluvia': { pad: 0.5, brillo: 0.8, mel: 0, modo: 'nada' } } },
  bajada: { base: { pad: 0.28, brillo: 0.5, bajo: 0.22, mel: 0.65, hilo: 0.5, pasos: 0.6, modo: 'andar', ins: 'kalimba', dos: 'cuerda', ac: ['re', 'sol', 'si', 'la'] }, tramos: { 'caer-despacio': { pad: 0.3, mel: 0.2, modo: 'gotas' }, 'humo-o-lluvia': { mel: 0.6 }, seguir: { pad: 0.36, mel: 0.5 } } },
  vuelta: { base: { pad: 0.24, brillo: 0.45, bajo: 0.18, mel: 0.35, eco: 0.35, pasos: 0.4, modo: 'andar', ins: 'kalimba', dos: 'arco', ac: dulce }, tramos: { llegar: {}, elegir: { pad: 0.16, mel: 0.2, modo: 'pregunta' }, cambio: { pad: 0.5, bajo: 0.4, brillo: 0.7, mel: 0, modo: 'nada' }, verse: { pad: 0.36, bajo: 0.3, mel: 1, modo: 'canon' }, amanece: { pad: 0.4, bajo: 0.34, brillo: 0.6, mel: 1, modo: 'canon' }, 'abrir-los-ojos': { pad: 0.3, mel: 0, modo: 'nada', tras: [5, { mel: 1, modo: 'canon', pad: 0.36, bajo: 0.3 }] }, 'llueve-igual': { pad: 0.4, bajo: 0.34, brillo: 0.6, mel: 1, modo: 'canon' } } },
};

interface Voz { f: number; g: number; lado: number; osc: OscillatorNode[]; gan: GainNode[] }
export class Musica {
  private meta: Toma = { ...CERO }; private ya = { ...CERO }; private tras: [number, Partial<Toma>] | null = null; private tBeat = 0; private esc = '';
  private voces: Voz[] = []; private lpPad: BiquadFilterNode; private gPad: GainNode; private del: DelayNode; private gDel: GainNode; private bajo: OscillatorNode[] = []; private gBajo: GainNode; private gB2: GainNode;
  private hilo: { osc: OscillatorNode; g: GainNode; n: number }[] = []; private gHilo: GainNode; private pHilo: PannerNode; private canta = 5; private barrido = 0; private barre = 0;
  private T8 = 60 / 84 / 2; private prox = 0; private n = 0; private cola: { n: number; f: number; v: number; ins: Nombre; dura: number; de: number }[] = []; private libre = 8; private ia = 0; private tAc = 0; private ac: Acorde = AC.re; private guion: [number, string][] = []; private tVoz = 0; private arp = 0; private npaso = 0; private tPaso = 0; private vuelta = 0; private oct = 1; private tOct = 0; calla = 0; tVista = 0; private quieto = 0;
  constructor(private m: Mesa, private out: AudioNode, nv: number) {
    const c = m.ctx, onda = c.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0, 0]), new Float32Array([0, 1, 0.4, 0.2, 0.09, 0.055, 0.03])), mer = c.createChannelMerger(2);
    this.lpPad = c.createBiquadFilter(); this.lpPad.type = 'lowpass'; this.lpPad.frequency.value = 600; this.lpPad.Q.value = 0.4; this.gPad = c.createGain(); this.gPad.gain.value = 0; this.del = c.createDelay(0.05); this.del.delayTime.value = 0.008; this.gDel = c.createGain(); this.gDel.gain.value = 0; const eP = c.createGain(); eP.gain.value = 0.55;
    for (let i = 0; i < nv; i++) { const v: Voz = { f: 0, g: 0, lado: ((i * 0.618) % 1) * 2 - 1, osc: [], gan: [] }; for (const e of [0, 1]) { const o = c.createOscillator(), g = c.createGain(); o.setPeriodicWave(onda); o.frequency.value = 147; g.gain.value = 0; o.connect(g); g.connect(mer, 0, e); o.start(); v.osc.push(o); v.gan.push(g); } this.voces.push(v); }
    mer.connect(this.lpPad); this.lpPad.connect(this.gPad); this.lpPad.connect(this.del); this.del.connect(this.gDel); this.gDel.connect(this.gPad); this.gPad.connect(out); this.gPad.connect(eP); eP.connect(m.eco);
    this.gBajo = c.createGain(); this.gBajo.gain.value = 0; this.gBajo.connect(out); this.gB2 = c.createGain(); this.gB2.gain.value = 0.42; this.gB2.connect(this.gBajo); for (const [k, d] of [[1, this.gBajo], [2, this.gB2], [3, this.gB2]] as [number, GainNode][]) { const o = c.createOscillator(); o.frequency.value = F0 * k; if (k === 3) { const g = c.createGain(); g.gain.value = 0.35; o.connect(g); g.connect(d); } else o.connect(d); o.start(); this.bajo.push(o); }
    this.gHilo = c.createGain(); this.gHilo.gain.value = 0; this.pHilo = c.createPanner(); this.pHilo.panningModel = m.hrtf ? 'HRTF' : 'equalpower'; this.pHilo.refDistance = 5; this.pHilo.rolloffFactor = 0.8; const eH = c.createGain(); eH.gain.value = 0.6; this.gHilo.connect(this.pHilo); this.pHilo.connect(out); this.gHilo.connect(eH); eH.connect(m.eco);
    for (let n = 5; n <= 18; n++) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = F0 * 2 * n; g.gain.value = 0; o.connect(g); g.connect(this.gHilo); o.start(); this.hilo.push({ osc: o, g, n }); }
  }

  escena(g: Game) { this.esc = g.scene.id; this.cola = []; this.guion = []; this.libre = this.n + 10; this.ia = 0; this.tAc = this.n; this.oct = 1; this.calla = 0; }
  tramo(id: string) { const p = PARTITURA[this.esc] ?? { base: {}, tramos: {} }, t = p.tramos[id] ?? {}, modo = this.meta.modo; this.meta = { ...CERO, ...p.base, ...t }; this.tras = t.tras ?? null; this.tBeat = 0; if (this.meta.modo !== modo) { this.cola = []; this.guion = []; this.libre = this.n + (this.meta.modo === 'cancion' || this.meta.modo === 'canon' ? 2 : 6); } this.tAc = Math.min(this.tAc, this.n + 2); }
  menu() { this.esc = 'claro'; this.meta = { ...CERO, pad: 0.2, brillo: 0.4, bajo: 0.15, mel: 0.35, modo: 'pregunta', ac: ['re', 'sol', 'si', 'sol'], mundo: 0.7 }; this.tras = null; this.cola = []; this.libre = this.n + 6; }

  /** el acorde de ahora, como lista de frecuencias dentro de un registro */
  private tonos(lo: number, hi: number) { const o: number[] = []; for (const p of this.ac.p) for (let f = F0 * this.ac.r * p / 4; f < hi; f *= 2) if (f >= lo) o.push(f); return [...new Set(o.map(x => +x.toFixed(2)))].sort((a, b) => a - b); }
  private pegar(f: number) { let b = f, d = 1e9; for (const x of this.tonos(f * 0.8, f * 1.25)) { const q = Math.abs(Math.log2(x / f)); if (q < d) { d = q; b = x; } } return b; }
  /** de dónde sale la melodía: casi siempre, de quien lleva el cuento en ese momento */
  private origen(g: Game): [number, number, number] { const k = g.kite, p = g.p, id = g.scene.id; if (id === 'adentro') return [0, 4, Math.min(p.z - 12, -20)]; if (id === 'vuelta' || id === 'refugio' && (g.flags.fuego ?? 0) > 0.3) { const f = g.level.props.find(q => q.k === 'hoguera')!; return [f.x, f.y + 1, f.z]; } if (k.state === 'mano' || k.state === 'atado') return [k.x, k.y, k.z]; return [p.x + 3, p.y + 6, p.z - 9]; }
  nota(ins: Nombre, f: number, v: number, t: number, o: { x?: number; y?: number; z?: number; pan?: number; dura?: number; eco?: number } = {}) {
    const c = this.m.ctx, dt = Math.max(0, t - c.currentTime), k = f / REF, suave = clamp(1.25 - Math.log2(Math.max(k, 0.5)) * 0.22, 0.4, 1.3) * (PESO[ins] ?? 1), larga = (ins === 'arco' || ins === 'soplo') && o.dura; if (larga) { this.frota(ins, k, v * suave, c.currentTime + dt, o.dura!, o); return; }
    golpe({ ...this.m, seco: this.out }, ins, v * suave, { x: o.x, y: o.y, z: o.z, pan: o.pan, t: dt, tono: k, ref: 7, roll: 0.5, eco: o.eco ?? 0.55 });
  }
  /** notas largas: entran, se quedan lo que haga falta y se van */
  private frota(ins: Nombre, k: number, v: number, t: number, dura: number, o: { x?: number; y?: number; z?: number; pan?: number; eco?: number }) {
    const c = this.m.ctx, s = c.createBufferSource(), g = c.createGain(), e = c.createGain(); s.buffer = this.m.buf(ins); s.playbackRate.value = k; const largo = s.buffer.duration / k, fin = Math.min(largo, dura + 1.1); g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, t + Math.max(0.05, fin - 1)); g.gain.linearRampToValueAtTime(0, t + fin); s.connect(g); e.gain.value = o.eco ?? 0.7; g.connect(e); e.connect(this.m.eco);
    let p: AudioNode; if (o.x !== undefined) { const q = c.createPanner(); q.panningModel = this.m.hrtf ? 'HRTF' : 'equalpower'; q.refDistance = 7; q.rolloffFactor = 0.5; if (q.positionX) { q.positionX.value = o.x; q.positionY.value = o.y!; q.positionZ.value = o.z!; } else (q as any).setPosition(o.x, o.y, o.z); p = q; } else { const q = c.createStereoPanner(); q.pan.value = o.pan ?? 0; p = q; }
    g.connect(p); p.connect(this.out); s.start(t); s.stop(t + fin + 0.05); s.onended = () => { s.disconnect(); g.disconnect(); e.disconnect(); p.disconnect(); };
  }

  /** una frase nueva: qué pedazo de la canción, con qué voz, cuánto se tuerce */
  private frase(g: Game) {
    const M = this.meta, r = this.m.azar, n0 = this.n + 1, raro = this.ya.raro, meter = (L: Nota[], ins: Nombre, v: number, o: { x?: number; oct?: number; corre?: number; tuerce?: number; pega?: boolean } = {}) => { for (const [n, t, d] of L) { let f = n * F0 * (o.oct ?? 1); if (o.pega && t % 4 === 0) f = this.pegar(f); if (o.tuerce && r() < o.tuerce) f = this.pegar(f * (r() < 0.5 ? 1.06 : 0.945)); this.cola.push({ n: n0 + (o.corre ?? 0) + Math.round(t * (o.x ?? 1)), f, v: v * (0.78 + 0.22 * (t % 4 === 0 ? 1 : r())), ins, dura: d * (o.x ?? 1), de: o.oct && o.oct < 1 ? 1 : 0 }); } };
    const fin = (n: number, aire: number) => { this.libre = n0 + n + Math.round(aire * (0.7 + r() * 0.8) * lerp(1.7, 0.7, clamp(M.mel))); };
    switch (M.modo) {
      case 'pregunta': { const L = trozo(A, 0, 1); L[3] = [r() < 0.5 ? 18 : 22, 4, 4]; meter(L.slice(0, 2 + Math.floor(r() * 2.99)), M.ins, 0.3, { x: 2 }); fin(16, 26); break; }
      case 'andar': { const k = this.vuelta++ % 5, L = k === 0 ? trozo(A, 0, 2) : k === 1 ? trozo(A, 2, 4) : k === 2 ? trozo(A, 0, 1) : k === 3 ? trozo(B, 0, 2) : trozo(A, 0, 1).map(([n, t, d]) => [n * (4 / 3), t, d] as Nota); meter(L, M.ins, 0.32, { pega: true, tuerce: raro * 0.5 }); const largo = k === 2 || k === 4 ? 8 : 16; if (r() < 0.6) meter(trozo(L, 0, 1).slice(-3), M.dos, 0.17, { corre: largo, pega: true, oct: r() < 0.5 ? 1 : 0.5 }); fin(largo + 6, 12); break; }
      case 'tormenta': { const L = trozo(r() < 0.5 ? A : B, Math.floor(r() * 3), 4).slice(0, 5 + Math.floor(r() * 4)); meter(L.map(([n, t, d]) => [n, t - L[0][1], d]), M.ins, 0.36, { pega: true, tuerce: 0.35 + raro * 0.4, x: r() < 0.3 ? 0.5 : 1 }); if (r() < 0.55) meter(L.slice(0, 4).map(([n, t, d]) => [n, t - L[0][1], d]), M.dos, 0.27, { corre: 3, pega: true, oct: 0.5, tuerce: 0.3 }); fin(14, 9); break; }
      case 'piedras': { const L = trozo(A, 0, 2); for (const [, t] of L) { this.cola.push({ n: n0 + t, f: REF * (t % 4 ? 1.5 : 1), v: 0.32, ins: 'lito', dura: 1, de: 2 }); if (r() < 0.4) this.cola.push({ n: n0 + t + 1, f: REF * 2.25, v: 0.16, ins: 'lito', dura: 1, de: 2 }); } fin(16, 2); break; }
      case 'sola': { const L = trozo(A, 0, r() < 0.5 ? 1 : 2); if (L.length > 4) L.pop(); meter(L, M.ins, M.ins === 'arco' ? 0.24 : 0.2, { x: 2, oct: 0.5, pega: true }); fin(L.length > 4 ? 32 : 16, 18); break; }
      case 'gotas': { const L = trozo(r() < 0.6 ? A : B, Math.floor(r() * 3), 4).slice(0, 3 + Math.floor(r() * 3)); L.forEach(([n], i) => this.cola.push({ n: n0 + i * 5 + Math.floor(r() * 4), f: this.pegar(n * F0 * (r() < 0.25 ? 2 : 1)), v: 0.2, ins: M.ins, dura: 5, de: 0 })); fin(L.length * 5, 16); break; }
      case 'cancion': case 'canon': { const par = this.vuelta++ % 2, x = M.ins === 'campana' ? 2 : 1; for (const [T, c] of [[A, 0], [B, 32]] as [Nota[], number][]) { meter(T, M.ins, 0.42, { corre: c * x, x }); for (const [a, t] of ARMONIA) this.guion.push([n0 + (c + t) * x, a]); } if (M.modo === 'canon') meter(A, M.dos, M.dos === 'arco' ? 0.25 : 0.3, { x: 2, oct: 0.5 }); else if (par) meter(trozo(A, 0, 2), M.dos, 0.14, { oct: 0.5, corre: 4 }); fin(64 * x, 5); break; }
    }
  }

  private tic(t: number, g: Game) {
    const M = this.ya, m = this.m, r = m.azar, n = this.n, ahora = m.ctx.currentTime, dt = Math.max(0, t - ahora), F = g.p, de = this.origen(g);
    // acordes: solos, o siguiendo la canción
    const q = this.guion.findIndex(h => h[0] <= n); if (q >= 0) { this.ac = AC[this.guion[q][1]]; this.guion.splice(q, 1); this.tAc = n + 32; } else if (n >= this.tAc && !this.guion.length) { const L = this.meta.ac; this.ac = AC[L[this.ia++ % L.length]]; this.tAc = n + this.meta.compases * 8; }
    if (M.mel > 0.05 && !this.cola.length && n >= this.libre && this.meta.modo !== 'nada') this.frase(g);
    for (const e of this.cola) if (e.n <= n) { const v = e.v * smooth(0, 0.35, M.mel) * (this.quieto > 7 && this.meta.modo === 'andar' ? 0.5 : 1), p = e.de === 1 ? { x: de[0] + 2, y: de[1] - 1, z: de[2] } : e.de === 2 ? { x: F.x + (r() - 0.5) * 6, y: F.y + 1, z: F.z - 2 } : { x: de[0], y: de[1], z: de[2] }; this.nota(e.ins, e.f, v, t + r() * 0.012, { ...p, dura: e.dura * this.T8 }); } this.cola = this.cola.filter(e => e.n > n);
    // pulso: un corazón de cuero que se apura con la tormenta
    if (M.pulso > 0.04) { const b = n % 8, v = M.pulso, k = b === 0 ? 1 : b === 3 ? 0.62 : b === 6 && v > 0.6 ? 0.5 : b === 5 && v > 0.85 ? 0.4 : 0; if (k) golpe({ ...m, seco: this.out }, 'tambor', k * v * 0.44, { t: dt, tono: 0.86 + (b ? 0.08 : 0), lp: 900 + v * 1500, eco: 0.3 }); if (v > 0.3 && r() < v * 0.34) golpe({ ...m, seco: this.out }, 'lito', 0.07 * v, { t: dt + (r() < 0.3 ? this.T8 / 2 : 0), tono: 0.8 + r() * 1.2, pan: r() * 1.6 - 0.8, eco: 0.6 }); }
  }

  update(dt: number, g: Game, a: { intensidad: number; calma: boolean }) {
    const c = this.m.ctx, now = c.currentTime, p = g.p, M = this.ya, T = this.meta, w = g.env.viento, I = (0.5 + 0.5 * a.intensidad) * (a.calma ? 0.7 : 1); this.tBeat += dt; this.quieto = p.speed > 0.5 ? 0 : this.quieto + dt; if (this.tOct > 0 && (this.tOct -= dt) <= 0) this.oct = 1;
    if (this.tras && this.tBeat > this.tras[0]) { Object.assign(T, this.tras[1]); this.tras = null; this.libre = this.n + 2; }
    this.calla = Math.max(0, this.calla - dt); const s = this.calla > 0 ? 0 : 1; for (const k of ['pad', 'brillo', 'raro', 'bajo', 'mel', 'pulso', 'hilo', 'mundo', 'eco', 'pasos'] as const) { const q = (k === 'pad' || k === 'bajo' || k === 'mel' || k === 'pulso' || k === 'hilo') ? T[k] * s : T[k]; M[k] = ease(M[k], q, !s ? 2.4 : q < M[k] ? 0.55 : 0.4, dt); }
    // el reloj: corcheas; se acomoda solo a los pasos de quien camina
    if (this.prox < now) this.prox = now + 0.03; while (this.prox < now + 0.16) { this.tic(this.prox, g); this.n++; this.prox += this.T8; }

    const adentro = g.eyes, corre = smooth(3, 4.6, p.speed), psy = g.psy, respira = Math.sin(this.tVista * 0.83) * 0.6 + Math.sin(this.tVista * 0.47) * 0.4;
    // colchón: muchos tonos a la vez, cada uno con su propia marea; dos oídos apenas distintos
    if ((this.tVoz -= dt) < 0) {
      this.tVoz = 0.09; const L: number[] = []; for (const q of this.ac.p) L.push(F0 * this.ac.r * q * this.oct); for (const q of this.ac.p) { const f = F0 * this.ac.r * q * 2 * this.oct; if (f < 1250) L.push(f); } const quedan = [...this.voces], desliza = 0.35 + psy.curva * 2 + M.raro * 0.9;
      for (let i = 0; i < Math.min(L.length, this.voces.length); i++) { const f = L[i]; let b = 0, bd = 1e9; quedan.forEach((v, j) => { const d = v.f ? Math.abs(Math.log2(v.f / f)) : 2; if (d < bd) { bd = d; b = j; } }); const v = quedan.splice(b, 1)[0], j = this.voces.indexOf(v), marea = 0.28 + 0.72 * smooth(-0.55, 0.6, noise(this.tVista * (0.06 + M.raro * 0.12) + j * 7.3, j * 3.1)), gr = 0.17 * marea / (1 + (f / 420) ** 1.15), sep = (0.25 + psy.separa * 5.5 + adentro * 3) * I * (j % 2 ? 1 : -1), des = psy.deshace > 0.2 ? (noise(this.tVista * 9 + j * 5, 40 + j) > psy.deshace * 1.1 - 0.5 ? 1 : 0.12) : 1; v.f = f; [0, 1].forEach(e => { v.osc[e].frequency.setTargetAtTime(f + (e ? sep : -sep) * 0.5, now, desliza); v.gan[e].gain.setTargetAtTime(gr * des * (1 + (e ? 1 : -1) * v.lado * 0.45), now, des < 1 ? 0.05 : 0.3); }); }
      for (const v of quedan) for (const q of v.gan) q.gain.setTargetAtTime(0, now, 0.8);
      const fb = F0 * this.ac.r * (F0 * this.ac.r < 29 ? 2 : 1); [1, 2, 3].forEach((k, i) => this.bajo[i].frequency.setTargetAtTime(fb * k, now, 0.5));
      this.lpPad.frequency.setTargetAtTime(clamp(260 * 2 ** (M.brillo * 3.7 + corre * 0.5 + respira * psy.respira * 0.9 - adentro * 1.1), 140, 6000), now, 0.25); this.del.delayTime.setTargetAtTime(0.007 + 0.0055 * Math.sin(this.tVista * (0.5 + psy.fluye)), now, 0.2); this.gDel.gain.setTargetAtTime(psy.fluye * 0.75 * I, now, 0.4);
    }
    this.gPad.gain.setTargetAtTime((M.pad + adentro * 0.18) * 0.86 * (1 + respira * (0.1 + psy.respira * 0.34)), now, 0.18); this.gBajo.gain.setTargetAtTime((M.bajo + adentro * 0.08) * 0.23 * (0.82 + 0.18 * respira + corre * 0.12), now, 0.25);
    // el hilo canta: el viento elige qué armónicos
    const k = g.kite, enMano = k.state === 'mano', alto = enMano || k.state === 'atado'; this.barre = Math.max(0, this.barre - dt); const quiere = 6 + w * 5.5 + noise(this.tVista * 0.33, 11) * (2.2 + w * 2.6) + (p.ground ? 0 : 2.4) + corre * 1.5 + this.barrido * this.barre; this.canta = ease(this.canta, quiere, 1.7, dt);
    const ancho = 0.62 + w * 1.7 + M.raro * 0.9; if (alto || this.gHilo.gain.value > 0.001) { for (const h of this.hilo) { h.osc.frequency.setTargetAtTime(F0 * 2 * this.ac.r * (this.ac.r < 0.7 ? 1.5 : 1) * h.n, now, 0.4); h.g.gain.setTargetAtTime(Math.exp(-(((h.n - this.canta) / ancho) ** 2)) / (1 + (h.n - 5) * 0.07) * (0.8 + 0.2 * noise(this.tVista * 5.3, h.n * 3)), now, 0.12); } }
    this.gHilo.gain.setTargetAtTime((alto ? M.hilo : 0) * (k.state === 'atado' ? 0.055 : 0.016 + w * 0.05 + k.tension * 0.02 + g.pulling * 0.03 + k.lit * 0.03) * (p.shelter > 0.5 ? 0.6 : 1) * (1 - adentro * 0.7) + (this.barre > 0 ? 0.05 : 0), now, 0.3); if (this.pHilo.positionX) { this.pHilo.positionX.setTargetAtTime(k.x, now, 0.06); this.pHilo.positionY.setTargetAtTime(k.y, now, 0.06); this.pHilo.positionZ.setTargetAtTime(k.z, now, 0.06); }
  }

  /** cada paso toca una nota del acorde; al correr, la escalera sube */
  private paso(g: Game) {
    const now = this.m.ctx.currentTime, p = g.p, corre = p.speed > 3.6, d = now - this.tPaso; this.tPaso = now; this.npaso++;
    if (d > 0.18 && d < 0.5) { const q = corre ? this.T8 * 2 / 3 : this.T8, u = d * (corre ? 1.5 : 1); if (u > 0.3 && u < 0.44) this.T8 = lerp(this.T8, u, 0.04); let e = ((now + 0.01 - this.prox) / q) % 1; e = e > 0.5 ? e - 1 : e < -0.5 ? e + 1 : e; this.prox += e * q * 0.1; }
    const v = this.ya.pasos * (this.calla > 0 ? 0 : 1); if (v < 0.05 || (!corre && this.npaso % 2)) return; const L = this.tonos(290, corre ? 1250 : 760); if (!L.length) return; this.arp = corre ? this.arp + 1 : clamp(this.arp + Math.round((this.m.azar() - 0.5) * 3.4), 0, L.length - 1); const f = L[corre ? Math.abs((this.arp % (2 * L.length - 2 || 1)) - (L.length - 1)) % L.length : Math.min(this.arp, L.length - 1)], ins: Nombre = g.scene.id === 'adentro' ? 'vidrio' : g.scene.id === 'nubes' ? 'gota' : g.scene.id === 'corazon' || g.scene.id === 'cornisa' ? 'cuerda' : 'kalimba';
    this.nota(ins, f, v * (corre ? 0.13 : 0.1), now, { pan: (this.npaso % 4 < 2 ? -1 : 1) * 0.3, eco: 0.6 });
  }
  /** una lluvia de notas sueltas que se junta en un acorde: así suena una figura cuando se arma */
  private juntar(x: number, y: number, z: number, n: number, dur: number, ins: Nombre, v: number) { const now = this.m.ctx.currentTime, L = this.tonos(290, 1500), r = this.m.azar; for (let i = 0; i < n; i++) { const u = (i + r()) / n, f = L[Math.floor(r() * L.length)], s = 220 * 12 ** r(), k = u * u * (3 - 2 * u), a = r() * 6.283, d = (1 - k) * 12; this.nota(ins, Math.exp(lerp(Math.log(s), Math.log(f), k)), v * (0.35 + 0.65 * k), now + u * dur, { x: x + Math.sin(a) * d, y: y + (1 - k) * 6 * r(), z: z + Math.cos(a) * d, eco: 0.8 }); } }
  private arpegio(L: number[], ins: Nombre, v: number, paso: number, o: { x?: number; y?: number; z?: number } = {}) { const now = this.m.ctx.currentTime; L.forEach((n, i) => this.nota(ins, n * F0, v, now + 0.02 + i * paso, { ...o, pan: o.x === undefined ? (i % 2 ? 0.4 : -0.4) : undefined, eco: 0.8 })); }

  event(e: Ev, g: Game) {
    const p = g.p, now = this.m.ctx.currentTime, k = g.kite; switch (e.t) {
      case 'escena': this.escena(g); break; case 'tramo': this.tramo(e.id!); break; case 'paso': this.paso(g); break;
      case 'hilo': this.barrido = 9; this.barre = 2.6; this.arpegio([8, 12, 16, 18, 20, 24], 'cuerda', 0.32, 0.11, { x: k.x, y: k.y, z: k.z }); break;
      case 'saltar': this.barre = Math.max(this.barre, 0.7); this.barrido = 6; { const L = this.tonos(420, 1300); [0, 2, 4].forEach((j, i) => this.nota(g.scene.id === 'adentro' ? 'vidrio' : 'kalimba', L[Math.min(L.length - 1, j)], 0.1, now + i * 0.06, { pan: i * 0.4 - 0.4 })); } break;
      case 'caer': if ((e.v ?? 0) > 0.25) { this.tAc = Math.min(this.tAc, this.n + 1); this.nota('campana', this.tonos(140, 300)[0] ?? 147, 0.1 + (e.v ?? 0) * 0.16, now, {}); } break;
      case 'tocar': { const i = e.id ?? '', o = { x: e.x, y: e.y, z: e.z }; if (i.startsWith('flor')) this.arpegio([20 + Math.floor(this.m.azar() * 3) * 4, 32], 'vidrio', 0.18, 0.09, o); else if (i.startsWith('panel')) this.arpegio([4, 6, 8, 9], 'campana', 0.3, 0.05, o); else if (i === 'charco') this.arpegio([16, 18, 24], 'vidrio', 0.2, 0.13, o); else if (i === 'grande') this.arpegio([2, 4, 6, 8, 10, 12, 16, 20], 'campana', 0.34, 0.16, o); else if (i === 'zorro') this.arpegio([12, 15], 'kalimba', 0.22, 0.12, o); else if (i.startsWith('rama')) this.arpegio([8 + 2 * Number(i.slice(4) || 0)], 'kalimba', 0.24, 0.1, o); else if (i !== 'hilo') this.arpegio([10, 12], 'kalimba', 0.2, 0.1, o); break; }
      case 'figura': { const z = Math.min(p.z - 14, -18), gi = e.id === 'gigante'; if (!gi) { this.juntar(0, 4, z, 34, 3.4, 'vidrio', 0.13); this.cola = []; this.libre = this.n + 12; } else this.juntar(p.x, p.y + 14, p.z - 40, 26, 3, 'campana', 0.12); break; }
      case 'electrizar': for (let i = 0; i < 30; i++) this.nota(i % 3 ? 'vidrio' : 'campana', F0 * (34 - i), 0.12 + i * 0.004, now + 0.15 + i * 0.05, { x: k.x + 2, y: k.y + 34 * (1 - i / 30), z: k.z - 5, eco: 0.9 }); golpe({ ...this.m, seco: this.out }, 'tambor', 0.7, { t: 1.7, tono: 0.55, eco: 0.6 }); this.barrido = 8; this.barre = 6; break;
      case 'fuego': this.ac = AC.re; this.tAc = this.n + 16; this.libre = this.n + 12; this.cola = []; this.arpegio([4, 6, 8, 10, 12, 15, 16, 20], 'campana', 0.26, 0.13); break;
      case 'abrir': for (let i = 0; i < 34; i++) { const u = i / 34; golpe({ ...this.m, seco: this.out }, 'tambor', 0.14 + u * 0.5, { t: 11.5 * (1 - (1 - u) ** 1.7), tono: 0.7 + u * 0.35, lp: 500 + u * 2500, eco: 0.5 }); } break;
      case 'soltar': this.barrido = 13; this.barre = 5; this.cola = []; this.arpegio([12, 16, 18, 20, 24, 32, 36, 40], 'kalimba', 0.3, 0.17, { x: k.x, y: k.y + 3, z: k.z }); break;
      case 'aferrar': golpe({ ...this.m, seco: this.out }, 'tambor', 0.8, { tono: 0.6, eco: 0.7 }); this.barrido = 5; this.barre = 5; break;
      case 'cruzar': this.calla = 6; this.cola = []; this.guion = []; this.nota('campana', 6 * F0, 0.34, now + 0.35, { eco: 1 }); [16, 20, 24, 30, 36].forEach((n, i) => this.nota('vidrio', n * F0, 0.13, now + 2.2 + i * 0.62, { x: p.x + (i - 2) * 5, y: p.y - 6, z: p.z - 16, eco: 1 })); break;
      case 'soltarse': this.cola = []; this.arpegio([36, 32, 27, 24, 20, 18, 16, 12], 'vidrio', 0.2, 0.3, { x: p.x, y: p.y + 3, z: p.z - 2 }); break;
      case 'silencio': this.calla = 11; this.cola = []; this.guion = []; break;
      case 'asomar': this.nota('campana', 12 * F0, 0.3, now, { x: p.x, y: p.y + 6, z: p.z - 14, eco: 1 }); break;
      case 'crecer': this.oct = 0.5; this.arpegio([24, 20, 18, 16, 40 / 3, 12, 10, 8, 6, 4], 'campana', 0.24, 0.42); this.tOct = 9; break;
      case 'quedarse': this.arpegio([8, 10, 12, 15, 16], 'kalimba', 0.26, 0.2); break;
      case 'elige-lluvia': this.arpegio([16, 18, 24, 27, 32], 'vidrio', 0.22, 0.12); break;
      case 'fin': this.cola = []; this.guion = []; this.arpegio([4, 6, 8, 12, 16, 20], 'campana', 0.24, 0.2); this.meta = { ...CERO }; break;
    }
  }
}
