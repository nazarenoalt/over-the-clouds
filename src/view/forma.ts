import * as THREE from 'three';
import { clamp, lerp } from '../core/math';

/**
 * Escultura con volúmenes blandos.
 * Un cuerpo es una lista de trazos (conos, óvalos, cajas) que se funden entre sí;
 * de ahí sale una sola piel lisa, con su color, su sombra en los pliegues y el hueso que la mueve.
 */
export type P3 = [number, number, number];
export interface Opc {
  /** hueso que lo mueve; las medidas van en el sistema de ese hueso */
  j?: string;
  /** color */
  c?: number;
  /** cuánto se funde con lo anterior de su parte */
  k?: number;
  /** aplastar la sección: [ancho, hondo] */
  s?: [number, number];
  rot?: P3;
  /** en vez de sumar, saca */
  resta?: boolean;
  /** no es forma: sólo pinta lo que toca. `borde`: qué tan suave termina; `dientes`: bordes recortados */
  pinta?: boolean; borde?: number; dientes?: number;
}
interface Parte { k: number; kj: number; j: string; c: number; papel: number; rug?: (x: number, y: number, z: number) => number; inv: Float64Array }
interface Trazo { tipo: 0 | 1 | 2; inv: Float64Array; q: number[]; k: number; parte: number; resta: boolean; c: THREE.Color; j: string; o: THREE.Vector3; r: number; borde: number; dientes: number }

const I = new THREE.Matrix4(), hy = Math.hypot, S = 18;
const filas = (m: THREE.Matrix4) => { const e = m.clone().invert().elements; return new Float64Array([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]); };

export interface Malla { geo: THREE.BufferGeometry; joints: string[] }

export class Escultura {
  private partes: Parte[] = []; private T: Trazo[] = []; private P: Trazo[] = []; private cur = 0;
  constructor(private marco: (j: string) => THREE.Matrix4 = () => I) {}

