import * as THREE from 'three';
import { ease, rng, smooth } from '../core/math';
import type { Game } from '../sim/game';
import { HOLE } from '../sim/scenes';
import { M } from './flora';
import { cumulo } from './geo';
import { NOISE, U, VERT_HEAD } from './materials';

/**
 * El mar de nubes: copos de papel alrededor del sendero, hasta donde llega la vista.
 * Y el pozo por donde se vuelve: hojas de nube con un agujero en el medio, gotas que caen
 * a la misma velocidad que yo, y las sierras esperando abajo.
 */
const FRAG = `uniform float uTime,uEyes,uFogD; uniform vec3 uCam,uFogC,uHor,uZen,uSunC,uSunD; varying vec3 vP; varying vec2 vQ; ${NOISE}`;
const VERT = `varying vec2 vQ; ${VERT_HEAD} void main(){ vQ=position.xz; vec3 wp=(modelMatrix*vec4(position,1.)).xyz; vP=wp; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; vPeri=.5; vR=length(vP-uCam); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`;
const HOJAS: [number, number, number][] = [[16.7, 4.3, 0], [13.6, 5.2, 1], [10.2, 4.7, 2], [6.4, 6, 3], [2.2, 5.6, 4], [-2.4, 7.4, 5]]; // altura, radio del agujero, cuál

/** un puñado de copos vecinos, tallado fino para verlo de cerca y más simple para verlo de lejos: a esa distancia no se nota */
interface Tramo { fino: THREE.InstancedMesh; simple: THREE.InstancedMesh; x: number; z: number; r: number; cerca: number }

