import * as THREE from 'three';
import { clamp, lerp, noise, rng, smooth } from '../core/math';
import { ball, curve, merge, rock, tint, tube, xf, type G } from './geo';
import { paper } from './materials';

/**
 * Cuerpos articulados. Los mismos datos sirven para la figura sólida y para la de puntos de luz.
 * Personajes sin rasgos de ningún lugar: impermeable, botas, capucha; la cara queda en sombra.
 */
export class Rig {
  root = new THREE.Group(); j: Record<string, THREE.Object3D> = {}; parts: { j: string; g: G }[] = []; meshes: THREE.Mesh[] = [];
  constructor(public mat: THREE.Material) { this.j.root = this.root; }
  joint(name: string, parent: string, x: number, y: number, z: number) { const o = new THREE.Object3D(); o.position.set(x, y, z); o.name = name; o.userData.p = o.position.clone(); this.j[parent].add(o); this.j[name] = o; return this; }
  skin(name: string, ...gs: G[]) { const g = merge(gs); this.parts.push({ j: name, g }); const m = new THREE.Mesh(g, this.mat); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.j[name].add(m); this.meshes.push(m); return this; }
  layer(n: number) { for (const m of this.meshes) { m.layers.set(n); } return this; }
  /** puntos repartidos por la superficie, en coordenadas de cada articulación */
  sample(n: number, seed = 1) {
    const r = rng(seed), names: string[] = [], pos = new Float32Array(n * 3), jt = new Uint8Array(n), hue = new Float32Array(n), tris: { k: number; g: G; i: number }[] = [], cum: number[] = []; let sum = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const p of this.parts) { let k = names.indexOf(p.j); if (k < 0) k = names.push(p.j) - 1; const q = p.g.attributes.position; for (let i = 0; i < q.count; i += 3) { a.fromBufferAttribute(q, i); b.fromBufferAttribute(q, i + 1).sub(a); c.fromBufferAttribute(q, i + 2).sub(a); sum += b.cross(c).length(); cum.push(sum); tris.push({ k, g: p.g, i }); } }
    for (let i = 0; i < n; i++) {
      const v = r() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < v) lo = m + 1; else hi = m; }
      const t = tris[lo], q = t.g.attributes.position, cl = t.g.attributes.color; let u = r(), w = r(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
      a.fromBufferAttribute(q, t.i); b.fromBufferAttribute(q, t.i + 1); c.fromBufferAttribute(q, t.i + 2); a.multiplyScalar(1 - u - w).addScaledVector(b, u).addScaledVector(c, w);
      pos[i * 3] = a.x; pos[i * 3 + 1] = a.y; pos[i * 3 + 2] = a.z; jt[i] = t.k; const R = cl.getX(t.i), B = cl.getZ(t.i); hue[i] = clamp(0.5 + (R - B) * 0.9);
    }
    return { pos, jt, hue, joints: names.map(k => this.j[k]) };
  }
}
export type Sample = ReturnType<Rig['sample']>;
const V = (x: number, y: number) => new THREE.Vector2(x, y);
const lathe = (pts: [number, number][], seg = 16) => new THREE.LatheGeometry(pts.map(p => V(p[0], p[1])), seg);
const cyl = (a: number, b: number, h: number, seg = 10) => new THREE.CylinderGeometry(a, b, h, seg, 2);
export const AMARILLO = 0xf6b81c, ROJO = 0xe23c28, PIEL = 0xc08a63, CUERO = 0x7a4a2e;