  /** empieza una parte: por dentro se funde con `kj`, con las otras partes apenas con `k` (así dos dedos se tocan sin pegarse) */
  parte(o: { k?: number; kj?: number; j?: string; c?: number; papel?: number; rug?: Parte['rug'] } = {}) {
    const j = o.j ?? 'root'; this.partes.push({ k: o.k ?? 0, kj: o.kj ?? 0.01, j, c: o.c ?? 0xffffff, papel: o.papel ?? 1, rug: o.rug, inv: filas(this.marco(j)) }); this.cur = this.partes.length - 1; return this;
  }
  private poner(tipo: 0 | 1 | 2, m: THREE.Matrix4, q: number[], centro: THREE.Vector3, r: number, o: Opc) {
    const p = this.partes[this.cur], j = o.j ?? p.j, W = this.marco(j);
    const t: Trazo = { tipo, inv: filas(W.clone().multiply(m)), q, k: o.k ?? p.kj, parte: this.cur, resta: !!o.resta, c: new THREE.Color(o.c ?? p.c), j, o: centro.clone().applyMatrix4(W), r, borde: o.borde ?? 0.004, dientes: o.dientes ?? 0 };
    (o.pinta ? this.P : this.T).push(t); return this;
  }
  /** cono de puntas redondas, de `a` a `b` */
  cono(a: P3, b: P3, ra: number, rb: number, o: Opc = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), y = B.clone().sub(A), L = Math.max(y.length(), Math.abs(ra - rb) * 1.05 + 1e-5); y.normalize();
    const x = new THREE.Vector3(1, 0, 0); if (Math.abs(y.x) > 0.95) x.set(0, 0, 1); if (o.rot) x.applyEuler(new THREE.Euler(...o.rot)); x.addScaledVector(y, -x.dot(y)).normalize(); const z = new THREE.Vector3().crossVectors(x, y), s = o.s ?? [1, 1];
    const m = new THREE.Matrix4().makeBasis(x.multiplyScalar(s[0]), y, z.multiplyScalar(s[1])).setPosition(A);
    return this.poner(1, m, [L, ra, rb, Math.min(1, s[0], s[1])], A.add(B).multiplyScalar(0.5), L / 2 + Math.max(ra, rb) * Math.max(1, s[0], s[1]), o);
  }
  /** cadena de conos: un dedo, un brazo, una cola */
  cadena(p: P3[], r: number[], o: Opc = {}) { for (let i = 0; i < p.length - 1; i++) this.cono(p[i], p[i + 1], r[i], r[i + 1], o); return this; }
  /** aro cerrado de puntos (el borde de una capucha, un puño) */
  aro(n: number, f: (a: number) => P3, r: number, o: Opc = {}) { for (let i = 0; i < n; i++) this.cono(f(i / n * Math.PI * 2), f((i + 1) / n * Math.PI * 2), r, r, o); return this; }
  ovalo(c: P3, r: P3, o: Opc = {}) { const m = new THREE.Matrix4().compose(new THREE.Vector3(...c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))), new THREE.Vector3(...r)); return this.poner(0, m, [...r, Math.min(...r)], new THREE.Vector3(...c), Math.max(...r), o); }
  caja(c: P3, h: P3, filo: number, o: Opc = {}) { const m = new THREE.Matrix4().compose(new THREE.Vector3(...c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))), new THREE.Vector3(1, 1, 1)); return this.poner(2, m, [...h, filo], new THREE.Vector3(...c), hy(...h), o); }

  // los números de todos los trazos, uno atrás del otro: se recorren millones de veces
  private D = new Float64Array(0); private K = new Float64Array(0); private KP = new Float64Array(0); private PA = new Int16Array(0); private RE = new Uint8Array(0); private ds = new Float64Array(0);
  private uno(D: Float64Array, i: number, x: number, y: number, z: number) {
    const o = i * S, a = D[o] * x + D[o + 1] * y + D[o + 2] * z + D[o + 3], b = D[o + 4] * x + D[o + 5] * y + D[o + 6] * z + D[o + 7], c = D[o + 8] * x + D[o + 9] * y + D[o + 10] * z + D[o + 11], q0 = D[o + 12], q1 = D[o + 13], q2 = D[o + 14], q3 = D[o + 15], tp = D[o + 16];
    if (tp === 1) { const f = D[o + 17], e = (q1 - q2) / q0, r = Math.sqrt(a * a + c * c), k = f * b - e * r; return (k < 0 ? Math.sqrt(r * r + b * b) - q1 : k > f * q0 ? Math.sqrt(r * r + (b - q0) * (b - q0)) - q2 : r * f + b * e - q1) * q3; }
    if (tp === 0) { const k0 = Math.sqrt(a * a + b * b + c * c), u = a / q0, v = b / q1, w = c / q2, k1 = Math.sqrt(u * u + v * v + w * w); return k1 < 1e-9 ? -q3 : Math.max(-q3, k0 * (k0 - 1) / k1); }
    const u = Math.abs(a) - q0 + q3, v = Math.abs(b) - q1 + q3, w = Math.abs(c) - q2 + q3, U = u > 0 ? u : 0, V = v > 0 ? v : 0, W = w > 0 ? w : 0; return Math.sqrt(U * U + V * V + W * W) + Math.min(Math.max(u, v, w), 0) - q3;
  }
  private cierra(p: number, d: number, tot: number, x: number, y: number, z: number) {
    const g = this.partes[p]; if (g.rug && d < 0.12 && d > -0.12) { const e = g.inv; d += g.rug(e[0] * x + e[1] * y + e[2] * z + e[3], e[4] * x + e[5] * y + e[6] * z + e[7], e[8] * x + e[9] * y + e[10] * z + e[11]); }
    const k = g.k, h = k - Math.abs(tot - d); return h > 0 && k > 0 ? Math.min(tot, d) - h * h / (4 * k) : Math.min(tot, d);
  }
  /** distancia a la piel usando sólo los trazos de la lista (vienen ordenados por parte) */
  private dist(L: Uint16Array, n: number, x: number, y: number, z: number) {
    const D = this.D, K = this.K, PA = this.PA, RE = this.RE, ds = this.ds; let tot = 1e3, d = 1e3, p = -1;
    for (let q = 0; q < n; q++) {
      const i = L[q]; if (PA[i] !== p) { if (p >= 0) tot = this.cierra(p, d, tot, x, y, z); p = PA[i]; d = 1e3; }
      const v = ds[q] = this.uno(D, i, x, y, z), k = K[i];
      if (RE[i]) { const h = k - Math.abs(d + v); d = Math.max(d, -v); if (h > 0 && k > 0) d += h * h / (4 * k); } else if (d > 900) d = v; else { const h = k - Math.abs(d - v); d = Math.min(d, v); if (h > 0 && k > 0) d -= h * h / (4 * k); }
    }
    return p >= 0 ? this.cierra(p, d, tot, x, y, z) : tot;
  }

  private preparar() {
    const T = this.T, n = T.length, D = this.D = new Float64Array(n * S); this.K = new Float64Array(T.map(t => t.k)); this.PA = new Int16Array(T.map(t => t.parte)); this.RE = new Uint8Array(T.map(t => t.resta ? 1 : 0)); this.ds = new Float64Array(n);
    T.forEach((t, i) => { D.set(t.inv, i * S); D.set(t.q, i * S + 12); D[i * S + 16] = t.tipo; if (t.tipo === 1) { const e = (t.q[1] - t.q[2]) / t.q[0]; D[i * S + 17] = Math.sqrt(1 - e * e); } });
    const kp = this.partes.map((p, i) => Math.max(p.k, ...T.filter(t => t.parte === i).map(t => t.k))); this.KP = new Float64Array(T.map(t => kp[t.parte]));
  }
  /** desde `o`, hacia `d`: dónde toca la piel (en el sistema del hueso `j`). Sirve para apoyar ojos y boca */
  toca(j: string, o: P3, d: P3): P3 {
    this.preparar(); const M = this.marco(j), p = new THREE.Vector3(...o).applyMatrix4(M), v = new THREE.Vector3(...d).transformDirection(M), all = new Uint16Array(this.T.map((_, i) => i)); for (let i = 0; i < 60; i++) { const q = this.dist(all, all.length, p.x, p.y, p.z); if (q < 1e-5) break; p.addScaledVector(v, q * 0.8); }
    p.applyMatrix4(M.clone().invert()); return [p.x, p.y, p.z];
  }

  /** la piel: malla de lado `h`. `ao`: tamaño de los pliegues que se oscurecen; `kw`: qué tan blandas son las articulaciones; `nitido`: los colores no se mezclan */
  malla(h: number, o: { ao?: number; kw?: number; sombra?: number; nitido?: boolean } = {}): Malla {
    this.preparar(); const T = this.T, n = T.length;
    // cuánto mueven la superficie los pliegues
    let amp = 0; this.partes.forEach((p, i) => { if (p.rug) for (const t of T) if (t.parte === i) for (let q = 0; q < 24; q++) { const x = t.o.x + Math.sin(q * 2.4) * t.r, y = t.o.y + Math.sin(q * 1.7 + 1) * t.r, z = t.o.z + Math.cos(q * 3.1) * t.r, e = p.inv; amp = Math.max(amp, Math.abs(p.rug(e[0] * x + e[1] * y + e[2] * z + e[3], e[4] * x + e[5] * y + e[6] * z + e[7], e[8] * x + e[9] * y + e[10] * z + e[11]))); } }); amp *= 1.15;
    // grupos que no se tocan: cada uno con su propia grilla, chica
    const g = T.map((_, i) => i), raiz = (i: number): number => g[i] === i ? i : g[i] = raiz(g[i]), pad = (i: number) => T[i].r + (this.KP[i] + amp) * 0.5 + h * 2.5; for (let i = 0; i < n; i++) if (!T[i].resta) for (let j = 0; j < i; j++) if (!T[j].resta && T[i].o.distanceTo(T[j].o) < pad(i) + pad(j)) g[raiz(i)] = raiz(j);
    const G = new Map<number, number[]>(); for (let i = 0; i < n; i++) if (!T[i].resta) { const r = raiz(i); (G.get(r) ?? G.set(r, []).get(r)!).push(i); }
    const ms: Malla[] = []; for (const m of G.values()) { const con = T.map((t, i) => i).filter(i => T[i].resta ? m.some(j => T[j].parte === T[i].parte) : m.includes(i)); const q = this.grupo(new Uint16Array(con), h, amp, o.ao ?? h * 5, o.kw ?? h * 2.5, o.sombra ?? 0.5, o.nitido ? 0.12 : 0.8); if (q) ms.push(q); }
    return ms.length === 1 ? ms[0] : juntar(ms);
  }
  private grupo(todos: Uint16Array, h: number, amp: number, ao: number, kw: number, sombra: number, mez: number): Malla | null {
    const T = this.T, D = this.D, RE = this.RE, KP = this.KP, ds = this.ds, lo = new THREE.Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate(); for (const i of todos) if (!RE[i]) { const t = T[i]; lo.min(t.o.clone().subScalar(t.r)); hi.max(t.o.clone().addScalar(t.r)); } lo.subScalar(h * 2.5 + amp); hi.addScalar(h * 2.5 + amp);
    const B = 8, bx = Math.ceil((hi.x - lo.x) / h / B), by = Math.ceil((hi.y - lo.y) / h / B), bz = Math.ceil((hi.z - lo.z) / h / B), nx = bx * B, ny = by * B, nz = bz * B, nxy = nx * ny, F = new Float32Array(nxy * nz), X0 = lo.x, Y0 = lo.y, Z0 = lo.z, l8: (Uint16Array | undefined)[] = [], l4: (Uint16Array | undefined)[] = [], buf = [0, 1, 2, 3].map(() => new Uint16Array(todos.length));
    // de bloques grandes a chicos, y sólo donde pasa la piel
    const nodo = (i0: number, j0: number, k0: number, s: number, L: Uint16Array, n: number) => {
      const m2 = (s - 1) / 2, R = m2 * h * 1.7321, d = this.dist(L, n, X0 + (i0 + m2) * h, Y0 + (j0 + m2) * h, Z0 + (k0 + m2) * h);
      if (Math.abs(d) > R * 1.25 + h + amp) { for (let k = k0; k < k0 + s; k++) for (let j = j0; j < j0 + s; j++) { const q = k * nxy + j * nx + i0; F.fill(d, q, q + s); } return; }
      let m = 1e9; for (let q = 0; q < n; q++) if (!RE[L[q]] && ds[q] < m) m = ds[q]; const L2 = buf[s === 8 ? 0 : s === 4 ? 1 : 2]; let n2 = 0; for (let q = 0; q < n; q++) { const i = L[q]; if (ds[q] < (RE[i] ? 0 : m) + R * 2.4 + KP[i] + amp) L2[n2++] = i; }
      if (s === 8) l8[((k0 >> 3) * by + (j0 >> 3)) * bx + (i0 >> 3)] = L2.slice(0, n2); else if (s === 4) l4[((k0 >> 2) * by * 2 + (j0 >> 2)) * bx * 2 + (i0 >> 2)] = L2.slice(0, n2);
      if (s === 2) { for (let k = k0; k < k0 + 2; k++) for (let j = j0; j < j0 + 2; j++) for (let i = i0; i < i0 + 2; i++) F[k * nxy + j * nx + i] = this.dist(L2, n2, X0 + i * h, Y0 + j * h, Z0 + k * h); return; }
      const c = s / 2; for (let q = 0; q < 8; q++) nodo(i0 + (q & 1) * c, j0 + ((q >> 1) & 1) * c, k0 + (q >> 2) * c, c, L2, n2);
    };
    for (let c = 0; c < bz; c++) for (let b = 0; b < by; b++) for (let a = 0; a < bx; a++) nodo(a * B, b * B, c * B, B, todos, todos.length);
    // un vértice por celda que cruza la piel, en el promedio de los cruces
    const V = new Int32Array(nxy * nz).fill(-1), pos: number[] = [], idx: number[] = [], de: number[] = [], EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7], v = new Float64Array(8), of = [0, 1, nx, nx + 1, nxy, nxy + 1, nxy + nx, nxy + nx + 1];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const q = k * nxy + j * nx + i, s = F[q] < 0; if (s === F[q + 1] < 0 && s === F[q + nx] < 0 && s === F[q + nx + 1] < 0 && s === F[q + nxy] < 0 && s === F[q + nxy + 1] < 0 && s === F[q + nxy + nx] < 0 && s === F[q + nxy + nx + 1] < 0) continue;
      for (let c = 0; c < 8; c++) v[c] = F[q + of[c]]; let X = 0, Y = 0, Z = 0, n = 0; for (let e = 0; e < 12; e++) { const a = EA[e], b = EB[e]; if (v[a] < 0 === v[b] < 0) continue; const t = v[a] / (v[a] - v[b]); X += (a & 1) + ((b & 1) - (a & 1)) * t; Y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; Z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
      V[q] = pos.length / 3; pos.push(X0 + (i + X / n) * h, Y0 + (j + Y / n) * h, Z0 + (k + Z / n) * h); de.push(i, j, k);
    }
    const N = pos.length / 3; if (!N) return null;
    const cara = (a: number, b: number, c: number, d: number, inv: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; const Q = (p: number, q: number) => (pos[p * 3] - pos[q * 3]) ** 2 + (pos[p * 3 + 1] - pos[q * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[q * 3 + 2]) ** 2; if (inv) { const t = b; b = d; d = t; } if (Q(a, c) < Q(b, d)) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d); };
    for (let w = 0; w < N; w++) { const i = de[w * 3], j = de[w * 3 + 1], k = de[w * 3 + 2]; if (!i || !j || !k) continue; const q = k * nxy + j * nx + i, s = F[q] < 0; if (s !== F[q + 1] < 0) cara(V[q - nx - nxy], V[q - nxy], V[q], V[q - nx], !s); if (s !== F[q + nx] < 0) cara(V[q - 1 - nxy], V[q - 1], V[q], V[q - nxy], !s); if (s !== F[q + nxy] < 0) cara(V[q - 1 - nx], V[q - nx], V[q], V[q - 1], !s); }
    // apoyar cada vértice en la piel exacta, y de ahí normal, sombra, color y huesos
    const nor = new Float32Array(N * 3), col = new Float32Array(N * 3), pap = new Float32Array(N), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), joints: string[] = [], jn = T.map(t => { let q = joints.indexOf(t.j); if (q < 0) q = joints.push(t.j) - 1; return q; }), e = h * 0.6, W = new Float64Array(joints.length), top = [0, 0, 0, 0], unido = this.partes.map(p => p.papel);
    for (let i = 0; i < N; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; const a0 = de[i * 3], b0 = de[i * 3 + 1], c0 = de[i * 3 + 2], Lg = l8[((c0 >> 3) * by + (b0 >> 3)) * bx + (a0 >> 3)] ?? todos, L = l4[((c0 >> 2) * by * 2 + (b0 >> 2)) * bx * 2 + (a0 >> 2)] ?? Lg, n = L.length;
      let E = e, a = 0, b = 0, c = 0, d = 0, gx = 0, gy = 0, gz = 0, l = 1; for (let u = 0; u < 2; u++) { a = this.dist(L, n, x + E, y - E, z - E); b = this.dist(L, n, x - E, y - E, z + E); c = this.dist(L, n, x - E, y + E, z - E); d = this.dist(L, n, x + E, y + E, z + E); gx = a - b - c + d; gy = -a - b + c + d; gz = -a + b - c + d; l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; if (l > 3 * E) break; E = e * 0.3; /* tela fina: se mide más de cerca, para no confundirse con la cara de atrás */ } if (E !== e) { a = b = c = d = this.dist(L, n, x, y, z); } const l4e = Math.max(l / (4 * E), 0.4); gx /= l; gy /= l; gz /= l;
      const mv = clamp((a + b + c + d) / 4 / l4e, -h * 0.7, h * 0.7); x -= gx * mv; y -= gy * mv; z -= gz * mv; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nor[i * 3] = gx; nor[i * 3 + 1] = gy; nor[i * 3 + 2] = gz;
      const s1 = clamp(this.dist(Lg, Lg.length, x + gx * ao, y + gy * ao, z + gz * ao) / ao), s2 = clamp(this.dist(L, n, x + gx * ao * 0.4, y + gy * ao * 0.4, z + gz * ao * 0.4) / (ao * 0.4)), sh = 1 - sombra * (1 - s1 * (0.4 + 0.6 * s2));
      let m = 1e9; for (let q = 0; q < n; q++) { ds[q] = this.uno(D, L[q], x, y, z); if (!RE[L[q]] && ds[q] < m) m = ds[q]; } W.fill(0); let wc = 0, pp = 0, r = 0, g = 0, bl = 0;
      for (let q = 0; q < n; q++) { const k = L[q]; if (RE[k]) continue; const u = ds[q] - m; W[jn[k]] += Math.exp(-u / kw); if (u > h * 6) continue; const w = Math.exp(-u / (h * mez)), t = T[k]; r += t.c.r * w; g += t.c.g * w; bl += t.c.b * w; pp += unido[t.parte] * w; wc += w; }
      r /= wc; g /= wc; bl /= wc; for (const t of this.P) { if (Math.abs(x - t.o.x) > t.r + t.borde + 0.01 || Math.abs(y - t.o.y) > t.r + t.borde + 0.01 || Math.abs(z - t.o.z) > t.r + t.borde + 0.01) continue; let u = this.pinta(t, x, y, z); if (t.dientes) u += t.dientes * (Math.abs(((x * 31 + z * 23 + y * 7) / (t.dientes * 160) % 1 + 1) % 1 - 0.5) * 2 - 0.5); const w = clamp(0.5 - u / t.borde); r = lerp(r, t.c.r, w); g = lerp(g, t.c.g, w); bl = lerp(bl, t.c.b, w); }
      col[i * 3] = r * sh; col[i * 3 + 1] = g * sh; col[i * 3 + 2] = bl * sh; pap[i] = pp / wc;
      let s = 0, nt = 0; for (; nt < 4; nt++) { let b = -1; for (let w = 0; w < W.length; w++) if (W[w] > 0.02 && (b < 0 || W[w] > W[b])) b = w; if (b < 0) break; top[nt] = b; si[i * 4 + nt] = b; sw[i * 4 + nt] = W[b]; s += W[b]; W[b] = 0; } for (let q = 0; q < nt; q++) sw[i * 4 + q] /= s;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aPapel', new THREE.BufferAttribute(pap, 1)); geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); geo.setIndex(idx);
    return { geo, joints };
  }
  private pd = new Float64Array(S);
  private pinta(t: Trazo, x: number, y: number, z: number) { const D = this.pd; D.set(t.inv, 0); D.set(t.q, 12); D[16] = t.tipo; if (t.tipo === 1) { const e = (t.q[1] - t.q[2]) / t.q[0]; D[17] = Math.sqrt(1 - e * e); } return this.uno(D, 0, x, y, z); }
}

