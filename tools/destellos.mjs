// Mide si alguna escena parpadea: mira de cerca, cuadro por cuadro, el principio de cada momento y lo que pasa después de cada rayo.
// Un destello es una subida y una bajada fuertes (10 % o más) en poco tiempo sobre buena parte de la pantalla.
//   node tools/destellos.mjs            node tools/destellos.mjs --momentos=6:subir:20
import { createRequire } from 'node:module'; import { readFileSync, existsSync } from 'node:fs'; import { resolve } from 'node:path'; import { build } from 'vite';
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).slice(k.length + 3), html = resolve(arg('html', 'dist/index.html')), N = +arg('navegadores', 4);
if (!existsSync(html)) { console.error('Falta ' + html + ': primero npm run build'); process.exit(1); }
const cola = arg('momentos', '3:arriba:14,4:baja-el-rayo:9,6:subir:14,6:cumbre:16,5:la-nube-se-abre:12,7:del-otro-lado:10,6:cruce:13,7:caer-con-la-lluvia:7,1:primeras-gotas:12,0:tira:8').split(',').map(x => x.split(':'));
let pw; try { pw = await import('playwright'); } catch { pw = createRequire('/')('playwright'); } const { chromium } = pw.default ?? pw; let mal = 0;
await build({ configFile: false, logLevel: 'error', build: { outDir: '.tmp/bots', emptyOutDir: true, minify: false, lib: { entry: 'test/bots.ts', name: '__bots', formats: ['iife'], fileName: () => 'bots.js' } } });
await Promise.all(Array.from({ length: N }, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 192, height: 108 } });
  await p.goto('file://' + html + '?foto=1'); await p.waitForFunction(() => window.__ag, null, { timeout: 60000 }); await p.addScriptTag({ content: readFileSync('.tmp/bots/bots.js', 'utf8') });
  for (let m; (m = cola.shift());) {
    const r = await p.evaluate(({ i, tramo, segs }) => {
      const A = window.__ag, w = window.__bots.walker({ end: 'botas', suelta: i === 6 }); A.start(i, i > 6 ? { solto: 1 } : {}); A.view.q = { escala: 1, pasto: 0.15, hojas: 0.5, lluvia: 0.6, sombra: 0, espejo: 0.3, espejoCada: 2, puntos: 0.6 }; for (let n = 0; A.g.beat.id !== tramo && n < 20000; n++) A.step(1 / 30, w(A.g, 1 / 30));
      const c = document.createElement('canvas'); c.width = 32; c.height = 18; const x = c.getContext('2d', { willReadFrequently: true }), T = []; let rayos = 0, S = [], quedan = 40; const ev = A.view.onEvent.bind(A.view); A.view.onEvent = (e, g) => { if (e.t === 'rayo' && rayos < 3) { rayos++; quedan = Math.max(quedan, 40); } ev(e, g); };
      for (let k = 0; k < segs * 30; k++) { A.step(1 / 30, w(A.g, 1 / 30)); if (quedan <= 0) { if (S.length) { T.push(S); S = []; } if (k % 10 === 0) A.draw(1 / 30); continue; } quedan--; A.draw(1 / 30); x.drawImage(A.view.r.domElement, 0, 0, 32, 18); const d = x.getImageData(0, 0, 32, 18).data, l = new Float32Array(576); for (let q = 0; q < 576; q++) { const f = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; l[q] = 0.2126 * f(d[q * 4]) + 0.7152 * f(d[q * 4 + 1]) + 0.0722 * f(d[q * 4 + 2]); } S.push(l); }
      if (S.length) T.push(S); A.view.onEvent = ev; // por zona: cuántas veces sube y baja 0,1 o más dentro de un segundo
      let peor = 0, zonas = 0, salto = 0; for (const S of T) { for (let k = 3; k < S.length; k++) { let a = 0, b = 0; for (let q = 0; q < 576; q++) { a += S[k][q]; b += S[k - 3][q]; } salto = Math.max(salto, Math.abs(a - b) / 576); }
      for (let k0 = 0; k0 + 30 <= S.length; k0 += 10) { let n3 = 0, n1 = 0; for (let q = 0; q < 576; q++) { let ref = S[k0][q], dir = 0, n = 0; for (let k = k0; k < k0 + 30; k++) { const v = S[k][q]; if (dir >= 0 && v > ref) ref = v; else if (dir <= 0 && v < ref) ref = v; if (Math.abs(v - ref) >= 0.1 && Math.min(v, ref) < 0.8) { n++; dir = v > ref ? 1 : -1; ref = v; } } if (n >= 2) n1++; if (n >= 6) n3++; } peor = Math.max(peor, n3 / 576); zonas = Math.max(zonas, n1 / 576); } }
      return { rayos, salto, peor, zonas };
    }, { i: +m[0], tramo: m[1], segs: +m[2] });
    const ok = r.peor < 0.1 && r.zonas < 0.25 && r.salto < 0.1; if (!ok) mal++; console.log(`${ok ? 'bien' : 'MAL '}  escena ${m[0]} ${m[1]}: ${r.rayos} rayos · mayor cambio de luz en 0,1 s: ${(r.salto * 100).toFixed(1)} % · zona que sube y baja en un segundo: ${(r.zonas * 100).toFixed(0)} % · zona que parpadea: ${(r.peor * 100).toFixed(0)} %`);
  } await b.close();
})); process.exitCode = mal ? 1 : 0;
