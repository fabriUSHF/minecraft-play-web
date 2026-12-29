import { canFull, fullscreen, onTouchMode, touch } from '../device.ts';
import type { Game } from '../game/game.ts';
import { settings } from '../settings.ts';
import { btn, h, img, pix } from './dom.ts';
import type { Hud } from './hud.ts';

const R = 52, HOLD = 330;
interface Finger { kind: 'stick' | 'look' | 'btn'; x: number; y: number; x0: number; y0: number; t0: number; moved: boolean; mining?: boolean; timer?: number; up?: () => void }

/**
 * Mando táctil. Mitad izquierda: palanca que aparece bajo el dedo. Resto: arrastrar mira, un toque usa o golpea
 * y mantener rompe. Los botones también giran la cámara al arrastrarlos, para apuntar mientras se dispara.
 */
export class TouchPad {
  readonly el = h('div.tpad'); private g: Game; private hud: Hud; private f = new Map<number, Finger>(); private knob = h('i'); private stick = h('div.tstick', null, this.knob); private sneakB: HTMLElement; private lastJump = 0;
  constructor(canvas: HTMLCanvasElement, g: Game, hud: Hud, open: (k: 'pause') => void) {
    this.g = g; this.hud = hud; const c = g.ctl, hold = (cls: string, icon: string, label: string, down: () => void, up: () => void) => { const e = h('div.tbtn.' + cls, { role: 'button', 'aria-label': label }, img(pix(icon))); e.addEventListener('touchstart', (ev) => { ev.preventDefault(); if (!c.enabled) return; e.classList.add('on'); down(); for (const t of ev.changedTouches) this.f.set(t.identifier, { ...this.at(t), kind: 'btn', up: () => { up(); if (cls !== 'sneak') e.classList.remove('on'); } }); }, { passive: false }); this.track(e); return e; };
    const flying = () => g.spec || g.b.fly;
    this.sneakB = hold('sneak', 'down', 'Agacharse o bajar', () => { if (flying()) c.press('ShiftLeft', true); else c.press('ShiftLeft', !c.down('ShiftLeft')); this.sync(); }, () => { if (flying()) c.press('ShiftLeft', false); this.sync(); });
    this.el.append(this.stick, h('div.tbtns', null,
      hold('hit', 'sword', 'Golpear o romper', () => { c.left = true; g.leftDown(); }, () => { c.left = false; }),
      hold('use', 'hand', 'Usar o colocar', () => { c.right = true; g.rightDown(); }, () => { c.right = false; g.rightUp(); }),
      this.sneakB,
      hold('jump', 'up', 'Saltar', () => { const n = performance.now(), d = n - this.lastJump < 320; this.lastJump = d ? 0 : n; g.jumpTap(d); c.press('Space', true); }, () => c.press('Space', false))));
    const top = (icon: string, label: string, fn: () => void, cls = '') => btn(img(pix(icon)), fn, 'ttop ' + cls, { 'aria-label': label });
    this.el.append(h('div.ttops', null, canFull() && top('full', 'Pantalla completa', () => void fullscreen(), 'fsb'), top('eye', 'Cambiar de cámara', () => { g.persp = (g.persp + 1) % 3; }), top('smile', 'Gestos', () => hud.showEmotes(!hud.emoting)), top('people', 'Jugadores', () => hud.showTab(!hud.tabOn)), top('chat', 'Chat', () => (hud.chatOpen ? hud.closeChat() : hud.openChat())), top('menu', 'Menú', () => open('pause'))));
    canvas.addEventListener('touchstart', (e) => { e.preventDefault(); if (hud.chatOpen) { hud.closeChat(); return; } if (!g.ctl.enabled) { if (g.room && !document.body.classList.contains('paneled')) g.ctl.lock(); return; } if (hud.tabOn) hud.showTab(false); if (hud.emoting) hud.showEmotes(false); for (const t of e.changedTouches) this.start(t); }, { passive: false }); this.track(canvas);
    // Los botones del HUD responden aunque el otro pulgar siga en la palanca (el navegador solo genera «click» con un dedo).
    hud.el.addEventListener('touchend', (e) => { const b = (e.target as HTMLElement).closest?.('button'), t = e.changedTouches[0]; if (!b || !t || !e.cancelable) return; e.preventDefault(); const q = document.elementFromPoint(t.clientX, t.clientY); if (q && b.contains(q)) b.click(); }, { passive: false });
    hud.el.addEventListener('touchstart', (e) => { const q = e.target as HTMLElement, idx = (s: string) => { const n = q.closest?.(s); return n ? [...n.parentElement!.children].indexOf(n) : -1; }; let i = idx('.hotbar .slot'); if (i >= 0) { e.preventDefault(); if (i < 9) g.setSlot(i); else g.ctl.onKey('KeyE', new KeyboardEvent('keydown')); return; } i = idx('.emobar > div'); if (i >= 0) { e.preventDefault(); g.send({ t: 'emote', k: i }); hud.showEmotes(false); return; } i = idx('.star'); if (i >= 0) { e.preventDefault(); hud.castVote(i + 1); } }, { passive: false });
    c.onRelease = () => { for (const f of this.f.values()) clearTimeout(f.timer); this.f.clear(); this.rest(); for (const b of this.el.querySelectorAll('.tbtn.on')) b.classList.remove('on'); };
    onTouchMode(() => c.onRelease());
  }
  private at(t: Touch) { return { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, t0: performance.now(), moved: false }; }
  private sync() { this.sneakB.classList.toggle('on', this.g.ctl.down('ShiftLeft')); }
  private track(e: HTMLElement) { e.addEventListener('touchmove', (ev) => { if (ev.cancelable) ev.preventDefault(); for (const t of ev.changedTouches) this.move(t); }, { passive: false }); for (const k of ['touchend', 'touchcancel']) e.addEventListener(k, (ev) => { if (ev.cancelable) ev.preventDefault(); for (const t of (ev as TouchEvent).changedTouches) this.end(t, k === 'touchend'); }, { passive: false }); }
  private start(t: Touch) {
    const f: Finger = { ...this.at(t), kind: 'look' }, c = this.g.ctl; if (t.clientX < innerWidth * 0.42 && t.clientY > innerHeight * 0.28 && ![...this.f.values()].some((q) => q.kind === 'stick')) { f.kind = 'stick'; const r = this.el.getBoundingClientRect(); this.stick.style.left = `${t.clientX - r.left}px`; this.stick.style.top = `${t.clientY - r.top}px`; this.stick.classList.add('on'); }
    else f.timer = window.setTimeout(() => { if (!f.moved && this.f.get(t.identifier) === f) { f.mining = true; c.left = true; this.g.leftDown(); } }, HOLD);
    this.f.set(t.identifier, f);
  }
  private move(t: Touch) {
    const f = this.f.get(t.identifier); if (!f) return; const c = this.g.ctl, dx = t.clientX - f.x, dy = t.clientY - f.y; f.x = t.clientX; f.y = t.clientY;
    if (f.kind === 'stick') { let x = f.x - f.x0, y = f.y - f.y0; const l = Math.hypot(x, y), k = l > R ? R / l : 1; x *= k; y *= k; this.knob.style.transform = `translate(${x}px, ${y}px)`; c.stick.x = l < 9 ? 0 : x / R; c.stick.y = l < 9 ? 0 : -y / R; return; }
    if (!f.moved) { if (Math.hypot(f.x - f.x0, f.y - f.y0) < 9) return; f.moved = true; } c.look(dx * 2.5, dy * 2.5);
  }
  private end(t: Touch, ok: boolean) {
    const f = this.f.get(t.identifier); if (!f) return; this.f.delete(t.identifier); clearTimeout(f.timer); if (f.kind === 'btn') { f.up!(); return; } if (f.kind === 'stick') { this.rest(); return; }
    const g = this.g; if (f.mining) { g.ctl.left = false; return; } if (ok && !f.moved && performance.now() - f.t0 < HOLD) { const e = g.target.ent; if (e && !e.npc && g.caps.pvp) g.leftDown(); else { g.rightDown(); g.rightUp(); } }
  }
  private rest() { this.g.ctl.stick.x = this.g.ctl.stick.y = 0; this.stick.classList.remove('on'); this.stick.style.left = this.stick.style.top = this.knob.style.transform = ''; this.sync(); }
}
/** Salto automático al chocar con un bloque de un metro, como en las versiones de móvil. */
export const autoHop = () => touch.on && settings.autojump;
