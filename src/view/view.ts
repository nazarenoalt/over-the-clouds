import * as THREE from 'three';
import { angDiff, clamp, ease, lerp, noise, smooth } from '../core/math';
import type { Env, Ev, Game } from '../sim/game';
import { CALMA } from '../sim/scenes';
import { Figuras } from './points';
import { bigTree, Grass, M, scatterProps, type Batch } from './flora';
import { cortina, embers, flame, Painting, smoke, Thread, waterfall } from './fx';
import { flower, losa, merge, nubecita, rock, tint, xf } from './geo';
import { Cruce, luzCumbre } from './cruce';
import { Mar } from './mar';
import { Manos } from './manos';
import { LUCES, paper, PULSOS, U } from './materials';
import { Post } from './post';
import { ABRIGO, ADULTO, AMARILLO, bootGeo, bowGeo, branch, charMat, CUERO, cup, firepit, fox, kiteRig, log, NIÑO, pairOf, person, poseFox, posePerson, stump, type Rig } from './rigs';
import { applySky, makeSky, type Light } from './sky';
import { buildTerrain, type TerrainView } from './terrain';
import { Mirror, poolMesh, RINGS, streamMesh, uRing, type PoolView } from './water';
import { Weather } from './weather';

export interface Ajustes { intensidad: number; camara: number; sens: number; volumen: number; calma: boolean }
export interface Calidad { escala: number; pasto: number; hojas: number; lluvia: number; sombra: number; espejo: number; espejoCada: number; puntos: number }
export const CAL_MAX: Calidad = { escala: 1, pasto: 1, hojas: 1, lluvia: 1, sombra: 2048, espejo: 1, espejoCada: 1, puntos: 1 };

const V = () => new THREE.Vector3();
type Emis = { x: number; y: number; z: number; r: number; c: THREE.Color; k: number; f?: (g: Game) => number };

