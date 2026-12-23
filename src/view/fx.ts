import * as THREE from 'three';
import { NOISE, SKY, U, VERT_HEAD } from './materials';

const vert = (body: string, head = '') => `varying vec2 vUv; ${head} ${VERT_HEAD} void main(){ vUv=uv; ${body} }`;
const BB = (w: string) => `vec3 o=modelMatrix[3].xyz; vec3 f=o-uCam; f.y=0.; f=normalize(f); vec3 s=vec3(-f.z,0.,f.x); vec3 wp=o+s*position.x*${w}+vec3(0.,1.,0.)*position.y; vP=wp; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; vPeri=.5; vR=length(wp-uCam); wp=deforma(wp,vec3(0.)); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);`;

/** Fuego de papel: cuatro hojas recortadas, una dentro de otra. */
export function flame(w = 1.05, h = 1.25) {
  const g = new THREE.PlaneGeometry(1, h, 1, 1); g.translate(0, h / 2, 0); const u = { uA: { value: 0 }, uSeedF: { value: 0 } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...u } as any, vertexShader: vert(BB(w.toFixed(2))),
    fragmentShader: `uniform float uTime,uA,uEyes,uFluye; varying vec2 vUv; ${NOISE} void main(){ vec2 q=vec2((vUv.x-.5)*2.,vUv.y); float t=uTime*1.15; q.x+=(vn(vec2(q.y*2.6-t*1.5,2.))-.5)*.75*q.y+(vn(vec2(q.y*6.-t*2.6,7.))-.5)*.22*q.y; float n=vn(vec2(q.x*2.6+5.,q.y*2.2-t*1.9)); float lob=.5+.5*cos(q.x*7.+sin(t*.7)*1.2);
      float H=(.42+.5*lob*(.55+.45*n))*uA*(1.-abs(q.x)*.55); float body=H-q.y; float side=(.78-.6*q.y/max(H,.05))-abs(q.x); float d=min(body*1.5,side); vec3 c=vec3(0.); float a=0.;
      vec3 L[4]; L[0]=vec3(.72,.10,.05); L[1]=vec3(1.05,.27,.05); L[2]=vec3(1.35,.62,.10); L[3]=vec3(1.7,1.3,.62);
      for(int i=0;i<4;i++){ float th=.015+float(i)*.135; float k=smoothstep(th,th+.012,d+(n-.5)*.10); c=mix(c,L[i]*(1.+.25*smoothstep(th+.05,th,d)),k); a=max(a,k); }
      if(a<.01) discard; gl_FragColor=vec4(c*1.25,a*smoothstep(.0,.05,uA)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 4; mesh.frustumCulled = false; return { mesh, u };
}
export function embers(n = 46) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) a[i] = Math.random(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const u = { uA: { value: 0 } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, ...u } as any, vertexShader: `uniform float uTime,uA,uWind; uniform vec2 uRes; varying float vB; void main(){ float k=fract(uTime*(.10+position.y*.13)+position.x*7.); vec3 p=modelMatrix[3].xyz+vec3((position.x-.5)*.5+sin(uTime*1.1+position.z*20.)*.35*k+uWind*k*1.2,.25+k*(2.6+position.y*2.4),(position.z-.5)*.5+cos(uTime*.9+position.x*20.)*.35*k); vec4 q=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=clamp(uRes.y*.012/max(-q.z,.2),1.,uRes.y*.02); vB=uA*(1.-k)*smoothstep(0.,.08,k); }`, fragmentShader: `varying float vB; void main(){ vec2 q=abs(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.3,q.x+q.y); gl_FragColor=vec4(vec3(1.6,.62,.16)*a*vB,1.); }` });
  const mesh = new THREE.Points(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; return { mesh, u };
}
/** humo / vapor: capas de papel que suben; `giro` lo enrosca como un hilo */
/** `lejos`: el humo que se ve a la distancia, oscuro contra el cielo y con un resplandor de fuego al pie */
export function smoke(w: number, h: number, giro: number, dens = 1, lejos = 0) {
  const g = new THREE.PlaneGeometry(1, h, 1, 14); g.translate(0, h / 2, 0); const u = { uA: { value: 1 }, uGiro: { value: giro }, uH: { value: h }, uDen: { value: dens }, uLejos: { value: lejos }, uClaro: { value: 0 } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...u } as any, vertexShader: vert(BB(w.toFixed(3))),
    fragmentShader: `uniform float uTime,uA,uGiro,uDen,uEyes,uFogD,uLejos,uClaro; uniform vec3 uHor,uZen,uFogC,uSunC; uniform float uSunI; varying vec2 vUv; varying float vR; ${NOISE} void main(){ float y=vUv.y; float x=(vUv.x-.5)*2.; float a=0.; float t=uTime; vec3 c=uHor*.85+vec3(.12)+uSunC*uSunI*.12; c=mix(c,mix(vec3(1.,.62,.28),vec3(.45,.60,1.),vUv.y),uClaro*.85); if(uLejos>.5) c=mix(uZen*.34+vec3(.07,.06,.10),mix(uZen,uHor,.5)*.72+vec3(.05),smoothstep(.1,.9,y))+vec3(1.,.42,.12)*smoothstep(.30,.0,y)*.9;
      if(uGiro>.5){ for(int i=0;i<2;i++){ float ph=float(i)*3.14; float cx=sin(y*13.-t*1.9+ph)*(.10+.55*y); float d=abs(x-cx); a+=smoothstep(.10+.10*y,.02,d)*(.55+.45*cos(y*13.-t*1.9+ph)); } a*=smoothstep(0.,.08,y)*smoothstep(1.,.35,y); }
      else { float sp=.16+y*(.75-.33*uLejos); float cx=sin(y*3.1-t*.22)*.18*y+y*y*.25+uLejos*(sin(y*11.-t*.35)*.13*smoothstep(0.,.3,y)+sin(y*5.-t*.2)*.10-.12*y); float n=fbm3(vec2(x*1.6/(sp+.2),y*(5.+uLejos*12.)-t*.34)); float d=1.-abs(x-cx)/sp; float v=d*(.75+uLejos*.35)+n-.55; for(int i=0;i<3;i++){ float th=.16+float(i)*.12; float k=smoothstep(th,th+.02,v); a=mix(a,.28+.16*float(i),k); c*=1.+.05*k; } a*=smoothstep(0.,.04,y)*smoothstep(1.,.55,y); a=min(a*(1.+uLejos*.9),.94); }
      float f=max(exp(-pow(vR*uFogD,1.25)),uLejos*.8); a*=smoothstep(.7,2.1,vR); gl_FragColor=vec4(mix(uFogC,c,f),a*uA*uDen*(1.-uEyes)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.frustumCulled = false; return { mesh, u };
}
/** cortina de lluvia bajo una nube: hebras de papel que caen en un cilindro abierto */
export function cortina(r: number, h: number) {
  const g = new THREE.CylinderGeometry(r * 0.86, r, h, 40, 1, true); g.translate(0, h / 2, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U } as any, vertexShader: vert('vec3 wp=(modelMatrix*vec4(position,1.)).xyz; vP=wp; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; vPeri=.5; vR=length(wp-uCam); wp=deforma(wp,vec3(0.)); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);'),
    fragmentShader: `uniform float uTime,uEyes,uFogD; uniform vec3 uHor,uZen,uFogC; varying vec2 vUv; varying float vR; ${NOISE} void main(){ float a=0.; for(int i=0;i<2;i++){ float n=i==0?84.:131.; float q=vUv.x*n, id=floor(q)+float(i)*300., k=h11(id), y=fract(vUv.y*(1.5+k)+uTime*(.75+.35*k)+k*9.); a+=smoothstep(.5,.12,abs(fract(q)-.5))*smoothstep(0.,.05,y)*smoothstep(.62,.18,y)*step(.25,h11(id+7.))*(i==0?.75:.45); }
      a+=.13; a*=smoothstep(1.,.93,vUv.y)*smoothstep(0.,.05,vUv.y)*smoothstep(1.5,7.,vR); vec3 c=mix(uHor,uZen,.35)*.95+vec3(.16,.18,.24); float f=exp(-pow(vR*uFogD,1.25)); gl_FragColor=vec4(mix(uFogC,c,max(f,.6)),min(a,.9)*(1.-uEyes)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.frustumCulled = false; return mesh;
}
export function waterfall(w: number, h: number, noche = 0) {
  const g = new THREE.PlaneGeometry(w, h, 6, 16), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = 0.5 - p.getY(i) / h; p.setZ(i, Math.sqrt(Math.max(v, 0)) * h * 0.12 + Math.cos(p.getX(i) / w * 3) * 0.2); } g.translate(0, h / 2, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uNoche: { value: noche }, uWH: { value: new THREE.Vector2(w, h) } } as any, vertexShader: vert('vec4 wp=modelMatrix*vec4(position,1.); vP=wp.xyz; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; wp.xyz=deforma(wp.xyz,vec3(0.)); gl_Position=projectionMatrix*viewMatrix*wp;'),
    fragmentShader: `uniform float uTime,uNoche,uEyes,uFogD,uSunI; uniform vec2 uWH; uniform vec3 uHor,uZen,uFogC,uSunC; varying vec2 vUv; varying float vR; ${NOISE} void main(){ float v=1.-vUv.y; float fall=pow(v,.62)*uWH.y; vec2 q=vec2((vUv.x-.5)*uWH.x,fall*.42-uTime*2.1); float a=vn(q*vec2(2.2,.8)),b=vn(q*vec2(5.5,1.7)+4.); float h=(a*.6+b*.4)*4.6; float l=smoothstep(.20,.04,abs(fract(h)-.5)); float ed=abs(vUv.x-.5)*2.; float al=smoothstep(1.,.72,ed+(b-.5)*.5)*smoothstep(0.,.03,v+.02); 
      vec3 c=mix(mix(uZen,uHor,.5)*.75+vec3(.05,.12,.14),uHor*.9+vec3(.3)+uSunC*uSunI*.2,l*.85+smoothstep(.75,1.,v)*.4); if(uNoche>.5) c=mix(vec3(.05,.12,.32),vec3(.45,.75,1.),l); float f=exp(-pow(vR*uFogD,1.25)); c=mix(uFogC,c,f); gl_FragColor=vec4(c,al*(.55+.45*l)*(1.-uEyes*.6)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.frustumCulled = false; return mesh;
}
/** hilo de la cometa: cinta que siempre mira a cámara */
export class Thread {
  n = 30; pos = new Float32Array(this.n * 6); mesh: THREE.Mesh; u = { uLit: { value: 0 }, uTen: { value: 0 } }; private a = new THREE.Vector3(); private b = new THREE.Vector3(); private d = new THREE.Vector3(); private s = new THREE.Vector3();
  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = [], k: number[] = []; for (let i = 0; i < this.n; i++) { k.push(i / (this.n - 1), i / (this.n - 1)); if (i) { const q = i * 2; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); } } g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, uniforms: { ...U, ...this.u } as any, vertexShader: `attribute float aK; varying float vK; void main(){ vK=aK; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, fragmentShader: `uniform float uLit,uTime,uEyes,uTen; uniform vec3 uHor,uZen; varying float vK; void main(){ vec3 c=(uHor*.7+uZen*.2+.16)*vec3(1.,.95,.82); float w=exp(-pow((fract(vK-uTime*.35)-.5)*7.,2.)); c+=vec3(1.,.62,.25)*(uLit*(.35+1.4*w)+uEyes*(.35+.9*w)); gl_FragColor=vec4(c,1.); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  set(ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number, cam: THREE.Vector3, px: number) {
    const { a, b, d, s, n, pos } = this; a.set(ax, ay, az); b.set(bx, by, bz); const L = a.distanceTo(b); let ox = ax, oy = ay, oz = az;
    for (let i = 0; i < n; i++) { const t = i / (n - 1), x = ax + (bx - ax) * t, y = ay + (by - ay) * t - Math.sin(t * Math.PI) * sag * L * (1 - t * 0.4), z = az + (bz - az) * t; if (i) d.set(x - ox, y - oy, z - oz); else d.set(bx - ax, by - ay, bz - az); s.set(x - cam.x, y - cam.y, z - cam.z); const r = s.length(); s.cross(d).normalize().multiplyScalar(Math.max(0.0021, r * px * 0.85)); const o = i * 6; pos[o] = x - s.x; pos[o + 1] = y - s.y; pos[o + 2] = z - s.z; pos[o + 3] = x + s.x; pos[o + 4] = y + s.y; pos[o + 5] = z + s.z; ox = x; oy = y; oz = z; }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
/** Pinturas de la cueva: signos sencillos, sin pertenecer a ningún pueblo. Al tocarlas, caminan. */
export class Painting {
  c = document.createElement('canvas'); x: CanvasRenderingContext2D; tex: THREE.CanvasTexture; on = 0; last = -1;
  constructor(public v: number) { this.c.width = 768; this.c.height = 512; this.x = this.c.getContext('2d')!; this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4; this.draw(0); }
  private rnd(i: number) { const s = Math.sin(i * 127.1 + this.v * 31.7) * 43758.5453; return s - Math.floor(s); }
  private person(x: number, y: number, s: number, col: string, ph: number, o: { arm?: number; sit?: boolean; bow?: number; borde?: string; gira?: boolean } = {}) {
    const g = this.x; if (o.borde) { g.save(); g.shadowColor = o.borde; g.shadowBlur = 0; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [2, -2], [-2, 2]]) { g.shadowOffsetX = a; g.shadowOffsetY = b; this.person(x, y, s, col, ph, { ...o, borde: undefined }); } g.restore(); }
    g.fillStyle = g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; g.save(); g.translate(x, y); g.scale(o.gira ? -s : s, s);
    if (o.sit) { const b = o.bow ?? 1; g.lineWidth = 9; g.beginPath(); g.moveTo(-6, -4); g.quadraticCurveTo(-26, -44, 4 + 10 * (1 - b), -62 - 22 * (1 - b)); g.stroke(); g.lineWidth = 15; g.beginPath(); g.moveTo(-8, -10); g.quadraticCurveTo(-22, -36, 0, -56 - 16 * (1 - b)); g.stroke(); g.beginPath(); g.arc(14 * b + 8, -66 - 30 * (1 - b), 12, 0, 7); g.fill(); g.lineWidth = 8; g.beginPath(); g.moveTo(-6, -8); g.lineTo(26, -30); g.lineTo(30, 0); g.stroke(); g.lineWidth = 6; g.beginPath(); g.moveTo(2, -46); g.lineTo(26, -28); g.stroke(); g.restore(); return; }
    const w = Math.sin(ph) * 13; g.beginPath(); g.moveTo(-6, -62); g.lineTo(6, -62); g.lineTo(17, -20); g.lineTo(-17, -20); g.closePath(); g.fill(); g.beginPath(); g.arc(0, -73, 11.5, 0, 7); g.fill(); g.beginPath(); g.moveTo(-6, -83); g.lineTo(2, -96); g.lineTo(9, -80); g.fill(); g.lineWidth = 7; g.beginPath(); g.moveTo(-6, -22); g.lineTo(-7 - w, 0); g.moveTo(6, -22); g.lineTo(7 + w, 0); g.stroke(); g.lineWidth = 5.5; const a = o.arm ?? 0; g.beginPath(); g.moveTo(5, -56); g.lineTo(27, -56 - a * 22); g.moveTo(-5, -56); g.lineTo(-19, -36 + w * 0.4); g.stroke(); g.restore();
  }
  private kite(x: number, y: number, s: number, col: string, t: number, hx: number, hy: number) { const g = this.x; g.save(); g.translate(x, y); g.rotate(0.3 + Math.sin(t) * 0.12); g.fillStyle = col; g.beginPath(); g.moveTo(0, -34 * s); g.lineTo(25 * s, -4 * s); g.lineTo(0, 40 * s); g.lineTo(-25 * s, -4 * s); g.closePath(); g.fill(); g.strokeStyle = '#f7ead0'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -34 * s); g.lineTo(0, 40 * s); g.moveTo(-25 * s, -4 * s); g.lineTo(25 * s, -4 * s); g.stroke(); g.restore(); g.strokeStyle = '#f3e3c4'; g.lineWidth = 3; g.beginPath(); g.moveTo(hx, hy); g.quadraticCurveTo((hx + x) / 2 + 10, (hy + y) / 2 + 34, x, y); g.stroke(); g.strokeStyle = col; g.lineWidth = 3.5; g.beginPath(); g.moveTo(x - 8 * s, y + 38 * s); for (let i = 1; i < 9; i++) g.lineTo(x - 8 * s - i * 6 + Math.sin(i * 1.5 + t * 2) * 9, y + 38 * s + i * 9); g.stroke(); }
  private animal(x: number, y: number, s: number, col: string, ph: number) { const g = this.x; g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = g.strokeStyle = col; g.lineCap = 'round'; g.beginPath(); g.ellipse(0, -36, 32, 12, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(22, -40); g.lineTo(44, -64); g.lineTo(48, -80); g.lineTo(55, -67); g.lineTo(63, -78); g.lineTo(65, -60); g.lineTo(84, -50); g.lineTo(60, -47); g.lineTo(32, -28); g.closePath(); g.fill(); g.lineWidth = 6.5; const w = Math.sin(ph) * 11; g.beginPath(); for (const [a, b] of [[-22, w], [-14, -w], [18, -w], [26, w]]) { g.moveTo(a, -32); g.lineTo(a + b * 0.4, -16); g.lineTo(a + b, 0); } g.stroke(); g.lineWidth = 13; g.beginPath(); g.moveTo(-30, -38); g.quadraticCurveTo(-58, -34, -70, -56 + Math.sin(ph * 0.5) * 6); g.stroke(); g.fillStyle = '#f7ead0'; g.beginPath(); g.arc(-70, -57 + Math.sin(ph * 0.5) * 6, 7, 0, 7); g.fill(); g.restore(); }
  private fuego(x: number, y: number, s: number, t: number) {
    const g = this.x; g.save(); g.translate(x, y); g.scale(s, s); g.lineCap = 'round'; for (const [w, c] of [[17, '#f7ead0'], [11, '#5a3420']] as const) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(-34, -1); g.lineTo(30, -17); g.moveTo(34, -1); g.lineTo(-30, -17); g.stroke(); }
    for (const [k, c] of [[1, '#c8402a'], [0.68, '#f0a03c'], [0.36, '#f7ead0']] as const) { const q = Math.sin(t * 4 + k * 5) * 5 * k; g.fillStyle = c; g.beginPath(); g.moveTo(-27 * k, -16); g.bezierCurveTo(-42 * k, -50 * k - 8, -12 * k + q, -58 * k - 8, 2 * k + q, -104 * k - 8); g.bezierCurveTo(8 * k + q, -70 * k - 8, 42 * k, -56 * k - 8, 27 * k, -16); g.closePath(); g.fill(); } g.restore();
  }
  private hand(x: number, y: number, s: number, rot: number, col: string, neg: boolean, a = 1) { const g = this.x; g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.globalAlpha = a; const shape = (f: number) => { g.beginPath(); g.ellipse(0, 0, 17 + f, 19 + f, 0, 0, 7); g.fill(); g.lineCap = 'round'; g.lineWidth = 9.5 + f * 2; for (const [ax, bx, by] of [[-12, -21, -40], [-4.5, -8, -50], [4, 5, -49], [12, 18, -40], [13, 33, -14]]) { g.beginPath(); g.moveTo(ax, -8); g.lineTo(bx, by); g.stroke(); } }; if (neg) { for (let i = 0; i < 90; i++) { const q = this.rnd(i + x) * 6.28, r = 26 + this.rnd(i * 3 + x) * 30; g.fillStyle = col; g.globalAlpha = a * 0.16; g.beginPath(); g.arc(Math.cos(q) * r, Math.sin(q) * r * 1.2 - 16, 5 + this.rnd(i * 7) * 8, 0, 7); g.fill(); } g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1; g.fillStyle = g.strokeStyle = '#000'; shape(0); } else { g.fillStyle = g.strokeStyle = col; shape(0); } g.restore(); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
  private cloud(x: number, y: number, s: number, t: number, rain: number) { const g = this.x; g.strokeStyle = '#4e4a78'; g.lineCap = 'round'; g.lineWidth = 7 * s; for (let k = 0; k < 3; k++) { g.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.283, r = (34 + k * 15) * s * (1 + 0.13 * Math.sin(a * 6 + t * 0.6 + k)); g.lineTo(x + Math.cos(a) * r * 1.7, y + Math.sin(a) * r * 0.62); } g.stroke(); } g.lineWidth = 4 * s; g.strokeStyle = '#7f86b8'; for (let i = 0; i < 13; i++) { const px = x + (i - 6) * 17 * s, o = ((t * 60 + this.rnd(i) * 90) % 90) * s; g.beginPath(); g.moveTo(px, y + 46 * s + o * rain); g.lineTo(px - 6 * s, y + 68 * s + o * rain); g.stroke(); } }
  draw(t: number) {
    const g = this.x, W = 768, H = 512, on = this.on, RO = '#c8402a', OC = '#e0a04a', BL = '#f7ead0', NI = '#f6b81c', AD = '#46548f'; g.clearRect(0, 0, W, H); const m = t * on;
    if (this.v === 0) {
      [[92, 118, 1.25, -0.2, RO, true], [205, 82, 1.1, 0.15, OC, true], [118, 268, 1.05, 0.3, BL, false], [648, 118, 1.2, 0.2, RO, true], [560, 78, 1, -0.25, BL, false], [690, 268, 1.1, 0.35, OC, true], [612, 396, 1.15, -0.1, RO, false], [92, 402, 1.1, -0.35, OC, false]].forEach(([x, y, s, r, c, n]) => this.hand(x as number, y as number, s as number, r as number, c as string, n as boolean));
      // la mano de su tamaño, a su altura
      const pu = 0.75 + 0.25 * Math.sin(t * 1.4); if (on < 0.5) { g.fillStyle = `rgba(255,214,130,${0.13 * pu})`; g.beginPath(); g.arc(384, 372, 84, 0, 7); g.fill(); } this.hand(384, 392, 1.02, 0, on > 0.1 ? '#ffd75e' : '#f6b81c', false, 1);
      this.person(330 + (m * 9) % 120, 236, 1.02, NI, m * 5, { arm: 1, borde: '#4a2c22' }); this.kite(452 + (m * 9) % 120, 106 + Math.sin(m) * 8, 1.05, RO, m * 1.4, 358 + (m * 9) % 120, 158);
    } else if (this.v === 1) {
      this.cloud(560, 92, 1.55, m, on); g.strokeStyle = '#f3d27a'; g.lineWidth = 8; g.lineJoin = 'round'; g.beginPath(); g.moveTo(520, 160); g.lineTo(492, 214); g.lineTo(530, 224); g.lineTo(500, 292); g.stroke();
      const a = (m * 26) % 330; this.person(250 + a * 0.75, 408, 1.45, NI, m * 6, { arm: 1, borde: '#4a2c22' }); this.kite(388 + a * 0.6, 206 + Math.sin(m) * 8, 1.35, RO, m * 1.5, 289 + a * 0.75, 294); this.animal(120 + a * 0.75, 410, 1.15, RO, m * 7);
      g.strokeStyle = OC; g.lineWidth = 7; for (let k = 0; k < 2; k++) { g.beginPath(); for (let x = 20; x < 750; x += 12) g.lineTo(x, 432 + k * 18 + Math.sin(x * 0.03 + k + m) * 6); g.stroke(); } this.hand(70, 130, 1.1, -0.2, OC, true); this.hand(180, 100, 1, 0.2, BL, false);
    } else {
      this.cloud(452, 96, 1.7, m + 1, on); this.person(446, 436, 2.75, AD, 0, { sit: true, gira: true, borde: BL, bow: 1 - on * 0.85 * Math.min(1, m * 0.08) }); const nx = 226 + Math.min(96, m * 8); this.person(nx, 436, 1.3, NI, m * 5 * (m * 8 < 96 ? 1 : 0), { arm: 0.75, borde: '#4a2c22' });
      this.kite(128, 214 + Math.sin(m) * 6, 1.1, RO, m, nx - 20, 372); this.fuego(640, 440, 1.25, m);
      g.strokeStyle = OC; g.lineWidth = 7; g.beginPath(); for (let x = 20; x < 750; x += 12) g.lineTo(x, 450 + Math.sin(x * 0.03) * 5); g.stroke(); this.hand(694, 150, 1.15, 0.2, BL, false); this.hand(70, 110, 1.05, -0.2, OC, true);
    }
    // el tiempo se comió pedacitos de pintura
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 520; i++) { g.globalAlpha = 0.55; g.beginPath(); g.arc(this.rnd(i) * W, this.rnd(i + 900) * H, this.rnd(i + 400) * 3.4, 0, 7); g.fill(); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; this.tex.needsUpdate = true;
  }
  update(t: number, target: number, dt: number) { this.on += (target - this.on) * Math.min(1, dt * 0.9); if (t - this.last > 1 / 11) { this.last = t; this.draw(t); } }
}