// ───────── botas ─────────
/** una bota alta, apoyada en y=0, punta hacia -z */
export function bootGeo(hex: number, dark: number, sole: number, laces = true, d = 1): G {
  const S = 20, rows: { y: number; z: number; rx: number; rz: number }[] = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; rows.push({ y: 0.36 - t * 0.24, z: 0.045 - t * 0.012, rx: 0.079 - 0.014 * Math.sin(t * 2.6) + (i < 2 ? 0.007 : 0), rz: 0.088 - 0.012 * Math.sin(t * 2.6) + (i < 2 ? 0.007 : 0) }); }
  const pos: number[] = [], idx: number[] = [], shaft = rows.length;
  rows.forEach(r => { for (let k = 0; k < S; k++) { const a = k / S * 6.28318; pos.push(Math.sin(a) * r.rx, r.y, r.z + Math.cos(a) * r.rz); } });
  // el pie: la caña dobla hacia la punta
  for (let i = 1; i <= 12; i++) { const t = i / 12, z = 0.033 - t * 0.2, w = 0.066 + 0.02 * Math.sin(t * 2.7) - 0.045 * t ** 5, h = lerp(0.12, 0.062, smooth(0, 0.8, t)) - 0.045 * t ** 6; for (let k = 0; k < S; k++) { const a = k / S * 6.28318, up = Math.cos(a); pos.push(Math.sin(a) * w, lerp(0.03 + h * 0.5 + up * (h * 0.5 + 0.02), 0.03, 0), z + (1 - t) * 0.05 * -up * 0.6 + (up > 0 ? 0.03 * (1 - t) : 0.03 * (1 - t))); } }
  const R = shaft + 12; for (let i = 0; i < R - 1; i++) for (let k = 0; k < S; k++) { const a = i * S + k, b = i * S + (k + 1) % S; idx.push(a, b, a + S, b, b + S, a + S); }
  const c = pos.length / 3; pos.push(0, 0.05, -0.172); for (let k = 0; k < S; k++) idx.push((R - 1) * S + k, (R - 1) * S + (k + 1) % S, c);
  let g: G = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const parts = [tint(g, hex, (x, y, z) => 0.82 + 0.3 * smooth(0.02, 0.3, y) + 0.1 * noise(x * 30, y * 20 + z * 20))];
  const heel = ball(0.074, 0.075, 0.075, d + 1); xf(heel, { p: [0, 0.075, 0.045] }); parts.push(tint(heel, hex, () => 0.8));
  const sh = new THREE.Shape(); sh.absellipse(0, 0, 0.081, 0.15, 0, 6.283, false, 0); const so = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 14 }); xf(so, { r: [-Math.PI / 2, 0, 0], p: [0, 0.003, -0.045] }); parts.push(tint(so, sole));
  parts.push(tint(xf(new THREE.TorusGeometry(0.083, 0.011, 6, 20), { r: [Math.PI / 2, 0, 0], p: [0, 0.355, 0.045], s: [1, 1.1, 1] }), dark));
  if (laces) for (let i = 0; i < 5; i++) for (const s of [-1, 1]) parts.push(tint(xf(new THREE.BoxGeometry(0.075, 0.007, 0.007), { p: [0, 0.13 + i * 0.04, -0.047 - (i === 0 ? 0.012 : 0)], r: [0, 0, s * 0.5] }), 0xd9c08d));
  return merge(parts);
}
export const pairOf = (g: G, sep: number, open = 0.12) => merge([xf(g.clone(), { p: [-sep, 0, 0.02], r: [0, open, 0] }), xf(g.clone(), { p: [sep, 0, -0.03], r: [0, -open, 0] })]);

