import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from '../core/math';
import { ABRIGO, AMARILLO, CUERO, mallaBota, mallaCara, mallaCarrete, mallaMano, mallaPersona, mallaZorro, PIEL, ROJO, type Medidas, type PersonOpts } from './cuerpos';
import type { Malla } from './forma';
import { curve, merge, rock, tint, tube, xf, type G } from './geo';
import { paper, type MatOpts } from './materials';
export { ABRIGO, AMARILLO, CUERO, PIEL, ROJO };

/**
 * Cuerpos articulados. Los mismos datos sirven para la figura sólida y para la de puntos de luz.
 * Personajes sin rasgos de ningún lugar: impermeable, botas, capucha; la cara queda en sombra.
 */
export class Rig {
  root = new THREE.Group(); j: Record<string, THREE.Object3D> = {}; parts: { j: string; g: G }[] = []; meshes: THREE.Mesh[] = [];
  constructor(public mat: THREE.Material) { this.j.root = this.root; }
  joint(name: string, parent: string, x: number, y: number, z: number) { const o = new THREE.Object3D(); o.position.set(x, y, z); o.name = name; o.userData.p = o.position.clone(); this.j[parent].add(o); this.j[name] = o; return this; }
  skin(name: string, ...gs: G[]) { const g = merge(gs); this.parts.push({ j: name, g }); const m = new THREE.Mesh(g, this.mat); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.j[name].add(m); this.meshes.push(m); return this; }
  /** una sola piel lisa que se dobla en las articulaciones. `abrir` deja el cuerpo en la pose de esculpir */
  esculpir(abrir: () => void, f: (marco: (j: string) => THREE.Matrix4) => Malla) {
    abrir(); this.root.updateMatrixWorld(true); const B: Record<string, THREE.Matrix4> = {}; for (const n in this.j) B[n] = this.j[n].matrixWorld.clone();
    const g = f(n => B[n]), inv = g.joints.map(n => B[n].clone().invert()), m = new THREE.SkinnedMesh(g.geo, this.mat); m.bind(new THREE.Skeleton(g.joints.map(n => this.j[n] as THREE.Bone), inv), new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.root.add(m); this.meshes.push(m);
    this.pieles.push({ g, inv }); for (const n in this.j) if (n !== 'root') this.j[n].rotation.set(0, 0, 0); return this;
  }
  pieles: { g: Malla; inv: THREE.Matrix4[] }[] = [];
  /** la boca y las cejas: contento, o inquieto si esa cara existe */
  animo(inquieto: boolean) { if (this.meshes[2]) { this.meshes[1].visible = !inquieto; this.meshes[2].visible = inquieto; } return this; }
  layer(n: number) { for (const m of this.meshes) { m.layers.set(n); } return this; }
  /** puntos repartidos por la superficie, en coordenadas de cada articulación */
  sample(n: number, seed = 1) {
    const r = rng(seed), names: string[] = [], pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), jt = new Uint8Array(n), hue = new Float32Array(n), F: { g: G; piel: { g: Malla; inv: THREE.Matrix4[] } | null; j: string }[] = [], cum: number[] = [], tr: number[] = []; let sum = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), id = (j: string) => { let k = names.indexOf(j); if (k < 0) k = names.push(j) - 1; return k; };
    for (const p of this.parts) F.push({ g: p.g, piel: null, j: p.j }); for (const p of this.pieles) F.push({ g: p.g.geo, piel: p, j: '' });
    F.forEach(({ g }, q) => { const P = g.attributes.position, ix = g.index?.array, m = ix ? ix.length : P.count; for (let i = 0; i < m; i += 3) { const A = ix ? ix[i] : i, B = ix ? ix[i + 1] : i + 1, C = ix ? ix[i + 2] : i + 2; a.fromBufferAttribute(P, A); b.fromBufferAttribute(P, B).sub(a); c.fromBufferAttribute(P, C).sub(a); sum += b.cross(c).length(); cum.push(sum); tr.push(q, A, B, C); } });
    for (let i = 0; i < n; i++) {
      const v = r() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < v) lo = m + 1; else hi = m; }
      const [q, A, B, C] = tr.slice(lo * 4, lo * 4 + 4), { g, piel, j } = F[q], P = g.attributes.position, N = g.attributes.normal, cl = g.attributes.color; let u = r(), w = r(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
      a.fromBufferAttribute(P, A).multiplyScalar(1 - u - w).addScaledVector(b.fromBufferAttribute(P, B), u).addScaledVector(c.fromBufferAttribute(P, C), w); b.fromBufferAttribute(N, A);
      if (piel) { const k = g.attributes.skinIndex.getX(A); a.applyMatrix4(piel.inv[k]); b.transformDirection(piel.inv[k]); jt[i] = id(piel.g.joints[k]); } else jt[i] = id(j);
      pos.set([a.x, a.y, a.z], i * 3); nor.set([b.x, b.y, b.z], i * 3); hue[i] = clamp(0.5 + (cl.getX(A) - cl.getZ(A)) * 0.9);
    }
    return { pos, nor, jt, hue, joints: names.map(k => this.j[k]) };
  }
}
export type Sample = ReturnType<Rig['sample']>;
const V = (x: number, y: number) => new THREE.Vector2(x, y);
const lathe = (pts: [number, number][], seg = 16) => new THREE.LatheGeometry(pts.map(p => V(p[0], p[1])), seg);
const cyl = (a: number, b: number, h: number, seg = 10) => new THREE.CylinderGeometry(a, b, h, seg, 2);
/** una bota apoyada en y=0, punta hacia -z */
export const bootGeo = (hex: number, dark: number, sole: number, cuero = true, fino = 1): G => mallaBota(hex, dark, sole, cuero, fino);
export const pairOf = (g: G, sep: number, open = 0.12) => merge([xf(g.clone(), { p: [-sep, 0, 0.02], r: [0, open, 0] }), xf(g.clone(), { p: [sep, 0, -0.03], r: [0, -open, 0] })]);

