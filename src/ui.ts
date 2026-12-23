import { SCENES } from './sim/scenes';
import type { Ajustes } from './view/view';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const S = (d: string, o = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"') => `<svg viewBox="0 0 32 32" aria-hidden="true"><g ${o}>${d}</g></svg>`;
export const ICON = {
  ojo: S('<path d="M4 15c4 5 8 7 12 7s8-2 12-7M8 20l-2 4M16 22v4M24 20l2 4"/>'), mano: S('<path d="M10 17V8a2 2 0 0 1 4 0v7M14 14V6a2 2 0 0 1 4 0v8M18 14V7.500a2 2 0 0 1 4 0V17M10 17l-2-2.500a2 2 0 0 0-3 2.500l4 7c2 3 4 4 7 4 5 0 8-3 8-9v-7a2 2 0 0 0-2-2"/>'), salto: S('<path d="M16 24V7M9 13l7-7 7 7M8 28h16"/>'), ajuste: S('<path d="M5 9h12M23 9h4M5 16h4M15 16h12M5 23h14M25 23h2"/><path d="M20 6l3 3-3 3-3-3zM12 13l3 3-3 3-3-3zM22 20l3 3-3 3-3-3z"/>'), full: S('<path d="M5 12V5h7M20 5h7v7M27 20v7h-7M12 27H5v-7"/>'), aur: S('<path d="M5 20v-4a11 11 0 0 1 22 0v4M5 19h4v8H7a2 2 0 0 1-2-2zM27 19h-4v8h2a2 2 0 0 0 2-2z"/>'),
  inten: S('<circle cx="16" cy="16" r="3"/><circle cx="16" cy="16" r="7.500"/><circle cx="16" cy="16" r="12"/>'), cam: S('<path d="M4 20c4-8 8-8 12 0s8 8 12 0"/>'), sens: S('<path d="M16 4v24M4 16h24M16 4l-3 3M16 4l3 3M28 16l-3-3M28 16l-3 3M16 28l-3-3M16 28l3-3M4 16l3-3M4 16l3 3"/>'), vol: S('<path d="M5 12v8h5l7 6V6l-7 6zM21 12c2 2 2 6 0 8M24 8c5 4 5 12 0 16"/>'), calma: S('<path d="M23 20A11 11 0 0 1 12 6a11 11 0 1 0 11 14z"/>'), seguir: S('<path d="M10 6l16 10-16 10z"/>', 'fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"'), casa: S('<path d="M16 4 26 14 16 29 6 14zM16 4v25M6 14h20"/>'),
};
/** letras recortadas: la A es la cometa, la O es la gota en el charco */
function titulo() {
  const P = '#efe2c6', D = '#1b1c36', R = '#e23c28', Y = '#f6b81c', B = '#6f8fc4'; let x = 8; const o: string[] = []; const L = (w: number, s: string) => { o.push(`<g transform="translate(${x} 12)">${s}</g>`); x += w + 14; };
  const A = (c: string) => `<path d="M44 0 88 146H62L54 114H34L26 146H0z" fill="${c}"/><path d="M44 48 51 90H37z" fill="${D}"/>`;
  L(88, `<path d="M44-8 90 52 44 150-2 52z" fill="${R}"/><path d="M44-8V150M-2 52H90" stroke="${P}" stroke-width="5"/><path d="M44 150c-10 6 8 8-4 14" stroke="${R}" stroke-width="5" fill="none"/>`);
  L(92, `<path d="M92 34C82 10 64 0 48 0 18 0 0 28 0 73s18 73 48 73c24 0 42-14 44-46V66H50v24h16c-1 20-8 30-18 30-14 0-20-18-20-47s6-47 20-47c9 0 15 6 20 18z" fill="${P}"/>`);
  L(82, `<path d="M0 0h27v90c0 20 4 30 14 30s14-10 14-30V0h27v92c0 36-15 54-41 54S0 128 0 92z" fill="${P}"/>`); L(88, A(P));
  L(84, `<path d="M84 34C76 10 62 0 46 0 17 0 0 28 0 73s17 73 46 73c17 0 31-10 38-36l-24-9c-3 12-8 19-15 19-12 0-18-18-18-47s6-47 18-47c7 0 12 6 15 17z" fill="${B}"/>`); L(27, `<path d="M0 0h27v146H0z" fill="${B}"/>`);
  L(66, `<path d="M0 0h66v26H27v32h33v25H27v37h39v26H0z" fill="${B}"/>`); L(62, `<path d="M0 0h27v120h35v26H0z" fill="${B}"/>`);
  L(116, `<ellipse cx="58" cy="73" rx="58" ry="73" fill="${B}"/><ellipse cx="58" cy="77" rx="43" ry="56" fill="${D}"/><ellipse cx="58" cy="81" rx="29" ry="39" fill="${B}"/><ellipse cx="58" cy="85" rx="15" ry="21" fill="${Y}"/>`);
  $('titulo').innerHTML = o.join(''); $('titulo').setAttribute('viewBox', `0 0 ${x + 2} 182`);
}
export interface UIHooks { play(scene: number): void; resume(): void; home(): void; full(): void; change(a: Ajustes): void }
export class UI {
  menu = $('menu'); panel = $('panel'); mira = $('mira'); ayuda = $('ayuda'); private hint = ''; private sel = 0; open = false;
  constructor(public a: Ajustes, private h: UIHooks) {
    titulo(); $('jugar').innerHTML = `<svg class="hueco" viewBox="0 0 76 100"><path d="M38 1 75 36 38 99 1 36zM38 1v98M1 36h74" fill="none" stroke="#efe2c6" stroke-width="1.6"/></svg><svg class="llena" viewBox="0 0 76 100"><path d="M38 0 76 36 38 100 0 36z" fill="#e23c28"/><path d="M38 0 76 36H38z" fill="#c72f22"/><path d="M38 36 38 100 0 36z" fill="#b92a22"/><path d="M38 0v100M0 36h76" stroke="#f6e6c4" stroke-width="2.4"/><path class="flecha" d="M29 30 53 44 29 58z" fill="#fff6de"/></svg>`;
    $('mAj').innerHTML = ICON.ajuste; $('mFull').innerHTML = ICON.full; $('mAur').innerHTML = ICON.aur; $('bJump').innerHTML = ICON.salto; $('bHand').innerHTML = ICON.mano; $('bEye').innerHTML = ICON.ojo; $('bPausa').innerHTML = ICON.ajuste;
    $('escenas').innerHTML = SCENES.map((_, i) => `<button aria-label="Escena ${i + 1}" data-i="${i}" aria-current="${i === 0}"><svg viewBox="0 0 20 28"><path class="k" d="M10 1 19 10 10 27 1 10z" fill="#1b1c36"/><path d="M10 1v26M1 10h18" stroke="#efe2c6" stroke-width="1.300"/></svg></button>`).join('');
    $('escenas').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; this.sel = +b.dataset.i!; document.querySelectorAll('#escenas button').forEach(q => q.setAttribute('aria-current', String(q === b))); h.play(this.sel); });
    $('jugar').onclick = () => h.play(this.sel); $('mAj').onclick = () => this.settings(true); $('mFull').onclick = () => h.full(); $('bPausa').addEventListener('click', () => this.settings(true, true));
    const R = (k: keyof Ajustes, ic: string, n: string, min: number, max: number) => `<label>${ic}<span>${n}</span><input id="aj-${k}" type="range" min="${min}" max="${max}" step="0.05" value="${a[k]}"></label>`;
    $('hoja').innerHTML = R('intensidad', ICON.inten, 'Intensidad', 0, 1) + R('camara', ICON.cam, 'Cámara', 0, 1) + R('sens', ICON.sens, 'Sensibilidad', 0.3, 2.5) + R('volumen', ICON.vol, 'Volumen', 0, 1) + `<label>${ICON.calma}<span>Calma</span><input id="aj-calma" class="sw" type="checkbox" role="switch" ${a.calma ? 'checked' : ''}></label><div id="fila"><button class="ico" id="pHome" aria-label="Volver al inicio">${ICON.casa}</button><button class="ico" id="pFull" aria-label="Pantalla completa">${ICON.full}</button><button class="ico" id="pOk" aria-label="Seguir" style="background:var(--rojo);color:#fff6de">${ICON.seguir}</button></div>`;
    for (const k of ['intensidad', 'camara', 'sens', 'volumen'] as const) $<HTMLInputElement>('aj-' + k).addEventListener('input', e => { a[k] = +(e.target as HTMLInputElement).value; h.change(a); }); $<HTMLInputElement>('aj-calma').addEventListener('change', e => { a.calma = (e.target as HTMLInputElement).checked; h.change(a); });
    $('pOk').onclick = () => this.settings(false); $('pFull').onclick = () => h.full(); $('pHome').onclick = () => { this.settings(false, false, true); h.home(); }; this.panel.addEventListener('click', e => { if (e.target === this.panel) this.settings(false); });
    addEventListener('keydown', e => { if (e.code === 'Escape' && this.open && performance.now() - this.openedAt > 250) this.settings(false); });
  }
  private inGame = false; private openedAt = 0;
  settings(on: boolean, inGame = this.inGame, silent = false) { this.open = on; this.panel.classList.toggle('off', !on); if (on) { this.inGame = inGame; this.openedAt = performance.now(); $('pHome').style.visibility = inGame ? 'visible' : 'hidden'; $('pOk').focus(); } else if (this.inGame && !silent) { this.inGame = false; this.h.resume(); } else this.inGame = false; }
  /** la cometa se pinta de abajo hacia arriba mientras el mundo se arma */
  cargando(p: number) { const b = $<HTMLButtonElement>('jugar'); b.style.setProperty('--p', String(p)); const l = p >= 1; document.body.classList.toggle('listo', l); b.setAttribute('aria-busy', String(!l)); }
  showMenu(on: boolean) { this.menu.classList.toggle('off', !on); document.body.classList.toggle('jugando', !on); }
  touch() { $('tactil').classList.add('on'); }
  hud(hot: boolean, hint: string | null, touch: boolean) {
    this.mira.classList.toggle('on', hot); const k = hint ? hint + touch : ''; if (k === this.hint) return; this.hint = k; if (!hint) { this.ayuda.classList.remove('on'); return; }
    this.ayuda.innerHTML = (touch ? { mover: [ICON.sens], tocar: [ICON.mano], ojos: [ICON.ojo], saltar: [ICON.salto] } : { mover: ['W', 'A', 'S', 'D'], tocar: ['E'], ojos: ['Q'], saltar: [`<svg viewBox="0 0 64 32" style="width:64px" aria-label="Espacio"><path d="M8 13v8h48v-8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`] } as Record<string, string[]>)[hint].map(q => `<span class="tecla">${q}</span>`).join(''); this.ayuda.classList.add('on');
  }
}
export { $ };