// ───────── personas ─────────
export interface PersonOpts { h: number; coat: number; boot: number; leg: number; hood: boolean; kid: boolean }
export function person(o: PersonOpts, mat: THREE.Material): Rig {
  const k = o.h / 1.25, R = new Rig(mat), a = o.kid ? 0 : 1; // proporciones: cabeza grande si es chico
  const hip = lerp(0.5, 0.58, a) * k, sh = lerp(0.36, 0.335, a) * k, hd = lerp(0.115, 0.082, a) * k, w = lerp(1, 0.9, a) * k, leg = hip / 2;
  R.joint('hips', 'root', 0, hip, 0).joint('chest', 'hips', 0, 0.06 * k, 0).joint('neck', 'chest', 0, sh, 0);
  for (const [s, n] of [[-1, 'L'], [1, 'R']] as const) R.joint('arm' + n, 'chest', s * 0.125 * w, sh - 0.045 * k, 0).joint('fore' + n, 'arm' + n, 0, -0.17 * k, 0).joint('leg' + n, 'hips', s * 0.062 * w, 0, 0).joint('shin' + n, 'leg' + n, 0, -leg + 0.02 * k, 0);
  const fold = (x: number, y: number, z: number) => 0.9 + 0.13 * Math.sin(Math.atan2(x, z) * 9) * smooth(0.25, -0.2, y / k) + 0.08 * smooth(-0.1, 0.3, y / k);
  R.skin('chest', tint(xf(lathe([[0.001, 0.37], [0.055, 0.365], [0.105, 0.325], [0.128, 0.25], [0.132, 0.12], [0.15, -0.02], [0.182, -0.17], [0.196, -0.25], [0.185, -0.25], [0.13, -0.05]].map(p => [p[0] * w, p[1] * k * (sh / (0.36 * k))]) as [number, number][], 22), { s: [1, 1, 0.82] }), o.coat, fold),
    tint(xf(new THREE.BoxGeometry(0.012 * k, 0.5 * k, 0.01 * k), { p: [0, 0.05 * k, -0.125 * w], r: [-0.12, 0, 0] }), 0x8a5a14), ...[0, 1, 2].map(i => tint(xf(ball(0.013 * k, undefined, undefined, 1), { p: [0.022 * k, (0.24 - i * 0.12) * k, -(0.115 + i * 0.016) * w] }), 0x3b2a22)));
  const H = hd * 1.18;
  R.skin('neck', tint(xf(ball(hd * 0.86, hd, hd * 0.86, 3), { p: [0, hd * 0.95, 0] }), PIEL, (_x, y, z) => (z < -hd * 0.2 ? 0.5 : 0.85) * (0.8 + 0.3 * smooth(0, hd * 2, y))),
    ...(o.hood ? [tint(xf(new THREE.SphereGeometry(H, 20, 14, 0, 6.283, 0, 2.35), { s: [1, 1.12, 1.1], r: [0.62, 0, 0], p: [0, hd * 1.02, hd * 0.1] }), o.coat, (_x, y) => 0.9 + y / hd * 0.08), tint(xf(new THREE.ConeGeometry(H * 0.55, H * 1.05, 12), { r: [1.0, 0, 0], p: [0, hd * 1.95, hd * 0.72] }), o.coat, () => 0.95), tint(xf(new THREE.TorusGeometry(H * 0.9, H * 0.09, 6, 22), { r: [0.22, 0, 0], s: [0.94, 1.12, 1], p: [0, hd * 0.98, -hd * 0.42] }), o.coat, () => 1.12)]
      : [tint(xf(ball(hd * 0.98, hd * 0.98, hd * 0.98, 2), { p: [0, hd * 1.2, hd * 0.2] }), 0x4a3a36), tint(xf(new THREE.TorusGeometry(hd * 0.95, hd * 0.36, 8, 16), { r: [1.35, 0, 0], p: [0, hd * 0.05, hd * 0.2] }), o.coat)]));
  for (const n of ['L', 'R'] as const) {
    R.skin('arm' + n, tint(tube([[0, 0.02 * k, 0], [0, -0.08 * k, 0], [0, -0.18 * k, 0]], [0.05 * w, 0.048 * w, 0.046 * w], 10), o.coat));
    R.skin('fore' + n, tint(tube([[0, 0.02 * k, 0], [0, -0.07 * k, 0], [0, -0.135 * k, 0]], [0.047 * w, 0.049 * w, 0.055 * w], 10), o.coat, (_x, y) => y < -0.12 * k ? 0.8 : 1), tint(xf(ball(0.03 * k, 0.04 * k, 0.026 * k, 2), { p: [0, -0.165 * k, 0] }), PIEL));
    R.skin('leg' + n, tint(tube([[0, 0.02 * k, 0], [0, -leg, 0]], [0.055 * w, 0.045 * w], 9), o.leg));
    const b = bootGeo(o.boot, o.kid ? 0xd99a12 : 0x5a3420, o.kid ? 0xe8dcc0 : 0x2e211e, !o.kid); const bs = (o.kid ? 0.72 : 0.86) * (o.kid ? k : k / 1.4 * 1.15); xf(b, { s: bs, p: [0, -leg - 0.02 * k, 0] });
    R.skin('shin' + n, tint(tube([[0, 0.02 * k, 0], [0, -leg * 0.6, 0]], [0.045 * w, 0.042 * w], 9), o.leg), b);
  }
  R.root.userData.k = k; return R;
}
export function posePerson(R: Rig, m: 'quieto' | 'camina' | 'corre' | 'sentado' | 'salta', t: number, o: { bow?: number; hand?: number; reach?: number } = {}) {
  const j = R.j, k = R.root.userData.k as number; const hp = j.hips.userData.p as THREE.Vector3;
  for (const n in j) if (n !== 'root') j[n].rotation.set(0, 0, 0); j.hips.position.copy(hp);
  const br = Math.sin(t * 1.6) * 0.02;
  if (m === 'camina' || m === 'corre') {
    const f = m === 'corre' ? 1 : 0, w = t * lerp(6, 9.5, f), A = lerp(0.5, 1.05, f);
    for (const [n, s] of [['L', 0], ['R', Math.PI]] as const) { const p = Math.sin(w + s); j['leg' + n].rotation.x = p * A; j['shin' + n].rotation.x = -Math.max(0, Math.cos(w + s)) * lerp(0.7, 1.7, f); j['arm' + n].rotation.x = -p * A * 0.9; j['arm' + n].rotation.z = n === 'L' ? -0.12 : 0.12; j['fore' + n].rotation.x = lerp(0.25, 1.35, f); }
    j.chest.rotation.x = -lerp(0.04, 0.24, f); j.hips.position.y += Math.abs(Math.cos(w)) * lerp(0.02, 0.07, f) * k; j.neck.rotation.x = f * 0.18;
  } else if (m === 'sentado') {
    const b = o.bow ?? 0; j.hips.position.y = 0.2 * k; j.chest.rotation.x = -0.1 - b * 0.62 + br; j.neck.rotation.x = -b * 0.78 + (1 - b) * 0.12;
    for (const [n, s] of [['L', -1], ['R', 1]] as const) { j['leg' + n].rotation.set(1.95, 0, s * 0.1); j['shin' + n].rotation.x = -1.75; j['arm' + n].rotation.set(1.05 + b * 0.55, 0, s * 0.22); j['fore' + n].rotation.set(0.5 + b * 0.35, 0, -s * 0.75); }
  } else if (m === 'salta') {
    const q = (t * 0.9) % 1, a = Math.sin(q * Math.PI); j.hips.position.y += a * 0.3 * k - (1 - smooth(0, 0.12, q) * smooth(1, 0.88, q)) * 0.09 * k;
    for (const [n, s] of [['L', -1], ['R', 1]] as const) { j['arm' + n].rotation.set(0.3, 0, s * lerp(0.5, 2.5, a)); j['leg' + n].rotation.set(0.35 * a * (s > 0 ? 1 : -0.4), 0, s * 0.18 * a); j['shin' + n].rotation.x = -0.9 * a * (s > 0 ? 1 : 0.5); }
    j.neck.rotation.x = 0.25 * a;
  } else { j.chest.rotation.x = br; j.armL.rotation.z = -0.1; j.armR.rotation.z = 0.1; if (o.hand) { j.armR.rotation.set(1.5 * o.hand, 0, 0.18); j.foreR.rotation.x = 0.55 * o.hand; j.neck.rotation.x = 0.22 * o.hand; } if (o.reach) { j.armL.rotation.set(1.5 * o.reach, 0, -0.1); } }
}