/** la cometa en líneas: borde y varillas, con la misma curva */
const contorno = () => { const T = [0, 0.62, 0], L = [-0.52, 0.16, -0.09], B = [0, -0.78, 0], D = [0.52, 0.16, -0.09], C = [0, 0.16, 0.012], p: number[] = []; for (const [a, b, w] of [[T, L, 0.012], [L, B, 0.012], [B, D, 0.012], [D, T, 0.012], [T, B, 0.007], [L, C, 0.007], [C, D, 0.007]] as [number[], number[], number][]) { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), x = -dy / l * w, y = dx / l * w; p.push(a[0] - x, a[1] - y, a[2], a[0] + x, a[1] + y, a[2], b[0] - x, b[1] - y, b[2], b[0] - x, b[1] - y, b[2], a[0] + x, a[1] + y, a[2], b[0] + x, b[1] + y, b[2]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; };
export class View {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(68, 1, 0.05, 1600); post: Post; q: Calidad = { ...CAL_MAX };
  sun = new THREE.DirectionalLight(0xffffff, 1); hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); li: Light = { amb: 1, top: new THREE.Color(), bot: new THREE.Color(), day: 1 };
  sky = makeSky(); weather = new Weather(); fig = new Figuras(); grass = new Grass(); mirror = new Mirror(); thread = new Thread(); level = new THREE.Group(); terrain!: TerrainView; batches: Batch[] = []; pools: PoolView[] = []; em: Emis[] = [];
  kite: Rig; tail: THREE.InstancedMesh; tp: THREE.Vector3[] = []; kiteMat = paper({ kind: 'cosa', vertexColors: true, side: THREE.DoubleSide, paso: 1.6, glow: 0.12 }); echo: THREE.InstancedMesh; hist: THREE.Matrix4[] = []; histT = 0;
  foxR: Rig; foxMat = charMat(); kidR: Rig; adR: Rig; manos: Manos; cruce = new Cruce(); mar = new Mar(); feet: THREE.Mesh[] = []; feetA: THREE.Mesh[] = []; faldas: THREE.Mesh[] = [];
  paintings: Painting[] = []; anims: ((g: Game, dt: number, t: number) => void)[] = []; private frameN = 0; private roll = 0; private kBig = 1; private lastYaw = 0; private ringI = 0; private pulseI = 0; private deep = 0; t = 0; size = { w: 1, h: 1, dpr: 1 }; private envM: Env | null = null; private foxPh = 0; private photo = false; private shadowD = 0; private kq = new THREE.Quaternion(); fx = V(); fz = V(); fy = V();
  constructor(canvas: HTMLCanvasElement, o: { samples?: number; preserve?: boolean } = {}) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!o.preserve }); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.shadowMap.autoUpdate = false; this.r.toneMapping = THREE.NoToneMapping; this.r.info.autoReset = true;
    this.post = new Post(o.samples ?? 4); this.cam.rotation.order = 'YXZ'; this.cam.layers.set(0); this.cam.layers.enable(1); const sc = this.sun.shadow.camera; sc.left = sc.bottom = -34; sc.right = sc.top = 34; sc.near = 1; sc.far = 190; this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.06; this.sun.shadow.radius = 2;
    for (const l of [this.sun, this.hemi]) { l.layers.enableAll(); } this.scene.add(this.sun, this.sun.target, this.hemi, this.sky, this.weather.group, this.fig.mesh, this.fig.mirror, this.fig.cuerpos, this.grass.mesh, this.thread.mesh, this.level, this.cruce.group, this.mar.group);
    this.sky.layers.enableAll();
    // la cometa, su cola y su estela
    this.kite = kiteRig(this.kiteMat); this.scene.add(this.kite.root); this.tail = new THREE.InstancedMesh(bowGeo(), this.kiteMat, 11); this.tail.frustumCulled = false; const c = new THREE.Color(); for (let i = 0; i < 11; i++) { this.tp.push(V()); this.tail.setColorAt(i, c.setHex(i % 2 ? 0xf6e6c4 : 0xe23c28)); } this.scene.add(this.tail);
    const eg = contorno(); this.echo = new THREE.InstancedMesh(eg, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 14); this.echo.frustumCulled = false; this.echo.renderOrder = 5; for (let i = 0; i < 14; i++) { this.hist.push(new THREE.Matrix4()); this.echo.setColorAt(i, c.setHex(0)); } this.scene.add(this.echo);
    this.foxR = fox(this.foxMat); this.foxR.root.scale.setScalar(0.92); this.scene.add(this.foxR.root); const cm = charMat(), am = charMat(), bm = charMat();
    this.kidR = person(NIÑO, cm, true).layer(2); this.adR = person(ADULTO, am).layer(2); cm.userData.uGlow.value = 0.4; am.userData.uGlow.value = 0.7; for (const R of [this.kidR, this.adR]) for (const m of R.meshes) { m.castShadow = m.receiveShadow = false; m.renderOrder = m === R.meshes[0] ? 50 : 51; if (m === R.meshes[0]) m.onBeforeRender = r => r.clearDepth(); } this.scene.add(this.kidR.root, this.adR.root);
    this.manos = new Manos(this.cam, this.scene); this.scene.add(this.cam);
    const bk = conPierna(bootGeo(AMARILLO, 0xffcf4a, 0xefe4c8, false), 0x3a4668, 0.5), ba = conPierna(bootGeo(CUERO, 0x5a3420, 0x2e211e, true), 0x2b3352, 0.62); for (const [arr, g, s] of [[this.feet, bk, 0.72], [this.feetA, ba, 1.05]] as const) for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(g, bm); m.scale.setScalar(s); m.layers.set(1); this.scene.add(m); arr.push(m); }
    for (const ad of [false, true]) { const m = new THREE.Mesh(falda(ad ? ABRIGO : AMARILLO, ad ? 1.4 : 1), bm); m.layers.set(1); m.visible = false; m.frustumCulled = false; this.scene.add(m); this.faldas.push(m); }
  }

  loadLevel(g: Game) {
    this.level.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry && !(m as any).isInstancedMesh && !m.userData.keep) m.geometry.dispose(); if ((m as any).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); }); this.level.clear(); this.terrain?.hmap.dispose(); this.terrain?.tmap.dispose(); this.paintings.forEach(p => p.tex.dispose()); this.paintings = []; this.anims = []; this.em = []; this.pools = [];
    const L = g.level, T = this.terrain = buildTerrain(L); this.level.add(T.group); this.weather.bind(T); this.grass.bind(T); this.grass.mesh.visible = L.def.kind !== 'adentro';
    const sp = scatterProps(L, T); this.level.add(sp.group); this.batches = sp.batches;
    for (const s of L.def.streams ?? []) this.level.add(streamMesh(s, L.pads.filter(p => Math.abs((L.waterAt(p.x, p.z) ?? -99) - p.y) < 1).slice(0, 5).map(p => ({ x: p.x, z: p.z, r: p.r }))));
    for (const p of L.def.pools ?? []) { const v = poolMesh(p, p.r > 50); this.pools.push(v); this.level.add(v.mesh); }
    this.lvPiedra = L.def.piedra ?? null; this.slab = 0; for (const p of L.pads) this.pad(p, L.def.id === 'corazon');
    if (L.def.id === 'corazon') { const q = L.def.pools![0]; this.emis(q.x, q.y + 7, q.z, 44, 0xffb880, 6.5, luzCumbre); }
    for (const p of L.props) this.prop(p, g, L.def.id);
    this.hist.forEach(m => m.makeScale(0, 0, 0)); const k = g.kite; this.tp.forEach((p, i) => p.set(k.x, k.y - 0.8 - i * 0.2, k.z)); uRing.value.forEach(v => v.z = -99); this.deep = 1 - smooth(0.1, 0.5, T.ao(g.p.x, g.p.z)); this.roll = 0; this.lastYaw = g.p.yaw; this.frameN = 0; U.uPulsoA.value.fill(0);
  }
  private slab = 0; private lvPiedra: readonly number[] | null = null;
  private pad(p: { x: number; z: number; r: number; y: number }, floating: boolean) {
    this.slab++; if (floating) { const g = losa(this.slab % 5), P = (this.lvPiedra ?? [0.25, 0.25, 0.32]) as number[], c = g.attributes.color, m = new THREE.Mesh(g, M.roca), s = p.r * 1.08; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * P[0] * 1.25, c.getY(i) * P[1] * 1.25, c.getZ(i) * P[2] * 1.25); m.scale.set(s, s * 0.9, s); m.position.set(p.x, p.y, p.z); m.rotation.y = this.slab * 1.7; m.castShadow = m.receiveShadow = true; this.level.add(m); return; }
    const g = tint(rock(31 + (this.slab % 5), 0.6, 3), 0xc9bfae), a = g.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i); const q = Math.hypot(a.getX(i), a.getZ(i)); if (y > 0.12) y = 0.12 + (y - 0.12) * 0.06; a.setY(i, y); const c = g.attributes.color, k = smooth(0.02, 0.11, y), v = smooth(0.55, 0.95, q + noise(a.getX(i) * 3 + this.slab, a.getZ(i) * 3) * 0.3) * k * 0.55; c.setXYZ(i, lerp(c.getX(i) * lerp(0.5, 1.1, k), 0.3, v), lerp(c.getY(i) * lerp(0.5, 1.1, k), 0.36, v), lerp(c.getZ(i) * lerp(0.55, 1, k), 0.1, v)); } g.computeVertexNormals();
    const m = new THREE.Mesh(g, M.roca), s = p.r * 1.12; m.scale.set(s, 0.9, s); m.position.set(p.x, p.y - 0.9 * 0.13, p.z); m.rotation.y = this.slab * 1.7; m.castShadow = m.receiveShadow = true; this.level.add(m);
  }
  private emis(x: number, y: number, z: number, r: number, hex: number, k: number, f?: (g: Game) => number) { this.em.push({ x, y, z, r, c: new THREE.Color(hex), k, f }); }
  private put(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0, s = 1) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); o.castShadow = o.receiveShadow = true; this.level.add(o); return o; }
  private prop(p: any, g: Game, id: string) {
    const { x, y, z } = p;
    switch (p.k) {
      case 'hoguera': {
        const f = firepit(); this.put(f.stones, M.cosa, x, y, z); this.put(f.ash, M.cosa, x, y, z); const st = this.put(f.sticks, M.cosa, x, y, z); if (id === 'refugio') st.visible = false;
        const a = flame(), b = flame(0.7, 0.85), e = embers(), h = smoke(1.6, 6, 0, 0.55); for (const o of [a, b, e, h]) { o.mesh.position.set(x, y + 0.05, z); this.level.add(o.mesh); } b.mesh.position.z += 0.12; b.mesh.position.x += 0.1; h.mesh.position.y += 0.9;
        this.anims.push((q, _dt, t) => { const k = q.flags.fuego ?? 0; if (id === 'claro') { a.mesh.visible = b.mesh.visible = e.mesh.visible = false; h.u.uA.value = 0.0; h.mesh.visible = false; return; } st.visible = id !== 'refugio' || !!q.touched('rama0') || q.bi > 1; const w = k * (0.9 + 0.1 * noise(t * 1.3, 3)); a.u.uA.value = w; b.u.uA.value = w * 0.9; e.u.uA.value = k; h.u.uA.value = k * 0.8 * lerp(0.3, 1, smooth(5, 20, Math.hypot(q.p.x - x, q.p.z - z))); a.mesh.visible = b.mesh.visible = e.mesh.visible = h.mesh.visible = k > 0.02; });
        if (id !== 'claro') this.emis(x, y + 0.75, z, id === 'vuelta' ? 13 : 15, id === 'vuelta' ? 0xffa870 : 0xff8a3e, id === 'vuelta' ? 2.4 : 4.6, q => (q.flags.fuego ?? 0) * (id === 'vuelta' ? lerp(0.8, 0.3, smooth(5.8, 6.9, q.env.hora)) : 1) * (0.9 + 0.1 * noise(this.t * 1.7, 1) + 0.06 * noise(this.t * 4, 8))); break;
      }
      case 'botas': { const b = this.put(pairOf(bootGeo(CUERO, 0x5a3420, 0x2e211e, true), 0.13), M.cosa, x, y + 0.01, z, Math.PI + 0.5, 1.5); const w = tint(xf(new THREE.CircleGeometry(0.07, 16), { r: [-Math.PI / 2, 0, 0] }), 0x4c7f86); for (const s of [-1, 1]) { const d = new THREE.Mesh(w, M.flor); d.position.set(s * 0.13, 0.335, s * -0.005 + 0.045); b.add(d); } let wob = 0; this.anims.push((q, dt) => { b.visible = !(q.ending === 'botas' && q.adult > 0.25) && !(q.ending === 'lluvia'); wob = ease(wob, q.hot?.id === 'botas' ? 1 : 0, 3, dt); b.rotation.z = Math.sin(this.t * 3) * 0.012 * wob; }); break; }
      case 'botitas': { const b = this.put(pairOf(bootGeo(AMARILLO, 0xffcf4a, 0xefe4c8, false), 0.12), M.cosa, x, y + 0.01, z, Math.PI + 0.4, 0.98); const fl = new THREE.Group(); for (const [dx, dz, v, s, r] of [[-0.1, 0.05, 1, 0.62, 0.4], [0.12, -0.02, 0, 0.78, 2.6], [0.1, 0.03, 1, 0.55, 4.4]]) { const f = new THREE.Mesh(flower(v), M.flor); f.position.set(dx, 0.2, dz); f.rotation.y = r; f.scale.setScalar(s); fl.add(f); } fl.position.set(x, y, z); fl.rotation.y = Math.PI + 0.4; this.level.add(fl); this.anims.push(q => { b.visible = fl.visible = !!q.flags.botitas; }); break; }
      case 'taza': { this.put(tint(rock(12, 0.5, 2), 0x9d968f), M.roca, x, y + 0.02, z, 0.4, 0.3); this.put(cup(), M.cosa, x, y + 0.145, z, 0.7, 1.35); const v = smoke(0.34, 1.15, 1, 1.15); v.mesh.position.set(x, y + 0.26, z); this.level.add(v.mesh); break; }
      case 'tronco': this.put(log(), M.cosa, x, y, z, p.r ?? 0); break;
      case 'tocon': this.put(stump(), M.cosa, x, y, z, 0.6); break;
      case 'rama': { const b = this.put(branch(), M.cosa, x, y + 0.02, z, p.r ?? 0, 1.35); this.anims.push(q => { b.visible = !q.touched(p.id); }); let ido = 0; this.emis(x, y + 0.5, z, 3.2, 0xffc27a, 0.8, q => { if (q.touched(p.id)) { ido ||= this.t; return 0.9 * (1 - smooth(0.8, 2.4, this.t - ido)); } return q.beat?.id === 'ramas' ? 0.7 + 0.3 * Math.sin(this.t * 1.6) : 0; }); break; }
      case 'remendado': { const k = kiteRig(M.cosa); k.root.position.set(x, y + 0.72, z); k.root.rotation.set(-0.42, 0.95, 0.12); for (const [a, b, h] of [[0.16, 0.05, 0xf6b81c], [-0.15, -0.2, 0x6f86b0], [0.02, 0.34, 0xf6e6c4]]) k.root.children[0].add(new THREE.Mesh(tint(xf(new THREE.PlaneGeometry(0.15, 0.13), { r: [0, 0, a * 3], p: [a as number, b as number, 0.035] }), h as number), M.cosa)); this.level.add(k.root); this.anims.push(q => { k.root.visible = q.kite.state === 'roto'; }); break; }
      case 'arbolazo': { const t = bigTree(); t.position.set(x, y, z); this.level.add(t); break; }
      case 'panel': { const s = tint(rock(8 + p.v, 0.72, 3), 0xa39a96), a = s.attributes.position; for (let i = 0; i < a.count; i++) { let Z = a.getZ(i); if (Z > 0.3) Z = 0.3 + (Z - 0.3) * 0.05; a.setXYZ(i, Math.sign(a.getX(i)) * Math.abs(a.getX(i)) ** 0.7, a.getY(i) * 1.15, Z); } s.computeVertexNormals(); const G = new THREE.Group(); G.position.set(x, y + 1.35, z); G.rotation.y = p.r + Math.PI + (p.r > 0 ? Math.PI : Math.PI); G.rotation.order = 'YXZ'; G.rotation.x = -0.1; const sl = new THREE.Mesh(s, M.laja); sl.scale.set(2.85, 2.25, 1.1); sl.castShadow = sl.receiveShadow = true; G.add(sl);
        const P = new Painting(p.v), cara: number[] = [], ix = s.index?.array, nt = ix ? ix.length : a.count; for (let i = 0; i < nt; i += 3) { const q = [0, 1, 2].map(k => ix ? ix[i + k] : i + k); if (q.every(k => a.getZ(k) > 0.285)) for (const k of q) cara.push((a.getX(k) * 2.85 / 3.66 + 0.5) * 768, (0.5 - (a.getY(k) * 2.25 - 0.03) / 2.44) * 512); } P.recortar(cara); this.paintings.push(P); const pm = paper({ kind: 'cosa', map: P.tex, paso: 0.2, glow: 0.1 }); pm.transparent = true; pm.depthWrite = false; pm.polygonOffset = true; pm.polygonOffsetFactor = -2; const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.66, 2.44, 1, 1), pm); pl.position.set(0, 0.03, 0.385); pl.renderOrder = 1; G.add(pl); this.level.add(G); if (p.v === 0) { G.updateMatrixWorld(true); this.manos.huella = pl.localToWorld(new THREE.Vector3(0, (256 - 392) / 512 * 2.44, 0)); }
        const nx = Math.sin(G.rotation.y), nz = Math.cos(G.rotation.y); this.emis(x + nx * 1.7, y + 2.1, z + nz * 1.7, 8.5, 0xffb262, 2.1, () => 0.42 + P.on * 0.75); this.anims.push((q, dt, t) => { if (Math.hypot(q.p.x - x, q.p.z - z) < 30) P.update(t, q.touched('panel' + p.v) ? 1 : 0, dt); pm.userData.uGlow.value = 0.24 + P.on * 0.42; }); break; }
      case 'hongo': case 'hongoAlto': if (U.uEyes) this.emis(x, y + (p.k === 'hongoAlto' ? 1 : 0.4) * (p.s ?? 1), z, p.k === 'hongoAlto' ? 8 : 5, 0x4fd2cf, p.k === 'hongoAlto' ? 1.1 : 0.55); break;
      case 'flor': this.emis(x, y + 0.5, z, 3, 0xcfe4ff, 0.5, q => q.touched(p.id) ? 1 : 0.0); break;
      case 'botaza': { const b = this.put(bootGeo(0x4d5488, 0x343a68, 0x23274c, true, 2), M.bota, x, y - 0.4, z, Math.PI + p.r, 58); b.castShadow = false; const w = waterfall(6, 19.5, 1); w.position.set(x, 1.2, z + 58 * 0.052); b.updateMatrix(); this.level.add(w); w.position.set(x - Math.sin(p.r) * 2, 0.4, z + 3.2); w.position.z += 0; this.emis(x, 8, z + 12, 26, 0x5a86ff, 1.6); this.emis(x * 0.72, 2.2, z + 9, 15, 0x9fc4ff, 1.3); break; }
      case 'cascada': { const w = waterfall(3.4, 11); w.position.set(x, y - 0.6, z); w.rotation.y = p.r; this.level.add(w); break; }
      case 'nubecita': { const r = p.s ?? 12, alto = 17, c = this.put(nubecita(), M.nubecita, x, y + alto, z, p.r ?? 0, r); c.receiveShadow = false; c.castShadow = false; const l = cortina(r * 0.72, alto + 1.5); l.position.set(x, y - 1.2, z); this.level.add(l); this.anims.push((_q, _dt, t) => { c.position.y = y + alto + Math.sin(t * 0.35) * 0.35; }); break; }
      case 'humo': { const h = smoke(13, 74, 0, 0.95, 1); h.mesh.position.set(x, y + 3, z); this.level.add(h.mesh); break; }
    }
  }

  onEvent(e: Ev, g: Game) {
    const ring = (x: number, z: number, a: number) => { uRing.value[this.ringI++ % RINGS].set(x, z, U.uTime.value, a); }; const pulse = (x: number, y: number, z: number, a: number) => { const i = this.pulseI++ % PULSOS; U.uPulso.value[i].set(x, y, z, 0.2); U.uPulsoA.value[i] = a; };
    if (e.t === 'paso') { if (e.id === 'agua' || g.level.def.kind === 'adentro') ring(e.x!, e.z!, g.level.def.kind === 'adentro' ? 0.8 : 1); pulse(e.x!, e.y!, e.z!, 0.4); }
    if (e.t === 'caer') { ring(g.p.x, g.p.z, 1.6 * (0.4 + (e.v ?? 0))); pulse(g.p.x, g.p.y, g.p.z, 0.5 + (e.v ?? 0)); }
    this.manos.evento(e, g); if (e.t === 'tocar' || e.t === 'palma') { pulse(e.x!, e.y!, e.z!, 1.3); if (e.id === 'charco') ring(e.x!, e.z!, 2); }
    if (e.t === 'rayo' && (e.v ?? 0) >= 1) pulse(e.x!, g.p.y, e.z!, 1.6); if (e.t === 'abrir') pulse(0, 4, -116, 3); if (e.t === 'bandada') this.weather.uBandada.value.set(g.p.x * 0.4, g.p.y, g.p.z, U.uTime.value);
    if (e.t === 'electrizar') pulse(g.kite.x, g.kite.y, g.kite.z, 2);
  }

  resize(w: number, h: number, dpr: number) { this.size = { w, h, dpr }; this.r.setPixelRatio(1); this.r.setSize(Math.round(w * dpr), Math.round(h * dpr), false); this.cam.aspect = w / h; this.cam.fov = w < h ? 82 : 68; this.cam.updateProjectionMatrix(); }

  private applyEnv(e: Env, g: Game) {
    const L = this.li; applySky(e, g.level.def.kind, L, g.level.def.alba); const s = this.sun; s.color.copy(U.uSunC.value); s.intensity = U.uSunI.value * 1.15; this.hemi.color.copy(L.top); this.hemi.groundColor.copy(L.bot); this.hemi.intensity = L.amb * 1.9;
    // adentro de una cueva la niebla es oscura; afuera, del color del cielo
    const d = this.deep; if (d > 0.001 && !this.envM) { U.uFogC.value.lerp(new THREE.Color(0x150e18), d * 0.94); U.uFogD.value = lerp(U.uFogD.value, 0.014, d); }
    U.uFogAlt.value = g.level.def.drop === undefined ? 0 : g.level.def.kind === 'nube' ? 0 : 0.8 * (1 - d); U.uWind.value = e.viento * (1 - g.p.shelter * 0.6); U.uWet.value = e.mojado; U.uGota.value = e.gota; U.uCueva.value = d;
  }

  /** el reloj del dibujo, y lo que ya recorrieron el viento, las nubes y el papel */
  avanza(dt: number) { this.t += dt; U.uTime.value = this.t; U.uCorre.value += dt * U.uFluye.value; U.uSopla.value += dt * U.uWind.value; U.uNubes.value += dt * (1 + U.uStorm.value * 2.5); }
  frame(dt: number, g: Game, a: Ajustes) {
    const p = g.p, k = g.kite, calma = a.calma ? 1 : 0, cam = this.cam; dt = Math.min(dt, 0.1); this.avanza(dt); this.frameN++;
    // ojos: primero se cierran los párpados, después se abre lo de adentro
    const eC = g.eyes, inner = smooth(0.44, 0.56, eC), lid = eC < 0.5 ? smooth(0.02, 0.46, eC) : 1 - smooth(0.54, 0.98, eC); U.uEyes.value = inner;
    const I = a.intensidad * (calma ? 0.3 : 1), boost = 1 + inner * 0.7; U.uResp.value = g.psy.respira * I * boost; U.uFluye.value = g.psy.fluye * I * boost; U.uCurva.value = g.psy.curva * I; U.uSepara.value = g.psy.separa * I * boost; U.uDeshace.value = g.psy.deshace * I;
    U.uPlayer.value.set(p.x, p.y, p.z);

    // cámara
    const C = a.camara * (calma ? 0.25 : 1), bob = p.ground ? Math.sin(p.bob * Math.PI) * 0.035 * clamp(p.speed / 3) * C : 0, side = Math.sin(p.bob * Math.PI * 0.5) * 0.02 * clamp(p.speed / 3) * C; const dy = angDiff(this.lastYaw, p.yaw); this.lastYaw = p.yaw; this.roll = ease(this.roll, clamp(-dy * 1.2, -0.05, 0.05) * C + (p.shelter < 0.4 ? noise(this.t * 0.25, 4) * g.env.viento * 0.018 * C : 0), 3, dt);
    cam.position.set(p.x + Math.cos(p.yaw) * side, p.y + p.eye + bob - p.land * 0.13 * C, p.z - Math.sin(p.yaw) * side); cam.rotation.set(p.pitch - p.land * 0.03 * C, p.yaw, this.roll); cam.updateMatrixWorld(); U.uCam.value.copy(cam.position);

    this.deep = ease(this.deep, 1 - smooth(0.12, 0.6, this.terrain.ao(p.x, p.z)), 1.4, dt); this.envM = null; this.applyEnv(g.env, g);
    // pulsos: el sonido dibujado
    for (let i = 0; i < PULSOS; i++) { const w = U.uPulso.value[i]; w.w += dt * 7.5; U.uPulsoA.value[i] *= Math.exp(-dt * 0.85); }

    this.kiteFrame(dt, g, eC); this.foxFrame(dt, g); this.manos.frame(dt, g, this.t); this.pies(g); for (const f of this.anims) f(g, dt, this.t); this.cruce.frame(dt, g); this.mar.frame(dt, g); const otro = this.cruce.estoy(g) || this.mar.cayendo(g); this.level.visible = !otro; this.grass.mesh.visible = !otro && g.level.def.kind !== 'adentro';
    const lento = g.scene.id === 'bajada' ? 0.93 * smooth(-118, -90, p.z) * 1 : 0, jir = clamp((g.level.def.kind === 'nube' ? smooth(0.12, 0.9, g.env.niebla) * 1.2 : g.scene.id === 'corazon' || g.scene.id === 'cornisa' ? g.env.tormenta * 0.7 : 0) * (1 - p.shelter));
    this.weather.update(dt, { gota: g.scene.id === 'bajada' ? Math.max(g.env.gota, 0.34 * lento) : g.env.gota, eyes: eC > 0.5 ? inner : 0, lento, jirones: jir, bolts: g.bolts, cometa: k, ground: (x, z) => g.level.ground(x, z), calma, detail: this.q.lluvia });
    this.fig.drawn = Math.floor(this.fig.n * this.q.puntos); this.fig.update(dt, g, (0.55 + 0.45 * a.intensidad) * (calma ? 0.8 : 1), 1);
    this.lights(g, dt);

    // detalle según calidad
    U.uHoja.value = 1 / Math.sqrt(this.q.hojas); this.grass.geo.instanceCount = Math.floor(this.grass.max * this.q.pasto); const reachD = 3.4 / U.uFogD.value; for (const b of this.batches) { const d = b.c.distanceTo(cam.position); b.mesh.visible = d < b.far && d - b.mesh.boundingSphere!.radius < reachD; if (b.leaf) b.mesh.geometry.setDrawRange(0, Math.floor(b.full * this.q.hojas / 6) * 6); }
    // sombra: sigue al jugador en pasos de un texel, para que no tiemble
    const S = this.sun, sm = this.q.sombra; S.castShadow = sm > 0; if (sm > 0) { if (S.shadow.mapSize.x !== sm) { S.shadow.mapSize.set(sm, sm); S.shadow.map?.dispose(); S.shadow.map = null as any; } } const d = U.uSunD.value, tx = 68 / Math.max(sm, 512), fx = p.x - Math.sin(p.yaw) * 14, fz = p.z - Math.cos(p.yaw) * 14; S.target.position.set(Math.round(fx / tx) * tx, Math.round(p.y / tx) * tx, Math.round(fz / tx) * tx); S.position.copy(S.target.position).addScaledVector(d, 95); S.target.updateMatrixWorld(); S.updateMatrixWorld();

    const r = this.r, w = this.size.w * this.size.dpr * this.q.escala, h = this.size.h * this.size.dpr * this.q.escala; this.post.size(w, h); U.uRes.value.set(this.post.main.width, this.post.main.height);
    if (!otro) this.mirrors(g, a, dt); r.shadowMap.needsUpdate = sm > 0; r.setRenderTarget(this.post.main); r.render(this.scene, cam);
    const o = this.post.out.uniforms; o.uLid.value = lid; const vb = this.mar.velo(g), va = Math.max(vb, this.cruce.velo(g)), vn = va > g.veil ? (vb ? 'agua' : 'alba') : g.leaving ? g.scene.salida ?? g.scene.veil : g.scene.veil; o.uVelo.value = Math.max(smooth(0, 1, g.veil), va); (o.uVeloC.value as THREE.Color).setHex(vn === 'negro' ? 0x0c0a14 : vn === 'blanco' ? 0xe9e4e6 : vn === 'alba' ? 0xeebfa4 : vn === 'agua' ? 0x7f8fc9 : 0xefe2c6); o.uTime.value = this.t; o.uAsp.value = cam.aspect; o.uCalma.value = calma;
    const nite = 1 - this.li.day; o.uBrillo.value = lerp(1, 1.75, this.deep) * lerp(1, 1.42, nite * (g.level.def.kind === 'adentro' ? 0.6 : 1)) * lerp(1, 1.15, g.env.tormenta); this.post.finish(r);
  }

  private mirrors(g: Game, a: Ajustes, dt: number) {
    let best: PoolView | null = null, bd = 34; const p = g.p, cam = this.cam; for (const v of this.pools) { const d = v.def.r > 50 ? 0 : Math.hypot(v.def.x - p.x, v.def.z - p.z); if (d < bd) { bd = d; best = v; } v.mesh.visible = v.def.r > 50 || d < 60; }
    if (!best) return; const md = best.def.mirror, H = Math.round(clamp(this.post.main.height * this.q.espejo * (best.def.r > 50 ? 1 : 0.8), 160, 1100)), W = Math.round(H * cam.aspect); best.u.uDrops.value = md === 'tormenta' ? 0.92 : md === 'niño' && g.level.def.kind === 'adentro' ? 0 : md === 'sol' ? 0.04 : g.level.def.kind === 'cueva' ? 0.12 : g.env.gota * 0.95; best.u.uBrillo.value = md === 'sol' ? 1.25 : g.level.def.kind === 'cueva' ? 1.5 : 1;
    const need = this.frameN % this.q.espejoCada === 0 || this.frameN < 4; this.mirror.resize(W, H); best.u.tMir.value = this.mirror.rt.texture;
    this.mirror.aim(cam, best.def.y); this.fig.ojo2.copy(this.mirror.cam.position); (best.u.mMir.value as THREE.Matrix4).copy(this.mirror.tex); if (!need) return;
    // cada charco guarda su propio cielo
    let env = g.env; if (md === 'tormenta') env = { ...env, tormenta: 0.92, hora: g.level.def.kind === 'nube' ? 20.4 : 19.0, frente: 1, niebla: 0.35, gota: 1, mojado: 1, viento: 0.8 }; if (md === 'sol') env = { ...env, ...CALMA };
    const own = env !== g.env, big = best.def.r > 50, D = best.def, ox = p.x - D.x, oz = p.z - D.z, od = Math.hypot(ox, oz) || 1; this.envM = own ? env : null; if (own) { this.applyEnv(env, g); U.uWet.value = env.mojado; if (md === 'sol') U.uCubre.value = 0.2; }
    const kid = this.kidR.root, ad = this.adR.root, grown = g.scene.id === 'vuelta' && g.ending === 'botas' && g.adult > 0.62; kid.visible = !grown && !big; ad.visible = grown;
    // La figura del charco no es un reflejo del todo: está parada del otro lado, derecha, y me mira.
    const F = grown ? ad : kid, R = grown ? this.adR : this.kidR; const salta = g.ending === 'lluvia'; if (!big) this.delOtroLado(F, D, salta ? 2.25 : grown ? 1.92 : 1.36, dt, best.u.uFaz.value, salta ? -0.1 : 0.2); else best.u.uFaz.value.w = 0; if (salta) { posePerson(R, 'salta', this.t); R.animo(false); } else if (p.speed > 0.5) posePerson(R, 'camina', this.t * 0.8); else posePerson(R, 'quieto', this.t, { hand: Math.max(g.kite.state === 'mano' || g.scene.id === 'claro' ? 1 : 0, this.manos.alcanzaD), reach: this.manos.alcanza, ver: this.manos.delante > 0.02 ? this.manos.delante : 0 }); R.animo(g.scene.id === 'claro');
    const mc = this.mirror.cam, cp = U.uCam.value.clone(), fl = U.uFlash.value.w, rg = this.weather.uCant.value, vis = [this.weather.rain.visible, this.weather.splash.visible, this.weather.wisps.visible, this.grass.mesh.visible, this.sky.visible]; U.uCam.value.copy(mc.position); this.weather.splash.visible = false; if (!big) this.grass.mesh.visible = false; this.weather.wisps.visible = false; if (own) { this.weather.uCant.value = env.gota; this.weather.rain.visible = env.gota > 0; if (md === 'sol') U.uFlash.value.w = 0; }
    const pv = this.pools.map(v => v.mesh.visible); this.pools.forEach(v => v.mesh.visible = false); const luces = [this.fig.mesh.visible, this.fig.cuerpos.visible]; if (md === 'sol') { this.fig.mesh.visible = this.fig.cuerpos.visible = false; this.cruce.espejo(false); } this.r.shadowMap.needsUpdate = false; this.r.setRenderTarget(this.mirror.rt); this.r.render(this.scene, mc); this.pools.forEach((v, i) => v.mesh.visible = pv[i]); [this.fig.mesh.visible, this.fig.cuerpos.visible] = luces; this.cruce.espejo(true);
    [this.weather.rain.visible, this.weather.splash.visible, this.weather.wisps.visible, this.grass.mesh.visible, this.sky.visible] = vis; this.weather.uCant.value = rg; U.uCam.value.copy(cp); U.uFlash.value.w = fl; kid.visible = ad.visible = false; if (own) { this.envM = null; this.applyEnv(g.env, g); }
  }

  private gaze = { a: 0, b: 0 };
  /** ubica la figura detrás de la superficie, como si el charco fuera una ventana, y la espeja para que la vea la cámara del agua */
  private delOtroLado(F: THREE.Object3D, D: PoolView['def'], alto: number, dt: number, faz: THREE.Vector4, cara: number) {
    const c = this.cam.position, h = Math.max(0.3, c.y - D.y), ox = D.x - c.x, oz = D.z - c.z, od = Math.hypot(ox, oz), r = D.r * 0.95, a1 = od > r ? Math.atan2(h, od - r) : Math.PI - Math.atan2(h, r - od), a2 = Math.atan2(h, od + r), H = Math.min((a1 - a2) * 0.86, 0.66), dir = new THREE.Vector3(); this.cam.getWorldDirection(dir);
    // acompaña la mirada, sin salirse del agua
    const mira = Math.asin(clamp(-dir.y, -1, 1)), el = clamp(mira, a2 + H * 0.56, Math.max(a2 + H * 0.56, Math.min(a1 - H * 0.5, 1.45))), az0 = Math.atan2(ox, oz), lim = Math.atan2(r * 0.55, Math.max(od, 0.4)), az = az0 + clamp(angDiff(az0, Math.atan2(dir.x, dir.z)), -lim, lim) * smooth(0.1, 0.5, od);
    this.gaze.a = ease(this.gaze.a, el, 5, dt); this.gaze.b += angDiff(this.gaze.b, az) * (1 - Math.exp(-5 * dt)); const e = Math.abs(this.gaze.a - el) > 0.7 ? this.gaze.a = el : this.gaze.a, b = Math.abs(angDiff(this.gaze.b, az)) > 0.9 ? this.gaze.b = az : this.gaze.b;
    const ray = new THREE.Vector3(Math.sin(b) * Math.cos(e), -Math.sin(e), Math.cos(b) * Math.cos(e)), up = new THREE.Vector3(Math.sin(b) * Math.sin(e), Math.cos(e), Math.cos(b) * Math.sin(e)), side = new THREE.Vector3().crossVectors(ray, up), dist = Math.hypot(h, od + r) * 1.2 + 0.4, s = 2 * dist * Math.tan(H / 2) / (alto * 0.66);
    // de cara a mí, como en un espejo: mi derecha es su derecha en pantalla
    const o = c.clone().addScaledVector(ray, dist).addScaledVector(up, -alto * s * 0.67), q = ray.clone().multiplyScalar(dist).addScaledVector(up, alto * s * cara).normalize(), m = new THREE.Matrix4().makeBasis(side.multiplyScalar(s), up.multiplyScalar(s), ray.clone().multiplyScalar(s)).setPosition(o);
    faz.set(q.x, q.y, q.z, (0.15 * alto * s) / dist);
    F.matrixAutoUpdate = false; F.matrix.set(1, 0, 0, 0, 0, -1, 0, 2 * D.y, 0, 0, 1, 0, 0, 0, 0, 1).multiply(m); F.matrixWorldNeedsUpdate = true;
  }

  private kiteFrame(dt: number, g: Game, eC: number) {
    const k = g.kite, R = this.kite.root, t = this.t, cam = this.cam; R.visible = this.tail.visible = k.state !== 'roto' && g.level.def.kind !== 'adentro'; const big = this.kBig = ease(this.kBig, k.state === 'ido' || k.state === 'libre' ? 2.6 : 1, this.frameN < 3 ? 99 : 0.5, dt); if (!R.visible) { this.thread.mesh.visible = this.echo.visible = false; return; }
    const at = k.state === 'atado', an = g.flags, hx = at ? an.ax : g.p.x, hy = at ? an.ay : g.p.y + 1, hz = at ? an.az : g.p.z; this.fz.set(hx - k.x, hy - k.y, hz - k.z).normalize(); this.fz.y *= 0.55; this.fz.normalize(); this.fy.set(0, 1, 0); this.fx.crossVectors(this.fy, this.fz).normalize(); this.fy.crossVectors(this.fz, this.fx); const m = new THREE.Matrix4().makeBasis(this.fx, this.fy, this.fz), q = new THREE.Quaternion().setFromRotationMatrix(m), ro = noise(t * 0.8, 5) * (0.18 + g.env.viento * 0.3) - (k.vx * this.fx.x + k.vz * this.fx.z) * 0.1; q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), clamp(ro, -0.8, 0.8))).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), noise(t * 1.7, 9) * 0.14 * (0.4 + g.env.viento))); this.kq.slerp(q, 1 - Math.exp(-7 * dt)); R.position.set(k.x, k.y, k.z); R.quaternion.copy(this.kq); R.scale.setScalar(big);
    this.kiteMat.userData.uGlow.value = 0.16 + k.lit * 0.95 + this.deep * 0.45 + (1 - this.li.day) * 0.22; R.updateMatrixWorld();
    // cola: cada moño persigue al anterior
    const m4 = new THREE.Matrix4(), base = V().set(0, -0.8, 0).applyMatrix4(R.matrixWorld), L = 0.27 * big; let pr = base; const gy = at ? g.level.ground(k.x, k.z) + 0.05 : 0, dq = new THREE.Quaternion(), up = new THREE.Vector3(0, -1, 0), dir = V(), sc = new THREE.Vector3(big, big, big);
    this.tp.forEach((q2, i) => { q2.y -= dt * 1.3; q2.x += Math.sin(t * 2.6 - i * 0.7) * dt * (0.35 + g.env.viento * 1.4); q2.z += Math.cos(t * 2.1 - i * 0.6) * dt * (0.2 + g.env.viento * 1.1) + g.env.viento * dt * 0.5; if (at) q2.y = Math.max(q2.y, gy); dir.copy(q2).sub(pr); const l = dir.length() || 1; if (l > L * 6) { q2.copy(pr); q2.y -= L; } else q2.copy(pr).addScaledVector(dir, L / l); dq.setFromUnitVectors(up, dir.copy(q2).sub(pr).normalize()); const tw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 0.8 + i); m4.compose(q2, dq.multiply(tw), sc); this.tail.setMatrixAt(i, m4); pr = q2; }); this.tail.instanceMatrix.needsUpdate = true;
    // hilo
    const show = k.state === 'mano' || k.state === 'atado' || this.manos.suelto > 0; this.thread.mesh.visible = show; if (show) { const kp = V().set(0, 0.16, 0).applyMatrix4(R.matrixWorld); if (k.state === 'mano') { const E = kp.clone().applyMatrix4(cam.matrixWorldInverse), ex = Math.max(0, E.z + 2); if (ex > 0) { E.z -= ex; E.y += ex * 1.2; kp.copy(E.applyMatrix4(cam.matrixWorld)); } } /* si la cometa quedó a mi espalda, el hilo pasa por arriba del hombro, no por encima de la mano */ const h = this.manos.hilo(g) ?? V().set(an.ax ?? 0, an.ay ?? 0, an.az ?? 0); this.thread.u.uLit.value = k.lit; this.thread.set(h.x, h.y, h.z, kp.x, kp.y, kp.z, 0.1 * (1 - clamp(k.tension)), cam.position, Math.tan(cam.fov * Math.PI / 360) / Math.max(200, this.post.main.height) * 1.3); }
    // estela: su dibujo, sólo las varillas y el borde, que se queda atrás y se enfría de rojo a dorado
    const st = Math.max(k.lit * 0.9, 0.7 * smooth(0.42, 0.85, U.uFluye.value)) * (g.p.shelter > 0.9 || at ? 0.4 : 1); this.echo.visible = st > 0.01; this.histT += dt; if (this.histT > 0.27) { this.histT = 0; this.hist.unshift(this.hist.pop()!.copy(R.matrixWorld)); } const cc = new THREE.Color(); for (let i = 0; i < 14; i++) { this.echo.setMatrixAt(i, this.hist[i]); const f = Math.max(0, 1 - i / 7) ** 1.3 * st; { const u = Math.min(1, i / 6); cc.setRGB(f, f * lerp(0.13, 0.62, u), f * lerp(0.08, 0.2, u)); } this.echo.setColorAt(i, cc); } this.echo.instanceMatrix.needsUpdate = true; this.echo.instanceColor!.needsUpdate = true;
  }
  private pies(g: Game) {
    const p = g.p, ad = g.adult > 0.25, w = p.ground ? clamp(p.speed / 3) : 0;
    // pies: se ven al mirar abajo
    const F = ad ? this.feetA : this.feet; for (const f of ad ? this.feet : this.feetA) f.visible = false; const vis = p.pitch < -0.35 && g.sit < 0.5 && !g.carry; F.forEach((f, i) => { f.visible = vis; const s = i ? 1 : -1, ph = p.bob * Math.PI + (i ? Math.PI : 0), st = Math.sin(ph) * 0.17 * w, li = Math.max(0, Math.cos(ph)) * 0.09 * w, a = 0.095 * (ad ? 1.35 : 1), cs = Math.cos(p.yaw), sn = Math.sin(p.yaw), fw = (ad ? 0.27 : 0.17) + st; const x = p.x + cs * s * a - sn * fw, z = p.z - sn * s * a - cs * fw; f.position.set(x, p.y + li + (p.ground ? 0 : 0.05), z); f.rotation.set(0, p.yaw, 0); });
    this.faldas.forEach((f, i) => { f.visible = vis && !!i === ad; if (!f.visible) return; const at = ad ? 0.15 : 0.13, v = Math.sin(p.bob * Math.PI) * 0.03 * w; f.position.set(p.x + Math.sin(p.yaw) * at, p.y + Math.abs(v) * 0.4, p.z + Math.cos(p.yaw) * at); f.rotation.set(0, p.yaw, v * 1.6); });
  }
  private foxPose = ''; private foxGira = 0; private foxGiro = 0;
  private foxFrame(dt: number, g: Game) {
    const f = g.fox, R = this.foxR; R.root.visible = f.on; this.grass.u.uZorro.value.set(f.x, f.z, !f.on ? 0.01 : f.pose === 'echado' || f.pose === 'duerme' ? 2.1 : f.pose === 'sentado' ? 1.5 : 0.7); if (!f.on) return; const to = Math.atan2(-(g.p.x - f.x), -(g.p.z - f.z));
    // se echa de costado a quien mira: así se le ve el lomo, la cola y la cara
    if (f.pose !== this.foxPose) { this.foxPose = f.pose; this.foxGira = f.pose === 'echado' ? angDiff(f.yaw, to + (f.mira !== null && angDiff(to, f.mira) < 0 ? -1.15 : 0.95)) : f.pose === 'sentado' && f.mira === null ? 0.62 : 0; } this.foxGiro = ease(this.foxGiro, this.foxGira, f.pose === 'echado' || f.pose === 'sentado' ? 3 : 6, dt); const yaw = f.yaw + this.foxGiro;
    R.root.position.set(f.x, f.y, f.z); R.root.rotation.y = yaw; this.foxPh += dt * clamp(f.sp / 2.7, 0, 1.6); const look = f.mira === null || f.pose === 'echado' ? clamp(angDiff(yaw, to), -0.9, 0.9) * (f.mira === null ? 1 : 0.45 + 0.4 * Math.sin(this.t * 0.35)) : 0;
    if (f.pose === 'salta' && f.sp < 1) poseFox(R, 'salta', this.t, 4); else if (f.sp > 3.4) poseFox(R, 'corre', this.foxPh, f.sp); else if (f.sp > 0.25) poseFox(R, 'camina', this.foxPh, f.sp); else poseFox(R, f.pose === 'salta' ? 'pie' : f.pose, this.t, 1, look * 0.8); const w = 1 - f.wet * 0.42; this.foxMat.color.setRGB(w, w, w * 1.03);
  }
  private lights(g: Game, dt: number) {
    const L = U.uLuz.value, C = U.uLuzC.value, p = g.p, k = g.kite; L[0].set(k.x, k.y, k.z, 13); C[0].setHex(0xffb482).multiplyScalar(k.state === 'mano' && g.level.def.kind !== 'adentro' ? 0.12 + this.deep * 0.62 + k.lit * 2.1 : 0);
    // la vista se acostumbra: un resplandor muy tenue alrededor
    const haz = g.scene.id === 'corazon' && g.flags.solto ? 1 : 0; L[1].set(p.x + Math.sin(p.yaw) * 0.7 * haz, p.y + 1.6 - haz * 0.5, p.z + Math.cos(p.yaw) * 0.7 * haz, 11); C[1].setHex(haz ? 0xffe0c0 : 0x8fa0d8).multiplyScalar(haz ? 0.85 : this.deep * 0.55 + (1 - this.li.day) * 0.3); // en la cumbre, la luz que baja por el agujero me da en las manos
    const f = this.fig; if (f.alpha > 0.02 && f.shape !== 'gigante' && f.shape !== 'arriba') { L[2].set(f.center.x, f.center.y, f.center.z, f.shape === 'dos' ? 7 : 24); C[2].setHex(f.shape === 'grande' ? lerp(0, 1, g.flags.levanta ?? 0) > 0.5 ? 0xffa868 : 0x6f92ff : 0xff9a58).multiplyScalar(f.alpha * (f.shape === 'dos' ? 0.7 : 2.4)); } else C[2].setRGB(0, 0, 0);
    const near: { d: number; e: Emis; k: number }[] = []; for (const e of this.em) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d > 48) continue; const q = e.f ? e.f(g) : 1; if (q > 0.01) near.push({ d: d - e.k * 5, e, k: q }); } near.sort((a, b) => a.d - b.d); const n = LUCES - 3, lim = near[n]?.d ?? 60; for (let i = 0; i < n; i++) { const q = near[i]; if (!q) { C[3 + i].setRGB(0, 0, 0); continue; } L[3 + i].set(q.e.x, q.e.y, q.e.z, q.e.r); C[3 + i].copy(q.e.c).multiplyScalar(q.e.k * q.k * clamp((lim - q.d) / 2.5)); }
  }
}
/** la bota con la pierna que sube hacia mí */
function conPierna(b: THREE.BufferGeometry, hex: number, alto: number) {
  const n = 9, m = 12, g = new THREE.CylinderGeometry(1, 1, 1, n * 2, m, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 0.5, r = lerp(0.05, 0.074, v) * (1 + 0.05 * Math.sin(v * 34 + Math.atan2(p.getX(i), p.getZ(i)) * 2)); p.setXYZ(i, p.getX(i) * r, 0.29 + v * alto, 0.045 + v ** 1.5 * 0.42 + p.getZ(i) * r); } g.computeVertexNormals();
  return merge([b.clone(), tint(g, hex)]);
}
/** el impermeable visto desde arriba: hombros, pecho y el borde con sus pliegues */
function falda(hex: number, k: number) {
  const H: [number, number][] = [[0.196, 0.415], [0.199, 0.425], [0.19, 0.44], [0.176, 0.55], [0.15, 0.68], [0.132, 0.78], [0.125, 0.85], [0.09, 0.9], [0.001, 0.915]], g = new THREE.LatheGeometry(H.map(([r, y]) => new THREE.Vector2(r * k ** 0.7, y * k)), 40), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) / k, z = p.getZ(i), a = Math.atan2(x, -z), q = 1 + 0.055 * Math.sin(a * 7 + Math.sin(y * 9)) * smooth(0.8, 0.45, y); p.setXYZ(i, x * q, p.getY(i), z * q * 0.86); } g.computeVertexNormals();
  return tint(g, hex, (_x, y) => (y / k < 0.43 ? 0.72 : 1) * lerp(0.82, 1, smooth(0.42, 0.7, y / k)));
}
