import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math';
import type { Env } from '../sim/game';
import { NOISE, SKY, U } from './materials';

type Key = { h: number; zen: THREE.Color; hor: THREE.Color; sun: THREE.Color; i: number; amb: number; dir: THREE.Vector3; st: number };
const K = (h: number, zen: number, hor: number, sun: number, i: number, amb: number, dir: [number, number, number], st: number): Key => ({ h, zen: new THREE.Color(zen), hor: new THREE.Color(hor), sun: new THREE.Color(sun), i, amb, dir: new THREE.Vector3(...dir).normalize(), st });
const KEYS: Key[] = [
  K(0, 0x0b1233, 0x20285c, 0x93a6ff, 0.42, 0.42, [0.35, 0.8, -0.5], 1),
  K(4.6, 0x151d50, 0x564a86, 0xb7a0dc, 0.42, 0.5, [0.35, 0.7, -0.5], 1),
  K(5, 0x232f70, 0xb07c98, 0xe8a09a, 0.4, 0.62, [-0.3, 0.03, -0.95], 0.6),
  K(5.5, 0x40589c, 0xf3b08e, 0xffb389, 1.3, 0.85, [-0.3, 0.09, -0.95], 0.1),
  K(6.2, 0x5b8cc0, 0xffdcaa, 0xffc887, 2.1, 1.0, [-0.32, 0.2, -0.93], 0),
  K(7.2, 0x5c9fce, 0xfff0cb, 0xffe0a8, 2.7, 1.1, [-0.34, 0.36, -0.88], 0),
  K(12, 0x4a9bcd, 0xe8f0da, 0xfff4da, 3, 1.1, [0.3, 1, 0.3], 0),
  K(15, 0x4a9ac6, 0xf1edcd, 0xffecc2, 2.9, 1.1, [0.6, 0.8, 0.6], 0),
  K(16.6, 0x549fc4, 0xf8e8b9, 0xffdc9c, 2.8, 1.05, [0.62, 0.52, 0.6], 0),
  K(18, 0x5f86b4, 0xf9ca90, 0xffbb74, 2.2, 0.95, [0.62, 0.3, 0.65], 0),
  K(19.2, 0x3d4c86, 0xcf9088, 0xff9d74, 1.1, 0.75, [0.6, 0.22, 0.7], 0.1),
  K(20.4, 0x1d2658, 0x565687, 0x9aaaf0, 0.55, 0.58, [0.45, 0.6, 0.5], 0.5),
  K(22, 0x10163c, 0x2c3466, 0x93a6ff, 0.42, 0.46, [0.3, 0.7, 0.3], 0.9),
  K(24, 0x0b1233, 0x20285c, 0x93a6ff, 0.42, 0.42, [0.35, 0.8, -0.5], 1),
];
const c = (h: number) => new THREE.Color(h);
const S_ZEN = c(0x2a3155), S_HOR = c(0x8c93a8), S_ZEN_N = c(0x0d1130), S_HOR_N = c(0x2b335e), NUBE = c(0xfbf3e6), NUBE_S = c(0x9aa3b8), TOR = c(0x4b5377), TOR_N = c(0x151a3a);
const T = new THREE.Color(), V = new THREE.Vector3();