// ───────── zorro ─────────
export function fox(mat: THREE.Material): Rig {
  const R = new Rig(mat), RO = 0xd9532c, OS = 0x33262e, CR = 0xf6e6cf;
  R.joint('body', 'root', 0, 0.5, 0).joint('chest', 'body', 0, 0.02, -0.2).joint('neck', 'chest', 0, 0.09, -0.14).joint('head', 'neck', 0, 0.2, -0.12).joint('tail', 'body', 0, 0.05, 0.3).joint('tail2', 'tail', 0, -0.02, 0.2).joint('tail3', 'tail2', 0, 0.01, 0.2);
  for (const [n, s, z] of [['FL', -1, -0.24], ['FR', 1, -0.24], ['BL', -1, 0.24], ['BR', 1, 0.24]] as const) R.joint('l' + n, 'body', s * 0.075, -0.03, z).joint('s' + n, 'l' + n, 0, -0.22, 0);
  const bel = (_x: number, y: number) => 0.82 + smooth(-0.12, 0.1, y) * 0.3;
  R.skin('body', tint(xf(ball(0.115, 0.125, 0.3, 3), { p: [0, 0, 0.06] }), RO, bel), tint(xf(ball(0.12, 0.135, 0.17, 2), { p: [0, 0.01, 0.2] }), RO, bel));
  R.skin('chest', tint(ball(0.115, 0.145, 0.19, 3), RO, bel), tint(xf(ball(0.085, 0.13, 0.1, 2), { p: [0, -0.04, -0.11] }), CR));
  R.skin('neck', tint(tube([[0, -0.08, 0.06], [0, 0.07, -0.02], [0, 0.2, -0.1]], [0.115, 0.09, 0.075], 10), RO), tint(xf(ball(0.07, 0.12, 0.05, 2), { p: [0, 0.03, -0.08], r: [0.5, 0, 0] }), CR));
  const ear = (s: number) => [tint(xf(new THREE.ConeGeometry(0.052, 0.17, 4), { s: [1, 1, 0.45], r: [0.1, s * 0.3, -s * 0.24], p: [s * 0.065, 0.15, 0.03] }), RO, (_x, y) => y > 0.19 ? 0.35 : 1), tint(xf(new THREE.ConeGeometry(0.034, 0.12, 4), { s: [1, 1, 0.3], r: [0.1, s * 0.3, -s * 0.24], p: [s * 0.064, 0.14, 0.01] }), CR)];
  R.skin('head', tint(ball(0.09, 0.082, 0.095, 3), RO), tint(xf(new THREE.ConeGeometry(0.052, 0.2, 10), { r: [-Math.PI / 2, 0, 0], p: [0, -0.022, -0.155] }), RO), tint(xf(ball(0.06, 0.04, 0.1, 2), { p: [0, -0.045, -0.085] }), CR), tint(xf(ball(0.017, 0.015, 0.017, 1), { p: [0, -0.02, -0.255] }), 0x1b1418), ...ear(-1), ...ear(1),
    ...[-1, 1].flatMap(s => [tint(xf(ball(0.0135, 0.015, 0.011, 1), { p: [s * 0.045, 0.018, -0.082] }), 0x120e14), tint(xf(ball(0.034, 0.03, 0.03, 1), { p: [s * 0.058, -0.03, -0.055] }), CR)]));
  R.skin('tail', tint(xf(ball(0.06, 0.06, 0.15, 2), { p: [0, 0, 0.1] }), RO)); R.skin('tail2', tint(xf(ball(0.088, 0.088, 0.17, 2), { p: [0, 0, 0.1] }), RO, () => 0.95)); R.skin('tail3', tint(xf(ball(0.076, 0.076, 0.14, 2), { p: [0, 0, 0.06] }), RO), tint(xf(ball(0.056, 0.056, 0.12, 2), { p: [0, 0, 0.15] }), CR));
  for (const n of ['FL', 'FR', 'BL', 'BR']) { const b = n[0] === 'B'; R.skin('l' + n, tint(tube([[0, 0.06, 0], [0, -0.1, b ? 0.02 : 0], [0, -0.23, 0]], [b ? 0.07 : 0.05, b ? 0.05 : 0.036, 0.026], 8), RO)); R.skin('s' + n, tint(tube([[0, 0.02, 0], [0, -0.12, b ? 0.015 : 0], [0, -0.225, 0]], [0.028, 0.021, 0.019], 7), OS), tint(xf(ball(0.028, 0.02, 0.042, 1), { p: [0, -0.23, -0.018] }), OS)); }
  return R;
}
export function poseFox(R: Rig, m: 'pie' | 'camina' | 'corre' | 'echado' | 'duerme' | 'sacude' | 'salta', t: number, sp = 1, look = 0) {
  const j = R.j; for (const n in j) if (n !== 'root') j[n].rotation.set(0, 0, 0); const B = j.body; B.position.set(0, 0.5, 0);
  const tail = (x: number, y: number, a = 0.12, f = 1.4) => { j.tail.rotation.set(x, y + Math.sin(t * f) * a, 0); j.tail2.rotation.set(x * 0.4, y * 0.7 + Math.sin(t * f - 0.8) * a, 0); j.tail3.rotation.set(-x * 0.5, y * 0.6 + Math.sin(t * f - 1.6) * a, 0); };
  if (m === 'camina' || m === 'corre' || m === 'salta') {
    const f = m === 'camina' ? 0 : 1, w = t * lerp(6.5, 10.5, f) * lerp(0.7, 1.1, clamp(sp / 5)), A = lerp(0.46, 0.95, f), ph: Record<string, number> = f ? { FL: 0, FR: 0.5, BL: 2.9, BR: 3.4 } : { FL: 0, FR: Math.PI, BL: Math.PI, BR: 0 };
    for (const n in ph) { const p = Math.sin(w + ph[n]), q = Math.cos(w + ph[n]), b = n[0] === 'B'; j['l' + n].rotation.x = p * A + (b ? -0.12 : 0.05); j['s' + n].rotation.x = Math.max(0, q) * lerp(0.7, 1.35, f) * (b ? 1 : -1) * (b ? 1 : 1); }
    B.position.y += Math.sin(w * (f ? 1 : 2)) * lerp(0.012, 0.05, f) + (m === 'salta' ? Math.abs(Math.sin(t * 3.1)) * 0.42 : 0); B.rotation.x = f * Math.cos(w) * 0.12; j.neck.rotation.x = -0.12 - f * 0.45; j.head.rotation.x = 0.1 + f * 0.4; tail(f ? 0.05 : 0.5, 0, 0.14, f ? 7 : 3);
  } else if (m === 'echado' || m === 'duerme') {
    const d = m === 'duerme' ? 1 : 0; B.position.y = 0.155 + Math.sin(t * 1.1) * 0.006; B.rotation.z = d * 0.12;
    for (const n of ['FL', 'FR']) { const s = n[1] === 'L' ? -1 : 1; j['l' + n].rotation.set(1.42, 0, s * 0.12); j['s' + n].rotation.x = 0.12; } for (const n of ['BL', 'BR']) { const s = n[1] === 'L' ? -1 : 1; j['l' + n].rotation.set(1.05, 0, s * 0.42); j['s' + n].rotation.x = 0.35; }
    j.chest.rotation.y = d * 0.5; j.neck.rotation.set(lerp(0.1, -1.05, d), d * 0.75, 0); j.head.rotation.set(lerp(0.02, 0.8, d) + Math.sin(t * 0.7) * 0.03 * (1 - d), d * 0.35 + (1 - d) * look, 0); j.tail.rotation.set(0.12, lerp(0.7, 1.35, d), 0); j.tail2.rotation.set(0, lerp(0.45, 0.85, d), 0); j.tail3.rotation.set(0, lerp(0.3, 0.75, d), 0);
  } else if (m === 'sacude') { const s = Math.sin(t * 24); B.rotation.z = s * 0.2; j.neck.rotation.z = Math.sin(t * 24 + 1) * 0.42; j.neck.rotation.x = -0.5; j.head.rotation.z = Math.sin(t * 24 + 2) * 0.5; tail(0.2, 0, 0.8, 24); }
  else { B.position.y += Math.sin(t * 1.5) * 0.004; j.neck.rotation.x = 0.1; j.head.rotation.set(Math.sin(t * 0.6) * 0.06, look + Math.sin(t * 0.43) * 0.12, Math.sin(t * 0.31) * 0.09); tail(0.55, 0, 0.12, 1.7); }
}

