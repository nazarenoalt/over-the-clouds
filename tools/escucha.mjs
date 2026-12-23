// Graba lo que se oiría jugando, sin parlantes y más rápido que en la vida real. Sirve para medir el volumen, los silencios y los graves.
//   node tools/escucha.mjs --escenas=0,1 --segundos=60 --bot=camina --salida=carpeta
import { createRequire } from 'node:module'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { resolve } from 'node:path'; import { build } from 'vite';
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).slice(k.length + 3);
const out = resolve(arg('salida', 'dist-sonido')), secs = +arg('segundos', 60), N = +arg('navegadores', 3), html = resolve(arg('html', 'dist/index.html')), bot = arg('bot', 'camina'), saltea = +arg('desde', 0), solto = +arg('solto', 1), solo = arg('solo', ''), tramo = arg('tramo', ''), nombre = arg('nombre', '');
if (!existsSync(html)) { console.error('Falta ' + html + ': primero npm run build'); process.exit(1); }
let pw; try { pw = await import('playwright'); } catch { pw = createRequire('/')('playwright'); } const { chromium } = pw.default ?? pw;
await build({ configFile: false, logLevel: 'error', build: { outDir: '.tmp/bots', emptyOutDir: true, minify: false, lib: { entry: 'test/bots.ts', name: '__bots', formats: ['iife'], fileName: () => 'bots.js' } } });
const bots = readFileSync('.tmp/bots/bots.js', 'utf8'); mkdirSync(out, { recursive: true }); const cola = arg('escenas', '0,1,2,3,4,5,6,7,8,9').split(',').map(Number); const fallas = [];
async function uno() {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', e => fallas.push(e.message)); p.on('console', m => { if (m.type() === 'error') fallas.push(m.text().slice(0, 300)); });
  await p.goto('file://' + html + '?foto=1'); await p.waitForFunction(() => window.__ag, null, { timeout: 60000 }); await p.addScriptTag({ content: bots });
  for (let i; (i = cola.shift()) !== undefined;) {
    const t0 = Date.now(), r = await p.evaluate(async ({ i, secs, bot, saltea, solto, solo, tramo }) => {
      const A = window.__ag, w = window.__bots.walker, sr = 44100, c = new OfflineAudioContext(2, secs * sr, sr), son = new A.Sonido(false, 7), g = new A.Game(5, i, () => {}, i > 6 ? { solto } : {}), marcas = [], notas = [], aj = { ...A.aj }; let u = '';
      const B = { camina: w({ end: 'botas', slow: 0.12 }), corre: w({ run: 1, end: 'fuego', suelta: !!solto }), lluvia: w({ end: 'lluvia', slow: 0.12 }), nada: () => ({ ...A.NOTHING }) }[bot]; son.start(0.9, c); if (solo === 'mundo') son.mus.disconnect(); if (solo === 'musica') son.seco.disconnect();
      const drena = () => { for (const e of g.events) son.event(e, g); g.events.length = 0; }; for (let t = 0; t < saltea; t += 1 / 60) { g.step(1 / 60, B(g, 1 / 60)); drena(); }
      for (let t = 0; tramo && g.beat.id !== tramo && t < 600 && !g.over; t += 1 / 60) { g.step(1 / 60, B(g, 1 / 60)); drena(); } const nota = son.musica.nota.bind(son.musica); son.musica.nota = (ins, f, v, t, o) => { notas.push([+t.toFixed(2), ins, +f.toFixed(1), +v.toFixed(3)]); nota(ins, f, v, t, o); }; const h = 1 / 20; for (let t = 0; t < secs - h; t += h) c.suspend(t).then(() => { try { for (let k = 0; k < 3 && !g.over; k++) g.step(1 / 60, B(g, 1 / 60)); const id = g.scene.id + '/' + g.beat.id; if (id !== u) { u = id; marcas.push([+t.toFixed(1), id]); } drena(); son.update(h, g, aj, 'juego'); } catch (e) { marcas.push([t, 'ERROR ' + e.stack]); } c.resume(); });
      const b = await c.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), o = new Int16Array(L.length * 2); for (let k = 0; k < L.length; k++) { o[2 * k] = Math.max(-1, Math.min(1, L[k])) * 32767; o[2 * k + 1] = Math.max(-1, Math.min(1, R[k])) * 32767; }
      const by = new Uint8Array(o.buffer); let s = ''; for (let k = 0; k < by.length; k += 32768) s += String.fromCharCode.apply(null, by.subarray(k, k + 32768)); return { s: btoa(s), marcas, notas, sr };
    }, { i, secs, bot, saltea, solto, solo, tramo });
    const d = Buffer.from(r.s, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(r.sr, 24); h.writeUInt32LE(r.sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
    const k = nombre || i; writeFileSync(`${out}/${k}.wav`, Buffer.concat([h, d])); writeFileSync(`${out}/${k}.json`, JSON.stringify(r.marcas)); writeFileSync(`${out}/${k}.notas.json`, JSON.stringify(r.notas)); console.log(`escena ${i}: ${secs} s grabados en ${((Date.now() - t0) / 1000).toFixed(0)} s`); for (const m of r.marcas) if (String(m[1]).startsWith('ERROR')) fallas.push(m[1]);
  }
  await b.close();
}
await Promise.all(Array.from({ length: N }, uno)); if (fallas.length) { console.log('Avisos:\n' + [...new Set(fallas)].slice(0, 6).join('\n')); process.exitCode = 1; }
