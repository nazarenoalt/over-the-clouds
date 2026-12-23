import * as THREE from 'three';
import { clamp, ease, lerp, noise, rng, smooth } from '../core/math';
import type { Game } from '../sim/game';
import { smoke } from './fx';
import { ADULTO, cup, fox, kiteRig, NIÑO, person, poseFox, posePerson, type Rig, type Sample } from './rigs';
import { U } from './materials';
import { GRANDE } from '../sim/scenes';

export const PUNTOS = 12000;
/** el cuerpo que las luces envuelven: casi negro, con el borde y las hojas de papel encendidas */
const cuerpoLuz = () => new THREE.ShaderMaterial({ transparent: true, vertexColors: true, uniforms: { uCam: U.uCam, uTime: U.uTime, uA: { value: 0 }, uFondo: { value: new THREE.Color(0x05060f) }, uHojas: { value: 9 }, uTodo: { value: 1 }, uCalor: { value: 0 }, uGente: { value: 0 }, uCara: { value: 0 }, uCab: { value: new THREE.Vector2(1, 0.1) } },
  vertexShader: `#include <common>
#include <skinning_pars_vertex>
varying vec3 vN,vW,vL,vC; void main(){
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
vC=color; vL=position; transformed-=normal*.009;
#include <skinning_vertex>
vec4 w=modelMatrix*vec4(transformed,1.); vW=w.xyz; vN=mat3(modelMatrix)*objectNormal; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform vec3 uCam,uFondo; uniform float uA,uHojas,uTime,uTodo,uCalor,uGente,uCara; uniform vec2 uCab; varying vec3 vN,vW,vL,vC; void main(){ vec3 N=normalize(vN),V=normalize(uCam-vW); float f=1.-abs(dot(N,V)),h=clamp(.5+(vC.r-vC.b)*.9,0.,1.); h=mix(h,1.,uCalor*smoothstep(.55,.95,vL.y)); vec3 c=mix(vec3(.16,.36,1.),vec3(1.,.46,.10),smoothstep(.25,.75,h));
float y=vL.y*uHojas+.25*sin(vL.x*9.+uTime*.5)+.2*sin(vL.z*11.-uTime*.4)-uTime*.12, aw=fwidth(y), q=fract(y), l=smoothstep(max(.10,aw*1.5),0.,q)*(1.-smoothstep(.3,.8,aw));
vec3 o=uFondo+c*uTodo*(pow(f,3.)*1.15+l*(.16+.5*f)+.035);
if(uGente>.5){ // la cara que se enciende, y el hilo rojo de la muñeca
float rj=vC.r/max(vC.g,.0001), piel=step(1.95,rj)*step(rj,2.8)*step(.3,vC.r); vec2 F=vec2(abs(vL.x),vL.y-uCab.x)/uCab.y; float frente=step(vL.z,-.3*uCab.y)*step(F.x,.72)*step(.2,F.y)*step(F.y,1.42);
o=mix(o,vec3(1.,.36,.09)*(.10+.40*max(dot(N,V),0.))*uTodo,max(piel,frente*step(F.y,1.2))*uCara*.8);
float eo=length((F-vec2(.295,1.))/vec2(.14,.20)), rm=step(3.2,rj)*step(rj,9.); if(frente*step(F.y,1.25)>.5&&(rm>.5||(eo<1.&&(vC.g<.1||vC.b>.8)))) discard; // los ojos y la boca de papel no: acá son de luz
float pest=step(.035,fract(uTime*.19))*.86+.14, ojo=1.-smoothstep(.80,1.12,length((F-vec2(.295,1.))/vec2(.074,.118*pest))), boca=(1.-smoothstep(.014,.034,abs(F.y-(.415+1.75*F.x*F.x))+.05*F.x*F.x))*(1.-smoothstep(.17,.215,F.x));
o=mix(o,vec3(1.5,1.2,.72),max(ojo,boca)*frente*uCara); o=mix(o,vec3(1.5,.12,.05)*(.75+.25*sin(uTime*1.3)),step(10.,rj)); }
gl_FragColor=vec4(o,uA); }` });
type Fn = (i: number, out: Float32Array, o: number) => void;