// ───────── cometa ─────────
export function kiteRig(mat: THREE.Material, solid = true): Rig {
  const R = new Rig(mat); const T: [number, number] = [0, 0.62], B: [number, number] = [0, -0.78], L: [number, number] = [-0.52, 0.16], D: [number, number] = [0.52, 0.16], C: [number, number] = [0, 0.16], bow = (x: number) => -Math.abs(x) * 0.18;
  const panel = (a: [number, number], b: [number, number], hex: number) => { const pos: number[] = [], n = 6, P = (u: number, v: number) => { const x = C[0] + (a[0] - C[0]) * u + (b[0] - C[0]) * v, y = C[1] + (a[1] - C[1]) * u + (b[1] - C[1]) * v; return [x, y, bow(x) + Math.sin(u * v * 9) * 0.03]; }; for (let i = 0; i < n; i++) for (let k = 0; k < n - i; k++) { const u = i / n, v = k / n, s = 1 / n; pos.push(...P(u, v), ...P(u + s, v), ...P(u, v + s)); if (k < n - i - 1) pos.push(...P(u + s, v), ...P(u + s, v + s), ...P(u, v + s)); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return tint(g, hex); };
  R.joint('k', 'root', 0, 0, 0);
  R.skin('k', panel(T, L, ROJO), panel(D, T, 0xc92f22), panel(L, B, 0xb92a22), panel(B, D, ROJO), tint(tube([[0, 0.64, 0.012], [0, 0.16, 0.012], [0, -0.8, 0.012]], [0.011, 0.012, 0.011], 5), 0xf0d9a8), tint(tube([[-0.54, 0.16, -0.085], [0, 0.16, 0.014], [0.54, 0.16, -0.085]], [0.01, 0.011, 0.01], 5), 0xf0d9a8));
  return R;
}
/** moño de la cola */
export const bowGeo = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.13, 0.06, 0.02, -0.13, -0.06, -0.02, 0, 0, 0, 0.13, -0.06, 0.02, 0.13, 0.06, -0.02], 3)); g.computeVertexNormals(); return tint(g, 0xffffff); };

