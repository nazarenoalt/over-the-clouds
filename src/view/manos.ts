import * as THREE from 'three';
import { clamp, ease, lerp, noise, smooth } from '../core/math';
import type { Ev, Game } from '../sim/game';
import { ABRIGO, AMARILLO, branch, hand, handMat, reelGeo } from './rigs';

/**
 * Las manos en primera persona. Lo que hago en el cuento se ve en ellas: agarrar el hilo, apoyar la palma, juntar leña, soltar, crecer.
 * Todas las posiciones están vistas desde los ojos: x a la derecha, y arriba, −z adelante.
 */
type V3 = THREE.Vector3;
interface Pose { p: V3; q: THREE.Quaternion }
type Gesto = 'atar' | 'agarrar' | 'palma' | 'tocar' | 'juntar' | 'dejar' | 'soltar' | 'alzar' | 'acariciar' | 'calzar';
const DUR: Record<Gesto, number> = { atar: 1.9, agarrar: 1.9, palma: 2.1, tocar: 1.5, juntar: 1.5, dejar: 1.9, soltar: 4.6, alzar: 6, acariciar: 2.6, calzar: 8.2 };
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** palma en `w`, codo hacia `e`, el dorso mirando a `d` */
const pose = (w: V3, e: V3, d: V3): Pose => { const z = e.clone().sub(w).normalize(), y = d.clone().addScaledVector(z, -d.dot(z)).normalize(); return { p: w, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v().crossVectors(y, z), y, z)) }; };
const mezcla = (a: Pose, b: Pose, t: number): Pose => ({ p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t) });
/** va, se queda y vuelve */
const ida = (t: number, va: number, hasta: number, fin: number) => smooth(0, va, t) * (1 - smooth(hasta, fin, t));

