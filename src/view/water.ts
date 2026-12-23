import * as THREE from 'three';
import { lerp, smooth } from '../core/math';
import type { Pool, Stream } from '../sim/level';
import { NOISE, SKY, U, VERT_HEAD } from './materials';

export const RINGS = 8;
export const uRing = { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)) };

const COMMON = /* glsl */`
uniform float uTime,uNubes,uFluye,uSepara,uStorm,uEyes,uGota,uFogD,uWet,uCueva; uniform vec3 uCam,uFogC; uniform vec4 uLuz[6]; uniform vec3 uLuzC[6]; uniform vec4 uRing[${RINGS}];
varying vec3 vP; varying vec2 vUv; varying float vPeri; varying float vR;
${NOISE}
${SKY}
// gotas: anillos que se abren y se cruzan
vec2 gotas(vec2 p,float dens){ vec2 s=vec2(0.); vec2 b=floor(p); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 q=b+vec2(i,j); vec2 h=h22(q); float per=1.1+h.x*.7; float t=uTime/per+h.y*7.; float id=floor(t); t=fract(t); if(h21(q+id*1.7)>dens) continue; vec2 c=q+h22(q+id*3.1); vec2 v=p-c; float d=length(v)+1e-4; float R=t*1.25; float w=sin((d-R)*34.)*smoothstep(.16,.0,abs(d-R))*(1.-t)*(1.-t); s+=v/d*w; } return s; }
vec2 pasos(vec2 p){ vec2 s=vec2(0.); for(int i=0;i<${RINGS};i++){ float t=uTime-uRing[i].z; if(t<0.||t>5.) continue; vec2 v=p-uRing[i].xy; float d=length(v)+1e-4; float R=t*1.5; float w=sin((d-R)*9.)*exp(-pow(d-R,2.)*3.)*exp(-t*.9)*uRing[i].w; s+=v/d*w; } return s; }
vec3 luces(vec3 p,vec3 N,vec3 V){ vec3 c=vec3(0.); for(int i=0;i<6;i++){ vec3 L=uLuz[i].xyz-p; float d2=dot(L,L); float at=pow(clamp(1.-d2/(uLuz[i].w*uLuz[i].w),0.,1.),2.)/(1.+d2*.12); vec3 H=normalize(normalize(L)+V); c+=uLuzC[i]*at*(.10+1.8*pow(max(dot(N,H),0.),40.)); } return c; }
vec3 bruma(vec3 c){ float f=1.-exp(-pow(vR*uFogD,1.25)); return mix(c,uFogC,f); }
`;
const VERT = /* glsl */`varying vec2 vUv; ${VERT_HEAD} void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.); vP=wp.xyz; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; wp.xyz=deforma(wp.xyz,vec3(0.,.35,0.)); gl_Position=projectionMatrix*viewMatrix*wp; }`;