export class Mar {
  group = new THREE.Group(); private pozo = new THREE.Group(); private tramos: Tramo[] = []; private uCae = { value: 0 }; private uA = { value: 0 }; private hecho = false;
  /** se arma recién cuando hace falta */
  private armar(g: Game) {
    this.hecho = true; const R = g.level.def.routes[0], r = rng(23), cerca: number[][] = [], lejos: number[][] = [], borde: number[][] = [];
    // al costado del sendero, apenas más bajos; cada tanto, uno que lo pasa
    for (let s = 1; s < R.len; s += 5.6) for (const k of [-1, 1]) {
      const q = R.at(s), q2 = R.at(s + 1), l = Math.hypot(q2.x - q.x, q2.z - q.z) || 1, isla = q.z < -118, alto = !isla && r() < 0.5, S = 4.6 + r() * 4.6, e = (alto ? S * 1.12 + 0.8 + r() * 3 : S * 0.9 + r() * 6) + (isla ? 5 : 0);
      const x = q.x + (q2.z - q.z) / l * k * (q.w + e), z = q.z - (q2.x - q.x) / l * k * (q.w + e), n = R.near(x, z); if (n.d - n.w < S * (alto ? 1.08 : 0.8)) continue; cerca.push([x, n.y - S * (alto ? 0.26 : 0.66), z, S, 0.8 + r() * 0.3]);
    }
    for (let i = 0; i < 86; i++) { const a = i * 2.39996 + r() * 0.6, d = 28 + 200 * Math.sqrt((i + 0.5) / 86), x = Math.sin(a) * d, z = -96 + Math.cos(a) * d * 1.15, n = R.near(x, z), e = n.d - n.w; if (e < 17) continue; const S = 13 + r() * 9 + e * 0.09; lejos.push([x, n.y - S * 0.5 - r() * 3, z, S, 0.62 + r() * 0.3]); }
    // copos chicos que abultan el borde del sendero: se camina entre ellos
    for (let s = 1; s < R.len; s += 1.35) for (const k of [-1, 1]) {
      const q = R.at(s), q2 = R.at(s + 1), l = Math.hypot(q2.x - q.x, q2.z - q.z) || 1, S = 0.7 + r() * r() * 1.7, e = S * 0.55 - 0.5 + r() * 1.3; if (q.z < -116) break;
      const x = q.x + (q2.z - q.z) / l * k * (q.w + e), z = q.z - (q2.x - q.x) / l * k * (q.w + e); borde.push([x, g.level.floor(x, z) - S * 0.22, z, S, 0.95 + r() * 0.35]);
    }
    // de a tramos: los que quedan a mi espalda no se dibujan, y los de lejos van con menos detalle
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const poner = (L: number[][], celda: number, semilla: number, fino: number, simple: number, umbral: number) => {
      const gs = [cumulo(semilla, fino), cumulo(semilla, simple)], C = new Map<string, number[]>(); L.forEach(([x, , z], i) => { const k = Math.round(x / celda) + ',' + Math.round(z / celda); (C.get(k) ?? C.set(k, []).get(k)!).push(i); });
      for (const ids of C.values()) {
        const [a, b] = gs.map(geo => { const I = new THREE.InstancedMesh(geo, M.cumulo, ids.length); ids.forEach((i, k) => { const [x, y, z, S, h] = L[i]; I.setMatrixAt(k, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, i * 1.9, 0)), new THREE.Vector3(S, S * h, S))); }); I.computeBoundingSphere(); I.boundingSphere!.radius += 6; I.layers.set(1); this.group.add(I); return I; });
        const s = a.boundingSphere!; this.tramos.push({ fino: a, simple: b, x: s.center.x, z: s.center.z, r: s.radius - 6, cerca: umbral });
      }
    };
    [7, 4].forEach((s, k) => poner(cerca.filter((_, i) => i % 2 !== k), 34, s, 6, 3, 16)); poner(lejos, 90, 11, 4, 2, 60); [2, 9].forEach((s, k) => poner(borde.filter((_, i) => i % 2 !== k), 22, s, 5, 2, 9));

    // el pozo
    this.group.add(this.pozo); this.pozo.position.set(HOLE.x, 0, HOLE.z); this.pozo.visible = false;
    const anillo = new THREE.RingGeometry(3, 110, 84, 9); anillo.rotateX(-Math.PI / 2);
    for (const [y, R0, i] of HOJAS) {
      const h = new THREE.Mesh(anillo, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, uI: { value: i }, uR0: { value: R0 } } as any, vertexShader: VERT, fragmentShader: `${FRAG} uniform float uI,uR0; varying float vR;
        void main(){ float r=length(vQ),an=atan(vQ.y,vQ.x)+uI*1.7; vec2 u=vec2(cos(an),sin(an)); float bajo=step(uCam.y,vP.y);
          vec3 claro=mix(vec3(1.04,.93,.84),mix(vec3(.80,.74,.90),vec3(.47,.54,.84),smoothstep(1.5,5.,uI)),smoothstep(0.,3.,uI)), sombra=mix(vec3(.62,.55,.76),vec3(.30,.35,.64),uI/5.); vec3 c=mix(claro,sombra,bajo*.72); float ok=0.;
          for(int k=0;k<4;k++){ float fk=float(k); float th=uR0+fk*(1.5+fk*1.1)+(vn(u*(2.2+fk*.7)+fk*7.+uI*11.)-.5)*(1.9+fk*1.5)+(vn(u*(8.+fk*3.)+fk*3.+uI*5.)-.5)*(.7+fk*.35); if(k==0){ if(r<th) discard; }
            float in1=step(th,r); vec3 l=mix(claro,sombra,.34-fk*.085); l*=1.+.22*smoothstep(th+.28,th,r); c=mix(c*(1.-.24*smoothstep(th-.9,th,r)*(k==0?0.:1.)),mix(l,sombra*(1.+.12*fk),bajo*.78),in1); }
          c*=.94+.12*vn(vQ*.5+uI*9.); float f=exp(-pow(vR*.0095,1.4)); c=mix(mix(uHor,uFogC,.4),c,f); if(uEyes>.001) c=mix(c,vec3(.01,.012,.03),uEyes); gl_FragColor=vec4(c,1.); }` }));
      h.position.y = y; h.frustumCulled = false; this.pozo.add(h);
    }
    // las sierras, desde arriba: hojas de papel una sobre otra
    const disco = new THREE.CircleGeometry(420, 64); disco.rotateX(-Math.PI / 2);
    const valle = new THREE.Mesh(disco, new THREE.ShaderMaterial({ uniforms: { ...U } as any, vertexShader: VERT, fragmentShader: `${FRAG} varying float vR;
      void main(){ vec2 p=vQ*.021; float h=fbm3(p+3.)*.8+fbm3(p*2.7+9.)*.28; float rio=abs(fbm3(p*.8+21.)-.47); h=mix(min(h,.40),h,smoothstep(.012,.085,rio)); /* el río cava su valle: nada lo tapa */ float hh=h*15.; float aw=fwidth(hh),f=fract(hh),k=floor(hh)/15.;
        vec3 c=mix(vec3(.070,.150,.062),vec3(.180,.235,.080),smoothstep(.34,.50,k)); c=mix(c,vec3(.190,.150,.092),smoothstep(.54,.64,k)); c=mix(c,vec3(.40,.30,.24),smoothstep(.68,.80,k)); c*=.72+.42*smoothstep(0.,.9,f); c*=1.+.35*(1.-smoothstep(0.,max(.08,aw*1.5),f));
        c=mix(c,vec3(.45,.56,.82),smoothstep(.016,.008,rio));
        c*=vec3(1.12,.96,.92); float ni=smoothstep(.50,.72,fbm3(p*1.3+uTime*.01+40.)); c=mix(c,uHor,.5*ni); c=mix(mix(uHor,uFogC,.4),c,exp(-pow(vR*.0052,1.5))); if(uEyes>.001) c=mix(c,vec3(.01,.012,.03),uEyes); gl_FragColor=vec4(c,1.); }` }));
    valle.position.y = -62; valle.frustumCulled = false; this.pozo.add(valle);
    // las gotas caen conmigo: casi quietas, alrededor
    const n = 460, pa = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pa[i] = r(); const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.BufferAttribute(pa, 3));
    const gotas = new THREE.Points(gp, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uCae: this.uCae, uA: this.uA } as any,
      vertexShader: `uniform float uCae; uniform vec2 uRes; varying float vB,vH; ${VERT_HEAD} void main(){ float al=18.; float y=mod(position.y*al-uCae*(.86+.28*position.x)-uCam.y,al)-al*.5+uCam.y; float r=.9+7.*sqrt(position.x),a=position.z*6.283*7.; vec3 wp=vec3(modelMatrix[3].x+cos(a)*r,y,modelMatrix[3].z+sin(a)*r); vP=wp; vWN=vec3(0,1,0); vAO=1.; vSeed=0.; vPeri=.5; vR=length(wp-uCam); vec4 q=viewMatrix*vec4(wp,1.); gl_Position=projectionMatrix*q; gl_PointSize=clamp(uRes.y*.20/max(-q.z,.4),2.,uRes.y*.10); vB=smoothstep(.5,1.4,vR)*smoothstep(al*.5,al*.34,abs(y-uCam.y)); vH=position.z; }`,
      fragmentShader: `uniform float uA,uEyes; varying float vB,vH; void main(){ vec2 q=(gl_PointCoord-.5)*2.; q.y=-q.y; float w=q.y>.18?(1.-q.y)/.82:(1.+q.y)/1.18; float d=abs(q.x)/max(.36*w,.001); float a=smoothstep(1.,.82,d)*step(abs(q.y),1.); float vara=smoothstep(.10,.03,abs(q.x))*.35; vec3 c=mix(vec3(.55,.68,1.),vec3(1.,.96,.92),smoothstep(-.3,.5,-q.x)*.6+.35*vH)+vara; gl_FragColor=vec4(c,a*vB*uA*.88*(1.-uEyes)); }` }));
    gotas.frustumCulled = false; gotas.renderOrder = 7; this.pozo.add(gotas);
  }
  /** ya pasé la superficie: el mundo de arriba no se ve más */
  cayendo(g: Game) { return g.scene.id === 'nubes' && g.beat?.id === 'caer-con-la-lluvia' && g.p.y + g.p.eye < 17.3; }
  velo(g: Game) { if (g.scene.id !== 'nubes' || g.beat?.id !== 'caer-con-la-lluvia') return 0; const y = g.p.y + g.p.eye - 17.3; return 0.8 * smooth(0.75, 0.1, y) * smooth(-2.6, -0.2, y); }
  frame(dt: number, g: Game) {
    const on = g.scene.id === 'nubes'; this.group.visible = on; if (!on) return; if (!this.hecho) this.armar(g);
    const c = this.cayendo(g); this.pozo.visible = c; for (const t of this.tramos) { const f = Math.hypot(t.x - g.p.x, t.z - g.p.z) - t.r < t.cerca; t.fino.visible = !c && f; t.simple.visible = !c && !f; } this.uCae.value += 3.5 * dt; this.uA.value = c ? ease(this.uA.value, 1, 1.2, dt) : 0;
  }
}
