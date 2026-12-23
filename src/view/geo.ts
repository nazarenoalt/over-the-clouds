import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, fbm, lerp, noise, rng, smooth, type Rng } from '../core/math';

export type G = THREE.BufferGeometry;
const col = new THREE.Color();
/** pinta una geometría de un color, con variación opcional por vértice */
export function tint(g: G, hex: number, vary?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number): G {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 3); col.setHex(hex);
  for (let i = 0; i < p.count; i++) { const v = vary ? vary(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)) : 1; a[i * 3] = col.r * v; a[i * 3 + 1] = col.g * v; a[i * 3 + 2] = col.b * v; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
export const merge = (gs: G[]): G => mergeGeometries(gs.map(g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'color', 'aC'].includes(k)) q.deleteAttribute(k); return q; }), false)!;
export const xf = (g: G, o: { p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] | number }): G => {
  const s = o.s ?? 1, S = typeof s === 'number' ? [s, s, s] : s;
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(o.p ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0]))), new THREE.Vector3(...(S as [number, number, number])))); return g;
};
export const ball = (rx: number, ry = rx, rz = rx, d = 2) => { const g = new THREE.IcosahedronGeometry(1, d); g.scale(rx, ry, rz); return smoothN(g); };
/** normales suaves para geometría sin índices */
export function smoothN(g: G): G {
  const p = g.attributes.position, n = new Float32Array(p.count * 3), m = new Map<string, [number, number, number]>(), key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    for (let k = 0; k < 3; k++) { const q = key(i + k), v = m.get(q) ?? [0, 0, 0]; v[0] += b.x; v[1] += b.y; v[2] += b.z; m.set(q, v); }
  }
  for (let i = 0; i < p.count; i++) { const v = m.get(key(i))!, l = Math.hypot(...v) || 1; n[i * 3] = v[0] / l; n[i * 3 + 1] = v[1] / l; n[i * 3 + 2] = v[2] / l; }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); return g;
}
/** tubo a lo largo de puntos con radios propios */
export function tube(pts: [number, number, number][], rad: number[], seg = 8, wob = 0): G {
  const P = pts.map(p => new THREE.Vector3(...p)), pos: number[] = [], idx: number[] = [], up = new THREE.Vector3(0.13, 0.2, 1).normalize();
  let nn = new THREE.Vector3();
  P.forEach((p, i) => {
    const t = (P[i + 1] ?? p).clone().sub(P[i - 1] ?? p).normalize();
    if (!i) nn.crossVectors(t, up).normalize(); else nn.sub(t.clone().multiplyScalar(nn.dot(t))).normalize();
    const b = new THREE.Vector3().crossVectors(t, nn);
    for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, r = rad[i] * (1 + wob * noise(Math.cos(a) * 1.6 + i * 0.35 + p.x, Math.sin(a) * 1.6 + i * 0.21)); pos.push(p.x + (nn.x * Math.cos(a) + b.x * Math.sin(a)) * r, p.y + (nn.y * Math.cos(a) + b.y * Math.sin(a)) * r, p.z + (nn.z * Math.cos(a) + b.z * Math.sin(a)) * r); }
  });
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  // tapas
  for (const e of [0, P.length - 1]) { const c = pos.length / 3; pos.push(P[e].x, P[e].y, P[e].z); for (let k = 0; k < seg; k++) { const a = e * seg + k, b = e * seg + (k + 1) % seg; e ? idx.push(a, b, c) : idx.push(b, a, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export const curve = (ctrl: [number, number, number][], n: number) => new THREE.CatmullRomCurve3(ctrl.map(c => new THREE.Vector3(...c))).getPoints(n).map(v => [v.x, v.y, v.z] as [number, number, number]);

export interface Blob { x: number; y: number; z: number; r: number; ry?: number; n: number }
/** follaje: cada hoja es un rombo de papel, el mismo de la cometa */
export function leaves(blobs: Blob[], size: number, r: Rng, hex: number, hex2: number): G {
  const N = blobs.reduce((s, b) => s + b.n, 0), pos = new Float32Array(N * 18), nor = new Float32Array(N * 18), cen = new Float32Array(N * 18), cl = new Float32Array(N * 18);
  const items: { b: Blob; d: THREE.Vector3 }[] = [];
  for (const b of blobs) for (let i = 0; i < b.n; i++) { const y = 1 - 2 * (i + 0.5) / b.n, a = i * 2.39996 + r() * 0.7, q = Math.sqrt(1 - y * y); items.push({ b, d: new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q) }); }
  for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; } // mezcladas: dibujar menos se nota menos
  const A = new THREE.Color(hex), B = new THREE.Color(hex2), C = new THREE.Color(), n = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), c = new THREE.Vector3();
  items.forEach(({ b, d }, i) => {
    const k = 0.7 + 0.32 * r(); c.set(b.x + d.x * b.r * k, b.y + d.y * (b.ry ?? b.r) * k, b.z + d.z * b.r * k);
    n.set(d.x + (r() - 0.5) * 1.3, d.y + (r() - 0.5) * 1.3 + 0.25, d.z + (r() - 0.5) * 1.3).normalize(); t.set(r() - 0.5, -0.7 - r(), r() - 0.5).cross(n).normalize(); u.crossVectors(n, t);
    const s = size * (0.7 + r() * 0.6), V = [[0, 0.62], [-0.38, 0.1], [0, -0.66], [0, 0.62], [0, -0.66], [0.38, 0.1]];
    const sh = lerp(0.5, 1.12, smooth(-0.9, 0.9, d.y)) * (0.86 + r() * 0.28); C.lerpColors(A, B, r() * 0.8 + (d.y > 0.3 ? 0.2 : 0)).multiplyScalar(sh);
    V.forEach(([a, e], j) => { const o = i * 18 + j * 3; pos[o] = c.x + (t.x * a + u.x * e) * s; pos[o + 1] = c.y + (t.y * a + u.y * e) * s; pos[o + 2] = c.z + (t.z * a + u.z * e) * s; nor[o] = d.x * 0.8 + n.x * 0.35; nor[o + 1] = d.y * 0.8 + n.y * 0.35 + 0.12; nor[o + 2] = d.z * 0.8 + n.z * 0.35; cen[o] = c.x; cen[o + 1] = c.y; cen[o + 2] = c.z; const w = j === 0 || j === 3 ? 1.08 : 1; cl[o] = C.r * w; cl[o + 1] = C.g * w; cl[o + 2] = C.b * w; });
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aC', new THREE.BufferAttribute(cen, 3)); g.setAttribute('color', new THREE.BufferAttribute(cl, 3)); return g;
}
/** centro propio en todos los vértices, para mezclar troncos con hojas o tallos */
export function withC(g: G): G { const p = g.attributes.position; g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(p.array as Float32Array), 3)); return g; }

