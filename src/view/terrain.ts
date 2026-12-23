import * as THREE from 'three';
import { clamp, fbm, lerp, ridge, smooth } from '../core/math';
import type { Level } from '../sim/level';
import { paper } from './materials';

export interface TerrainView { group: THREE.Group; hmap: THREE.DataTexture; tmap: THREE.DataTexture; box: THREE.Vector4; ao(x: number, z: number): number; roofTop: Float32Array | null }

export function buildTerrain(L: Level): TerrainView {
  const { nx, nz, x0, z0, def } = L, group = new THREE.Group(), g = L.g, N = nx * nz;
  // cuánto cielo ve cada punto: oscuro adentro, claro en las bocas
  const mask = new Float32Array(N), ao = new Float32Array(N).fill(1), top = L.r ? new Float32Array(N).fill(-999) : null;
  let blur = mask;
  if (L.r) {
    for (let k = 0; k < N; k++) mask[k] = Number.isNaN(L.r[k]) ? 0 : 1;
    const box = (a: Float32Array, R: number) => { const t = new Float32Array(N), o = new Float32Array(N); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0; for (let k = -R; k <= R; k++) s += a[j * nx + clamp(i + k, 0, nx - 1)]; t[j * nx + i] = s / (2 * R + 1); } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0; for (let k = -R; k <= R; k++) s += t[clamp(j + k, 0, nz - 1) * nx + i]; o[j * nx + i] = s / (2 * R + 1); } return o; };
    // sólo importa la distancia a la boca a lo largo del túnel: las paredes laterales cuentan como techo
    const solid = mask.slice(); for (let j = 0; j < nz; j++) { let any = 0; for (let i = 0; i < nx; i++) any = Math.max(any, mask[j * nx + i]); if (any) for (let i = 0; i < nx; i++) if (!mask[j * nx + i]) { const n = L.near(x0 + i, z0 + j); if (n.d - n.w > 6) solid[j * nx + i] = 1; } }
    blur = box(box(solid, 4), 4);
    for (let k = 0; k < N; k++) ao[k] = mask[k] ? lerp(0.62, 0.045, smooth(0.5, 0.98, blur[k])) : lerp(1, 0.6, smooth(0.15, 0.5, blur[k]));
  }
  const H = (i: number, j: number) => g[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  const tintA = new Uint8Array(N * 4), hA = new Float32Array(N * 4), cols = new Float32Array(N * 3), nors = new Float32Array(N * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i, z = z0 + j, dx = (H(i + 1, j) - H(i - 1, j)) / 2, dz = (H(i, j + 1) - H(i, j - 1)) / 2, l = Math.hypot(dx, 1, dz);
    nors[k * 3] = -dx / l; nors[k * 3 + 1] = 1 / l; nors[k * 3 + 2] = -dz / l;
    const c = def.tint(x, z, g[k], Math.hypot(dx, dz), L.near(x, z));
    cols[k * 3] = c[0]; cols[k * 3 + 1] = c[1]; cols[k * 3 + 2] = c[2];
    for (let q = 0; q < 3; q++) tintA[k * 4 + q] = clamp(c[q]) ** (1 / 2.2) * 255; tintA[k * 4 + 3] = 255 * ao[k];
    hA[k * 4] = g[k]; hA[k * 4 + 1] = L.r && mask[k] ? 0 : (def.grass?.(x, z) ?? 0) * smooth(1.35, 0.7, Math.hypot(dx, dz)); hA[k * 4 + 2] = -999; hA[k * 4 + 3] = def.rainAt?.(x, z) ?? 1;
  }
  const mat = paper({ kind: 'terreno', vertexColors: true, ao: true, paso: def.kind === 'nube' ? 0.75 : 1.05 });
  mat.userData.uNube = def.kind === 'nube';
  if (!def.floorOnly) {
    const C = 36;
    for (let cj = 0; cj < nz - 1; cj += C) for (let ci = 0; ci < nx - 1; ci += C) {
      const w = Math.min(C, nx - 1 - ci) + 1, h = Math.min(C, nz - 1 - cj) + 1, p = new Float32Array(w * h * 3), n = new Float32Array(w * h * 3), c = new Float32Array(w * h * 3), a = new Float32Array(w * h), idx: number[] = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const s = (cj + j) * nx + ci + i, d = j * w + i; p[d * 3] = x0 + ci + i; p[d * 3 + 1] = g[s]; p[d * 3 + 2] = z0 + cj + j; for (let q = 0; q < 3; q++) { n[d * 3 + q] = nors[s * 3 + q]; c[d * 3 + q] = cols[s * 3 + q]; } a[d] = ao[s]; if (i < w - 1 && j < h - 1) (i + j) % 2 ? idx.push(d, d + w, d + 1, d + 1, d + w, d + w + 1) : idx.push(d, d + w, d + w + 1, d, d + w + 1, d + 1); }
      const m = new THREE.Mesh(geom(p, n, c, a, idx), mat); m.castShadow = m.receiveShadow = true; m.geometry.computeBoundingSphere(); m.geometry.boundingSphere!.radius += 14; group.add(m);
    }
  }
  // techo de cueva + la montaña que lo cubre
  if (L.r && top) {
    const r = L.r, P: number[] = [], Nn: number[] = [], Cc: number[] = [], A: number[] = [], id: number[] = [];
    for (let k = 0; k < N; k++) if (mask[k]) { const i = k % nx, j = Math.floor(k / nx), x = x0 + i, z = z0 + j, n = L.near(x, z), e = n.d - n.w; const t = Math.max(r[k], n.y + 2) + 2.6 + smooth(0.5, 0.97, blur[k]) * 13 + fbm(x * 0.17, z * 0.17, 3) * 2.6; top[k] = lerp(t, g[k] - 1.2, smooth(5, 8.5, e)); hA[k * 4 + 2] = Math.max(top[k], g[k]); }
    const ok = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < nz && mask[j * nx + i] > 0;
    const cell = (i: number, j: number) => ok(i, j) && ok(i + 1, j) && ok(i, j + 1) && ok(i + 1, j + 1);
    const under = new Int32Array(N).fill(-1), over = new Int32Array(N).fill(-1);
    const nrm = (f: Float32Array, i: number, j: number, s: number) => { const at = (a: number, b: number) => ok(a, b) ? f[b * nx + a] : f[j * nx + i], dx = (at(i + 1, j) - at(i - 1, j)) / 2, dz = (at(i, j + 1) - at(i, j - 1)) / 2, l = Math.hypot(dx, 1, dz); return [-dx / l * s, s / l, -dz / l * s]; };
    const put = (i: number, j: number, y: number, n: number[], a: number, dark: number) => { const k = j * nx + i; P.push(x0 + i, y, z0 + j); Nn.push(...n); Cc.push(cols[k * 3] * dark, cols[k * 3 + 1] * dark, cols[k * 3 + 2] * dark); A.push(a); return P.length / 3 - 1; };
    const U = (i: number, j: number) => { const k = j * nx + i; if (under[k] < 0) under[k] = put(i, j, r[k], nrm(r, i, j, -1), ao[k] * 0.9, 0.92); return under[k]; };
    const O = (i: number, j: number) => { const k = j * nx + i; if (over[k] < 0) over[k] = put(i, j, top[k], nrm(top, i, j, 1), 1, 1); return over[k]; };
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) if (cell(i, j)) {
      const a = U(i, j), b = U(i + 1, j), c = U(i, j + 1), d = U(i + 1, j + 1); id.push(a, b, d, a, d, c);
      const e = O(i, j), f = O(i + 1, j), h = O(i, j + 1), q = O(i + 1, j + 1); id.push(e, h, q, e, q, f);
      const side = (i1: number, j1: number, i2: number, j2: number, nn: number[]) => { const k1 = j1 * nx + i1, k2 = j2 * nx + i2, s = put(i1, j1, r[k1], nn, 0.7, 1), t = put(i2, j2, r[k2], nn, 0.7, 1), u = put(i1, j1, top[k1], nn, 1, 1), v = put(i2, j2, top[k2], nn, 1, 1); id.push(s, t, u, t, v, u); };
      if (!cell(i, j - 1)) side(i + 1, j, i, j, [0, 0.1, -1]); if (!cell(i, j + 1)) side(i, j + 1, i + 1, j + 1, [0, 0.1, 1]);
      if (!cell(i - 1, j)) side(i, j, i, j + 1, [-1, 0.1, 0]); if (!cell(i + 1, j)) side(i + 1, j + 1, i + 1, j, [1, 0.1, 0]);
    }
    const m = new THREE.Mesh(geom(new Float32Array(P), new Float32Array(Nn), new Float32Array(Cc), new Float32Array(A), id), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m);
  }
  // lo lejano
  if (def.far) {
    const R = 620, cs = 15, n = Math.floor(2 * R / cs) + 1, cx = (def.box[0] + def.box[2]) / 2, cz = (def.box[1] + def.box[3]) / 2, p: number[] = [], c: number[] = [], idx: number[] = [], cloud = def.kind === 'nube';
    const inside = (x: number, z: number, m: number) => x > def.box[0] + m && x < def.box[2] - m && z > def.box[1] + m && z < def.box[3] - m;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = cx - R + i * cs, z = cz - R + j * cs, q = L.near(x, z), e = Math.max(0, q.d - q.w); let y: number, t: [number, number, number];
      if (cloud) {
        y = -3 + ridge(x * 0.012, z * 0.012, 3) * 17 + smooth(-40, -190, z) * 6; t = def.tint(x, z, y, 0, q);
        const pk = Math.max(0, ridge(x * 0.0065 + 3, z * 0.0065, 3) - 0.56) * smooth(110, 230, e); if (pk > 0) { y += pk * 250; const m = smooth(12, 34, pk * 250); t = [lerp(t[0], 0.16, m), lerp(t[1], 0.17, m), lerp(t[2], 0.34, m)]; }
      } else { y = def.height(x, z) + smooth(50, 330, e) * (ridge(x * 0.0075 + 5, z * 0.0075, 4) * 130 - 22) * (def.drop !== undefined ? 0.75 : 1); t = def.tint(x, z, y, 0.4 + smooth(50, 200, e) * 0.5, q); }
      if (inside(x, z, -2)) y = Math.min(y, L.ground(x, z)) - 3.5; p.push(x, y, z); c.push(...t);
      if (i < n - 1 && j < n - 1) { const mx = x + cs / 2, mz = z + cs / 2; if (!inside(mx, mz, cs)) { const d = j * n + i; idx.push(d, d + n, d + n + 1, d, d + n + 1, d + 1); } }
    }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); f.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); f.setIndex(idx); f.computeVertexNormals();
    const m = new THREE.Mesh(f, paper({ kind: 'terreno', vertexColors: true, paso: cloud ? 0.35 : 0.24, far: true })); m.frustumCulled = false; group.add(m);
    if (cloud) { // el mundo dado vuelta: mientras todo se deshace, el suelo también está arriba
      const inv = new THREE.Mesh(f, paper({ kind: 'terreno', vertexColors: true, paso: 0.35, far: true, side: THREE.BackSide })); inv.name = 'inverso'; inv.scale.y = -1; inv.position.y = 74; inv.frustumCulled = false; inv.visible = false; group.add(inv);
    }
  }
  const hmap = new THREE.DataTexture(hA, nx, nz, THREE.RGBAFormat, THREE.FloatType); hmap.minFilter = hmap.magFilter = THREE.NearestFilter; hmap.needsUpdate = true;
  const tmap = new THREE.DataTexture(tintA, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType); tmap.minFilter = tmap.magFilter = THREE.LinearFilter; tmap.colorSpace = THREE.NoColorSpace; tmap.needsUpdate = true;
  const S = (a: Float32Array, x: number, z: number) => a[Math.round(clamp(z - z0, 0, nz - 1)) * nx + Math.round(clamp(x - x0, 0, nx - 1))];
  return { group, hmap, tmap, box: new THREE.Vector4(x0, z0, nx, nz), ao: (x, z) => S(ao, x, z), roofTop: top };
}
function geom(p: Float32Array, n: Float32Array, c: Float32Array, a: Float32Array, idx: number[]) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aAO', new THREE.BufferAttribute(a, 1)); g.setIndex(idx); return g;
}