export interface Light { amb: number; top: THREE.Color; bot: THREE.Color; day: number }
/** Todo el cielo sale de la hora y la tormenta: mueve luz, niebla y nubes a la vez. */
export function applySky(e: Env, kind: string | undefined, out: Light, alba?: number) {
  let a = KEYS[0], b = KEYS[1]; const h = clamp(e.hora, 0, 23.99);
  for (let i = 0; i < KEYS.length - 1; i++) if (h >= KEYS[i].h && h <= KEYS[i + 1].h) { a = KEYS[i]; b = KEYS[i + 1]; }
  const t = clamp((h - a.h) / (b.h - a.h || 1)), st = clamp(e.tormenta), night = lerp(a.st, b.st, t), day = 1 - night;
  U.uZen.value.lerpColors(a.zen, b.zen, t); U.uHor.value.lerpColors(a.hor, b.hor, t); U.uSunC.value.lerpColors(a.sun, b.sun, t);
  const dk = smooth(19, 21, h) * smooth(24, 22, h) + smooth(5, 4, h) + (h > 21 ? smooth(21, 22, h) * 0 : 0), dark = clamp(Math.max(dk, night > 0.85 ? 1 : 0) * 1);
  const nite = clamp(smooth(18.6, 20.8, h) + smooth(5.6, 4.6, h));
  U.uZen.value.lerp(T.lerpColors(S_ZEN, S_ZEN_N, nite), smooth(0.1, 0.85, st)); U.uHor.value.lerp(T.lerpColors(S_HOR, S_HOR_N, nite), smooth(0.15, 0.95, st) * 0.92);
  const sunI = lerp(a.i, b.i, t) * lerp(1, 0.1, smooth(0.15, 0.85, st));
  U.uSunI.value = sunI; U.uSunD.value.copy(V.lerpVectors(a.dir, b.dir, t).normalize());
  if (alba !== undefined && h < 9) { const az = alba * Math.PI / 180, al = lerp(0.12, 0.56, clamp((h - 5.6) / 1.1)); U.uSunD.value.set(Math.sin(az) * Math.cos(al), Math.sin(al), -Math.cos(az) * Math.cos(al)); }
  U.uStars.value = night * (1 - smooth(0.1, 0.5, st));
  U.uCubre.value = clamp(0.30 + st * 0.72); U.uFrente.value = e.frente * lerp(1, 0.35, smooth(0.5, 1, st)); U.uStorm.value = st;
  const alb = smooth(4.7, 5.2, h) * smooth(6.7, 5.9, h); U.uNubeC.value.copy(NUBE).lerp(U.uHor.value, lerp(0.35, 0.62, alb)).multiplyScalar(lerp(1, 0.16, nite)).lerp(T.lerpColors(NUBE_S, c(0x2a3260), nite), smooth(0.05, 0.7, st));
  U.uNubeS.value.copy(T.lerpColors(TOR, TOR_N, nite));
  if (st < 0.3 && e.frente < 0.2) U.uNubeS.value.lerp(T.copy(U.uHor.value).multiplyScalar(0.8), 0.7);
  U.uFogC.value.copy(U.uHor.value).lerp(U.uZen.value, 0.18);
  U.uFogD.value = 0.00095 * Math.exp(e.niebla * 4.55) * lerp(1, 1.5, smooth(0.6, 1, st));
  out.amb = lerp(a.amb, b.amb, t) * lerp(1, 0.78, st); out.day = 1 - nite;
  out.top.copy(U.uZen.value).lerp(U.uHor.value, 0.45); out.bot.copy(U.uHor.value).multiplyScalar(0.55).lerp(T.setHex(0x9a8260), 0.25 * day);
  if (kind === 'nube') { const n = smooth(0.3, 0.95, e.niebla); U.uFogC.value.lerp(T.setHex(0xe9dfe6), 0.5 * n + 0.15); out.amb *= 1.12; U.uCubre.value *= lerp(0.35, 1, n); U.uFrente.value = 0; }
  if (kind === 'adentro') { U.uZen.value.setHex(0x060818); U.uHor.value.setHex(0x101a44); U.uFogC.value.setHex(0x0b1232); U.uFogD.value = 0.0062; U.uSunI.value = 0; U.uStars.value = 0.35; U.uCubre.value = 0; U.uFrente.value = 0; out.amb = 0.55; out.top.setHex(0x4a62c0); out.bot.setHex(0x16204c); }
  if (kind === 'cueva' ) { /* el cielo sólo se ve por la boca */ }
}

export function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: U as any,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*400.,1.); gl_Position=p.xyww; gl_Position.z*=.99999; }`,
    fragmentShader: `uniform float uTime,uNubes,uFluye,uSepara,uStorm,uEyes,uCueva; varying vec3 vD; ${NOISE}${SKY}
      void main(){ vec3 d=normalize(vD); vec3 col=sky(vec3(d.x,max(d.y,-.02),d.z),1.); if(d.y<0.) col=mix(col,uHor,smoothstep(0.,-.1,d.y));
      if(uEyes>.001){ float l=0.; vec2 uv=d.xz/(abs(d.y)+.25)*2.; float n=vn(uv+uTime*.05)*5.; l=smoothstep(.1,.0,abs(fract(n)-.5)); col=mix(col,vec3(.004,.005,.016)+vec3(.05,.09,.28)*l*.35,uEyes); }
      gl_FragColor=vec4(col,1.); }`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10;
  return s;
}
