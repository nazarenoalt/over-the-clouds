import { clamp } from './core/math';
import { NOTHING, type Input } from './sim/game';

/** Teclado, mouse y pantalla táctil: todo termina en la misma estructura. */
export class Controls {
  keys = new Set<string>(); private dx = 0; private dy = 0; private tap = false; private jumpT = false; private mouseEyes = false; private touchHeld = false; locked = false; sens = 1; enabled = false; touch = false; joy = { id: -1, x: 0, y: 0, ox: 0, oy: 0 }; private look = { id: -1, x: 0, y: 0, m: 0, t: 0 }; private tEyes = false; private tJump = false; private drag = false; private dragM = 0;
  onPause = () => {}; onTouchMode = () => {}; onFull = () => {};
  constructor(private el: HTMLElement, private ui: { joy: HTMLElement; knob: HTMLElement; jump: HTMLElement; hand: HTMLElement; eye: HTMLElement }) {
    addEventListener('keydown', e => { if (e.repeat) return; if (e.code === 'Escape') { if (this.enabled) this.onPause(); return; } if (!this.enabled) return; this.keys.add(e.code); if (e.code === 'KeyE' || e.code === 'Enter') this.tap = true; if (e.code === 'KeyF') this.onFull(); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.mouseEyes = false; this.touchHeld = false; });
    document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === el; if (this.locked && !l && this.enabled) this.onPause(); this.locked = l; });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('mousedown', e => { if (!this.enabled || this.touch) return; if (e.button === 2) this.mouseEyes = true; if (e.button === 0) { if (this.locked) this.tap = true; else { this.lock(); this.drag = true; this.dragM = 0; } } });
    addEventListener('mouseup', e => { if (e.button === 2) this.mouseEyes = false; if (e.button === 0) { if (this.drag && !this.locked && this.dragM < 5) this.tap = true; this.drag = false; } });
    addEventListener('mousemove', e => { if (!this.enabled || this.touch || !(this.locked || this.drag)) return; this.dragM += Math.abs(e.movementX) + Math.abs(e.movementY); this.dx += clamp(e.movementX, -220, 220); this.dy += clamp(e.movementY, -220, 220); });
    const T = (f: (t: Touch, e: TouchEvent) => void) => (e: TouchEvent) => { if (!this.touch) { this.touch = true; this.onTouchMode(); } if (!this.enabled) return; e.preventDefault(); for (const t of Array.from(e.changedTouches)) f(t, e); };
    el.addEventListener('touchstart', T(t => { if (t.clientX < innerWidth * 0.45 && this.joy.id < 0) { Object.assign(this.joy, { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 }); ui.joy.style.cssText = `display:block;left:${t.clientX}px;top:${t.clientY}px`; this.knob(); } else if (this.look.id < 0) this.look = { id: t.identifier, x: t.clientX, y: t.clientY, m: 0, t: performance.now() }; }), { passive: false });
    el.addEventListener('touchmove', T(t => { if (t.identifier === this.joy.id) { const R = 52; let x = (t.clientX - this.joy.ox) / R, y = (t.clientY - this.joy.oy) / R; const l = Math.hypot(x, y); if (l > 1.35) { x *= 1.35 / l; y *= 1.35 / l; } this.joy.x = x; this.joy.y = y; this.knob(); } else if (t.identifier === this.look.id) { const x = t.clientX - this.look.x, y = t.clientY - this.look.y; this.look.x = t.clientX; this.look.y = t.clientY; this.look.m += Math.abs(x) + Math.abs(y); this.dx += x * 2.3; this.dy += y * 2.3; } }), { passive: false });
    const end = T(t => { if (t.identifier === this.joy.id) { this.joy.id = -1; this.joy.x = this.joy.y = 0; ui.joy.style.display = 'none'; } if (t.identifier === this.look.id) { if (this.look.m < 9 && performance.now() - this.look.t < 280) this.tap = true; this.look.id = -1; } }); el.addEventListener('touchend', end, { passive: false }); el.addEventListener('touchcancel', end, { passive: false });
    const btn = (b: HTMLElement, on: () => void, off: () => void) => { b.addEventListener('touchstart', e => { e.preventDefault(); on(); b.classList.add('on'); }, { passive: false }); for (const k of ['touchend', 'touchcancel'] as const) b.addEventListener(k, e => { e.preventDefault(); off(); b.classList.remove('on'); }, { passive: false }); };
    btn(ui.jump, () => { this.tJump = true; }, () => { this.tJump = false; }); btn(ui.hand, () => { this.tap = true; }, () => {}); btn(ui.eye, () => { this.tEyes = true; }, () => { this.tEyes = false; });
  }
  private knob() { this.ui.knob.style.transform = `translate(${this.joy.x * 34}px,${this.joy.y * 34}px)`; }
  lock() { try { const p = this.el.requestPointerLock() as any; p?.catch?.(() => {}); } catch { /* sin captura: se mira arrastrando */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  clear() { this.keys.clear(); this.dx = this.dy = 0; this.tap = false; this.mouseEyes = this.tEyes = this.tJump = false; }
  read(): Input {
    if (!this.enabled) return { ...NOTHING }; const k = this.keys, s = 0.0021 * this.sens; let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), mz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0), run = k.has('ShiftLeft') || k.has('ShiftRight'); if (this.joy.id >= 0) { mx += this.joy.x; mz += this.joy.y; if (Math.hypot(this.joy.x, this.joy.y) > 1.12) run = true; }
    const i: Input = { mx: clamp(mx, -1, 1), mz: clamp(mz, -1, 1), run, jump: k.has('Space') || this.tJump, touch: this.tap, eyes: k.has('KeyQ') || k.has('KeyC') || this.mouseEyes || this.tEyes, dyaw: -this.dx * s, dpitch: -this.dy * s }; this.dx = this.dy = 0; this.tap = false; return i;
  }
}
