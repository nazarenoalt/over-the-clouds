import * as THREE from 'three';
import { clamp, ease, lerp, rng, smooth } from '../core/math';
import type { Game } from '../sim/game';
import { POOL6 } from '../sim/scenes';
import { M } from './flora';
import { nubecita } from './geo';
import { NOISE, U, VERT_HEAD } from './materials';

/**
 * El corazón de la tormenta y lo que hay del otro lado.
 * Desde abajo: un ojo abierto en las nubes, y la luz que baja hasta el charco de la cumbre.
 * Del otro lado del charco: el cielo en calma, y la tormenta convertida en un agujerito que llueve.
 */
const VERT = (body: string, head = '') => `varying vec2 vQ; ${head} ${VERT_HEAD} void main(){ vec3 wp=(modelMatrix*vec4(position,1.)).xyz; vP=wp; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; vPeri=.5; ${body} wp=deforma(wp,vec3(0.)); vR=length(vP-uCam); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`;
const FRAG = `uniform float uTime,uNubes,uEyes,uFogD; uniform vec3 uCam,uFogC,uNubeS; varying vec3 vP; varying float vR; varying vec2 vQ; ${NOISE}`;
const mat = (vert: string, frag: string, u: Record<string, THREE.IUniform>, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, ...u } as any, vertexShader: vert, fragmentShader: frag, ...o });
const ALTO = 54, BOCA = 21;

