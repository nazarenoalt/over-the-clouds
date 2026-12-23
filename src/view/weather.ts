import * as THREE from 'three';
import { clamp, noise, rng, smooth } from '../core/math';
import { NOISE, U, VERT_HEAD } from './materials';
import type { Rayo } from '../sim/game';
import type { TerrainView } from './terrain';

const inst = (base: THREE.BufferGeometry, n: number, seed: number) => {
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  const r = rng(seed), a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = r(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; return g;
};
const HM = /* glsl */`uniform sampler2D uHM; uniform vec4 uBox; vec4 hm(vec2 p){ ivec2 q=ivec2(clamp(floor(p-uBox.xy+.5),vec2(0.),uBox.zw-1.)); return texelFetch(uHM,q,0); }`;
const FOG = /* glsl */`float bru(){ return exp(-pow(vR*uFogD,1.25)); }`;

export class Weather {
  group = new THREE.Group(); rain: THREE.Mesh; splash: THREE.Mesh; wisps: THREE.Mesh; debris: THREE.Mesh; birds: THREE.Mesh; bolt: THREE.Mesh;
  uHM = { value: null as THREE.Texture | null }; uBox = { value: new THREE.Vector4(0, 0, 1, 1) }; uT = { value: 0 }; uTV = { value: 0 }; uLento = { value: 0 }; uCant = { value: 0 }; uJir = { value: 0 }; uBandada = { value: new THREE.Vector4(0, 0, 0, -1) }; uBolt = { value: new THREE.Vector4(0, 0, 0, 0) }; uPunta = { value: new THREE.Vector3() };
  maxRain = 5200; private boltSeed = -1; flash = 0;
  constructor() {
    const shared = { uHM: this.uHM, uBox: this.uBox, uT: this.uT, uTV: this.uTV, uLento: this.uLento, uCant: this.uCant, uJir: this.uJir, uBandada: this.uBandada, uBolt: this.uBolt, uPunta: this.uPunta };
    const mat = (vert: string, frag: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...shared } as any, vertexShader: vert, fragmentShader: frag, ...o });
    const quad = new THREE.PlaneGeometry(1, 1);
    // lluvia: hebras de papel, finas como el hilo
    this.rain = new THREE.Mesh(inst(quad, this.maxRain, 3), mat(`attribute vec4 aR; uniform float uT,uTV,uLento,uCant; varying vec2 vUv; varying float vA; ${VERT_HEAD} ${HM}
      void main(){ vUv=uv; vec3 B=vec3(26.,19.,26.); vec3 vel=normalize(vec3(uWind*.32,-1.,uWind*.28)); float sp=17.+aR.w*5.;
        vec3 p=aR.xyz*B+vec3(.32*uTV,-uT,.28*uTV)*sp; p=mod(p-uCam,B)-B*.5+uCam+vec3(0.,2.5,0.);
        vec4 h=hm(p.xz); float ok=step(h.x,p.y)*step(h.z,p.y); float cant=uCant*h.w; ok*=step(aR.w,cant);
        vec3 d=p-uCam; vR=length(d); vec3 side=normalize(cross(vel,d)); float len=mix(.75+.55*aR.x,.055,uLento); float w=mix(.0065+vR*.0011,.02,uLento);
        vA=ok*smoothstep(13.5,9.,length(d.xz))*smoothstep(.5,1.6,vR); vec3 wp=p+side*position.x*w*2.+vel*position.y*len*ok; vP=wp; vWN=vec3(0,1,0); vPeri=.5; vAO=1.; vSeed=0.; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`,
      `uniform float uTime,uFogD,uSepara,uEyes,uLento,uSunI,uStorm; uniform vec3 uHor,uZen,uSunC,uSunD,uCam; uniform vec4 uLuz[6]; uniform vec3 uLuzC[6]; varying vec2 vUv; varying float vA,vR; varying vec3 vP; ${FOG}
      void main(){ if(vA<.01) discard; float x=abs(vUv.x-.5)*2.,y=abs(vUv.y-.5)*2.; float a=mix((1.-x)*(1.-y*y),step(x+y,1.),uLento); vec3 V=normalize(vP-uCam); vec3 c=(uHor*.8+uZen*.2)*1.05+vec3(.10,.12,.18); c+=uSunC*uSunI*(.10+.9*uLento*pow(max(dot(V,uSunD),0.),3.));
        for(int i=0;i<6;i++){ float d=distance(vP,uLuz[i].xyz); c+=uLuzC[i]*.35/(1.+d*d*.35)*step(d,uLuz[i].w); }
        c=mix(c,vec3(.25,.55,1.)*.8,uEyes); gl_FragColor=vec4(c,a*vA*mix(.42,.85,uLento)*bru()); }`, { side: THREE.DoubleSide }));
    // salpicaduras: anillos recortados en el piso
    const ring = new THREE.PlaneGeometry(1, 1); ring.rotateX(-Math.PI / 2);
    this.splash = new THREE.Mesh(inst(ring, 700, 9), mat(`attribute vec4 aR; uniform float uT,uCant; varying vec2 vUv; varying float vA,vK; ${VERT_HEAD} ${HM}
      void main(){ vUv=uv; float per=.55+aR.z*.3; float k=uT/per+aR.w*9.; float id=floor(k); vK=fract(k); vec2 c=(h22(aR.xy*77.+id*.37)-.5)*19.; vec2 p=uCam.xz+c; vec4 h=hm(p); 
        ivec2 q=ivec2(clamp(floor(p-uBox.xy),vec2(0.),uBox.zw-2.)); vec2 f=clamp(p-uBox.xy-vec2(q),0.,1.); float y=mix(mix(texelFetch(uHM,q,0).x,texelFetch(uHM,q+ivec2(1,0),0).x,f.x),mix(texelFetch(uHM,q+ivec2(0,1),0).x,texelFetch(uHM,q+ivec2(1,1),0).x,f.x),f.y);
        float sl=abs(h.x-hm(p+vec2(1.,0.)).x)+abs(h.x-hm(p+vec2(0.,1.)).x); vA=step(h.z,-900.)*step(aR.z,uCant*h.w)*(1.-vK)*smoothstep(.9,.3,sl); float s=.06+vK*.20; vec3 wp=vec3(p.x+position.x*s*2.,y+.02,p.y+position.z*s*2.); vR=length(wp-uCam); vP=wp; vWN=vec3(0,1,0); vPeri=.5; vAO=1.; vSeed=0.; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`,
      `uniform float uFogD,uEyes; uniform vec3 uHor; varying vec2 vUv; varying float vA,vK,vR; ${FOG} void main(){ if(vA<.01) discard; float r=length(vUv-.5)*2.; float a=smoothstep(.22,.0,abs(r-.78)); if(a<.02) discard; gl_FragColor=vec4(mix(uHor*1.1+.08,vec3(.2,.6,1.),uEyes),a*vA*.6*bru()); }`));
    // jirones de nube: papel rasgado que cruza
    this.wisps = new THREE.Mesh(inst(quad, 26, 17), mat(`attribute vec4 aR; uniform float uJir; varying vec2 vUv; varying float vA,vS; ${VERT_HEAD}
      void main(){ vUv=uv; vec3 B=vec3(90.,16.,90.); vec3 p=aR.xyz*B+vec3(uTime*1.2+uSopla*3.,0.,uTime*.8+uSopla*2.4); p=mod(p-uCam,B)-B*.5+uCam; vec3 d=p-uCam; vR=length(d); vec3 f=normalize(vec3(d.x,0.,d.z)); vec3 s=vec3(-f.z,0.,f.x); float w=16.+aR.w*16.;
        vA=uJir*smoothstep(44.,30.,vR)*smoothstep(4.,13.,vR); vS=aR.w*37.; vec3 wp=p+s*position.x*w+vec3(0.,1.,0.)*position.y*w*.42; vP=wp; vWN=vec3(0,1,0); vPeri=.5; vAO=1.; vSeed=0.; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`,
      `uniform float uTime,uStorm,uEyes; uniform vec3 uFogC,uNubeC,uNubeS,uSunC,uSunD,uCam; uniform float uSunI; varying vec2 vUv; varying float vA,vS,vR; varying vec3 vP; ${NOISE}
      void main(){ float cerca=smoothstep(3.,13.,length(vP-uCam)); if(cerca<.01) discard; vec2 q=vUv*vec2(3.2,1.5)+vS; float n=fbm3(q+uTime*.02); vec2 e=abs(vUv-.5)*2.; float m=n+.32-dot(e,e)*.75; vec3 c=vec3(0.); float a=0.; vec3 A=mix(uNubeC,uFogC,.5),B=mix(uNubeS,uFogC,.45);
        for(int i=0;i<3;i++){ float th=.36+float(i)*.10; float k=smoothstep(th,th+.02,m); vec3 l=mix(A,B,uStorm*.7+float(i)*.12)*(1.+.12*smoothstep(th+.06,th,m)); c=mix(c,l,k); a=mix(a,.34+float(i)*.12,k); }
        gl_FragColor=vec4(c,a*vA*cerca*(1.-uEyes)); }`));
    // hojas que vuelan con el viento
    const kite = new THREE.BufferGeometry(); kite.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.6, 0, -0.35, 0.1, 0, 0, -0.6, 0, 0, 0.6, 0, 0, -0.6, 0, 0.35, 0.1, 0], 3));
    this.debris = new THREE.Mesh(inst(kite, 150, 23), mat(`attribute vec4 aR; varying float vA,vS; ${VERT_HEAD} void main(){ vec3 B=vec3(34.,12.,34.); float sp=(uSopla-.25*uTime)*9.; vec3 p=aR.xyz*B+vec3(sp,-uTime*(.5+aR.w),sp*.8)+vec3(sin(uTime*1.3+aR.x*30.),sin(uTime*1.9+aR.y*30.)*1.2,cos(uTime*1.1+aR.z*30.)); p=mod(p-uCam,B)-B*.5+uCam+vec3(0.,3.,0.); vec3 d=p-uCam; vR=length(d);
        float a=uTime*(2.+aR.w*4.)+aR.x*20.,b=uTime*(1.5+aR.y*3.); vec3 v=position*.13; v.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*v.yz; v.xz=mat2(cos(b),sin(b),-sin(b),cos(b))*v.xz; vA=smoothstep(.3,.6,uWind)*smoothstep(17.,12.,length(d.xz)); vS=aR.w; vP=p+v; vWN=vec3(0,1,0); vPeri=.5; vAO=1.; vSeed=0.; gl_Position=projectionMatrix*viewMatrix*vec4(p+v*step(.02,vA),1.); }`,
      `uniform float uFogD,uEyes; uniform vec3 uHor,uZen; varying float vA,vS,vR; ${FOG} void main(){ vec3 c=mix(vec3(.42,.40,.14),vec3(.62,.30,.12),vS)*(uHor+uZen+.15); gl_FragColor=vec4(mix(c,vec3(.3,.12,.05),uEyes),vA*bru()); }`, { side: THREE.DoubleSide }));
    // bandada: rombos que aletean, huyendo de la tormenta
    const bird = new THREE.BufferGeometry(); bird.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.32, -0.75, 0, 0.02, 0, 0, 0.2, 0, 0, -0.32, 0, 0, 0.2, 0.75, 0, 0.02, 0, 0, 0.12, -0.09, 0, 0.45, 0.09, 0, 0.45], 3));
    this.birds = new THREE.Mesh(inst(bird, 64, 31), mat(`attribute vec4 aR; uniform vec4 uBandada; varying float vA; ${VERT_HEAD} void main(){ float t=uTime-uBandada.w; float on=step(0.,uBandada.w)*step(t,26.)*step(0.,t); vec3 o=vec3((aR.x-.5)*34.,(aR.y-.5)*9.+13.,(aR.z-.5)*46.); vec3 p=uBandada.xyz+o+vec3(sin(t*.5+aR.w*6.)*3.,sin(t*.8+aR.x*9.)*1.4,-95.+t*(12.+aR.w*3.)); 
        float f=sin(uTime*(8.5+aR.w*3.)+aR.w*40.)*.75; vec3 v=position; v.y+=abs(v.x)*f; v.x*=1.-abs(f)*.25; v.z=-v.z; float s=(.8+aR.w*.5)*on; vec3 wp=p+v*s; vR=length(wp-uCam); vA=on; vP=wp; vWN=vec3(0,1,0); vPeri=.5; vAO=1.; vSeed=0.; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`,
      `uniform float uFogD; uniform vec3 uFogC; varying float vA,vR; ${FOG} void main(){ if(vA<.5) discard; gl_FragColor=vec4(mix(uFogC,vec3(.05,.045,.10),bru()*.95),1.); }`, { side: THREE.DoubleSide, depthWrite: true, transparent: false }));
    // el rayo: un hilo de luz que baja despacio
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), mat(`attribute vec3 aN; attribute vec2 aK; uniform vec4 uBolt; uniform vec3 uPunta; varying vec2 vK; varying float vSd; ${VERT_HEAD} void main(){ vec3 p0=position+uPunta*aK.x*aK.x; vec3 d=p0-uCam; vR=length(d); vec3 s=normalize(cross(aN,d)); vK=aK; vSd=sign(aK.y); vec3 wp=p0+s*aK.y*(.16+vR*.0042); vP=wp; vWN=vec3(0,1,0); vPeri=.5; vAO=1.; vSeed=0.; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`,
      `uniform vec4 uBolt; uniform float uFogD,uSepara; varying vec2 vK; varying float vSd,vR; void main(){ float on=smoothstep(uBolt.x,uBolt.x-.06,vK.x); float c=1.-abs(vSd); float core=smoothstep(.55,.95,c); float hal=c*c*.35; vec3 col=vec3(.62,.62,1.)*hal+vec3(1.,.93,.86)*core; gl_FragColor=vec4(col*on*uBolt.y,1.); }`, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.bolt.visible = false;
    for (const m of [this.birds, this.wisps, this.debris, this.rain, this.splash, this.bolt]) { m.frustumCulled = false; m.renderOrder = 6; this.group.add(m); } this.rain.renderOrder = 8; this.wisps.renderOrder = 5;
  }
  bind(t: TerrainView) { this.uHM.value = t.hmap; this.uBox.value.copy(t.box); this.uBandada.value.w = -1; }
  makeBolt(x: number, y: number, z: number, y1: number, seed: number, fin?: [number, number, number]) {
    const r = rng(Math.floor(seed * 1000) + 1), pos: number[] = [], nn: number[] = [], kk: number[] = [], idx: number[] = [];
    const path = (a: THREE.Vector3, b: THREE.Vector3, k0: number, k1: number, w: number, depth: number) => {
      const n = depth ? 9 : fin ? 34 : 22, P: THREE.Vector3[] = [], L = a.distanceTo(b); for (let i = 0; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t), e = (Math.sin(t * Math.PI) * 0.5 + 0.5 * Math.min(1, t * 6) * (1 - t * 0.6)) * (fin && !depth ? 1 - t ** 5 : 1); p.x += (noise(t * 5 + seed, 1 + depth) * 0.13 + (r() - 0.5) * 0.05) * L * e; p.z += (noise(t * 5 + seed, 9 + depth) * 0.13 + (r() - 0.5) * 0.05) * L * e; P.push(p); }
      const base = pos.length / 3; P.forEach((p, i) => { const d = (P[i + 1] ?? p).clone().sub(P[i - 1] ?? p).normalize(); for (const s of [-1, 0, 1]) { pos.push(p.x, p.y, p.z); nn.push(d.x, d.y, d.z); kk.push(k0 + (k1 - k0) * i / n, s * w * (1 - i / n * 0.5)); } if (i) for (const o of [0, 1]) { const c = base + i * 3 + o, q = c - 3; idx.push(q, q + 1, c, q + 1, c + 1, c); } });
      if (depth < 2) for (let i = 3; i < n - 2; i += depth ? 4 : 3) if (r() < 0.75) { const t = i / n, d = L * (0.18 + r() * 0.22) * (1 - t * 0.5), q = P[i].clone().add(new THREE.Vector3((r() - 0.5) * 2 * d, -d * (0.5 + r() * 0.5), (r() - 0.5) * 2 * d)); path(P[i], q, k0 + (k1 - k0) * t, k0 + (k1 - k0) * Math.min(1, t + 0.35), w * 0.5, depth + 1); }
    };
    path(new THREE.Vector3(x, y, z), fin ? new THREE.Vector3(...fin) : new THREE.Vector3(x + (r() - 0.5) * (y - y1) * 0.5, y1, z + (r() - 0.5) * (y - y1) * 0.4), 0, 1, 1, 0);
    (this.bolt.material as THREE.Material).depthTest = !fin; // el que busca la cometa se ve a través de las hojas
    const g = this.bolt.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aN', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(kk, 2)); g.setIndex(idx);
  }
  update(dt: number, o: { gota: number; eyes: number; lento: number; jirones: number; bolts: Rayo[]; cometa: { x: number; y: number; z: number }; ground: (x: number, z: number) => number; calma: number; detail: number }) {
    const sp = Math.max(0.02, 1 - Math.max(o.lento, o.eyes * 0.94)); this.uT.value += dt * sp; this.uTV.value += dt * sp * U.uWind.value; this.uLento.value = Math.max(o.lento, o.eyes * 0.94); this.uCant.value = o.gota; this.uJir.value = o.jirones;
    (this.rain.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.floor(this.maxRain * o.detail); this.rain.visible = this.splash.visible = o.gota > 0.01; this.wisps.visible = o.jirones > 0.02;
    const b = o.bolts[o.bolts.length - 1]; this.flash = 0;
    if (b) {
      if (b.seed !== this.boltSeed) { this.boltSeed = b.seed; this.makeBolt(b.x, b.y, b.z, b.power >= 1 ? Math.max(o.ground(b.x, b.z), b.y - 36) : b.y - 60, b.seed, b.fin); }
      if (b.fin) this.uPunta.value.set(o.cometa.x - b.fin[0], o.cometa.y + 0.6 - b.fin[1], o.cometa.z - b.fin[2]); else this.uPunta.value.set(0, 0, 0); // la punta sigue a la cometa
      // sube en medio segundo, se queda, se va en dos: nunca parpadea
      const k = smooth(0, 1.5, b.t), a = smooth(0, 0.5, b.t) * smooth(4.2, 1.7, b.t); this.uBolt.value.set(k * 1.1, a * b.power * (1 - o.calma * 0.55) * 1.35, 0, 0); this.bolt.visible = a > 0.01;
      this.flash = smooth(0.1, 1.0, b.t) * smooth(4.6, 1.5, b.t) * b.power * (1 - o.calma * 0.7); const d = new THREE.Vector3(b.x - U.uCam.value.x, b.y - 15 - U.uCam.value.y, b.z - U.uCam.value.z).normalize(); U.uFlash.value.set(d.x, d.y, d.z, this.flash * 0.6);
    } else { this.bolt.visible = false; U.uFlash.value.w = 0; }
  }
}
