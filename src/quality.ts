import { clamp, lerp } from './core/math';
import type { Calidad } from './view/view';

/** Mide cada cuadro y mueve un solo número (0..1) de a poquito; de ahí sale todo lo demás. */
export class Quality {
  level: number; private ema = 16; private slow = 0; private fast = 0; private techo = 1; private techoT = 0; private last: Calidad | null = null; fixed: number | null = null; private sm = 2048; private largos = 0;
  constructor(mobile: boolean) { this.level = mobile ? 0.32 : 0.7; }
  tick(ms: number, dt: number) {
    if (this.fixed !== null) { this.level = this.fixed; return; }
    if (ms > 250) { if (++this.largos < 3) return; ms = 250; } else this.largos = 0; // uno suelto es una carga o una pestaña dormida; tres seguidos ya es una máquina lenta
    this.ema += (ms - this.ema) * 0.06; this.techoT += dt; if (this.techoT > 45) { this.techo = Math.min(1, this.techo + 0.1); this.techoT = 0; }
    if (this.ema > 20.5) { this.slow += dt; this.fast = 0; if (this.slow > 0.7) { this.techo = Math.min(this.techo, this.level + 0.02); this.level = clamp(this.level - dt * clamp((this.ema - 18) / 60, 0.04, 0.5)); } }
    else if (this.ema < 17.6) { this.fast += dt; this.slow = 0; if (this.fast > 3 && this.level < this.techo) this.level = clamp(this.level + dt * 0.03); }
    else { this.slow = Math.max(0, this.slow - dt); }
  }
  get(): Calidad {
    const L = this.level; if (L < 0.28 && this.sm !== 0 && this.sm !== 1024) this.sm = 1024; if (this.sm === 2048 && L < 0.5) this.sm = 1024; else if (this.sm === 1024 && L > 0.62) this.sm = 2048; if (this.sm === 1024 && L < 0.12) this.sm = 0; else if (this.sm === 0 && L > 0.24) this.sm = 1024;
    const st = (v: number, n: number) => Math.round(v * n) / n; // escalones finos: la imagen no salta
    return this.last = { escala: st(lerp(0.5, 1, L), 24), pasto: lerp(0.16, 1, L), hojas: st(lerp(0.4, 1, L), 20), lluvia: lerp(0.35, 1, L), sombra: this.sm, espejo: st(lerp(0.4, 1, L), 8), espejoCada: L < 0.45 ? 2 : 1, puntos: lerp(0.55, 1, clamp(L * 1.4)) };
  }
}
