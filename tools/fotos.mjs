// Juega el cuento en un navegador de verdad, escena por escena, y saca una foto en cada momento.
//   node tools/fotos.mjs                      todas las escenas, a dist-fotos/
//   node tools/fotos.mjs --escenas=3,4 --bot=corre --ancho=1280 --salida=carpeta --cada=12
//   node tools/fotos.mjs --bot=curioso        como alguien que se para a mirar lo que le llama la atención
import { createRequire } from 'node:module'; import { mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs'; import { resolve } from 'node:path'; import { build } from 'vite';
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).slice(k.length + 3);
const W = +arg('ancho', 960), H = Math.round(W * (arg('vertical', '') ? 2 : 9 / 16)), out = resolve(arg('salida', 'dist-fotos')), bot = arg('bot', 'camina'), cada = +arg('cada', bot === 'curioso' ? 999 : 14), fin = arg('final', 'botas'), N = +arg('navegadores', 3), html = resolve(arg('html', 'dist/index.html')), solto = +arg('solto', 1), limpio = arg('limpiar', '');
if (!existsSync(html)) { console.error('Falta ' + html + ': primero npm run build'); process.exit(1); }
let pw; try { pw = await import('playwright'); } catch { pw = createRequire('/')('playwright'); } const { chromium } = pw.default ?? pw;
await build({ configFile: false, logLevel: 'error', build: { outDir: '.tmp/bots', emptyOutDir: true, minify: false, lib: { entry: 'test/bots.ts', name: '__bots', formats: ['iife'], fileName: () => 'bots.js' } } });
const bots = readFileSync('.tmp/bots/bots.js', 'utf8'); if (limpio) rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const cola = arg('escenas', '0,1,2,3,4,5,6,7,8,9').split(',').map(Number).sort((a, b) => [6, 3, 2, 1, 9, 4, 7, 5, 8, 0].indexOf(a) - [6, 3, 2, 1, 9, 4, 7, 5, 8, 0].indexOf(b)); let total = 0; const fallas = [];
async function navegador() {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  p.on('pageerror', e => fallas.push(e.message)); p.on('console', m => { if (m.type() === 'error') fallas.push(m.text().slice(0, 400)); });
  await p.goto('file://' + html + '?foto=1'); await p.waitForFunction(() => window.__ag, null, { timeout: 60000 }); await p.addScriptTag({ content: bots });
  for (let i; (i = cola.shift()) !== undefined;) {
    const t0 = Date.now(); let n = 0;
    await p.evaluate(({ i, bot, solto, fin }) => { const A = window.__ag, w = window.__bots.walker; A.start(i, i > 6 ? { solto, ...(i > 8 && fin === 'lluvia' && { lluvia: 1 }) } : {}); A.bot = { camina: w({ end: 'botas' }), corre: w({ run: 1, end: 'fuego', suelta: !!solto }), tunel: w({ end: 'lluvia', tunel: true }), nada: () => ({ ...A.NOTHING }), curioso: window.__bots.curioso({ end: fin, suelta: !!solto }) }[bot]; if (solto && bot === 'camina') { const k = A.bot, s = w({ suelta: true }); A.bot = (g, dt) => g.beat.id === 'soltar-o-aferrarse' && g.bt > 9 ? s(g, dt) : k(g, dt); } A.escena = A.g.scene.id; A.view.q.escala = 1; while (A.view.t < 60 + i * 125) A.view.avanza(1); /* a esta altura del cuento ya pasaron varios minutos */ A.prox = 0; A.ult = ''; }, { i, bot, solto, fin });
    for (;;) {
      const r = await p.evaluate(({ cada }) => {
        const A = window.__ag, dt = 1 / 30; let g = A.g; for (let k = 0; k < 12000; k++) {
          g = A.g; if (g.over || g.scene.id !== A.escena) return { fin: 1 }; A.step(dt, A.bot(g, dt)); A.view.avanza(dt); g = A.g; if (g.over || g.scene.id !== A.escena) return { fin: 1 };
          if (A.view.manos.gesto) { const R = A.view.r.render, P = A.view.post; A.view.r.render = () => {}; P.finish = () => {}; A.view.frame(dt, g, A.aj); A.view.r.render = R; delete P.finish; } // los gestos de la mano avanzan aunque no se pinte
          if (g.eyes > 0.3 || g.flags.figura || g.flags.gigante) if (k % 2) A.view.fig.update(dt * 2, g, 0.95, 1);
          const b = g.beat, en = Math.min(4, (b.max ?? 9) * 0.55); if (A.bot.foto) { const n = A.bot.foto; A.bot.foto = null; for (let q = 0; q < 5; q++) A.view.frame(A.view.manos.gesto ? 0.01 : 0.12, g, A.aj); return { b: n, t: g.t.toFixed(0), z: g.p.z.toFixed(0) }; } if (A.bot.mira?.(g.scene.id + '/' + b.id)) continue; if (g.eyes > 0.06 && g.eyes < 0.92) continue; if (A.ult !== b.id && g.bt >= en && g.veil < 0.25 || A.ult === b.id && g.t > A.prox) { A.ult = b.id; A.prox = g.t + cada; for (let q = 0; q < 5; q++) A.view.frame(0.12, g, A.aj); return { b: b.id, t: g.t.toFixed(0), z: g.p.z.toFixed(0), tri: A.view.r.info.render.triangles }; }
        } return { fin: 2 };
      }, { cada });
      if (r.fin) { if (r.fin === 2) fallas.push(`escena ${i}: no termina`); break; }
      const f = `${out}/${i}-${String(++n).padStart(2, '0')}-${r.b}.png`; await p.screenshot({ path: f }); total++;
    }
    console.log(`escena ${i}: ${n} fotos, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  await b.close();
}
await Promise.all(Array.from({ length: N }, navegador)); console.log(`${total} fotos en ${out}`); if (fallas.length) { console.log('Avisos:\n' + [...new Set(fallas)].join('\n')); process.exitCode = 1; }