/** 12.000 rombos de luz que arman un cuerpo, se mueven con él, se deshacen y arman otro. */
export class Figuras {
  n = PUNTOS; pos = new Float32Array(PUNTOS * 3); vel = new Float32Array(PUNTOS * 3); tgt = new Float32Array(PUNTOS * 3); hue = new Float32Array(PUNTOS); hueT = new Float32Array(PUNTOS); rnd = new Float32Array(PUNTOS);
  mesh: THREE.Points; mirror: THREE.Points; mPos = new Float32Array(5000 * 3); mHue = new Float32Array(5000); mBri = new Float32Array(5000);
  shape = ''; alpha = 0; private gz = 0; private gy = 0; private gph = 0; private want = ''; private t = 0; private kid: Rig; private adult: Rig; private fx: Rig; private kt: Rig; private taza = new THREE.Mesh(cup(), cuerpoLuz()); private vaho = smoke(2.5, 6.2, 1, 1); private S: Record<string, Sample>; private hold = 0; u = { uA: { value: 0 }, uTam: { value: 1 }, uPR: { value: 1 } }; uM = { uA: { value: 0 }, uTam: { value: 1 }, uPR: { value: 1 } };
  center = new THREE.Vector3(); drawn = PUNTOS; cuerpos = new THREE.Group(); private bri = new Float32Array(PUNTOS); private briT = new Float32Array(PUNTOS);
  constructor() {
    const r = rng(99); this.kid = person(NIÑO, cuerpoLuz()); this.adult = person(ADULTO, cuerpoLuz()); this.fx = fox(cuerpoLuz()); this.kt = kiteRig(cuerpoLuz());
    for (const R of [this.kid, this.adult, this.fx, this.kt]) { R.root.visible = false; for (const m of R.meshes) { m.castShadow = m.receiveShadow = false; m.renderOrder = 6; } this.cuerpos.add(R.root); } (this.kt.mat as THREE.ShaderMaterial).side = THREE.DoubleSide; for (const R of [this.kid, this.adult]) { this.u2(R).uGente.value = 1; this.u2(R).uCara.value = 1; this.u2(R).uCab.value.fromArray(R.root.userData.cara); }
    this.taza.frustumCulled = false; this.taza.renderOrder = 6; (this.taza.material as THREE.ShaderMaterial).uniforms.uHojas.value = 60; this.vaho.u.uClaro.value = 1; for (const m of [this.taza, this.vaho.mesh]) { m.layers.set(1); m.visible = false; this.cuerpos.add(m); }
    this.S = { kid: this.kid.sample(PUNTOS, 3), adult: this.adult.sample(PUNTOS, 4), fox: this.fx.sample(PUNTOS, 5), kite: this.kt.sample(PUNTOS, 6) };
    for (let i = 0; i < PUNTOS; i++) { this.rnd[i] = r(); for (let k = 0; k < 3; k++) this.pos[i * 3 + k] = (r() - 0.5) * 60; }
    const mk = (p: Float32Array, h: Float32Array, b: Float32Array, u: any, layer: number) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aH', new THREE.BufferAttribute(h, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aS', new THREE.BufferAttribute(this.rnd.slice(0, h.length), 1)); g.setAttribute('aB', new THREE.BufferAttribute(b, 1).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, ...u } as any,
        vertexShader: `attribute float aH,aS,aB; uniform float uTam,uPR,uTime; uniform vec2 uRes; varying float vH,vB; void main(){ vH=aH; vec4 p=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; float d=max(-p.z,.1); vB=(.62+.38*sin(uTime*(.7+aS*1.6)+aS*60.))*aB; float s=uTam*(.55+aS*.9)*uRes.y*.022/d,mn=max(1.7,uRes.y*.0036); gl_PointSize=clamp(s,mn,uRes.y*.02); vB*=min(1.,s/mn+.25); }`,
        fragmentShader: `uniform float uA; varying float vH,vB; void main(){ vec2 q=abs(gl_PointCoord-.5)*2.; float r=q.x*1.25+q.y; float a=smoothstep(1.,.0,r); vec3 c=mix(vec3(.16,.38,1.),vec3(1.,.40,.08),smoothstep(.2,.7,vH)); c=mix(c,vec3(1.,.66,.16),smoothstep(.8,1.,vH)); gl_FragColor=vec4(c*(a*a*1.1+smoothstep(.45,.0,r)*.7)*vB*uA,1.); }` }));
      m.frustumCulled = false; m.renderOrder = 7; if (layer) m.layers.set(layer); return m;
    };
    this.mesh = mk(this.pos, this.hue, this.bri, this.u, 0); this.mirror = mk(this.mPos, this.mHue, this.mBri, this.uM, 2); this.mesh.visible = this.mirror.visible = false;
  }
  set(name: string) { if (name === this.want) return; this.want = name; this.hold = 0; if (name) this.t = 0; }
  private body(R: Rig, S: Sample, frm: number, to: number, out: Float32Array, hue: Float32Array, bri: Float32Array, layer = 0) {
    R.root.updateMatrixWorld(true); const M = S.joints.map(j => j.matrixWorld.elements), k = 1 / (R.root.scale.x || 1), C = layer === 2 ? this.ojo2 : U.uCam.value;
    for (let i = frm; i < to; i++) {
      const o = i * 3, e = M[S.jt[i]], x = S.pos[o], y = S.pos[o + 1], z = S.pos[o + 2], a = S.nor[o], b = S.nor[o + 1], c = S.nor[o + 2], X = out[o] = e[0] * x + e[4] * y + e[8] * z + e[12], Y = out[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13], Z = out[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; hue[i] = S.hue[i];
      // más luz en el contorno que de frente: así se lee el volumen
      const nx = (e[0] * a + e[4] * b + e[8] * c) * k, ny = (e[1] * a + e[5] * b + e[9] * c) * k, nz = (e[2] * a + e[6] * b + e[10] * c) * k, dx = C.x - X, dy = C.y - Y, dz = C.z - Z, f = 1 - Math.abs((nx * dx + ny * dy + nz * dz) / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1)); bri[i] = 0.3 + 1.05 * f * f + 0.3 * Math.max(0, ny);
    }
    R.root.visible = true; for (const m of R.meshes) m.layers.set(layer);
  }
  /** la taza que quedó en el claro, entre las manos de quien está sentado */
  private conTaza(R: Rig, a: number) {
    const k = R.root.userData.k as number, s = R.root.scale.x, A = new THREE.Vector3(0, -0.175 * k, 0).applyMatrix4(R.j.foreL.matrixWorld), B = new THREE.Vector3(0, -0.175 * k, 0).applyMatrix4(R.j.foreR.matrixWorld), m = this.taza, c = m.position.copy(A).add(B).multiplyScalar(0.5); m.visible = a > 0.01; m.scale.setScalar(s * 1.22); m.rotation.y = R.root.rotation.y + 1.2; c.y -= 0.05 * s; (m.material as THREE.ShaderMaterial).uniforms.uA.value = a;
    this.vaho.mesh.visible = a > 0.01; this.vaho.mesh.position.set(c.x, c.y + 0.14 * s, c.z); this.vaho.mesh.scale.setScalar(s / 5.4); this.vaho.u.uA.value = a * 0.9;
  }
  ojo2 = new THREE.Vector3(); private v1 = new THREE.Vector3(); private u2(R: Rig) { return (R.mat as THREE.ShaderMaterial).uniforms; }
  update(dt: number, g: Game, amount: number, px: number) {
    const f = g.flags, p = g.p; this.t += dt; const t = this.t;
    let want = ''; const id = g.scene.id;
    if (id === 'adentro') want = ['', 'cometa', 'niño', 'zorro', 'grande'][f.figura | 0] ?? ''; else if (id === 'corazon') { want = f.gigante && !f.otro ? 'gigante' : ''; if (f.otro) this.alpha = 0; if (g.t < 0.2) this.gz = 0; } else if (id === 'nubes') want = f.figura === 5 ? (g.p.z > -118 ? 'arriba' : g.eyes > 0.5 ? 'hilo' : 'bandada') : ''; else if (id === 'vuelta' && f.figura === 6) want = 'dos';
    if (!want && g.eyes > 0.55 && id !== 'adentro') want = 'hilo';
    this.set(want);
    if (want) this.shape = want;
    const tA = want ? 1 : 0; this.alpha = ease(this.alpha, tA, want ? 0.9 : 0.7, dt); this.hold += dt;
    for (const R of [this.kid, this.adult, this.fx, this.kt]) R.root.visible = false; this.taza.visible = this.vaho.mesh.visible = false; const T = this.tgt, N = this.n, H = this.hueT, Q = this.briT, r = this.rnd; Q.fill(1); let cu2 = 1, k = 3.2, damp = 2.6, tam = 1.6, curl = 0.25, a = this.alpha;
    if (this.alpha < 0.01) { this.mesh.visible = this.mirror.visible = false; return; }
    const s = this.shape;
    if (s === 'cometa') { const R = this.kt.root, z = Math.min(-26, p.z - 21) - Math.min(t, 12) * 0.4; R.scale.setScalar(5.6); R.position.set(Math.sin(t * 0.4) * 5, 9 + Math.sin(t * 0.7) * 1.4, z); R.rotation.set(0.25, Math.sin(t * 0.4 + 1) * 0.4, Math.cos(t * 0.4) * 0.35); this.body(this.kt, this.S.kite, 0, 9500, T, H, Q); tam = 2.2;
      for (let i = 9500; i < N; i++) { const u = (i - 9500) / 2500, w = u * 14; T[i * 3] = R.position.x + Math.sin(u * 9 - t * 2.2) * (0.4 + u * 2.4) - R.rotation.z * 3 * (1 - u); T[i * 3 + 1] = R.position.y - 4.2 - w * 0.42 + (r[i] - 0.5) * 0.35; T[i * 3 + 2] = z + u * 5 + (r[i] - 0.5) * 0.35; H[i] = 0.95; } this.center.copy(R.position); }
    else if (s === 'niño') { // corre de costado, con la cometa remontada atrás: se lee de lejos
      const R = this.kid.root, K = this.kt.root, j = this.kid.j, x = lerp(-9, 4.5, smooth(0, 11, t)) + Math.sin(t * 0.3) * 1.4, z = p.z - 16; R.scale.setScalar(4.4); R.position.set(x, 0.1, z); R.rotation.y = lerp(-1.42, -1.05, smooth(5, 12, t)) + Math.sin(t * 0.35) * 0.12; posePerson(this.kid, 'corre', t * 0.8); j.armR.rotation.set(-2.5 + Math.sin(t * 1.3) * 0.12, 0, 0.2); j.foreR.rotation.set(0.15, 0, 0); this.body(this.kid, this.S.kid, 0, 8000, T, H, Q);
      const h = this.v1.set(0, -0.16 * (R.userData.k as number), 0).applyMatrix4(j.foreR.matrixWorld), kx = h.x - 6.2 + Math.sin(t * 0.7) * 0.7, ky = h.y + 3.1 + Math.sin(t * 0.9 + 1) * 0.6, kz = h.z + 0.6; K.scale.setScalar(2.5); K.position.set(kx, ky, kz); K.rotation.set(0.15, 0.35, 0.62 + Math.sin(t * 0.8) * 0.12); this.body(this.kt, this.S.kite, 8000, 10300, T, H, Q);
      for (let i = 10300; i < N; i++) { const u = (i - 10300) / (N - 10300); if (u < 0.45) { const v = u / 0.45, q = Math.sin(v * Math.PI) * 0.7; T[i * 3] = lerp(h.x, kx, v); T[i * 3 + 1] = lerp(h.y, ky, v) - q; T[i * 3 + 2] = lerp(h.z, kz, v); H[i] = 0.8; } else { const v = (u - 0.45) / 0.55; T[i * 3] = kx - 1.1 - v * 4.6; T[i * 3 + 1] = ky - 1.6 - v * 0.7 + Math.sin(v * 9 - t * 4) * (0.2 + v * 0.55); T[i * 3 + 2] = kz + (r[i] - 0.5) * 0.2; H[i] = 0.95; } Q[i] = 1.1; }
      tam = 1.9; k = 9; damp = 5; this.center.copy(R.position).setY(3); }
    else if (s === 'zorro') { const R = this.fx.root; R.scale.setScalar(5.2); const x = lerp(-9, 3.5, smooth(0, 9, t)) + Math.sin(t * 0.3) * 1.5, z = Math.min(-58, p.z - 20); R.position.set(x, 0.05, z); R.rotation.y = lerp(-1.35, -0.35, smooth(3, 10, t)); poseFox(this.fx, 'camina', t, 2.6); this.body(this.fx, this.S.fox, 0, N, T, H, Q); tam = 2; k = 9; damp = 5; this.center.copy(R.position).setY(3); }
    else if (s === 'gigante') { // camina por el aire al costado de la cresta, a mi paso; en la cumbre se sienta a esperar
      const R = this.fx.root, sube = f.gigante === 2, d = this.gz ? p.z - this.gz : 0; if (!this.gz || Math.abs(d) > 40) { this.gz = p.z; this.gy = p.y; } const z0 = this.gz; this.gz = ease(this.gz, p.z, 1.1, dt); this.gy = ease(this.gy, p.y, 0.9, dt); this.gph += Math.min(Math.abs(this.gz - z0), 6 * dt) * 0.62;
      if (sube) { R.scale.setScalar(35); R.position.set(33, 45, -264); R.rotation.y = 1.3; poseFox(this.fx, 'sentado', t * 0.6, 1, 0.5); } else { const x = 37; R.scale.setScalar(29); R.position.set(x, this.gy + 3.5, this.gz - 58); R.rotation.y = 1.12; poseFox(this.fx, 'camina', this.gph, 2.6); this.fx.j.neck.rotation.set(-0.5, 0.2, 0); this.fx.j.head.rotation.set(0.42, 0.35, 0); }
      this.body(this.fx, this.S.fox, 0, N, T, H, Q); tam = 10.5; cu2 = 0.7; k = 9; damp = 5; curl = 0.9; a *= 0.95 * (1 - p.shelter); this.center.set(R.position.x, R.position.y + 14, R.position.z); }
    else if (s === 'grande') {
      const R = this.adult.root, up = f.levanta ?? 0, nb = f.nube ?? 0; R.scale.setScalar(5.4); R.position.set(GRANDE.x, 0, GRANDE.z); R.rotation.y = Math.PI - 0.66; posePerson(this.adult, 'sentado', t, { bow: 1 - up, baja: smooth(0.1, 0.8, up) }); this.adult.j.chest.rotation.y = 0.16 * up; this.adult.j.neck.rotation.y = 0.46 * up; this.adult.j.neck.rotation.x -= 0.62 * smooth(0.62, 1, up); /* primero mira arriba; después, a quien lo tocó */ const A = 8600; this.body(this.adult, this.S.adult, 0, A, T, H, Q, 1); for (let i = 0; i < A; i++) { const d = Math.hypot(T[i * 3] - GRANDE.x, T[i * 3 + 1] - 3.6, T[i * 3 + 2] - GRANDE.z); H[i] = lerp(H[i] * 0.55, Math.max(H[i], 1 - 0.75 * smooth(1.6, 4.4, d)), up); } this.u2(this.adult).uCalor.value = up; this.u2(this.adult).uCara.value = smooth(0.25, 0.9, up); this.conTaza(this.adult, smooth(0.35, 0.95, this.alpha) * smooth(0.6, 2.6, this.hold));
      const cy = lerp(9.6, 21, nb), W = lerp(4.6, 62, nb), C = 10700; for (let i = A; i < C; i++) { const u = r[i] * 6.283 * 7, q = Math.sqrt(((i * 0.618) % 1)), lob = 1 + 0.22 * Math.sin(u * 5 / 7 + 1); const x = Math.cos(u) * q * W * lob, z = Math.sin(u) * q * W * 0.75, top = Math.sqrt(Math.max(0, 1 - q * q)) * lerp(1.7, 5, nb) * (1 + 0.4 * noise(x * 0.5, z * 0.5 + t * 0.2)); T[i * 3] = GRANDE.x + x; T[i * 3 + 1] = cy + ((i & 3) ? top : -0.25 * top); T[i * 3 + 2] = GRANDE.z + 0.6 + z; H[i] = 0.12; }
      for (let i = C; i < N; i++) { const q = Math.sqrt((i * 0.618) % 1), an = r[i] * 6.283 * 5, y = cy - ((t * 5.5 + r[i] * 97) % cy); T[i * 3] = GRANDE.x + Math.cos(an) * q * W * 0.86; T[i * 3 + 1] = y; T[i * 3 + 2] = GRANDE.z + 0.6 + Math.sin(an) * q * W * 0.62; H[i] = 0.05; if (this.pos[i * 3 + 1] < 0.3 && y > cy - 1.5) { this.pos[i * 3] = T[i * 3]; this.pos[i * 3 + 1] = cy; this.pos[i * 3 + 2] = T[i * 3 + 2]; this.vel[i * 3 + 1] = 0; } }
      tam = 2.1; k = 10; damp = 5.5; curl = 0.12; this.center.set(GRANDE.x, 4, GRANDE.z);
      // en el agua no está esa figura: hay un niño de pie que saluda
      const K = this.kid.root; K.scale.setScalar(5.2); K.position.set(GRANDE.x, 0, GRANDE.z + 0.8); K.rotation.y = Math.PI - 0.12; posePerson(this.kid, up > 0.5 ? 'salta' : 'quieto', t); if (up <= 0.5) { this.kid.j.armR.rotation.set(0.15, 0, 2.5 + Math.sin(t * 2.6) * 0.28); this.kid.j.armL.rotation.set(0, 0, -0.35); this.kid.j.neck.rotation.set(0, 0, Math.sin(t * 1.3) * 0.08); } this.body(this.kid, this.S.kid, 0, 5000, this.mPos, this.mHue, this.mBri, 2); this.uM.uA.value = this.alpha * amount * 1.35; this.uM.uTam.value = 2.1;
    }
    else if (s === 'arriba') { for (let i = 0; i < N; i++) { const h = (r[i] * 31 + i * 0.0137) % 1, an = r[i] * 6.283 * 9, q = 3 + 24 * Math.sqrt((i * 0.618) % 1), c = Math.floor(an * 2) / 2 + 0.25, y = ((h * 40 + t * 1.5) % 40); T[i * 3] = p.x + Math.cos(c + t * 0.02) * q; T[i * 3 + 1] = p.y - 4 + y; T[i * 3 + 2] = p.z - 8 + Math.sin(c + t * 0.02) * q; H[i] = 0.35 + 0.6 * h; } tam = 1.7; k = 1.6; a *= 0.85; this.center.set(p.x, p.y + 6, p.z - 12); }
    else if (s === 'bandada') { const L = 46; for (let i = 0; i < N; i++) { const b = i % L, w = (i * 0.618) % 1 * 2 - 1, v = r[i], side = b % 2 ? 1 : -1, rank = Math.ceil(b / 2), fl = Math.sin(t * 4.2 - rank * 0.35) * 0.55; const cx = p.x + side * rank * 1.35 + Math.sin(t * 0.2) * 9, cy = p.y + 9 + Math.sin(t * 0.33 + rank * 0.1) * 1.6, cz = p.z - 26 + rank * 1.1 - Math.cos(t * 0.13) * 10; T[i * 3] = cx + w * 1.25 * (1 - Math.abs(fl) * 0.2); T[i * 3 + 1] = cy + Math.abs(w) * fl * 1.1; T[i * 3 + 2] = cz + (v - 0.5) * 0.75 * (1 - Math.abs(w)); H[i] = 0.62 + 0.38 * v; } tam = 1.25; k = 5; damp = 4; a *= smooth(0, 3, this.hold) * (g.eyes > 0.1 ? 1 : 0.75); this.center.set(p.x, p.y + 9, p.z - 24); }
    else if (s === 'hilo') { // con los ojos cerrados se ve por dónde sigue el hilo, y quién lo lleva
      const goal = g.beat.goal, L = g.level, rt = L.def.routes[L.near(p.x, p.z).route], s0 = L.near(p.x, p.z).s, dir = goal && L.def.routes[0].near(goal[0], goal[1]).s < s0 - 1 ? -1 : 1, seg = 40, X: number[] = []; for (let q = 0; q <= seg; q++) { const e = rt.at(s0 + dir * (1.5 + q)); X.push(e.x, L.floor(e.x, e.z), e.z, e.yaw); }
      const at = 14, K = this.kid.root; K.scale.setScalar(1.7); K.position.set(X[at * 4], X[at * 4 + 1], X[at * 4 + 2]); K.rotation.y = X[at * 4 + 3] + (dir < 0 ? Math.PI : 0); posePerson(this.kid, 'corre', t); this.body(this.kid, this.S.kid, 0, 4200, T, H, Q);
      for (let i = 4200; i < N; i++) { const u = ((i * 0.618034) % 1 * seg + t * 2.4) % seg, q = Math.floor(u), v = u - q, o = q * 4, y = lerp(X[o + 1], X[o + 5] ?? X[o + 1], v), w = u * 0.8 - t * 1.1, rr = 0.1 + 0.42 * (r[i] ** 3) + 0.05 * u * 0.4; T[i * 3] = lerp(X[o], X[o + 4] ?? X[o], v) + Math.cos(w + r[i] * 6.28) * rr; T[i * 3 + 1] = y + 1.1 + Math.sin(w) * 0.22 + Math.sin(w + r[i] * 6.28) * rr; T[i * 3 + 2] = lerp(X[o + 2], X[o + 6] ?? X[o + 2], v) + Math.sin(w * 0.7 + r[i] * 9) * rr; H[i] = 0.55 + 0.45 * r[i]; }
      tam = 0.7; k = 6; damp = 4.5; a *= smooth(0.5, 0.9, g.eyes); this.center.set(X[at * 4], X[at * 4 + 1] + 1, X[at * 4 + 2]); }
    else if (s === 'dos') { const up = smooth(15, 34, t), y = g.level.ground(0, -2.4); const A = this.adult.root, K = this.kid.root; A.scale.setScalar(1.3); A.position.set(1.5, y + 0.12, -1.75); A.rotation.y = Math.PI - 0.35; posePerson(this.adult, 'sentado', t, { bow: 0.12 }); this.u2(this.adult).uCara.value = 1; K.scale.setScalar(1.3); K.position.set(0.55, y + 0.12, -1.6); K.rotation.y = Math.PI + 0.12; posePerson(this.kid, 'sentado', t + 1, { bow: 0 }); this.body(this.adult, this.S.adult, 0, 7000, T, H, Q); this.body(this.kid, this.S.kid, 7000, N, T, H, Q); cu2 = 1 - smooth(0, 0.5, up);
      if (up > 0) for (let i = 0; i < N; i++) { const v = smooth(r[i] * 0.7, r[i] * 0.7 + 0.3, up); T[i * 3 + 1] += v * (4 + r[i] * 26); T[i * 3] += v * Math.sin(r[i] * 40 + t * 0.6) * 3 * v; T[i * 3 + 2] += v * Math.cos(r[i] * 50 + t * 0.5) * 3 * v; H[i] = lerp(H[i], 0.9, v); } tam = 0.5; k = 5; damp = 4; curl = 0.05; a *= 0.95; this.center.set(1, y + 0.9, -1.7); }
    // resorte + corriente: por eso parece un solo cuerpo
    const P = this.pos, Ve = this.vel, D = Math.exp(-damp * dt), jump = this.hold < 0.1 && this.alpha < 0.15; const loose = want ? 1 : 0.12, kk = k * loose, cu = curl + (want ? 0 : 1.4), tt = this.t;
    for (let i = 0; i < N; i++) { const o = i * 3; if (jump) { for (let q = 0; q < 3; q++) { P[o + q] = T[o + q] + (((r[i] * (37 + q * 11)) % 1) - 0.5) * 8 * tam; Ve[o + q] = 0; } } const lag = 0.6 + r[i] * 0.8;
      const nx = Math.sin(P[o + 1] * 0.7 / tam + tt * 0.9 + r[i] * 6), ny = Math.sin(P[o + 2] * 0.7 / tam + tt * 0.7 + r[i] * 6), nz = Math.sin(P[o] * 0.7 / tam + tt * 0.8 + r[i] * 6);
      Ve[o] = (Ve[o] + ((T[o] - P[o]) * kk * lag + nx * cu) * dt) * D; Ve[o + 1] = (Ve[o + 1] + ((T[o + 1] - P[o + 1]) * kk * lag + (ny + (want ? 0 : 0.8)) * cu) * dt) * D; Ve[o + 2] = (Ve[o + 2] + ((T[o + 2] - P[o + 2]) * kk * lag + nz * cu) * dt) * D;
      const st = want ? 1 - Math.exp(-k * 0.42 * lag * dt) : 0; P[o] += Ve[o] * dt + (T[o] - P[o]) * st; P[o + 1] += Ve[o + 1] * dt + (T[o + 1] - P[o + 1]) * st; P[o + 2] += Ve[o + 2] * dt + (T[o + 2] - P[o + 2]) * st; this.hue[i] += (H[i] - this.hue[i]) * Math.min(1, dt * 2); this.bri[i] += (Q[i] - this.bri[i]) * Math.min(1, dt * 6); }
    this.u.uA.value = a * amount; this.u.uTam.value = tam; this.mesh.visible = true; this.mirror.visible = s === 'grande';
    for (const m of [this.mesh, this.mirror]) { m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.aH.needsUpdate = m.geometry.attributes.aB.needsUpdate = true; }
    // primero se juntan las luces; después se nota el cuerpo
    const ca = smooth(0.35, 0.95, this.alpha) * (want ? smooth(0.6, 2.6, this.hold) : 0) * cu2 * Math.min(1, a / Math.max(0.01, this.alpha)); for (const R of [this.kid, this.adult, this.fx, this.kt]) if (R.root.visible) { const q = this.u2(R); q.uA.value = ca; q.uTodo.value = amount; q.uHojas.value = R === this.fx ? 11 : R === this.kt ? 7 : 9; (q.uFondo.value as THREE.Color).setHex(0x05060f); if (s === 'dos') { (q.uFondo.value as THREE.Color).setHex(0xa8641c); q.uA.value *= 0.62; } if (s === 'gigante') (q.uFondo.value as THREE.Color).copy(U.uFogC.value).multiplyScalar(0.55); if (ca < 0.01) R.root.visible = false; } this.mesh.geometry.setDrawRange(0, this.drawn);
    this.mesh.layers.set(s === 'grande' ? 1 : 0);
  }
}