// ───────── cosas chicas ─────────
export function cup(): G {
  return merge([tint(lathe([[0.001, 0.004], [0.052, 0], [0.058, 0.008], [0.06, 0.1], [0.066, 0.112], [0.062, 0.114], [0.055, 0.1], [0.052, 0.012], [0.001, 0.01]], 22), 0xe9e3d2, (_x, y) => y > 0.104 ? 0.35 : 1), tint(xf(new THREE.TorusGeometry(0.033, 0.008, 7, 16, 4.2), { r: [0, 0, -2.1], p: [0.07, 0.058, 0] }), 0xe9e3d2), tint(xf(new THREE.CircleGeometry(0.054, 20), { r: [-Math.PI / 2, 0, 0], p: [0, 0.092, 0] }), 0x5a2f1c)]);
}
export function log(L = 2.1, R = 0.27): G {
  const r = rng(5), c = curve([[0, R * 0.8, -L / 2], [0.05, R * 0.86, 0], [-0.03, R * 0.8, L / 2]], 8), g = tube(c, c.map((_, i) => R * (1 + (r() - 0.5) * 0.12 + (i === 0 || i === 8 ? 0.02 : 0))), 14, 0.1);
  const parts = [tint(g, 0x7d5a43)]; for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const a = R * (0.96 - i * 0.16); parts.push(tint(xf(new THREE.CircleGeometry(a, 20), { r: [0, s > 0 ? 0 : Math.PI, 0], p: [s > 0 ? -0.03 : 0, R * 0.82, s * (L / 2 + 0.004 + i * 0.004)] }), i % 2 ? 0xb98a5e : 0xe0ba85)); }
  parts.push(tint(tube([[0.1, R * 1.4, 0.3], [0.32, R * 2.1, 0.42], [0.38, R * 2.7, 0.44]], [0.06, 0.045, 0.03], 6), 0x7d5a43)); return merge(parts);
}
export function stump(): G { const parts = [tint(tube([[0, -0.2, 0], [0, 0.1, 0], [0.01, 0.55, 0.01]], [0.42, 0.3, 0.27], 13, 0.25), 0x7d5a43)]; for (let i = 0; i < 6; i++) parts.push(tint(xf(new THREE.CircleGeometry(0.262 * (1 - i * 0.16), 18), { r: [-Math.PI / 2, 0, 0], p: [0.01, 0.553 + i * 0.004, 0.01] }), i % 2 ? 0xb98a5e : 0xe0ba85)); for (let i = 0; i < 4; i++) parts.push(tint(xf(new THREE.TorusGeometry(0.292, 0.009, 5, 20), { r: [Math.PI / 2 + 0.06 * (i % 2 ? 1 : -1), 0, i], p: [0, 0.36 + i * 0.018, 0] }), 0xf4e7c8)); return merge(parts); }
export function firepit(): { stones: G; ash: G; sticks: G } {
  const r = rng(21), st: G[] = [], sk: G[] = [];
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + r() * 0.2, s = 0.15 + r() * 0.07; st.push(tint(xf(rock(i + 3, 0.75, 2), { s: s, r: [0, r() * 6, 0], p: [Math.cos(a) * 0.52, s * 0.35, Math.sin(a) * 0.52] }), i % 3 ? 0x8f8a86 : 0x77727c)); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + r() * 0.4; sk.push(tint(tube([[Math.cos(a) * 0.34, 0.03, Math.sin(a) * 0.34], [Math.cos(a) * 0.15, 0.17, Math.sin(a) * 0.15], [Math.cos(a) * -0.05, 0.34, Math.sin(a) * -0.05]], [0.038, 0.034, 0.024], 6), 0x4a3630, (_x, y) => 0.45 + (0.35 - y) * 1.6)); }
  return { stones: merge(st), ash: tint(xf(new THREE.CircleGeometry(0.46, 20), { r: [-Math.PI / 2, 0, 0], p: [0, 0.035, 0] }), 0x4b4348), sticks: merge(sk) };
}
export const branch = (): G => merge([tint(tube(curve([[-0.42, 0.05, 0], [-0.1, 0.08, 0.05], [0.2, 0.05, -0.03], [0.5, 0.1, 0.06]], 6), [0.036, 0.034, 0.031, 0.028, 0.024, 0.02, 0.013], 6), 0x9a6f4c), tint(tube([[0.05, 0.06, 0], [0.2, 0.14, 0.13], [0.33, 0.17, 0.2]], [0.02, 0.015, 0.008], 5), 0x9a6f4c), tint(tube([[-0.2, 0.06, 0.03], [-0.12, 0.12, -0.12], [-0.05, 0.13, -0.2]], [0.018, 0.013, 0.007], 5), 0x9a6f4c)]);

