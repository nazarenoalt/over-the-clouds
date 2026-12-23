import { Game, NOTHING } from './sim/game';
import { SCENES } from './sim/scenes';
import { Controls } from './input';
import { Quality } from './quality';
import { UI, $ } from './ui';
import { View, type Ajustes, CAL_MAX } from './view/view';
import { ESCULTURAS, poseFox, posePerson } from './view/rigs';
import { siguiente, Sonido } from './audio/audio';

const KEY = 'aguacielo', q = new URLSearchParams(location.search), foto = q.has('foto');
const calmaSO = matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const aj: Ajustes = { intensidad: 0.85, camara: 0.7, sens: 1, volumen: 0.9, calma: calmaSO };
try { Object.assign(aj, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* sin memoria */ }
const canvas = $<HTMLCanvasElement>('c'), mobile = matchMedia?.('(pointer: coarse)').matches ?? false;

let view!: View, g!: Game, mode: 'menu' | 'juego' | 'pausa' = 'menu', last = performance.now(), acc = 0, mudo = false, listo = false, preparando = true;
const son = new Sonido(mobile), cal = new Quality(mobile), azar = () => (Math.random() * 1e9) | 0;
const ctl = new Controls(canvas, { joy: $('joy'), knob: $('knob'), jump: $('bJump'), hand: $('bHand'), eye: $('bEye') }); ctl.sens = aj.sens;
const full = () => { const d = document as any; if (d.fullscreenElement) d.exitFullscreen?.(); else (document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }) as any)?.catch?.(() => {}); };
const ui = new UI(aj, {
  play(i) { if (!listo) return; son.start(aj.volumen); g = new Game(azar(), i, x => view.loadLevel(x), i === 9 ? { solto: Math.random() < 0.5 ? 1 : 0 } : i > 6 ? { solto: 0 } : {}); g.veil = 1; mode = 'juego'; ui.showMenu(false); ctl.clear(); ctl.enabled = true; if (!ctl.touch) { canvas.focus(); ctl.lock(); } },
  resume() { mode = 'juego'; ctl.clear(); ctl.enabled = true; son.pause(false); if (!ctl.touch) ctl.lock(); },
  home() { toMenu(); }, full, change(a) { ctl.sens = a.sens; son.volume(a.volumen); try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* */ } },
});
function pause() { if (mode !== 'juego') return; mode = 'pausa'; ctl.enabled = false; ctl.unlock(); son.pause(true); ui.settings(true, true); }
function toMenu() { mode = 'menu'; ctl.enabled = false; ctl.unlock(); son.pause(false); son.home(); g = new Game(1, 0, x => view.loadLevel(x)); ui.showMenu(true); }
ctl.onPause = pause; ctl.onFull = full; ctl.onTouchMode = () => ui.touch(); if (mobile) { ctl.touch = true; ui.touch(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
const size = () => view?.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, mobile ? 1.6 : 1.75)); addEventListener('resize', size);
$('bPausa').addEventListener('touchstart', e => { e.preventDefault(); pause(); }, { passive: false });

const STEP = 1 / 60;
function drain() { for (const e of g.events) { view.onEvent(e, g); son.event(e, g); } g.events.length = 0; }
function tick(now: number) {
  requestAnimationFrame(tick); const ms = now - last; last = now; const dt = Math.min(ms / 1000, 0.1); if (!preparando) cal.tick(ms, dt); view.q = cal.get();
  if (mode === 'juego') {
    acc += dt; const inp = ctl.read(); let first = true; while (acc >= STEP) { acc -= STEP; g.step(STEP, first ? inp : { ...inp, dyaw: 0, dpitch: 0, touch: false }); first = false; } if (first && (inp.dyaw || inp.dpitch)) { g.p.yaw += inp.dyaw; g.p.pitch = Math.max(-1.45, Math.min(1.45, g.p.pitch + inp.dpitch)); g.idleLook = 0; } drain();
    if (g.over) { toMenu(); }
  } else if (mode === 'menu') { g.veil = Math.max(0, g.veil - dt / 2); g.p.pitch = -0.02; g.p.yaw = 0.02 + Math.sin(now * 0.00012) * 0.1; g.kite.x = -2.3 + Math.sin(now * 0.0007) * 0.3; g.kite.y = 3.1 + Math.sin(now * 0.0009) * 0.2; }
  if (mode !== 'pausa') view.frame(dt, g, aj); ui.hud(mode === 'juego' && !!g.hot && g.eyes < 0.5, mode === 'juego' ? g.hint : null, ctl.touch); try { son.t = view.t; son.update(dt, g, aj, mode); } catch (e) { if (!mudo) console.warn('sonido:', e); mudo = true; }
}

/** arma todo de a pedacitos, dejando respirar a la pantalla entre uno y otro */
const respiro = () => new Promise<void>(r => { if (document.hidden) setTimeout(r, 0); else requestAnimationFrame(() => setTimeout(r, 0)); });
async function cargar() {
  const n = ESCULTURAS.length + 2; ui.cargando(0); await respiro(); for (let i = 0; i < ESCULTURAS.length; i++) { ESCULTURAS[i](); ui.cargando((i + 1) / n); await respiro(); }
  try { view = new View(canvas, { samples: mobile ? 2 : 4, preserve: foto }); } catch (e) { $('nogl').style.display = 'grid'; throw e; } ui.cargando((n - 1) / n); await respiro();
  g = new Game(azar(), 0, x => view.loadLevel(x)); size();
  // Modo foto: la prueba automática maneja el tiempo desde afuera.
  if (foto) {
    view.q = { ...CAL_MAX }; ui.showMenu(false); ui.cargando(1); (window as any).__ag = {
      SCENES: SCENES.map(s => s.id), view, aj, get g() { return g; }, NOTHING, ui, ctl, posePerson, poseFox, Sonido, Game,
      start(i: number, flags = {}, seed = 5) { g = new Game(seed, i, x => view.loadLevel(x), flags); drain(); }, step(dt: number, inp: any) { g.step(dt, { ...NOTHING, ...inp }); drain(); }, draw(dt = 1 / 30) { view.frame(dt, g, aj); },
    }; return;
  }
  view.frame(0, g, aj); await respiro(); listo = true; ui.cargando(1); requestAnimationFrame(t => { last = t; tick(t); });
  while (siguiente() < 1) await respiro(); preparando = false; if (q.has('medir')) (window as any).__cal = cal; // para la prueba de calidad automática
}
cargar();
