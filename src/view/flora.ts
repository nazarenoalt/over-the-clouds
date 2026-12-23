import * as THREE from 'three';
import { rng } from '../core/math';
import type { Level, Prop } from '../sim/level';
import { aguja, arbolazo, arco, flower, fungi, hongoPiedra, lajas, mojon, molle, pampa, peldano, rock, tabaquillo, torre, type G } from './geo';
import { paper, U } from './materials';
import type { TerrainView } from './terrain';

export const M = {
  hoja: paper({ kind: 'hoja', vertexColors: true, side: THREE.DoubleSide }), madera: paper({ kind: 'madera', vertexColors: true, side: THREE.DoubleSide }), roca: paper({ kind: 'roca', vertexColors: true, color: 0xffffff, paso: 1.7 }), /** la piedra pintada: lisa y maciza, sin las hojas de la pared */ laja: paper({ kind: 'roca', vertexColors: true, paso: 0, liso: true }),
  cosa: paper({ kind: 'cosa', vertexColors: true, side: THREE.DoubleSide, paso: 2.2 }), flor: paper({ kind: 'cosa', vertexColors: true, side: THREE.DoubleSide, paso: 3, glow: 0.28 }), hongo: paper({ kind: 'cosa', vertexColors: true, side: THREE.DoubleSide, paso: 4, glow: 1.25 }), bota: paper({ kind: 'roca', vertexColors: true, paso: 0.55, glow: 0.55 }), nubeRoca: paper({ kind: 'roca', vertexColors: true, paso: 1.2 }), nubecita: paper({ kind: 'cosa', vertexColors: true, side: THREE.DoubleSide, paso: 0.01, glow: 0.42 }), cumulo: paper({ kind: 'cosa', vertexColors: true, paso: 0, glow: 0.40, liso: true }),
};
type Def = { parts: { g: G; m: THREE.Material; shadow?: boolean; leaf?: boolean }[]; far: number };
const cache = new Map<string, Def>();
const paint = (g: G, hex: number) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const VAR: Record<string, number> = { molle: 3, tabaquillo: 4, roca: 3, pampa: 3, flor: 2, hongo: 3, hongoAlto: 3, torre: 6, lajas: 4, aguja: 3, hongoPiedra: 3, mojon: 4, peldano: 4, arco: 1 };
const PIEDRA: Record<string, ((v: number) => G) | undefined> = { torre, lajas, aguja, hongoPiedra, mojon, peldano, arco };
const GRIS: [number, number, number] = [0.337, 0.305, 0.275];
function def(k: string, v: number): Def {
  const key = k + v; let d = cache.get(key); if (d) return d;
  switch (k) {
    case 'molle': { const t = molle(v + 1); d = { parts: [{ g: t.trunk, m: M.madera, shadow: true }, { g: t.crown, m: M.hoja, shadow: true, leaf: true }], far: 400 }; break; }
    case 'tabaquillo': { const t = tabaquillo(v + 1); d = { parts: [{ g: t.trunk, m: M.madera, shadow: true }, { g: t.crown, m: M.hoja, shadow: true, leaf: true }], far: 400 }; break; }
    case 'roca': d = { parts: [{ g: paint(rock(v * 5 + 1, 0.72), 0xffffff), m: M.roca, shadow: true }], far: 300 }; break;
    case 'pampa': d = { parts: [{ g: pampa(v + 1), m: M.hoja, shadow: true }], far: 130 }; break;
    case 'flor': d = { parts: [{ g: flower(v), m: M.flor }], far: 70 }; break;
    case 'torre': case 'lajas': case 'aguja': case 'hongoPiedra': case 'mojon': case 'peldano': case 'arco': d = { parts: [{ g: PIEDRA[k]!(v + 1), m: M.roca, shadow: true }], far: k === 'peldano' || k === 'mojon' ? 110 : 420 }; break;
    default: { const f = fungi(v, k === 'hongoAlto'); d = { parts: [{ g: f.stem, m: M.cosa }, { g: f.cap, m: M.hongo }], far: 90 }; }
  }
  cache.set(key, d); return d;
}
export interface Batch { mesh: THREE.InstancedMesh; c: THREE.Vector3; far: number; leaf: boolean; full: number }
/** agrupa cosas iguales por zonas, para dibujar mucho con pocas llamadas */
export function scatterProps(L: Level, T: TerrainView): { group: THREE.Group; batches: Batch[] } {
  const group = new THREE.Group(), batches: Batch[] = [], buckets = new Map<string, Prop[]>(), S = 58;
  for (const p of L.props) if (VAR[p.k]) { const v = (p.v ?? 0) % VAR[p.k], key = `${p.k}|${v}|${Math.floor(p.z / S)}|${Math.floor(p.x / S)}`; (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(p); }
  const tm = T.tmap.image.data as Uint8Array, tint = (x: number, z: number) => { const i = Math.round(Math.min(Math.max(x - L.x0, 0), L.nx - 1)), j = Math.round(Math.min(Math.max(z - L.z0, 0), L.nz - 1)), k = (j * L.nx + i) * 4; return [0, 1, 2].map(o => (tm[k + o] / 255) ** 2.2); };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), t = new THREE.Vector3(), c = new THREE.Color();
  for (const [key, ps] of buckets) {
    const [k, v] = key.split('|'), d = def(k, +v);
    for (const part of d.parts) {
      const im = new THREE.InstancedMesh(part.g, part.m, ps.length); const r = rng(ps.length * 31 + +v);
      ps.forEach((p, i) => {
        const sc = p.s ?? 1, suelta = k === 'roca', piedra = suelta || !!PIEDRA[k], fija = piedra && !suelta, w = 0.86 + r() * 0.24, ao = 0.35 + 0.65 * T.ao(p.x, p.z);
        e.set(suelta ? (r() - 0.5) * 0.4 : fija ? 0 : (r() - 0.5) * 0.08, p.r ?? 0, suelta ? (r() - 0.5) * 0.4 : fija ? 0 : (r() - 0.5) * 0.08); q.setFromEuler(e); s.set(sc * (suelta ? 0.8 + r() * 0.5 : 1), sc * (suelta ? 0.7 + r() * 0.6 : 1), sc); t.set(p.x, p.y - (suelta ? sc * 0.12 : fija ? 0 : 0.02), p.z); m.compose(t, q, s); im.setMatrixAt(i, m);
        if (piedra) { const h = tint(p.x, p.z), P = L.def.piedra ?? GRIS, f = suelta ? 0.5 : k === 'peldano' ? (L.def.id === 'corazon' ? 0.85 : 0.45) : 0.16, cl = k === 'mojon' ? 1.45 : 1; c.setRGB(...([0, 1, 2].map(o => (P[o] * (1 - f) + h[o] * f) * w * ao * cl) as [number, number, number])); } // la piedra toma algo del color del suelo
        else c.setRGB(w * ao * (0.97 + r() * 0.1), w * ao, w * ao * (0.92 + r() * 0.1));
        im.setColorAt(i, c);
      });
      im.castShadow = !!part.shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.boundingSphere!.radius += 9; group.add(im); batches.push({ mesh: im, c: im.boundingSphere!.center.clone(), far: d.far + im.boundingSphere!.radius, leaf: !!part.leaf, full: part.g.attributes.position.count });
    }
  }
  return { group, batches };
}
export function bigTree() { const a = arbolazo(), g = new THREE.Group(), tm = paper({ kind: 'madera', vertexColors: true, cara: true, side: THREE.DoubleSide }); for (const [ge, m] of [[a.trunk, tm], [a.branches, M.madera], [a.crown, M.hoja]] as const) { const q = new THREE.Mesh(ge, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; g.add(q); } return g; }

/** pasto: tiras de papel que siguen al jugador y leen la altura del terreno */
export class Grass {
  mesh: THREE.Mesh; u = { uHM: { value: null as THREE.Texture | null }, uTM: { value: null as THREE.Texture | null }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uAlto: { value: 1 }, uZorro: { value: new THREE.Vector3(0, 0, 0.01) } }; max = 15000; geo: THREE.InstancedBufferGeometry;
  constructor() {
    const g = this.geo = new THREE.InstancedBufferGeometry(), pos: number[] = [], r = rng(4), idx: number[] = [];
    for (let b = 0; b < 4; b++) { const a = r() * 6.28, x = (r() - 0.5) * 0.3, z = (r() - 0.5) * 0.3, h = 0.7 + r() * 0.5, w = 0.026 + r() * 0.018, o = pos.length / 3; for (const [t, k] of [[0, 1], [0.45, 0.85], [0.8, 0.5]] as const) for (const s of [-1, 1]) pos.push(x + Math.cos(a) * w * s * k + Math.sin(a) * t * t * 0.16, t * h, z + Math.sin(a) * w * s * k - Math.cos(a) * t * t * 0.16); pos.push(x + Math.sin(a) * 0.17, h, z - Math.cos(a) * 0.17); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4, o + 4, o + 5, o + 6); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx);
    const a = new Float32Array(this.max * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = this.max;
    const mat = paper({ kind: 'pasto', side: THREE.DoubleSide, uniforms: this.u as any, key: 'p1', head: `attribute vec4 aR; uniform sampler2D uHM,uTM; uniform vec4 uBox; uniform vec3 uZorro; uniform float uAlto;`,
      begin: `const float SP=44.; vec2 gp=mod(aR.xy*SP-uCam.xz,SP)-SP*.5+uCam.xz; vec2 gq=clamp(gp-uBox.xy,vec2(0.),uBox.zw-1.01); ivec2 gi=ivec2(floor(gq)); vec2 gf=gq-vec2(gi);
        vec4 A=texelFetch(uHM,gi,0),B=texelFetch(uHM,gi+ivec2(1,0),0),C=texelFetch(uHM,gi+ivec2(0,1),0),D=texelFetch(uHM,gi+ivec2(1,1),0); vec4 hh=mix(mix(A,B,gf.x),mix(C,D,gf.x),gf.y);
        vec2 dv=gp-uCam.xz; float dr=length(dv); float dens=hh.y*(.55+.75*vn(gp*.22)); float on=step(.03,hh.y)*smoothstep(aR.z-.05,aR.z+.05,dens)*smoothstep(SP*.5,SP*.40,dr)*step(uBox.x,gp.x)*step(gp.x,uBox.x+uBox.z-1.)*step(uBox.y,gp.y)*step(gp.y,uBox.y+uBox.w-1.);
        float ga=aR.w*6.283; float gh=(.26+.34*aR.z+.22*vn(gp*.31+4.))*on*uAlto; vec3 transformed=position; transformed.xz=mat2(cos(ga),sin(ga),-sin(ga),cos(ga))*transformed.xz; transformed.y*=gh; transformed.xz*=.7+.5*on;
        float gb=position.y*position.y; float gu=vn(gp*.075-vec2(uTime*.35+uSopla*1.6,uTime*.3+uSopla*1.3)); vec2 wd=normalize(vec2(.75,.66)); transformed.xz+=wd*gb*gh*(gu*uWind*1.9+.10*sin(uTime*1.9+gp.x*.8+gp.y*.6)*(.3+uWind)); transformed.y-=gb*gh*gu*uWind*.55;
        vec2 pv=gp-uPlayer.xz; float pd=length(pv); transformed.xz+=pv/max(pd,.05)*gb*smoothstep(.85,.15,pd)*.32; transformed.y*=mix(1.,.45,smoothstep(.8,.2,pd)); transformed.y*=mix(1.,.30,smoothstep(uZorro.z,uZorro.z*.45,distance(gp,uZorro.xy)));
        transformed*=step(.002,on); transformed+=vec3(gp.x,hh.x-.02,gp.y); vec4 tt=texture2D(uTM,(gq+.5)/uBox.zw); tt.rgb=pow(tt.rgb,vec3(2.2)); vTin=vec4(tt.rgb*mix(.62,1.42,position.y)*(.9+.25*aR.w),tt.a);` });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
  }
  bind(T: TerrainView) { this.u.uHM.value = T.hmap; this.u.uTM.value = T.tmap; this.u.uBox.value.copy(T.box); }
}