export function rock(seed: number, flat = 0.7, d = 3): G {
  const g = new THREE.IcosahedronGeometry(1, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + fbm(x * 1.3 + seed * 7 + z, y * 1.3 + z * 0.7 + seed, 3) * 0.62 + noise(x * 3 + seed, z * 3 + y * 2) * 0.07; x *= k; y *= k * flat; z *= k; if (y < -0.28) y = -0.28 + (y + 0.28) * 0.2; p.setXYZ(i, x, y, z); }
  return smoothN(g);
}

// ───────── formaciones de piedra: hojas de granito apiladas ─────────
/** une geometrías con índice: menos vértices para dibujar */
export const mergeI = (gs: G[]): G => mergeGeometries(gs, false)!;
interface Bloque { x: number; y: number; z: number; rx: number; ry: number; rz: number; rot?: number; tilt?: [number, number]; seed: number; seg?: number; filo?: number; techo?: number; cuad?: number }
/** un bloque de granito: caja de cantos gastados. `y` es la base, `ry` el alto. Colores neutros: 1 en la cara, oscuro en la junta, musgo arriba. */
function bloque(o: Bloque): G {
  const S = o.seg ?? 11, f = o.filo ?? 0.16, q = o.cuad ?? 3.4, prof: [number, number, number][] = [[0.84, 0, 0.42], [0.965, f * 0.55, 0.72], [1, f * 1.6, 0.95], [0.985, 1 - f * 1.5, 1.02], [0.93, 1 - f * 0.5, 1.12], [0.76, 1, 1.05]];
  const pos: number[] = [], cl: number[] = [], idx: number[] = [], m = o.techo ?? 0.5, mus = [lerp(1.05, 0.86, m), lerp(1.05, 1.04, m), lerp(1.05, 0.66, m)];
  prof.forEach(([r, v, c], j) => { for (let i = 0; i < S; i++) {
    const a = i / S * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), sq = (Math.abs(ca) ** q + Math.abs(sa) ** q) ** (-1 / q), w = 1 + fbm(ca * 1.1 + o.seed * 3.7, sa * 1.1 + v * 0.5 + o.seed, 2) * 0.26 + noise(ca * 2.6 + o.seed, sa * 2.6 + v * 2.2) * 0.05;
    pos.push(ca * sq * r * w * o.rx, v * o.ry + (j > 3 ? noise(ca * 1.5 + o.seed * 2, sa * 1.5) * 0.05 * o.ry : 0), sa * sq * r * w * o.rz); const k = j === 5 ? 1 : j === 4 ? 0.45 : 0; for (let e = 0; e < 3; e++) cl.push(lerp(c, mus[e], k)); } });
  for (let j = 0; j < 5; j++) for (let i = 0; i < S; i++) { const a = j * S + i, b = j * S + (i + 1) % S; idx.push(a, a + S, b, b, a + S, b + S); }
  const t = pos.length / 3; pos.push(0, o.ry * 1.02, 0); cl.push(...mus); for (let i = 0; i < S; i++) idx.push(5 * S + i, t, 5 * S + (i + 1) % S);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx); g.computeVertexNormals();
  return xf(g, { r: [o.tilt?.[0] ?? 0, o.rot ?? 0, o.tilt?.[1] ?? 0], p: [o.x, o.y, o.z] });
}
/** una nube chica: tres montones de hojas recortadas, claras arriba y color tormenta abajo. Radio 1 */
export function nubecita(seed = 3, N = 42, abajo = 0x5b6cc0, bultos: [number, number, number, number, number][] = [[0, 0, 0.66, 0, 7], [-0.52, 0.10, 0.46, 0.02, 4], [0.54, -0.06, 0.50, 0.03, 5], [0.12, 0.42, 0.44, 0.01, 4], [-0.10, -0.40, 0.46, 0.02, 5]]): G {
  const pos: number[] = [], cl: number[] = [], a = new THREE.Color(abajo), b = new THREE.Color(0xfff8ec);
  const v = (x: number, y: number, z: number, e: THREE.Color) => { pos.push(x, y, z); cl.push(e.r, e.g, e.b); };
  // [x, z, radio, base, cuántas hojas]
  for (const [cx, cz, R0, y0, n] of bultos) for (let j = 0; j < n; j++) {
    const k = (j + 0.35) / n, R = R0 * Math.sqrt(Math.max(0.06, 1 - ((k - 0.3) / (k < 0.3 ? 0.62 : 0.74)) ** 2)), y = y0 + j * 0.088, h = 0.094, c = a.clone().lerp(b, smooth(0.02, 0.62, y + (R0 - 0.5) * 0.3)), d = c.clone().multiplyScalar(0.74), ph = j * 2.1 + cx * 9 + seed;
    const q = (i: number, m: number): [number, number] => { const t = i / N * Math.PI * 2, r = R * m * (0.9 + 0.12 * Math.abs(Math.sin(t * 2.5 + ph)) + 0.1 * noise(Math.cos(t) * 1.8 + ph, Math.sin(t) * 1.8)); return [cx + Math.cos(t) * r, cz + Math.sin(t) * r]; };
    for (let i = 0; i < N; i++) { const p = q(i, 1), s = q(i + 1, 1), p2 = q(i, 0.94), s2 = q(i + 1, 0.94), m = y + h * 0.6, t = y + h; v(cx, t, cz, c); v(s2[0], t, s2[1], c); v(p2[0], t, p2[1], c); v(p2[0], t, p2[1], c); v(s2[0], t, s2[1], c); v(s[0], m, s[1], c); v(p2[0], t, p2[1], c); v(s[0], m, s[1], c); v(p[0], m, p[1], c); v(p[0], m, p[1], c); v(s[0], m, s[1], c); v(s[0], y, s[1], d); v(p[0], m, p[1], c); v(s[0], y, s[1], d); v(p[0], y, p[1], d); v(cx, y, cz, d); v(p[0], y, p[1], d); v(s[0], y, s[1], d); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.computeVertexNormals(); return g;
}
/** nube vista de costado: bollos redondos que se aprietan, claros donde les da el sol y lila en las juntas. Radio ~1, alto ~1.1, apoyada en y = 0 */
export function cumulo(seed: number, det = 2, abajo = 0x9a92d6): G {
  const r = rng(seed * 97 + 5), B: { x: number; y: number; z: number; R: number }[] = [{ x: 0, y: 0.30, z: 0, R: 0.56 }], n = 5 + seed % 2, g0 = r() * 6.28;
  for (let i = 0; i < n; i++) { const a = g0 + i / n * 6.283 + (r() - 0.5) * 0.5, d = 0.52 + r() * 0.16; B.push({ x: Math.cos(a) * d, y: 0.10 + r() * 0.12, z: Math.sin(a) * d, R: 0.30 + r() * 0.13 }); }
  for (let i = 0; i < 3; i++) { const a = g0 + 0.7 + i * 2.1 + r() * 0.6, d = 0.20 + r() * 0.16; B.push({ x: Math.cos(a) * d, y: 0.58 + r() * 0.16, z: Math.sin(a) * d, R: 0.27 + r() * 0.10 }); }
  B.push({ x: (r() - 0.5) * 0.24, y: 0.90, z: (r() - 0.5) * 0.24, R: 0.21 + r() * 0.05 });
  const pos: number[] = [], nor: number[] = [], cl: number[] = [], lila = new THREE.Color(abajo), crema = new THREE.Color(0xfff6e8), c = new THREE.Color();
  B.forEach((b, bi) => {
    const s = new THREE.IcosahedronGeometry(1, det).attributes.position, v: number[][] = [];
    for (let i = 0; i < s.count; i++) { const x = s.getX(i), y = s.getY(i), z = s.getZ(i), k = 1 + (noise(x * 2.3 + bi * 7 + seed, y * 2.3 + z * 2.3) - 0.5) * 0.16; v.push([b.x + x * b.R * k, b.y + y * b.R * k * 0.92, b.z + z * b.R * k, x, y, z]); }
    for (let i = 0; i < v.length; i += 3) {
      const t = [v[i], v[i + 1], v[i + 2]]; if (t.every(p => p[1] < -0.12) || B.some((o, j) => j !== bi && t.every(p => Math.hypot(p[0] - o.x, (p[1] - o.y) / 0.92, p[2] - o.z) < o.R * 0.9))) continue;
      for (const p of t) {
        let junta = 0; B.forEach((o, j) => { if (j !== bi) junta = Math.max(junta, smooth(0.13, -0.02, Math.hypot(p[0] - o.x, (p[1] - o.y) / 0.92, p[2] - o.z) - o.R)); });
        c.copy(lila).lerp(crema, smooth(-0.10, 0.72, p[1] * 0.8 + p[4] * 0.34)).multiplyScalar(1 - 0.12 * junta); c.lerp(lila, 0.55 * junta); pos.push(p[0], p[1], p[2]); nor.push(p[3], p[4], p[5]); cl.push(c.r, c.g, c.b);
      }
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); return g;
}
/** columnas de granito partidas a lo alto y a lo ancho: alto 1, radio 0.3 */
export function torre(seed: number): G {
  const r = rng(seed * 131 + 17), gs: G[] = [], n = 2 + (seed % 3), jun = [0]; while (jun[jun.length - 1] < 0.93) jun.push(Math.min(1, jun[jun.length - 1] + 0.13 + r() * 0.17)); jun[jun.length - 1] = 1;
  const giro = r() * 6.28, alto = Math.floor(r() * n);
  for (let c = 0; c < n; c++) {
    const a = giro + c / n * 6.283 + r() * 0.5, d = 0.125 + r() * 0.03, H = c === alto ? 1 : 0.34 + r() * 0.5, w = 0.17 + r() * 0.045, rot = giro + (r() - 0.5) * 0.35, cx = Math.cos(a) * d, cz = Math.sin(a) * d; let ox = 0, oz = 0;
    for (let j = 0; j < jun.length - 1; j++) { const y0 = jun[j] + (c * 0.031) % 0.05, y1 = Math.min(jun[j + 1] + (c * 0.031) % 0.05, H + 0.03); if (y0 >= H - 0.03) break; const fin = jun[j + 1] >= H - 0.03, k = 1 - y0 * 0.24 + (r() - 0.5) * 0.09; ox += (r() - 0.5) * 0.022; oz += (r() - 0.5) * 0.022;
      gs.push(bloque({ x: cx + ox, y: y0 - 0.008, z: cz + oz, rx: w * k, rz: w * k * (0.82 + r() * 0.3), ry: y1 - y0 + 0.008, rot: rot + (r() - 0.5) * 0.12, seed: seed * 7 + c * 11 + j, seg: 9, techo: fin ? 0.85 : 0.35, tilt: fin ? [(r() - 0.5) * 0.09, (r() - 0.5) * 0.09] : undefined })); }
  }
  return mergeI(gs);
}
/** pila baja de lajas corridas, como papeles mal apilados: alto 1, radio 0.75 */
export function lajas(seed: number): G {
  const r = rng(seed * 71 + 5), gs: G[] = [], n = 3 + (seed % 3); let y = 0, w = 0.72, ox = 0, oz = 0; const rot = r() * 6.28;
  for (let i = 0; i < n; i++) { const h = (1 - y) / (n - i) * (0.8 + r() * 0.4); gs.push(bloque({ x: ox, y: y - 0.02, z: oz, rx: w, rz: w * (0.62 + r() * 0.3), ry: h + 0.02, rot: rot + (r() - 0.5) * 0.7, seed: seed * 13 + i, seg: 11, filo: 0.2, techo: i === n - 1 ? 0.9 : 0.4, tilt: [(r() - 0.5) * 0.1, (r() - 0.5) * 0.1], cuad: 2.8 })); y += h * 0.97; w *= 0.8 + r() * 0.16; ox += (r() - 0.5) * 0.24; oz += (r() - 0.5) * 0.24; }
  return mergeI(gs);
}
/** aguja que sube desde el fondo del barranco: alto 1, radio 0.13 */
export function aguja(seed: number): G {
  const r = rng(seed * 53 + 29), gs: G[] = [], rot = r() * 6.28; let y = 0, ox = 0, oz = 0;
  while (y < 0.97) { const h = Math.min(1 - y, 0.09 + r() * 0.09), k = 0.118 * (1 - y * 0.58) * (0.92 + r() * 0.16), fin = y + h > 0.97; gs.push(bloque({ x: ox, y: y - 0.004, z: oz, rx: k, rz: k * (0.75 + r() * 0.3), ry: h + 0.004, rot: rot + (r() - 0.5) * 0.3, seed: seed * 17 + gs.length, seg: 9, techo: fin ? 0.9 : 0.4 })); y += h; ox += (r() - 0.5) * 0.012; oz += (r() - 0.5) * 0.012; }
  const a = r() * 6.28; y = 0; const H = 0.45 + r() * 0.3; while (y < H) { const h = 0.1 + r() * 0.1, k = 0.07 * (1 - y * 0.4); gs.push(bloque({ x: Math.cos(a) * 0.12, y, z: Math.sin(a) * 0.12, rx: k, rz: k, ry: h, rot, seed: seed * 19 + gs.length, seg: 8, techo: 0.7 })); y += h; }
  return mergeI(gs);
}
/** piedra que hace equilibrio sobre un cuello fino: alto 1, radio 0.26 */
export function hongoPiedra(seed: number): G {
  const r = rng(seed * 37 + 11), gs: G[] = [], rot = r() * 6.28; let y = 0; const w = [0.26, 0.2, 0.125];
  for (let i = 0; i < 3; i++) { const h = [0.2, 0.18, 0.13][i] * (0.9 + r() * 0.2); gs.push(bloque({ x: (r() - 0.5) * 0.03, y: y - 0.005, z: (r() - 0.5) * 0.03, rx: w[i], rz: w[i] * 0.86, ry: h, rot: rot + r() * 0.4, seed: seed * 23 + i, seg: 10, techo: 0.4 })); y += h - 0.008; }
  gs.push(bloque({ x: 0.03, y: y - 0.01, z: 0, rx: 0.37, rz: 0.29, ry: 1 - y, rot: rot + 0.6, seed: seed * 23 + 9, seg: 13, filo: 0.3, techo: 0.9, tilt: [0.05, 0.09], cuad: 2.4 })); return mergeI(gs);
}
/** losa que flota: una laja donde pisar y, debajo, pedazos sueltos que no terminan de caer. Radio 1, cara de arriba en y=0 */
export function losa(seed: number): G {
  const r = rng(seed * 67 + 13), gs: G[] = [bloque({ x: 0, y: -0.2, z: 0, rx: 1, rz: 0.94, ry: 0.2, rot: r() * 6, seed: seed * 43 + 1, seg: 15, filo: 0.2, techo: 0.7, cuad: 2.5 }), bloque({ x: (r() - 0.5) * 0.2, y: -0.4, z: (r() - 0.5) * 0.2, rx: 0.78, rz: 0.7, ry: 0.19, rot: r() * 6, seed: seed * 43 + 2, seg: 13, filo: 0.2, techo: 0, cuad: 2.5 })];
  for (let i = 0; i < 6; i++) { const y = -0.68 - i * 0.24 - r() * 0.1, k = 0.4 * (1 - i * 0.13), a = i * 2.4 + r(), d = 0.3 * (1 - i * 0.14); gs.push(bloque({ x: Math.cos(a) * d, y, z: Math.sin(a) * d, rx: k, rz: k * (0.7 + r() * 0.3), ry: 0.2 * (1 - i * 0.09), rot: r() * 6, seed: seed * 43 + 5 + i, seg: 9, filo: 0.22, techo: 0.1, tilt: [(r() - 0.5) * 0.5, (r() - 0.5) * 0.5], cuad: 2.8 })); }
  return mergeI(gs);
}
/** mojón: piedritas que alguien fue dejando para no perderse */
export function mojon(seed: number): G {
  const r = rng(seed * 97 + 3), gs: G[] = []; let y = -0.05, w = 0.27; const n = 5 + (seed % 2);
  for (let i = 0; i < n; i++) { const h = 0.13 * (1 - i * 0.07) * (0.85 + r() * 0.3); gs.push(bloque({ x: (r() - 0.5) * 0.05, y, z: (r() - 0.5) * 0.05, rx: w, rz: w * (0.72 + r() * 0.25), ry: h, rot: r() * 6.28, seed: seed * 29 + i, seg: 9, filo: 0.28, techo: 0.05, tilt: [(r() - 0.5) * 0.12, (r() - 0.5) * 0.12], cuad: 2.3 })); y += h * 0.95; w *= 0.79; }
  return mergeI(gs);
}
/** escalón de piedra, ancho 2 y hondo 0.7 */
export function peldano(seed: number): G { const r = rng(seed * 41 + 7); return mergeI([bloque({ x: 0, y: -0.24, z: 0, rx: 0.98, rz: 0.36 + r() * 0.06, ry: 0.32, seed: seed * 31 + 1, seg: 12, filo: 0.14, techo: 0.12, cuad: 4.5, tilt: [(r() - 0.5) * 0.04, (r() - 0.5) * 0.05] }), bloque({ x: (r() - 0.5) * 0.9, y: -0.3, z: 0.36, rx: 0.42, rz: 0.24, ry: 0.28, rot: r(), seed: seed * 31 + 2, seg: 9, techo: 0.3 })]); }
/** portal: dos lajas enormes que se apoyan una en la otra. El hueco es la mitad de arriba de un rombo. */
export function arco(): G {
  const gs: G[] = [], L = 8.6, A = 0.475;
  for (const s of [-1, 1]) gs.push(bloque({ x: s * 4.15, y: -1.2, z: s * 0.35, rx: 0.95, rz: 1.75, ry: L + (s > 0 ? 0.5 : 0), tilt: [0, s * A], seed: 5 + s, seg: 16, filo: 0.07, techo: 0.8, cuad: 4 }));
  for (const [x, y, z, a, h, sd] of [[-5.6, -0.6, 0.9, 1.5, 3.3, 41], [5.9, -0.6, -0.5, 1.7, 4.1, 42], [-5.2, -0.5, -1.5, 1.1, 1.9, 43], [5.0, -0.5, 1.9, 1.2, 2.2, 44], [-7.1, -0.8, -0.3, 1.5, 5.4, 45], [7.5, -0.8, 0.8, 1.4, 2.8, 46]]) gs.push(bloque({ x, y, z, rx: a, rz: a * 0.85, ry: h, rot: sd, seed: sd, seg: 13, techo: 0.8 }));
  gs.push(bloque({ x: 0.25, y: 6.15, z: 0.1, rx: 1.25, rz: 1.35, ry: 1.7, rot: 0.5, seed: 47, seg: 13, filo: 0.3, techo: 0.9, cuad: 2.4, tilt: [0.1, 0.14] })); return mergeI(gs);
}

// ───────── árboles ─────────
/** molle: tronco oscuro y copas redondas y livianas */
export function molle(seed: number, k = 1) {
  const r = rng(seed * 91 + 5), h = 2.3 + r() * 0.8, lean = (r() - 0.5) * 0.9, tr: G[] = [], bl: Blob[] = [];
  const top: [number, number, number] = [lean, h, (r() - 0.5) * 0.5];
  tr.push(tube(curve([[0, -0.4, 0], [lean * 0.2, h * 0.4, 0.1], top], 6), [0.34, 0.24, 0.21, 0.19, 0.17, 0.16, 0.14], 8, 0.25));
  const n = 6 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283 + r() * 0.6, d = i ? 0.9 + r() * 0.75 : 0.1, y = h + (i ? 0.5 + r() * 1.1 : 1.9), R = 0.95 + r() * 0.5, e: [number, number, number] = [top[0] + Math.cos(a) * d, y, top[2] + Math.sin(a) * d];
    if (i < 5) tr.push(tube(curve([[top[0], h - 0.15, top[2]], [top[0] + Math.cos(a) * d * 0.55, h + 0.35, top[2] + Math.sin(a) * d * 0.55], e], 4), [0.13, 0.1, 0.075, 0.055, 0.03], 5));
    bl.push({ x: e[0], y: e[1], z: e[2], r: R, ry: R * 0.78, n: Math.round(74 * k * R * R) });
  }
  return { trunk: tint(merge(tr), 0x6d5444, (_x, y) => 0.75 + clamp(y / h) * 0.35), crown: leaves(bl, 0.4, r, 0x72883c, 0xb3b45a) };
}
/** tabaquillo: tallos retorcidos y rojizos, con la corteza que se pela en hojas de papel */
export function tabaquillo(seed: number, k = 1) {
  const r = rng(seed * 57 + 3), tr: G[] = [], bl: Blob[] = [], strips: G[] = [], n = 3 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283 + r(), sp = 0.7 + r() * 1.0, h = 2 + r() * 1.5;
    const c = curve([[Math.cos(a) * 0.12, -0.35, Math.sin(a) * 0.12], [Math.cos(a) * sp * 0.25 + (r() - 0.5) * 0.5, h * 0.35, Math.sin(a) * sp * 0.25 + (r() - 0.5) * 0.5], [Math.cos(a + 0.7) * sp * 0.7, h * 0.7, Math.sin(a + 0.7) * sp * 0.7], [Math.cos(a) * sp, h, Math.sin(a) * sp]], 9);
    tr.push(tube(c, c.map((_, j) => lerp(0.2, 0.06, j / 9)), 7, 0.4));
    for (let j = 1; j < 7; j++) if (r() < 0.8) { const p = c[j], g = new THREE.PlaneGeometry(0.16 + r() * 0.12, 0.28 + r() * 0.25, 1, 3), q = g.attributes.position; for (let v = 0; v < q.count; v++) q.setZ(v, (q.getY(v) - 0.2) ** 2 * 1.3); strips.push(xf(g, { p: [p[0] + (r() - 0.5) * 0.12, p[1], p[2] + (r() - 0.5) * 0.12], r: [(r() - 0.5) * 0.6, r() * 6.28, (r() - 0.5) * 0.5] })); }
    const e = c[9];
    for (let j = 0; j < 3; j++) { const R = 0.55 + r() * 0.45; bl.push({ x: e[0] + (r() - 0.5) * 1.1, y: e[1] + (r() - 0.2) * 0.6, z: e[2] + (r() - 0.5) * 1.1, r: R, ry: R * 0.55, n: Math.round(92 * k * R) }); }
  }
  return { trunk: merge([tint(merge(tr), 0xb4633f, (x, y, z) => 0.72 + 0.4 * (0.5 + 0.5 * noise(x * 3 + z * 2, y * 4))), tint(merge(strips), 0xe09a6a)]), crown: leaves(bl, 0.28, r, 0x55743f, 0x8ea25a) };
}
/** el árbol inmenso del refugio: un cuarto hecho de tronco, con una cara dormida en la corteza */
export function arbolazo() {
  const H = 15, S = 72, R = 84, pos: number[] = [], cl: number[] = [], idx: number[] = [], r = rng(77);
  const A = new THREE.Color(0x8d5a41), B = new THREE.Color(0x3a2432), W = new THREE.Color(0xc98a5c), C = new THREE.Color();
  const face = (a: number, y: number) => { // a: ángulo desde el frente (+z)
    let d = 0, k = 0; const x = a * 3.1;
    for (const s of [-1, 1]) { const ex = x - s * 0.92, ey = y - 4.15 - 0.12 * Math.cos(ex * 2.6); // párpados: dos arcos que descansan
      const lid = Math.exp(-(ex * ex) * 1.7 - (y - 4.35) ** 2 * 3.2); d += lid * 0.36; const ln = Math.exp(-((y - 4.02 + 0.42 * Math.exp(-ex * ex * 1.4)) ** 2) * 90) * smooth(0.82, 0.55, Math.abs(ex)); d -= ln * 0.2; k += ln * 1.1; 
      const br = Math.exp(-((y - 4.95 - 0.2 * Math.cos(ex * 1.9)) ** 2) * 22) * smooth(1.05, 0.5, Math.abs(ex)); d += br * 0.3; }
    const nose = Math.exp(-x * x * 9) * smooth(4.5, 3.2, y) * smooth(2.75, 3.05, y); d += nose * 0.5;
    const m = Math.exp(-((y - 2.32 + 0.16 * Math.cos(x * 1.8)) ** 2) * 55) * smooth(0.95, 0.5, Math.abs(x)); d -= m * 0.2; k += m;
    const ch = Math.exp(-((Math.abs(x) - 1.15) ** 2) * 3 - (y - 3) ** 2 * 1.6); d += ch * 0.22; return { d, k };
  };
  for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) {
    const v = j / R, y = v * H, a = (i / S - 0.5) * Math.PI * 2, lob = Math.cos(a * 7 + Math.sin(y * 0.3) * 0.6);
    const fl = Math.exp(-y * 0.55), fr = smooth(1.5, 0.6, Math.abs(a)) * smooth(1.2, 2.2, y) * smooth(6.4, 5.2, y);
    let q = 2.35 + fl * (1.5 + lob * 1.15) + (1 - fl) * lob * 0.13 * (1 - fr * 0.8) - y * 0.035 + fbm(Math.cos(a) * 2 + y * 0.25, Math.sin(a) * 2 + y * 0.12, 3) * 0.55 * (1 - fr * 0.7) + smooth(8, 15, y) * 0.7;
    const f = face(a, y); q += f.d;
    pos.push(Math.sin(a) * q, y, Math.cos(a) * q); C.copy(A).lerp(W, clamp(0.35 + lob * 0.25 + f.d * 0.7)).lerp(B, clamp(f.k * 0.95 + (1 - smooth(0, 1.4, y)) * 0.25)); cl.push(C.r, C.g, C.b);
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i; idx.push(a, a + 1, a + S + 1, a + 1, a + S + 2, a + S + 1); }
  const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); t.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); t.setIndex(idx); t.computeVertexNormals();
  const br: G[] = [], bl: Blob[] = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + r() * 0.3, L = 7 + r() * 4, y0 = 8.5 + r() * 4; const c = curve([[Math.cos(a) * 1.6, y0, Math.sin(a) * 1.6], [Math.cos(a) * L * 0.5, y0 + 1.7, Math.sin(a) * L * 0.5], [Math.cos(a + 0.2) * L, y0 + 1 - r(), Math.sin(a + 0.2) * L]], 7); br.push(tube(c, c.map((_, j) => lerp(0.75, 0.16, j / 7)), 8, 0.35));
    for (let j = 0; j < 4; j++) { const q = c[3 + j]; bl.push({ x: q[0] + (r() - 0.5) * 2, y: q[1] + 0.6 + r() * 1.3, z: q[2] + (r() - 0.5) * 2, r: 2.2 + r() * 1.2, ry: 1.3 + r() * 0.5, n: 170 }); } }
  bl.push({ x: 0, y: 16, z: 0, r: 5, ry: 3, n: 420 });
  return { trunk: t, branches: tint(merge(br), 0x7d5140), crown: leaves(bl, 0.62, r, 0x4c6a3e, 0x86984f) };
}
export function pampa(seed: number) {
  const r = rng(seed * 31 + 9), gs: G[] = [];
  for (let i = 0; i < 24; i++) { // hojas largas que caen en arco
    const a = r() * 6.283, L = 0.75 + r() * 0.6, sp = 0.5 + r() * 0.5, pos: number[] = [], w = 0.022; const cx = Math.cos(a), cz = Math.sin(a);
    const pt = (t: number, s: number) => { const d = t * sp, y = L * (t * 1.75 - t * t * 1.25), q = w * (1 - t) * s; return [cx * d - cz * q + cx * 0.05, y, cz * d + cx * q + cz * 0.05]; };
    for (let k = 0; k < 4; k++) { const t0 = k / 4, t1 = (k + 1) / 4, A = pt(t0, -1), B = pt(t0, 1), C = pt(t1, -1), D = pt(t1, 1); pos.push(...A, ...B, ...C, ...B, ...D, ...C); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => k % 3 === 1 ? 1 : 0.15), 3)); gs.push(withC(tint(g, i % 3 ? 0xa9a45c : 0xc7b069, (_x, y) => 0.65 + y * 0.5)));
  }
  for (let i = 0; i < 4; i++) { // penachos
    const a = r() * 6.283, h = 1.5 + r() * 0.7, d = 0.12 + r() * 0.34, x = Math.cos(a) * d, z = Math.sin(a) * d, bx = x * 1.9, bz = z * 1.9;
    gs.push(withC(tint(tube(curve([[x * 0.3, 0, z * 0.3], [x, h * 0.6, z], [bx, h, bz]], 4), [0.012, 0.011, 0.01, 0.008, 0.006], 4), 0xb9a468)));
    const f: Blob[] = []; for (let j = 0; j < 5; j++) f.push({ x: bx * (1 + j * 0.05), y: h - 0.05 + j * 0.115, z: bz * (1 + j * 0.05), r: 0.085 * (1 - Math.abs(j - 1.6) * 0.18), ry: 0.12, n: 9 });
    gs.push(leaves(f, 0.17, r, 0xe9d8b4, 0xfff4dc));
  }
  return merge(gs);
}
export function flower(seed: number) {
  const r = rng(seed + 400), gs: G[] = [], h = 0.52;
  gs.push(tint(tube(curve([[0, 0, 0], [0.03, h * 0.7, 0], [0.12, h, 0]], 5), [0.012, 0.011, 0.01, 0.009, 0.008, 0.006], 4), 0x6f8a4b));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, c = Math.cos(a), s = Math.sin(a), o = [0.12, h - 0.01, 0], P = (d: number, y: number, w: number) => [o[0] + c * d - s * w, o[1] + y, o[2] + s * d + c * w]; const g = new THREE.BufferGeometry(), v = [P(0.0, 0, 0), P(0.075, -0.07, 0.055), P(0.12, -0.19, 0), P(0.0, 0, 0), P(0.12, -0.19, 0), P(0.075, -0.07, -0.055)].flat(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); gs.push(tint(g, 0xe8f2ff, (_x, y) => 0.8 + (h - y) * 1.6)); }
  for (let i = 0; i < 3; i++) { const a = r() * 6.28; gs.push(tint(tube([[0, 0.02, 0], [Math.cos(a) * 0.1, 0.12, Math.sin(a) * 0.1], [Math.cos(a) * 0.22, 0.1, Math.sin(a) * 0.22]], [0.004, 0.028, 0.003], 4), 0x7f9a55)); }
  return merge(gs);
}
export function fungi(seed: number, tall = false) {
  const r = rng(seed + 800), stem: G[] = [], cap: G[] = [];
  for (let i = 0; i < (tall ? 3 : 7); i++) {
    const a = r() * 6.28, d = r() * (tall ? 0.22 : 0.32), h = tall ? 0.6 + r() * 0.9 : 0.08 + r() * 0.2, x = Math.cos(a) * d, z = Math.sin(a) * d, w = tall ? 0.12 + r() * 0.1 : 0.05 + r() * 0.07;
    stem.push(tint(tube(curve([[x, -0.05, z], [x * 1.3, h * 0.6, z * 1.1], [x * 1.4, h, z * 1.2]], 4), [w * 0.32, w * 0.24, w * 0.2, w * 0.2, w * 0.2], 6), 0xd8d2c4));
    const pts = tall ? [[0.001, 0.5], [0.45, 0.32], [0.85, -0.05], [1, -0.42], [0.9, -0.4], [0.3, -0.12]] : [[0.001, 0.42], [0.55, 0.3], [1, -0.12], [0.92, -0.16], [0.25, -0.02]];
    cap.push(tint(xf(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0] * w, p[1] * w)), 10), { p: [x * 1.4, h, z * 1.2], r: [(r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5] }), 0x66d8cf, (_x, y) => 0.65 + 0.6 * clamp((y - h) / w + 0.5)));
  }
  return { stem: merge(stem), cap: merge(cap) };
}