// ───────── personas ─────────
export const NIÑO: PersonOpts = { h: 1.25, coat: AMARILLO, boot: AMARILLO, leg: 0x3a4668, hood: true, kid: true }, ADULTO: PersonOpts = { h: 1.78, coat: ABRIGO, boot: CUERO, leg: 0x6a554b, hood: false, kid: false };
export function person(o: PersonOpts, mat: THREE.Material, inquieto = false): Rig {
  const k = o.h / 1.25, R = new Rig(mat), a = o.kid ? 0 : 1; // proporciones: cabeza grande si es chico
  const hip = lerp(0.5, 0.58, a) * k, sh = lerp(0.36, 0.335, a) * k, hd = lerp(0.115, 0.082, a) * k, w = lerp(1, 0.9, a) * k, leg = hip / 2, M: Medidas = { k, hip, sh, hd, w, leg };
  R.joint('hips', 'root', 0, hip, 0).joint('chest', 'hips', 0, 0.06 * k, 0).joint('neck', 'chest', 0, sh, 0);
  for (const [s, n] of [[-1, 'L'], [1, 'R']] as const) R.joint('arm' + n, 'chest', s * 0.105 * w, sh - 0.05 * k, 0).joint('fore' + n, 'arm' + n, 0, -0.17 * k, 0).joint('leg' + n, 'hips', s * 0.062 * w, 0, 0).joint('shin' + n, 'leg' + n, 0, -leg + 0.02 * k, 0);
  const abrir = () => { R.j.armL.rotation.z = -1.05; R.j.armR.rotation.z = 1.05; R.j.legL.rotation.z = -0.13; R.j.legR.rotation.z = 0.13; }; R.esculpir(abrir, m => mallaPersona(o, M, m)).esculpir(abrir, m => mallaCara(o, M, m, 'contento')); if (inquieto) { R.esculpir(abrir, m => mallaCara(o, M, m, 'inquieto')); R.animo(false); }
  R.root.userData.k = k; R.root.userData.cara = [hip + 0.06 * k + sh, hd]; return R;
}
export function posePerson(R: Rig, m: 'quieto' | 'camina' | 'corre' | 'sentado' | 'salta', t: number, o: { bow?: number; hand?: number; reach?: number; baja?: number; ver?: number } = {}) {
  const j = R.j, k = R.root.userData.k as number; const hp = j.hips.userData.p as THREE.Vector3;
  for (const n in j) if (n !== 'root') j[n].rotation.set(0, 0, 0); j.hips.position.copy(hp);
  const br = Math.sin(t * 1.6) * 0.02;
  if (m === 'camina' || m === 'corre') {
    const f = m === 'corre' ? 1 : 0, w = t * lerp(6, 9.5, f), A = lerp(0.5, 1.05, f);
    for (const [n, s] of [['L', 0], ['R', Math.PI]] as const) { const p = Math.sin(w + s); j['leg' + n].rotation.x = p * A; j['shin' + n].rotation.x = -Math.max(0, Math.cos(w + s)) * lerp(0.7, 1.7, f); j['arm' + n].rotation.x = -p * A * 0.9; j['arm' + n].rotation.z = n === 'L' ? -0.12 : 0.12; j['fore' + n].rotation.x = lerp(0.25, 1.35, f); }
    j.chest.rotation.x = -lerp(0.04, 0.24, f); j.hips.position.y += Math.abs(Math.cos(w)) * lerp(0.02, 0.07, f) * k; j.neck.rotation.x = f * 0.18;
  } else if (m === 'sentado') {
    const b = o.bow ?? 0; j.hips.position.y = 0.2 * k; j.chest.rotation.x = -0.1 - b * 0.62 + br; j.neck.rotation.x = -b * 0.78 + (1 - b) * 0.12;
    for (const [n, s] of [['L', -1], ['R', 1]] as const) { j['leg' + n].rotation.set(1.95, 0, s * 0.1); j['shin' + n].rotation.x = -1.75; j['arm' + n].rotation.set(1.05 + b * 0.55 - (o.baja ?? 0) * 0.52, 0, s * 0.22); j['fore' + n].rotation.set(0.5 + b * 0.35 + (o.baja ?? 0) * 0.3, 0, -s * 0.75); }
  } else if (m === 'salta') {
    const q = (t * 0.9) % 1, a = Math.sin(q * Math.PI); j.hips.position.y += a * 0.3 * k - (1 - smooth(0, 0.12, q) * smooth(1, 0.88, q)) * 0.09 * k;
    for (const [n, s] of [['L', -1], ['R', 1]] as const) { j['arm' + n].rotation.set(0.3, 0, s * lerp(0.5, 2.5, a)); j['leg' + n].rotation.set(0.35 * a * (s > 0 ? 1 : -0.4), 0, s * 0.18 * a); j['shin' + n].rotation.x = -0.9 * a * (s > 0 ? 1 : 0.5); }
    j.neck.rotation.x = 0.25 * a;
  } else { j.chest.rotation.x = br; j.armL.rotation.z = -0.1; j.armR.rotation.z = 0.1; if (o.hand) { j.armR.rotation.set(1.5 * o.hand, 0, 0.18); j.foreR.rotation.x = 0.55 * o.hand; j.neck.rotation.x = 0.22 * o.hand; } if (o.reach) { j.armL.rotation.set(1.5 * o.reach, 0, -0.1); }
    if (o.ver) { const e = o.ver; for (const [n, s] of [['L', -1], ['R', 1]] as const) { j['arm' + n].rotation.set(1.02 * e, 0, s * lerp(0.1, 0.34, e)); j['fore' + n].rotation.set(1.32 * e, 0, -s * 0.2 * e); } j.neck.rotation.x = -0.16 * e; } } // se mira las dos manos
}