export class Manos {
  /** cuánto está extendida la mano (el reflejo la imita) */
  /** cuánto se estira cada mano, y si las dos están delante de los ojos: lo copia el reflejo */
  alcanza = 0; alcanzaD = 0; delante = 0; /** dónde está pintada cada mano de mi tamaño */ huella: THREE.Vector3 | null = null;
  /** el carrete ya se fue de la mano y sube con la cometa */
  suelto = 0; private kAnt = new THREE.Vector3();
  private M: Record<'reel' | 'open' | 'izq' | 'puño' | 'reelG' | 'openG' | 'izqG', THREE.Mesh>; private leña = new THREE.Group(); private ramas = 0; private rl: THREE.Mesh; private rv = v();
  private gesto: Gesto | '' = ''; private gt = 0; private T = v(); private sube = 0; private hiloCam = v(0.2, -0.2, -0.45); private tinte = { uTinte: { value: 0 }, uAbrigo: { value: new THREE.Color(ABRIGO) } }; private grande = false; private calor = 0; private mAlta = 0; private mats: THREE.Material[] = [];
  constructor(private cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    // la tinta sube por la manga: el amarillo queda sólo en el borde, como forro
    const mk = handMat({ key: 'tinta', uniforms: this.tinte, fhead: 'uniform float uTinte; uniform vec3 uAbrigo;', frag: 'if(uTinte>.001){ float bo=.50-uTinte*.50+(vn(vec2(atan(vL.x,vL.y)*2.6,vL.z*34.))-.5)*.05; float te=smoothstep(bo-.010,bo+.006,vL.z)*smoothstep(.0565,.0600,vL.z); diffuseColor.rgb=mix(diffuseColor.rgb,uAbrigo*clamp(diffuseColor.r/.92,0.,1.2),te); diffuseColor.rgb*=1.+.5*smoothstep(.012,.0,abs(vL.z-bo))*step(.06,vL.z); }' }), mg = handMat(); this.mats = [mk, mg];
    const m = (coat: number, k: 'carrete' | 'abierta' | 'cerrada', kid: boolean) => { const o = new THREE.Mesh(hand(coat, k, kid), kid ? mk : mg); o.layers.set(1); o.frustumCulled = false; o.visible = false; cam.add(o); return o; };
    this.M = { reel: m(AMARILLO, 'carrete', true), open: m(AMARILLO, 'abierta', true), izq: m(AMARILLO, 'abierta', true), puño: m(AMARILLO, 'cerrada', true), reelG: m(ABRIGO, 'carrete', false), openG: m(ABRIGO, 'abierta', false), izqG: m(ABRIGO, 'abierta', false) };
    // la leña que se va juntando va en el puño izquierdo
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(branch(), mg); b.scale.set(0.62, 0.5, 0.5); b.position.set((i - 1) * 0.02, -0.0135 + (i === 1 ? 0.016 : 0), -0.049 + (i === 2 ? 0.017 : 0)); b.rotation.set(i * 2.1, (i - 1) * 0.09, (i - 1) * 0.07); b.layers.set(1); b.frustumCulled = false; this.leña.add(b); } this.M.puño.add(this.leña);
    this.rl = new THREE.Mesh(reelGeo(), mg); this.rl.visible = false; this.rl.frustumCulled = false; scene.add(this.rl);
  }

  /** dónde empieza el hilo, en el mundo. null: donde estaba atado */
  hilo(g: Game): V3 | null { return this.suelto ? this.rl.position : g.kite.state === 'atado' || this.gesto === 'agarrar' && this.gt < 0.5 ? null : this.hiloCam.clone().applyMatrix4(this.cam.matrixWorld); }

  evento(e: Ev, g: Game) {
    const go = (k: Gesto, x = e.x!, y = e.y!, z = e.z!) => { this.gesto = k; this.gt = 0; this.T.set(x, y, z); };
    if (e.t === 'escena') { this.gesto = ''; this.ramas = 0; this.suelto = 0; this.rl.visible = false; this.grande = false; this.tinte.uTinte.value = 0; }
    if (e.t === 'atar' && Math.hypot(e.x! - g.p.x, e.z! - g.p.z) < 5) go('atar'); if (e.t === 'soltar') go('soltar', 0, 0, 0); if (e.t === 'crecer') go('calzar', 1.75, g.level.ground(1.75, 0.75) + 0.3, 0.75);
    if (this.gesto === 'soltar' || this.gesto === 'calzar') return; const ocupada = this.gesto === 'atar' || this.gesto === 'alzar' || this.gesto === 'agarrar' || this.gesto === 'dejar'; if (e.t === 'palma' && !this.gesto) go('palma');
    if (e.t !== 'tocar') return; const id = e.id ?? '', d = Math.hypot(e.x! - g.p.x, e.z! - g.p.z), f = (e.x! - g.p.x) * -Math.sin(g.p.yaw) + (e.z! - g.p.z) * -Math.cos(g.p.yaw); if (id.startsWith('rama')) this.ramas = Math.min(3, this.ramas + 1);
    if (id === 'tocon') { go('agarrar'); return; } if (ocupada && id !== 'grande') return; if (d > 6.5 || (f < 0.1 && d > 0.9)) { if (id === 'hoguera') this.ramas = 0; return; }
    if (id === 'panel0' && this.huella) go('palma', this.huella.x, this.huella.y, this.huella.z); else if (id.startsWith('panel')) go('palma'); else if (id.startsWith('rama')) go('juntar'); else if (id === 'hoguera') go('dejar'); else if (id === 'grande') go('alzar'); else if (id === 'zorro') go('acariciar'); else if (id !== 'hilo') go('tocar');
  }

  /** la mano va hacia lo que toca, hasta donde da el brazo, sin salirse de la vista */
  private hacia(lado: number, max: number, dx = 0): V3 {
    const c = this.T.clone().applyMatrix4(this.cam.matrixWorldInverse), d = c.length() || 1, L = clamp(d - 0.12, 0.34, max), w = c.multiplyScalar(L / d); w.z = Math.min(w.z, -0.26); const h = -w.z * Math.tan(this.cam.fov * Math.PI / 360), ax = h * this.cam.aspect * 0.72; w.y = clamp(w.y, -h * 0.74, h * 0.6); w.x = clamp(w.x + lado * 0.012 + dx, -ax, ax); return w;
  }

  frame(dt: number, g: Game, t: number) {
    const p = g.p, k = g.kite, asp = clamp(this.cam.aspect / 1.6, 0.45, 1.1), M = this.M; this.gt += dt; if (this.gesto && this.gt > DUR[this.gesto]) { if (this.gesto === 'calzar') this.grande = true; this.gesto = ''; }
    for (const m of this.mats) m.userData.uGlow.value = ease(m.userData.uGlow.value, g.level.def.kind === 'adentro' ? 0.42 : 0, 2, dt); // adentro no hay sol: la mano trae su propia luz
    const G = this.gesto, q = this.gt, big = g.adult > 0.5 && G !== 'calzar' || this.grande; for (const n in M) M[n as keyof typeof M].visible = false;
    const w = p.ground ? clamp(p.speed / 3) : 0, bx = Math.sin(p.bob * Math.PI * 0.5) * 0.014 * w, by = Math.abs(Math.cos(p.bob * Math.PI * 0.5)) * 0.014 * w, br = Math.sin(t * 1.5) * 0.003, sc = big ? 1.12 : G === 'calzar' ? lerp(0.9, 1.1, g.adult) : 0.9; this.sube = ease(this.sube, clamp(-p.vy * 0.008, -0.05, 0.05), 5, dt); const y0 = by + br + this.sube;
    const paso = Math.sin(p.bob * Math.PI), corre = clamp((p.speed - 2.6) / 2); this.mAlta = ease(this.mAlta, w * (g.sit > 0.3 ? 0 : 1), 4, dt); const vaiven = (s: number) => this.mAlta * Math.max(0, s * paso) * lerp(0.13, 0.2, corre);

    // ── derecha: el carrete, o la mano suelta que sólo asoma al caminar
    const tiene = k.state === 'mano' && g.level.def.kind !== 'adentro', dk = v(k.x, k.y, k.z).applyMatrix4(this.cam.matrixWorldInverse).normalize();
    const rC: Pose = { p: v(0.225 * asp + bx, -0.235 + y0, -0.43), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42 + clamp(dk.y, -0.4, 0.8) * 0.45, 0.28 - clamp(dk.x, -0.6, 0.6) * 0.5, -0.12 + noise(t * 1.4, 2) * 0.03 * (1 + g.env.viento * 2))) };
    const caida = (s: number): Pose => { const a = vaiven(s); return pose(v(s * 0.265 * asp, -0.46 + a + this.sube, -0.39 - a * 0.5), v(s * 0.33, -0.66 + a * 0.4, 0.02), v(s * 0.55, 0.62, 0.35)); };
    let R = tiene ? rC : caida(1), rm: 'reel' | 'open' = tiene ? 'reel' : 'open', verR = tiene || this.mAlta > 0.04, alc = 0, ald = 0, del = 0;
    if (G === 'agarrar') { const W = this.hacia(1, 0.6), A = pose(W, v(0.26 * asp, -0.52, -0.04), v(0.25, 1, 0.3)); rm = q < 0.52 ? 'open' : 'reel'; R = q < 0.52 ? mezcla(caida(1), A, smooth(0, 0.42, q)) : mezcla(A, rC, smooth(0.95, 1.85, q)); verR = true; ald = ida(q, 0.4, 0.9, 1.8); }
    if (G === 'atar') { const W = this.hacia(1, 0.58); W.x = Math.max(W.x, -0.05); W.y = Math.min(W.y, -0.16); const A = pose(W, v(0.22 * asp, -0.56, -0.1), v(0.3, 1, 0.3)), e = ida(q, 0.75, 1.0, 1.9); rm = tiene ? 'reel' : 'open'; R = mezcla(tiene ? rC : caida(1), A, e); verR = true; ald = e; } // el carrete queda en la piedra
    if (G === 'alzar') { const W = this.hacia(1, 0.6); const e = ida(q, 0.9, 4.9, 6); R = mezcla(caida(1), pose(W, W.clone().add(v(0.09, -0.40, 0.2)), v(0.1, 0.15, 1)), e); rm = 'open'; verR = true; ald = e; }
    if (G === 'soltar') { // la mano sube, se abre, y el carrete se va para arriba
      const S = pose(v(0.085 * asp, -0.125 + br, -0.45), v(0.25 * asp, -0.52, -0.13), v(0.1, -1, -0.1)), e = ida(q, 0.8, 3.5, 4.6); rm = q < 1 ? 'reel' : 'open'; R = mezcla(q < 1 ? rC : caida(1), S, e); verR = true; ald = e;
      if (q >= 1 && !this.suelto) { this.suelto = 1; this.kAnt.set(k.x, k.y, k.z); this.rl.visible = true; this.rl.position.copy(v(0, 0.012, -0.045).multiplyScalar(sc).applyQuaternion(S.q).add(S.p).applyMatrix4(this.cam.matrixWorld)); this.rl.quaternion.copy(this.cam.quaternion).multiply(S.q); this.rl.scale.setScalar(sc); this.rv.set(0, 0.12, 0); }
    }
    // ── izquierda
    let I = caida(-1), iz: 'izq' | 'puño' = 'izq', verI = !tiene && this.mAlta > 0.04;
    const leña = this.ramas > 0 || G === 'dejar', rL = pose(v(-0.235 * asp - bx, -0.225 + y0, -0.42), v(-0.30 * asp, -0.6, -0.06), v(-0.75, 0.55, 0.35)); if (leña) { I = rL; iz = 'puño'; verI = true; }
    const llano = (W: V3) => pose(W, v(-0.25 * asp, -0.52, -0.02), v(-0.2, 1, 0.3));
    if (G === 'palma') { const W = this.hacia(-1, 0.56, 0.012), e = ida(q, 0.42, 1.45, 2.1); I = mezcla(I, pose(W, W.clone().add(v(-0.085, -0.4, 0.17)), v(-0.08, 0.12, 1)), e); iz = 'izq'; verI = true; alc = Math.max(alc, e); }
    if (G === 'tocar') { const e = ida(q, 0.4, 0.95, 1.5); I = mezcla(I, llano(this.hacia(-1, 0.6)), e); iz = 'izq'; verI = true; alc = Math.max(alc, e); }
    if (G === 'acariciar') { const e = ida(q, 0.5, 1.9, 2.6), W = this.hacia(-1, 0.62); W.x += Math.sin(q * 4.2) * 0.05; W.y += Math.cos(q * 4.2) * 0.012; I = mezcla(I, llano(W), e); iz = 'izq'; verI = true; alc = Math.max(alc, e); }
    if (G === 'juntar') { const e = ida(q, 0.4, 0.62, 1.45); I = mezcla(rL, llano(this.hacia(-1, 0.6)), e); iz = q < 0.42 && this.ramas < 2 ? 'izq' : 'puño'; verI = true; alc = Math.max(alc, e); }
    if (G === 'dejar') { const e = ida(q, 0.55, 1.15, 1.9); I = mezcla(q < 0.9 ? rL : caida(-1), llano(this.hacia(-1, 0.62)), e); iz = q < 0.9 ? 'puño' : 'izq'; verI = true; if (q > 0.9) this.ramas = 0; alc = Math.max(alc, e); }
    { // el fuego al alcance: las dos manos se acercan a calentarse
      const F = g.scene.id === 'refugio' ? -83 : g.scene.id === 'vuelta' ? 0 : null; let c = 0; if (F !== null && !tiene && !G && !leña && (g.flags.fuego ?? 0) > 0.5 && g.adult < 0.25) { const dx = -p.x, dz = F - p.z, d = Math.hypot(dx, dz) || 1; c = smooth(2.8, 2.2, d) * smooth(0.5, 0.78, -(dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / d) * (1 - w) * (g.eyes > 0.3 ? 0 : 1); }
      const k2 = this.calor = ease(this.calor, c, 1.7, dt); if (k2 > 0.02) { const u = smooth(0, 1, k2), H = (s: number) => pose(v(s * (0.125 + Math.sin(t * 0.9) * 0.008) * asp, -0.165 + br + Math.sin(t * 0.9 + s) * 0.006, -0.47 - Math.sin(t * 0.6) * 0.012), v(s * 0.25 * asp, -0.54, -0.07), v(-s * 0.16, 0.8, 0.55)); if (!G) { R = mezcla(R, H(1), u); rm = 'open'; verR = true; } I = mezcla(I, H(-1), u); iz = 'izq'; verI = true; } }
    if (g.trepa > 0.05) { I = mezcla(I, pose(v(-0.13 * asp, -0.12, -0.5), v(-0.25 * asp, -0.52, -0.12), v(-0.1, 0.8, 0.6)), smooth(0.05, 0.5, g.trepa)); iz = leña ? 'puño' : 'izq'; verI = true; alc = Math.max(alc, g.trepa); }
    if (G === 'calzar') { // primero a las botas; después, las dos manos delante de los ojos mientras crecen y la manga se tiñe
      const a = ida(q, 0.5, 1.05, 1.9), b = smooth(1.1, 2.1, q) * (1 - smooth(7, 8.1, q)), gira = Math.sin(clamp((q - 3) / 3.2) * Math.PI) * 0.75;
      const H = (s: number) => { const bajo = llano(this.hacia(s, 0.62, s * 0.075)), ver = pose(v(s * 0.118 * asp, -0.095 + br, -0.44), v(s * 0.205 * asp, -0.5, -0.1), v(-s * Math.sin(gira), 0.2, Math.cos(gira))); return mezcla(mezcla(caida(s), bajo, a), ver, b); };
      R = H(1); I = H(-1); rm = 'open'; iz = 'izq'; verR = verI = true; del = Math.max(a * 0.6, b); this.tinte.uTinte.value = smooth(2.3, 5.9, q);
    } else if (!big) this.tinte.uTinte.value = 0;
    this.alcanza = ease(this.alcanza, alc, 8, dt); this.alcanzaD = ease(this.alcanzaD, ald, 8, dt); this.delante = ease(this.delante, Math.max(del, G ? 0 : this.calor), 8, dt);
    const mr = big ? M[rm === 'reel' ? 'reelG' : 'openG'] : M[rm], ml = big ? M.izqG : M[iz]; mr.visible = verR; ml.visible = verI; mr.position.copy(R.p); mr.quaternion.copy(R.q); mr.scale.setScalar(sc); ml.position.copy(I.p); ml.quaternion.copy(I.q); ml.scale.set(-sc, sc, sc);
    this.leña.children.forEach((b, i) => b.visible = i < this.ramas); this.hiloCam.set(0.045 * sc, 0, -0.064 * sc).applyQuaternion(R.q).add(R.p);
    const libre = k.state === 'ido' || k.state === 'libre'; if (libre && !this.suelto && this.gesto !== 'soltar') { this.suelto = 20; this.kAnt.set(k.x, k.y, k.z); this.rl.visible = true; this.rl.position.set(k.x, k.y - 7, k.z); }
    if (this.suelto && !libre && this.suelto > 3) { this.suelto = 0; this.rl.visible = false; }
    if (this.suelto) { // el carrete se va detrás de la cometa y queda colgando de su hilo
      this.suelto += dt; const K = v(k.x, k.y, k.z); this.rl.position.addScaledVector(v(k.x, k.y, k.z).sub(this.kAnt), smooth(1.6, 3.6, this.suelto)); this.kAnt.copy(K); const l = K.distanceTo(this.rl.position), T = v(k.x + Math.sin(t * 0.7) * 0.9 - k.vx * 0.5, k.y - 7, k.z + Math.cos(t * 0.53) * 0.9 - k.vz * 0.5), s = Math.min(0.16 + (this.suelto - 1) ** 2 * 0.42, 9), d = T.clone().sub(this.rl.position), dl = d.length() || 1;
      if (l > 70) this.rl.position.copy(T); else { this.rv.lerp(d.multiplyScalar(Math.min(s, dl * 1.6) / dl).add(v(0, 0.1, 0)), 1 - Math.exp(-2.2 * dt)); this.rl.position.addScaledVector(this.rv, dt); } this.rl.rotateX(dt * 0.6); this.rl.rotateY(dt * 0.7);
    }
  }
}