/** mano en primera persona. `reel`: sostiene el carrete del hilo */
export function hand(coat: number, reel: boolean): G {
  const p: G[] = [tint(tube([[0, 0, 0.42], [0, 0, 0.2], [0, 0, 0.045]], [0.068, 0.058, 0.05], 14), coat, (_x, _y, z) => z < 0.07 ? 0.82 : 1), tint(xf(new THREE.TorusGeometry(0.05, 0.0075, 6, 18), { p: [0, 0, 0.045] }), coat, () => 0.75), tint(xf(ball(0.034, 0.024, 0.044, 3), { p: [0, 0, -0.012] }), PIEL)];
  for (let i = 0; i < 4; i++) { const x = -0.0255 + i * 0.017, l = [0.9, 1, 0.97, 0.82][i]; p.push(tint(tube(reel ? [[x, 0.008, -0.038], [x, 0.018, -0.068 * l], [x, 0.002, -0.088 * l], [x, -0.02, -0.078 * l], [x, -0.026, -0.058 * l]] : [[x, 0.004, -0.038], [x * 1.12, 0.009, -0.07 * l - 0.004], [x * 1.2, 0.005, -0.1 * l], [x * 1.25, -0.002, -0.122 * l]], reel ? [0.0095, 0.0095, 0.009, 0.0085, 0.007] : [0.0095, 0.009, 0.008, 0.006], 7), PIEL)); }
  p.push(tint(tube([[-0.028, -0.004, 0.004], [-0.047, -0.006, -0.022], [-0.043, -0.004, -0.05]], [0.0115, 0.0105, 0.008], 7), PIEL));
  if (reel) { p.push(tint(xf(cyl(0.0125, 0.0125, 0.13), { r: [0, 0, Math.PI / 2], p: [0, -0.008, -0.064] }), 0xb98a5e)); for (const s of [-1, 1]) p.push(tint(xf(cyl(0.027, 0.027, 0.009, 14), { r: [0, 0, Math.PI / 2], p: [s * 0.062, -0.008, -0.064] }), 0xd9ae78)); p.push(tint(xf(cyl(0.02, 0.02, 0.018, 12), { r: [0, 0, Math.PI / 2], p: [0.045, -0.008, -0.064] }), 0xf6ecd2)); }
  return merge(p);
}
export const charMat = () => paper({ kind: 'cosa', vertexColors: true, paso: 3.4, side: THREE.DoubleSide });