// ───────── zorro ─────────
export function fox(mat: THREE.Material): Rig {
  const R = new Rig(mat);
  R.joint('body', 'root', 0, 0.5, 0).joint('chest', 'body', 0, 0.02, -0.2).joint('neck', 'chest', 0, 0.09, -0.14).joint('head', 'neck', 0, 0.2, -0.12).joint('tail', 'body', 0, 0.05, 0.3).joint('tail2', 'tail', 0, -0.02, 0.2).joint('tail3', 'tail2', 0, 0.01, 0.2);
  for (const [n, s, z] of [['FL', -1, -0.24], ['FR', 1, -0.24], ['BL', -1, 0.24], ['BR', 1, 0.24]] as const) R.joint('l' + n, 'body', s * 0.075, -0.03, z).joint('s' + n, 'l' + n, 0, -0.22, 0);
  return R.esculpir(() => {}, mallaZorro);
}
const Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E1 = new THREE.Euler();
export function poseFox(R: Rig, m: 'pie' | 'camina' | 'corre' | 'echado' | 'duerme' | 'sacude' | 'salta' | 'sentado', t: number, sp = 1, look = 0) {
  const j = R.j; for (const n in j) if (n !== 'root') j[n].rotation.set(0, 0, 0); const B = j.body; B.position.set(0, 0.5, 0);
  const tail = (x: number, y: number, a = 0.12, f = 1.4) => { j.tail.rotation.set(x, y + Math.sin(t * f) * a, 0); j.tail2.rotation.set(x * 0.4, y * 0.7 + Math.sin(t * f - 0.8) * a, 0); j.tail3.rotation.set(-x * 0.5, y * 0.6 + Math.sin(t * f - 1.6) * a, 0); };
  if (m === 'camina' || m === 'corre' || m === 'salta') {
    const f = m === 'camina' ? 0 : 1, w = t * lerp(6.5, 10.5, f) * lerp(0.7, 1.1, clamp(sp / 5)), A = lerp(0.46, 0.95, f), ph: Record<string, number> = f ? { FL: 0, FR: 0.5, BL: 2.9, BR: 3.4 } : { FL: 0, FR: Math.PI, BL: Math.PI, BR: 0 };
    for (const n in ph) { const p = Math.sin(w + ph[n]), q = Math.cos(w + ph[n]), b = n[0] === 'B'; j['l' + n].rotation.x = p * A + (b ? -0.12 : 0.05); j['s' + n].rotation.x = Math.max(0, q) * lerp(0.7, 1.35, f) * (b ? 1 : -1) * (b ? 1 : 1); }
    B.position.y += Math.sin(w * (f ? 1 : 2)) * lerp(0.012, 0.05, f) + (m === 'salta' ? Math.abs(Math.sin(t * 3.1)) * 0.42 : 0); B.rotation.x = f * Math.cos(w) * 0.12; j.neck.rotation.x = -0.12 - f * 0.45; j.head.rotation.x = 0.1 + f * 0.4; tail(f ? 0.05 : 0.5, 0, 0.14, f ? 7 : 3);
  } else if (m === 'echado' || m === 'duerme') {
    const d = m === 'duerme' ? 1 : 0; B.position.y = 0.155 + Math.sin(t * 1.1) * 0.006; B.rotation.z = lerp(0.07, 0.12, d); B.rotation.y = (1 - d) * -0.12;
    for (const n of ['FL', 'FR']) { const s = n[1] === 'L' ? -1 : 1; j['l' + n].rotation.set(1.42, 0, s * lerp(-0.13, 0.12, d)); j['s' + n].rotation.x = s > 0 ? 0.12 : lerp(-0.22, 0.12, d); } for (const n of ['BL', 'BR']) { const s = n[1] === 'L' ? -1 : 1; j['l' + n].rotation.set(1.05, 0, lerp(s > 0 ? 0.2 : 0.02, s * 0.42, d)); j['s' + n].rotation.x = 0.35; }
    j.chest.rotation.y = lerp(0.3, 0.5, d); j.neck.rotation.set(lerp(0.02, -1.05, d), d * 0.75, 0); j.head.rotation.set(lerp(0.02, 0.8, d) + Math.sin(t * 0.7) * 0.03 * (1 - d), d * 0.35 + (1 - d) * look, 0); j.tail.rotation.set(0.12, lerp(1.15, 1.35, d) + Math.sin(t * 0.5) * 0.05 * (1 - d), 0); j.tail2.rotation.set(0, lerp(0.8, 0.85, d), 0); j.tail3.rotation.set(0, lerp(0.7, 0.75, d) + Math.sin(t * 0.9) * 0.14 * (1 - d), 0);
  } else if (m === 'sentado') { // la grupa en el suelo, el pecho en alto, la cola alrededor de las patas
    const th = 0.74; B.position.y = 0.33 + Math.sin(t * 1.5) * 0.003; B.rotation.x = th; j.chest.rotation.x = 0.1;
    for (const n of ['FL', 'FR']) { j['l' + n].rotation.set(-th + 0.04, 0, n[1] === 'L' ? 0.05 : -0.05); } for (const n of ['BL', 'BR']) { const q = n[1] === 'L' ? -1 : 1; j['l' + n].rotation.set(1.95 - th, 0, q * 0.2); j['s' + n].rotation.x = -1.98; }
    j.neck.rotation.x = -0.42; j.head.rotation.set(-0.36 + Math.sin(t * 0.6) * 0.04, look + Math.sin(t * 0.43) * 0.06, Math.sin(t * 0.31) * 0.07);
    Q1.setFromEuler(E1.set(th, 0, 0, 'XYZ')); for (const [n, y, x] of [['tail', 0.55, 0.42], ['tail2', 1.45, 0.06], ['tail3', 2.35 + Math.sin(t * 0.9) * 0.16, -0.02]] as const) { Q2.setFromEuler(E1.set(x, y, 0, 'YXZ')); j[n].quaternion.copy(Q1.invert()).multiply(Q2); Q1.copy(Q2); }
  } else if (m === 'sacude') { const s = Math.sin(t * 24); B.rotation.z = s * 0.2; j.neck.rotation.z = Math.sin(t * 24 + 1) * 0.42; j.neck.rotation.x = -0.5; j.head.rotation.z = Math.sin(t * 24 + 2) * 0.5; tail(0.2, 0, 0.8, 24); }
  else { // de tres cuartos y con las patas separadas: de frente se cuentan las cuatro
    const q = 0.44; B.position.y += Math.sin(t * 1.5) * 0.004; B.rotation.y = q; j.neck.rotation.set(0.1, -q * 0.5, 0); j.head.rotation.set(Math.sin(t * 0.6) * 0.06, look - q * 0.5 + Math.sin(t * 0.43) * 0.12, Math.sin(t * 0.31) * 0.09); tail(0.55, 0.3, 0.12, 1.7);
    for (const [n, x, z] of [['FL', 0.12, -0.03], ['FR', -0.12, 0.05], ['BL', -0.2, -0.09], ['BR', 0.16, 0.11]] as const) { j['l' + n].rotation.set(x, 0, z); j['s' + n].rotation.x = -x * 0.5; }
  }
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
  // el muñón de una rama, cortado a ras
  parts.push(tint(tube([[0.08, R * 1.3, 0.34], [0.17, R * 1.95, 0.4]], [0.075, 0.062], 9), 0x7d5a43), tint(xf(new THREE.CircleGeometry(0.056, 12), { r: [-Math.PI / 2 + 0.3, 0, -0.42], p: [0.172, R * 1.97, 0.401] }), 0xe0ba85)); return merge(parts);
}
export function stump(): G { const parts = [tint(tube([[0, -0.2, 0], [0, 0.1, 0], [0.01, 0.55, 0.01]], [0.42, 0.3, 0.27], 13, 0.25), 0x7d5a43)]; for (let i = 0; i < 6; i++) parts.push(tint(xf(new THREE.CircleGeometry(0.262 * (1 - i * 0.16), 18), { r: [-Math.PI / 2, 0, 0], p: [0.01, 0.553 + i * 0.004, 0.01] }), i % 2 ? 0xb98a5e : 0xe0ba85)); for (let i = 0; i < 4; i++) parts.push(tint(xf(new THREE.TorusGeometry(0.292, 0.009, 5, 20), { r: [Math.PI / 2 + 0.06 * (i % 2 ? 1 : -1), 0, i], p: [0, 0.36 + i * 0.018, 0] }), 0xf4e7c8)); return merge(parts); }
export function firepit(): { stones: G; ash: G; sticks: G } {
  const r = rng(21), st: G[] = [], sk: G[] = [];
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + r() * 0.2, s = 0.15 + r() * 0.07; st.push(tint(xf(rock(i + 3, 0.75, 2), { s: s, r: [0, r() * 6, 0], p: [Math.cos(a) * 0.52, s * 0.35, Math.sin(a) * 0.52] }), i % 3 ? 0x8f8a86 : 0x77727c)); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + r() * 0.4; sk.push(tint(tube([[Math.cos(a) * 0.34, 0.03, Math.sin(a) * 0.34], [Math.cos(a) * 0.15, 0.17, Math.sin(a) * 0.15], [Math.cos(a) * -0.05, 0.34, Math.sin(a) * -0.05]], [0.038, 0.034, 0.024], 6), 0x4a3630, (_x, y) => 0.45 + (0.35 - y) * 1.6)); }
  return { stones: merge(st), ash: tint(xf(new THREE.CircleGeometry(0.46, 20), { r: [-Math.PI / 2, 0, 0], p: [0, 0.035, 0] }), 0x4b4348), sticks: merge(sk) };
}
export const branch = (): G => merge([tint(tube(curve([[-0.42, 0.05, 0], [-0.1, 0.08, 0.05], [0.2, 0.05, -0.03], [0.5, 0.1, 0.06]], 6), [0.036, 0.034, 0.031, 0.028, 0.024, 0.02, 0.013], 6), 0x9a6f4c), tint(tube([[0.05, 0.06, 0], [0.2, 0.14, 0.13], [0.33, 0.17, 0.2]], [0.02, 0.015, 0.008], 5), 0x9a6f4c), tint(tube([[-0.2, 0.06, 0.03], [-0.12, 0.12, -0.12], [-0.05, 0.13, -0.2]], [0.018, 0.013, 0.007], 5), 0x9a6f4c)]);

/** mano en primera persona, con su manga */
export const hand = (coat: number, modo: 'carrete' | 'abierta' | 'cerrada', kid: boolean): G => mallaMano(coat, modo, kid).geo;
export const reelGeo = (): G => mallaCarrete().geo;
export const charMat = () => paper({ kind: 'cuerpo', vertexColors: true, paso: 3.4 });
export const handMat = (o: Partial<MatOpts> = {}) => paper({ kind: 'cuerpo', vertexColors: true, paso: 26, ...o });

/** lo que hay que esculpir antes de empezar, en pedazos: así la pantalla de inicio no se congela */
export const ESCULTURAS: (() => void)[] = (() => { const m = new THREE.MeshBasicMaterial(); return [
  () => person(NIÑO, m), () => fox(m), () => person(ADULTO, m), ...([['carrete', true], ['abierta', true], ['cerrada', true], ['carrete', false], ['abierta', false]] as const).map(([k, kid]) => () => mallaMano(kid ? AMARILLO : ABRIGO, k, kid)), mallaCarrete,
  () => bootGeo(AMARILLO, 0xffcf4a, 0xefe4c8, false), () => bootGeo(CUERO, 0x5a3420, 0x2e211e, true)]; })();