const catmull = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
/** El arroyo es una cinta que sigue el cauce; donde se empina, cae a escalones y se vuelve tiras blancas. `pies`: piedras que lo parten. */
export function streamMesh(s: Stream, pies: { x: number; z: number; r: number }[] = []) {
  const P = s.pts, pts: { x: number; z: number; y: number; w: number }[] = [], cae = (i: number) => P[i + 1] && (P[i][2] - P[i + 1][2]) / (Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) || 1) > 0.45;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], o = P[Math.max(i - 1, 0)], q = P[Math.min(i + 2, P.length - 1)], c = cae(i); let u = i, d = i + 1, h = 1; if (c) { while (u > 0 && cae(u - 1)) u--; while (cae(d)) d++; const H = P[u][2] - P[d][2]; h = H / Math.max(1, Math.round(H / 1.25)); }
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], a[2] - b[2]) / (c ? 0.2 : 0.8));
    for (let k = 0; k < n; k++) { const t = k / n; let y = lerp(a[2], b[2], t); if (c) { const f = (y - P[d][2]) / h + 1e-6, e = Math.floor(f); y = P[d][2] + (e + smooth(0, 0.42, f - e)) * h; } pts.push({ x: catmull(o[0], a[0], b[0], q[0], t), z: catmull(o[1], a[1], b[1], q[1], t), y, w: lerp(a[3], b[3], t) }); }
  }
  const z = P[P.length - 1]; pts.push({ x: z[0], z: z[1], y: z[2], w: z[3] });
  // cuánto cae en cada punto, y la espuma que queda al pie
  const ca = pts.map((p, i) => { const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)]; return smooth(0.5, 2.2, (o.y - q.y) / (Math.hypot(q.x - o.x, q.z - o.z) || 1)); }), al = [0]; for (let i = 1; i < pts.length; i++) al.push(al[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
  const pie = pts.map((_, i) => { let m = 0; for (let k = i - 1; k >= 0 && al[i] - al[k] < 1.5; k--) m = Math.max(m, ca[k] * (1 - (al[i] - al[k]) / 1.5)); return m * (1 - ca[i]); });
  const pos: number[] = [], uv: number[] = [], cc: number[] = [], idx: number[] = [], A = 10;
  pts.forEach((p, i) => { const q = pts[Math.min(i + 2, pts.length - 1)], o = pts[Math.max(i - 2, 0)], dx = q.x - o.x, dz = q.z - o.z, l = Math.hypot(dx, dz) || 1, em = Math.max(ca[i], pie[i]);
    for (let k = 0; k <= A; k++) { const u = k / A * 2 - 1, w = p.w * 1.42 * u; pos.push(p.x - dz / l * w, p.y - Math.abs(u) ** 3 * (0.03 + em * 0.5) + em * 0.07 * Math.sin(u * 9 + i * 0.7), p.z + dx / l * w); uv.push(u, al[i]); cc.push(ca[i], pie[i]); }
    if (i) for (let k = 0; k < A; k++) { const d = i * (A + 1) + k, e = d - A - 1; idx.push(e, e + 1, d, e + 1, d + 1, d); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCae', new THREE.Float32BufferAttribute(cc, 2)); g.setIndex(idx);
  const uPie = { value: Array.from({ length: 5 }, (_, i) => pies[i] ? new THREE.Vector3(pies[i].x, pies[i].z, pies[i].r) : new THREE.Vector3(0, 0, -99)) };
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, uniforms: { ...U, uRing, uVel: { value: s.speed }, uPie } as any, vertexShader: 'attribute vec2 aCae; varying vec2 vCae;' + VERT.replace('vUv=uv;', 'vUv=uv; vCae=aCae;'), fragmentShader: /* glsl */`uniform float uVel; uniform vec3 uPie[5]; varying vec2 vCae; ${COMMON}
    void main(){ vec3 V=normalize(uCam-vP); float al=vUv.y,ac=vUv.x;
      vec2 q=vec2(ac*2.4,al*.62-uTime*uVel*1.1); float a=vn(q*vec2(1.3,1.)),b=vn(q*vec2(2.9,1.9)+vec2(uTime*.1,4.)),c=vn(q*vec2(6.5,3.6)-vec2(uTime*.15,9.));
      vec2 g=gotas(vP.xz*1.6,uGota*.8)+pasos(vP.xz)*.8; vec3 N=normalize(vec3((a-.5)*.5+(c-.5)*.22+g.x*.6,1.,(b-.5)*.55+(c-.5)*.2+g.y*.6));
      float fr=(.12+.88*pow(1.-max(dot(N,V),0.),3.2))*(1.-vCae.x*.7); vec3 R=reflect(-V,N); R.y=abs(R.y);
      float luz=dot(uHor+uZen,vec3(.33)); vec3 hondo=mix(vec3(.035,.15,.17),vec3(.12,.34,.31),a*.8+.2*abs(ac)); hondo*=.18+luz*.92;
      vec3 col=mix(hondo,sky(R,0.),fr); col+=luces(vP,N,V); vec3 blanco=(uHor*.75+vec3(.25))*(.35+luz*.8);
      // la corriente son papeles blancos recortados que viajan
      float h=(a*.62+b*.38)*5.2+abs(ac)*1.2; vec3 sp=vec3(-1.,0.,1.)*uSepara*.16; float fw=fwidth(h); float ed=smoothstep(.42,1.,abs(ac)+(b-.5)*.5)+uVel*.12;
      vec3 l=smoothstep(vec3(.10+ed*.13+fw),vec3(.03),abs(fract(vec3(h)+sp)-.5)); col=mix(col,blanco,l*clamp(.16+ed*.75,0.,.85)*(1.-vCae.x*.8));
      // en la caída, tiras largas; al pie, espuma
      float t1=vn(vec2(ac*9.+a*1.2,al*.5-uTime*uVel*1.5)),t2=vn(vec2(ac*21.,al*1.1-uTime*uVel*2.3)); float ti=t1*.62+t2*.38; col=mix(col,blanco*mix(.72,1.05,step(.55,ti)),vCae.x*smoothstep(.40,.47,ti)*.92);
      float es=vn(vP.xz*2.6+vec2(uTime*.5,-uTime*.35))*.6+vn(vP.xz*6.1-uTime*.7)*.4; col=mix(col,blanco*1.03,smoothstep(.0,.07,vCae.y*1.15-es)*.94);
      // y un borde blanco alrededor de cada piedra
      for(int i=0;i<5;i++){ float d=length(vP.xz-uPie[i].xy)-uPie[i].z; float o=.07+.09*vn(vP.xz*4.+uTime*.6+float(i)); col=mix(col,blanco,smoothstep(.05,.02,abs(d-o))*.9*step(0.,uPie[i].z)); }
      col=bruma(col); if(uEyes>.001){ col=mix(col,vec3(.004,.006,.02)+vec3(.05,.45,.6)*l.y*.6*exp(-vR*.03),uEyes); }
      float A=smoothstep(1.,.90,abs(ac)+(b-.5)*.14); gl_FragColor=vec4(col,A*.96); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.name = 'arroyo'; return mesh;
}

export interface PoolView { def: Pool; mesh: THREE.Mesh; u: Record<string, THREE.IUniform> }
export function poolMesh(p: Pool, big: boolean): PoolView {
  const g = big ? new THREE.CircleGeometry(p.r, 64) : new THREE.CircleGeometry(p.r * 1.18, 40); g.rotateX(-Math.PI / 2);
  const u: Record<string, THREE.IUniform> = { ...U, uRing, tMir: { value: null }, mMir: { value: new THREE.Matrix4() }, uR: { value: p.r }, uC: { value: new THREE.Vector2(p.x, p.z) }, uDrops: { value: 0 }, uBig: { value: big ? 1 : 0 }, uBrillo: { value: 1 }, uFaz: { value: new THREE.Vector4() } };
  const m = new THREE.ShaderMaterial({ transparent: true, uniforms: u as any, vertexShader: `uniform mat4 mMir; varying vec4 vM; varying vec2 vUv; ${VERT_HEAD} void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.); vP=wp.xyz; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; vM=mMir*wp; vec4 c=projectionMatrix*viewMatrix*wp; vPeri=clamp(length(c.xy/max(c.w,.2))*.8,0.,1.6); vR=length(wp.xyz-uCam); gl_Position=c; }`,
    fragmentShader: /* glsl */`uniform sampler2D tMir; uniform float uR,uDrops,uBig,uBrillo; uniform vec2 uC; uniform vec4 uFaz; varying vec4 vM; ${COMMON}
    void main(){ vec3 V=normalize(uCam-vP); float calma=uFaz.w>0.?smoothstep(uFaz.w*.75,uFaz.w*1.7,length(V+uFaz.xyz)):1.; /* el agua se aquieta delante de la cara */ vec2 q=vP.xz-uC; float r=length(q),an=atan(q.y,q.x); float bor=uR*(1.+.10*sin(an*2.+1.)+.07*sin(an*5.+2.4)+.03*sin(an*9.));
      float k=uBig>.5?0.:r/bor; if(k>1.) discard;
      vec2 g=gotas(vP.xz*(uBig>.5?.9:2.1),uDrops)*.55*calma+pasos(vP.xz)*.5; g+=(vec2(vn(vP.xz*1.1+uTime*.16),vn(vP.xz*1.1-uTime*.13+9.))-.5)*(.05+uFluye*.10*(uBig>.5?1.:.6));
      vec2 uv=vM.xy/vM.w; vec2 of=g*(uBig>.5?.05:.055)/(1.+vR*.05); float sp=uSepara*(uBig>.5?.0035:.0045)*(.2+vPeri);
      vec3 ref=vec3(texture2D(tMir,uv+of*(1.-sp*9.)+vec2(-sp,0.)).r,texture2D(tMir,uv+of).g,texture2D(tMir,uv+of*(1.+sp*9.)+vec2(sp,0.)).b);
      float fr=pow(1.-max(dot(vec3(0,1,0),V),0.),2.); vec3 col=ref*uBrillo*mix(.86,1.,fr); 
      float cr=dot(g,g); col+=uHor*smoothstep(.02,.35,cr)*.35;
      if(uBig<.5){ // orillas: anillos de papel, cada vez más hondos
        float h=(1.-k)*7.; float f=fract(h); float o=smoothstep(3.2,0.,h)*(.12+.88*calma); col*=1.-.34*o*smoothstep(.5,1.,f); col+=uHor*.16*o*smoothstep(.16,.0,f); col=mix(col,uHor*.45+vec3(.05),smoothstep(.94,1.,k)*.6); }
      col+=luces(vP,normalize(vec3(g.x,1.,g.y)),V)*(uBig>.5?.25:.6);
      if(uBig>.5) { float hh=length(vP.xz-uCam.xz); float l=smoothstep(.07,.0,abs(fract(hh*.35-uTime*.12+vn(vP.xz*.12)*1.4)-.5)); col+=vec3(.05,.13,.34)*l*exp(-hh*.045)*uFluye; }
      col=bruma(col); if(uEyes>.001&&uBig<.5) col=mix(col,vec3(.02,.05,.12)+ref*.35,uEyes);
      gl_FragColor=vec4(col,uBig>.5?1.:smoothstep(1.,.93,k)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.position.set(p.x, p.y, p.z); mesh.renderOrder = 1; mesh.frustumCulled = true; mesh.name = 'charco:' + p.id;
  return { def: p, mesh, u };
}

/** Reflejo plano: dibuja el mundo desde abajo del agua (con el cielo que le toque a ese charco). */
export class Mirror {
  cam = new THREE.PerspectiveCamera(); rt: THREE.WebGLRenderTarget; tex = new THREE.Matrix4();
  constructor(size = 512) { this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, samples: 4 }); this.cam.layers.set(0); this.cam.layers.enable(2); }
  resize(w: number, h: number) { if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); }
  aim(camera: THREE.PerspectiveCamera, y: number) {
    const c = this.cam; camera.updateMatrixWorld(); const m = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * y, 0, 0, 1, 0, 0, 0, 0, 1);
    // cámara espejada; se invierte un eje para que las caras sigan mirando hacia afuera
    const e = m.multiply(camera.matrixWorld.clone()).multiply(new THREE.Matrix4().makeScale(1, -1, 1));
    c.matrixAutoUpdate = false; c.matrix.copy(e); c.matrixWorld.copy(e); c.matrixWorldInverse.copy(e).invert(); c.position.setFromMatrixPosition(e);
    c.projectionMatrix.copy(camera.projectionMatrix);
    // plano de corte oblicuo: nada de lo que está bajo el agua
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y + 0.02).applyMatrix4(c.matrixWorldInverse), v = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), p = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(v.x) + p[8]) / p[0], (Math.sign(v.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    v.multiplyScalar(2 / v.dot(q)); p[2] = v.x; p[6] = v.y; p[10] = v.z + 1; p[14] = v.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.tex.set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
  }
}