/** junta varias mallas esculpidas en una sola geometría */
export function juntar(ms: Malla[]): Malla {
  const joints: string[] = [], n = ms.reduce((s, m) => s + m.geo.attributes.position.count, 0), ni = ms.reduce((s, m) => s + m.geo.index!.count, 0), g = new THREE.BufferGeometry(), idx = new Uint32Array(ni), A: Record<string, [Float32Array | Uint16Array, number]> = { position: [new Float32Array(n * 3), 3], normal: [new Float32Array(n * 3), 3], color: [new Float32Array(n * 3), 3], aPapel: [new Float32Array(n), 1], skinIndex: [new Uint16Array(n * 4), 4], skinWeight: [new Float32Array(n * 4), 4] };
  let o = 0, oi = 0; for (const m of ms) { const map = m.joints.map(j => { let q = joints.indexOf(j); if (q < 0) q = joints.push(j) - 1; return q; }), c = m.geo.attributes.position.count; for (const k in A) { const [arr, w] = A[k], src = m.geo.attributes[k].array; for (let i = 0; i < c * w; i++) arr[o * w + i] = k === 'skinIndex' ? map[src[i]] ?? 0 : src[i]; } const I2 = m.geo.index!.array; for (let i = 0; i < I2.length; i++) idx[oi + i] = I2[i] + o; o += c; oi += I2.length; }
  for (const k in A) g.setAttribute(k, new THREE.BufferAttribute(A[k][0], A[k][1])); g.setIndex(new THREE.BufferAttribute(idx, 1)); return { geo: g, joints };
}
