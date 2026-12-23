import { describe, expect, it } from 'vitest';
import { eco, RECETAS, type Lugar, type Nombre } from '../src/audio/muestras';

/** Un número roto en un solo sonido deja mudo a todo el juego: se revisan todos. */
const mide = (o: Float32Array) => { let pico = 0, suma = 0, rotos = 0; for (const x of o) { if (!Number.isFinite(x)) { rotos++; continue; } pico = Math.max(pico, Math.abs(x)); suma += x * x; } return { pico, rms: Math.sqrt(suma / o.length), rotos }; };
describe('sonidos hechos con código', () => {
  it.each(Object.keys(RECETAS) as Nombre[])('%s suena, sin números rotos ni saturación', n => { const m = mide(RECETAS[n]()); expect(m.rotos).toBe(0); expect(m.pico).toBeLessThanOrEqual(1); expect(m.rms).toBeGreaterThan(0.004); });
  it.each(['claro', 'sierra', 'cueva', 'bosque', 'adentro', 'nube', 'cumbre'] as Lugar[])('el eco de %s se apaga', l => { for (const sr of [44100, 48000]) for (const o of eco(l, sr)) { const m = mide(o), fin = mide(o.subarray(o.length - sr / 10)); expect(m.rotos).toBe(0); expect(m.rms).toBeGreaterThan(1e-4); expect(fin.rms).toBeLessThan(m.rms * 0.2); } });
});