export class Cruce {
  group = new THREE.Group(); private haz = new THREE.Group(); private otro = new THREE.Group(); private uA = { value: 0 }; private uB = { value: 0 }; private uR = { value: 1 }; private hueco: THREE.Mesh; private lluvia: THREE.Mesh; private nubes: THREE.InstancedMesh; private fuera = 0;
  constructor() {
    this.group.add(this.haz, this.otro); this.haz.position.set(POOL6.x, POOL6.y, POOL6.z); this.otro.position.copy(this.haz.position); this.group.visible = false;
    // el haz: tres conos de papel de cometa, uno dentro de otro
    const pos: number[] = [], nor: number[] = [], q: number[] = [], cp: number[] = [], idx: number[] = [], A = 40, H = 22;
    for (let c = 0; c < 3; c++) { const k = [1, 0.68, 0.4][c], b = pos.length / 3; for (let j = 0; j <= H; j++) for (let i = 0; i <= A; i++) { const y = j / H, r = lerp(POOL6.r * 0.92, BOCA * 0.94, y ** 1.15) * k, a = i / A * 6.283; pos.push(Math.cos(a) * r, y * ALTO, Math.sin(a) * r); nor.push(Math.cos(a), 0, Math.sin(a)); q.push(i / A, y); cp.push(c); if (i < A && j < H) { const o = b + j * (A + 1) + i; idx.push(o, o + 1, o + A + 1, o + 1, o + A + 2, o + A + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q, 2)); g.setAttribute('aCapa', new THREE.Float32BufferAttribute(cp, 1)); g.setIndex(idx);
    const luz = new THREE.Mesh(g, mat(VERT('vQ=uv; vCapa=aCapa; vN2=normal;', 'attribute float aCapa; varying float vCapa; varying vec3 vN2;'), `${FRAG} uniform float uA; varying float vCapa; varying vec3 vN2;
      void main(){ vec3 V=normalize(uCam-vP); float f=abs(dot(normalize(vN2),V)); float y=vQ.y; float n=vn(vec2(vQ.x*22.+vCapa*9.,y*2.6-uTime*.10))*.65+vn(vec2(vQ.x*61.+vCapa*3.,y*5.-uTime*.17))*.35; float tira=smoothstep(.50,.56,n);
        float a=(.034+.050*tira+.022*vCapa)*smoothstep(.02,.34,f)*(1.+.7*pow(1.-y,3.))*mix(1.,2.3,smoothstep(20.,120.,vR)); a*=smoothstep(0.,.03,y)*smoothstep(1.,.80,y)*smoothstep(1.2,7.,vR)*mix(.62,1.,exp(-pow(vR*uFogD*.5,1.25)));
        gl_FragColor=vec4(mix(vec3(1.,.52,.26),vec3(1.,.78,.50),clamp(vCapa*.5+.3*y,0.,1.))*a*uA*(1.-uEyes),1.); }`, { uA: this.uA }, { blending: THREE.AdditiveBlending })); luz.renderOrder = 4; this.haz.add(luz);
    // gotas que suben por adentro, como rombos de luz
    const n = 420, rr = rng(61), pa = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pa[i] = rr(); const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.BufferAttribute(pa, 3));
    const gotas = new THREE.Points(gp, mat(`uniform vec2 uRes; varying float vB; ${VERT_HEAD} void main(){ float y=fract(position.y+uTime*(.018+.02*position.z)); float r=mix(${(POOL6.r * 0.8).toFixed(2)},${(BOCA * 0.8).toFixed(1)},pow(y,1.15))*sqrt(position.x); float a=position.z*61.+uTime*(.10+.12*position.x)+y*3.; vec3 wp=modelMatrix[3].xyz+vec3(cos(a)*r,y*${ALTO.toFixed(1)},sin(a)*r); vP=wp; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; vPeri=.5; wp=deforma(wp,vec3(0.)); vR=length(wp-uCam); vec4 q=viewMatrix*vec4(wp,1.); gl_Position=projectionMatrix*q; gl_PointSize=clamp(uRes.y*.10/max(-q.z,.3),max(1.6,uRes.y*.003),uRes.y*.03); vB=smoothstep(0.,.04,y)*smoothstep(1.,.85,y)*(.55+.45*sin(uTime*(1.+position.x)+position.z*50.)); }`,
      `uniform float uA,uEyes; varying float vB; void main(){ vec2 q=abs(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.35,q.x*1.3+q.y); gl_FragColor=vec4(vec3(1.,.80,.52)*a*vB*uA*.9*(1.-uEyes),1.); }`, { uA: this.uA }, { blending: THREE.AdditiveBlending })); gotas.renderOrder = 7; this.haz.add(gotas);
    // el ojo: capas de nube rasgadas, cada una con su agujero; arriba de todas, el amanecer
    const go = new THREE.RingGeometry(0.01, 82, 72, 12); go.rotateX(Math.PI / 2);
    const ojo = new THREE.Mesh(go, mat(VERT('vQ=position.xz;'), `${FRAG} uniform float uA; void main(){ float r=length(vQ),an=atan(vQ.y,vQ.x)+uTime*.012; vec2 u=vec2(cos(an),sin(an));
        vec3 c=mix(vec3(1.5,1.18,.82),vec3(1.05,.72,.62),smoothstep(2.,${BOCA.toFixed(1)},r)); float al=1.;
        for(int i=0;i<6;i++){ float fi=float(i); float th=${(BOCA * 0.62).toFixed(1)}+fi*(6.2+fi*.9)+(vn(u*(2.4+fi*.5)+fi*7.)-.5)*(7.+fi*2.2)+(vn(u*(9.+fi*2.)+fi*3.)-.5)*2.6; vec3 l=mix(mix(vec3(.92,.58,.50),vec3(.40,.34,.52),smoothstep(0.,2.6,fi)),uNubeS*1.15+vec3(.012,.012,.03),smoothstep(2.,4.6,fi)); l*=1.+.55*smoothstep(th+2.2,th,r)/(1.+fi*.45); c*=1.-.26*smoothstep(th-4.,th,r); c=mix(c,l*(.92+.16*vn(vQ*.35+fi*9.)),step(th,r)); }
        al*=smoothstep(80.,56.,r+(vn(u*5.)-.5)*14.); float f=max(exp(-pow(vR*uFogD*.4,1.25)),.72); gl_FragColor=vec4(mix(uFogC,c,f),al*uA*(1.-uEyes)); }`, { uA: this.uA })); ojo.position.y = ALTO; ojo.renderOrder = 1; this.haz.add(ojo);

    // ── del otro lado: nubes de papel hasta donde llega la vista
    const r = rng(17), L: [number, number, number, number, number][] = []; // x, y, z, escala, alto
    for (let i = 0; i < 46; i++) { const a = i * 2.39996 + r() * 0.5, d = 9 + 118 * Math.sqrt((i + 0.5) / 46), s = 13 + r() * 9 + d * 0.07; L.push([Math.sin(a) * d, -45 - r() * 6 + d * 0.05, -Math.cos(a) * d, s, 0.62 + r() * 0.3]); }
    for (let i = 0; i < 15; i++) { const a = -2.5 + 5 * (i / 14) + (r() - 0.5) * 0.24, d = 44 + r() * 66; L.push([Math.sin(a) * d, -22 + r() * 34, -Math.cos(a) * d, 6 + r() * 7, 0.7 + r() * 0.3]); }
    this.nubes = new THREE.InstancedMesh(nubecita(5), M.nubecita, L.length); this.nubes.frustumCulled = false; const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(); L.forEach(([x, y, z, s, h], i) => { m.compose(new THREE.Vector3(x, y, z), qq.setFromEuler(e.set(0, i * 1.7, 0)), new THREE.Vector3(s, s * h, s)); this.nubes.setMatrixAt(i, m); this.nubes.setColorAt(i, col.setRGB(1, 1, 1)); }); this.otro.add(this.nubes);
    // el agujero: papel de cielo roto, y detrás, la tormenta girando
    const gh = new THREE.RingGeometry(0.004, 1, 72, 5); gh.rotateX(Math.PI / 2);
    this.hueco = new THREE.Mesh(gh, mat(VERT('vQ=position.xz;'), `${FRAG} uniform float uB,uR; uniform vec3 uHor,uZen; void main(){ float r=length(vQ)*uR,an=atan(vQ.y,vQ.x); vec2 u=vec2(cos(an),sin(an)); float R=uR*.74; float gi=an+uTime*.05+2.2*(1.-r/uR); vec2 s=vec2(cos(gi),sin(gi))*r*.9; float n=fbm3(s*.55+uTime*.03)+.30*fbm3(s*1.7-uTime*.05);
        vec3 c=vec3(.022,.028,.085); for(int i=0;i<4;i++){ float th=.40+float(i)*.12; float k=smoothstep(th,th+.012,n); c*=1.-.25*smoothstep(th-.06,th,n)*(1.-k); c=mix(c,mix(vec3(.055,.068,.17),vec3(.17,.195,.37),float(i)/3.)*(1.+.2*smoothstep(th+.05,th,n)),k); }
        float gl=pow(max(0.,sin(uTime*.55)),6.); c+=vec3(.42,.44,.85)*gl*.45*smoothstep(R,.0,length(s-vec2(R*.3,-R*.2)));
        c*=.62*(1.-.45*smoothstep(R*.62,R,r)); // la sombra del borde
        // el borde del cielo, rasgado: tres hojas
        float al=1.; for(int i=0;i<3;i++){ float fi=float(i); float th=R*(1.+fi*.085)+(vn(u*(3.+fi)+fi*5.)-.5)*R*.16+(vn(u*(13.+fi*3.)+fi)-.5)*R*.05; vec3 l=mix(vec3(1.05,.98,.92),mix(uHor,uZen,.35)*1.08+.05,fi/2.6); c*=1.-.2*smoothstep(th-R*.05,th,r); c=mix(c,l*(1.+.10*smoothstep(th+R*.03,th,r)),step(th,r)); }
        al=1.-smoothstep(uR*.93,uR*.955,r+(vn(u*4.+9.)-.5)*uR*.10); gl_FragColor=vec4(c,al*uB*(1.-uEyes)); }`, { uB: this.uB, uR: this.uR })); this.hueco.renderOrder = 3; this.hueco.frustumCulled = false; this.otro.add(this.hueco);
    // y la lluvia que cae por él, con el color de la tormenta
    const gl = new THREE.CylinderGeometry(0.62, 0.7, 1, 40, 1, true); gl.translate(0, -0.5, 0);
    this.lluvia = new THREE.Mesh(gl, mat(VERT('vQ=uv;'), `${FRAG} uniform float uB; void main(){ float a=0.; for(int i=0;i<2;i++){ float n=i==0?46.:77.; float q=vQ.x*n,id=floor(q)+float(i)*300.,k=h11(id),y=fract(vQ.y*(3.5+k*2.)+uTime*(.55+.3*k)+k*9.); a+=smoothstep(.5,.14,abs(fract(q)-.5))*smoothstep(0.,.05,y)*smoothstep(.66,.2,y)*step(.2,h11(id+7.))*(i==0?.8:.5); }
        a+=.10; a*=smoothstep(.02,.55,vQ.y)*smoothstep(1.,.985,vQ.y)*smoothstep(1.2,6.,vR); gl_FragColor=vec4(mix(vec3(.40,.46,.72),vec3(.16,.19,.40),vQ.y),min(a,.85)*uB*(1.-uEyes)); }`, { uB: this.uB })); this.lluvia.renderOrder = 5; this.lluvia.frustumCulled = false; this.otro.add(this.lluvia);
    for (const o of [luz, gotas, ojo]) o.frustumCulled = false;
  }

  /** ¿estoy del otro lado? */
  estoy(g: Game) { return g.scene.id === 'corazon' && (g.flags.otro ?? 0) > 0; }
  /** un velo de agua cuando la cabeza pasa la superficie */
  velo(g: Game) { if (g.scene.id !== 'corazon' || g.beat?.id !== 'cruce' || !g.flags.solto) return 0; const f = g.flags.otro ?? 0; return f > 0 ? 1 - smooth(0.05, 1.7, f) : smooth(0.8, 0.1, g.p.y + g.p.eye - POOL6.y); }
  espejo(ver: boolean) { this.haz.visible = ver && !this.fuera; }
  frame(dt: number, g: Game) {
    const nu = g.scene.id === 'nubes', on = g.scene.id === 'corazon' || nu; this.group.visible = on; if (!on) { this.uA.value = 0; return; } this.nubes.visible = !nu; this.otro.position.set(POOL6.x, POOL6.y, POOL6.z);
    if (nu) { // ya abajo, el agujero sigue ahí arriba: la tormenta es del tamaño de un charco, y llueve sólo donde está
      const R = 9.4; this.haz.visible = false; this.otro.visible = g.p.y > 0.5 || g.p.z > -190; this.otro.position.set(0, 58, 9); this.uB.value = 1; this.uR.value = R; this.hueco.scale.set(R, 1, R); this.lluvia.scale.set(R, 60, R); return; }
    const f = g.flags.otro ?? 0; this.fuera = f > 0 ? 1 : 0; this.haz.visible = !f; this.otro.visible = f > 0;
    this.uA.value = ease(this.uA.value, 1, 0.6, dt); this.uB.value = 1; if (!f) return;
    // el agujero se agranda un poco mientras me alejo: no se pierde de vista
    const R = 4.4 + f * 0.55; this.uR.value = R; this.hueco.scale.set(R, 1, R); this.lluvia.scale.set(R, 62, R); this.nubes.rotation.y = f * 0.004;
  }
}
export const luzCumbre = (g: Game) => g.flags.otro ? 0 : clamp(0.9 + 0.1 * Math.sin(g.t * 0.5));
