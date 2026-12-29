import '@fontsource/jersey-25/latin-400.css';
import '@fontsource/jersey-10/latin-400.css';
import './ui/style.css';
import { I } from '../../shared/items.ts';
import { lobbyMap } from '../../shared/maps/lobby.ts';
import type { S2C } from '../../shared/protocol.ts';
import { setMusic, sfx, unlock } from './audio/audio.ts';
import { loadPack } from './engine/pack.ts';
import { Game } from './game/game.ts';
import { api } from './net.ts';
import { h, fill, paintVars, copy } from './ui/dom.ts';
import { Hud } from './ui/hud.ts';
import { Panels } from './ui/panels.ts';
import { title } from './ui/title.ts';
import { onTouchMode, touch } from './device.ts';
import { TouchPad } from './ui/touch.ts';
import { Wipe } from './ui/wipe.ts';

/** Une juego, interfaz y sesión. */
export class App {
  readonly game: Game; readonly hud: Hud; readonly panels: Panels; private wipe = new Wipe(); private ui = document.getElementById('ui')!; private titleEl: HTMLElement | null = null; private lost = h('div.lost'); private last = performance.now(); private angle = 0; private code = (new URLSearchParams(location.search).get('sala') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); private ready = false; private closing: Promise<void> = Promise.resolve(); lastMode = 'bedwars'; free = false; private first = true; private pendingEnd: Extract<S2C, { t: 'end' }> | null = null;
  constructor() {
    paintVars(); this.game = new Game(document.getElementById('world') as HTMLCanvasElement, (m) => this.msg(m)); this.hud = new Hud(this.game); this.panels = new Panels(this); this.ui.append(this.hud.el, this.panels.el, this.wipe.el, this.lost); const g = this.game;
    g.ctl.onUnlock = () => { if (this.playing && !this.panels.current && !this.hud.chatOpen && !this.wipe.shut && document.hasFocus()) this.panels.open('pause'); }; g.ctl.onKey = (c, e) => this.key(c, e); g.ctl.inGame = () => this.playing; this.hud.onChat = (o) => { if (o) g.ctl.unlock(); else if (!this.panels.current) g.ctl.lock(); };
    g.onLoaded = () => void this.loaded(); g.onStatus = (s, w) => this.status(s, w); g.onUse = (e) => { if (g.room?.mode !== 'lobby' && g.room?.mode !== 'parkour') return false; this.panels.open('player', e); return true; };
    this.hud.el.append(new TouchPad(document.getElementById('world') as HTMLCanvasElement, g, this.hud, (k) => { if (this.playing) this.panels.open(k); }).el); this.hud.onOpen = (k) => { if (k === 'share') void this.panels.share(); else this.panels.open(k); }; onTouchMode(() => this.hud.retouch());
    for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(e, () => unlock(), { capture: true }); requestAnimationFrame(this.frame); void this.boot();
  }
  get playing() { return this.ready && !this.titleEl; }
  private async boot() { await Promise.all(['44px "Jersey 25"', '22px "Jersey 10"'].map((f) => document.fonts.load(f, 'Añ'))).catch(() => {}); let me = null, note = ''; try { me = (await api('me')).me; } catch (e) { note = e instanceof Error ? e.message : ''; } if (me) this.enter(); else this.showTitle(note); }
  private showTitle(note = '') { this.ready = false; this.panels.close(false); this.game.ctl.unlock(); this.lost.classList.remove('on'); this.titleEl?.remove(); this.titleEl = title(this, this.code, note); this.ui.append(this.titleEl); document.body.classList.add('titled'); const m = lobbyMap(); this.game.world = null; this.game.room = null; this.game.view.load(m.world.orient(), m.env); this.game.view.setLabels(m.labels.filter((l) => !l.id)); setMusic('lobby'); void this.wipe.open(); }
  /** Con la sesión ya iniciada, abre la conexión en tiempo real. */
  enter() { this.closing = this.wipe.close(); this.game.net.open(); }
  async logout() { await api('logout', {}).catch(() => {}); this.game.net.close(); this.showTitle(); }

  private msg(m: S2C) {
    this.hud.msg(m); const used = this.panels.msg(m), g = this.game;
    switch (m.t) {
      case 'room': this.ready = false; if (this.titleEl) { void this.closing.then(() => { this.titleEl?.remove(); this.titleEl = null; document.body.classList.remove('titled'); }); } this.panels.close(false); if (!this.wipe.shut) this.closing = this.wipe.close(); this.lost.classList.remove('on'); break;
      case 'open': if (used) break; if (m.k === 'menu') this.panels.open('modes', m.mode); else this.panels.open('bag', m); break;
      case 'shut': if (this.panels.current === 'bag') this.panels.close(); break;
      case 'die': if (m.id === g.room?.you && this.panels.current === 'bag') this.panels.close(); break;
      case 'end': this.pendingEnd = m; setTimeout(() => { if (this.pendingEnd === m && g.state === 'ended') this.panels.open('end', { ...m, left: m.left - 1.8 }); }, 1800); break;
      case 'kicked': this.status('closed', m.why); break;
    }
  }
  /** El mundo ha llegado: espera a tener mallado lo cercano antes de abrir el telón. */
  private async loaded() {
    await this.closing; const t = performance.now(); while (this.game.view.pending > 0.35 && performance.now() - t < 5000) await new Promise((r) => setTimeout(r, 30)); this.ready = true; this.pendingEnd = null; this.lost.classList.remove('on'); void this.wipe.open(); this.game.ctl.lock();
    if (this.code && this.first) { const c = this.code; this.code = ''; history.replaceState(null, '', '/'); this.game.send({ t: 'enter', code: c }); } else if (this.first && !localStorage.getItem('mpw.help')) { localStorage.setItem('mpw.help', '1'); setTimeout(() => { if (this.playing && !this.panels.current) this.panels.open('help'); }, 700); } if (this.first && touch.on && innerHeight > innerWidth) this.hud.toast('Gira el móvil: en horizontal se ve mucho mejor'); this.first = false;
  }
  private status(s: 'open' | 'lost' | 'closed', why?: string) {
    if (s === 'open') return; if (s === 'closed') { if (this.titleEl) return; if (why === 'Has entrado desde otra ventana.') { this.game.ctl.unlock(); fill(this.lost, h('div', null, h('h1', null, 'Sesión abierta en otra ventana'), h('p', null, 'Solo puedes jugar desde una a la vez.'), h('button.go', { type: 'button', on: { click: () => { this.lost.classList.remove('on'); this.enter(); } } }, 'Jugar aquí'))); this.lost.classList.add('on'); return; } this.showTitle(why); return; }
    fill(this.lost, h('div', null, h('h1', null, 'Conexión perdida'), h('p', null, 'Reconectando. Tu sitio en la partida se guarda durante un rato.'), h('div.dots', null, h('i'), h('i'), h('i')))); this.lost.classList.add('on');
  }
  private key(c: string, e: KeyboardEvent): boolean {
    if (!this.playing || this.lost.classList.contains('on')) return false; if (this.panels.current) return this.panels.key(c, e); if (e.target instanceof HTMLInputElement || e.metaKey || (e.ctrlKey && (e.shiftKey || e.altKey))) return false; const g = this.game, H = this.hud, P = this.panels, n = /^Digit([1-9])$/.exec(c);
    if (n && H.emoting) { H.showEmotes(false); if (+n[1]! <= 6) g.send({ t: 'emote', k: +n[1]! - 1 }); return true; } if (n && H.castVote(+n[1]!)) return true;
    switch (c) {
      case 'Escape': P.open('pause'); return true; case 'KeyT': case 'Enter': H.openChat(); return true; case 'Slash': H.openChat('/'); return true; case 'KeyM': P.open('modes'); return true; case 'KeyP': P.open('wardrobe'); return true; case 'KeyN': P.open('social'); return true;
      case 'KeyE': if (g.alive && g.room?.mode !== 'lobby' && g.room?.mode !== 'parkour') P.open('bag'); else if (g.room?.mode === 'lobby') P.open('modes'); return true;
      case 'KeyG': H.showEmotes(!H.emoting); return true; case 'Tab': H.showTab(true); return true; case 'KeyY': return H.accept(); case 'KeyI': if (g.room?.code) void P.share(); else void copy(location.origin).then((ok) => ok && H.toast('Enlace de la plaza copiado', 'ok')); return true;
      case 'KeyL': if (g.state === 'waiting' || g.state === 'countdown') g.send({ t: 'start' }); return true;
    } return false;
  }
  tabUp() { this.hud.showTab(false); }
  private frame = (t: number) => {
    requestAnimationFrame(this.frame); const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t; const v = this.game.view;
    if (this.titleEl && !this.game.world) { this.angle += dt * 0.045; const m = v.world; if (m && !this.free) { const c = m.sx / 2, r = 44, a = this.angle + 0.6; v.cam.position.set(c + Math.sin(a) * r, 47 + Math.sin(a * 2) * 2, c + Math.cos(a) * r); v.cam.lookAt(c, 33, c); } v.frame(dt, false); } else this.game.frame(dt);
    this.hud.frame(dt, this.playing && !this.panels.current && !this.lost.classList.contains('on'));
  };
}
await loadPack(); const app = new App(); addEventListener('keyup', (e) => { if (e.code === 'Tab') app.tabUp(); }); addEventListener('blur', () => app.tabUp());
document.addEventListener('visibilitychange', () => { if (document.hidden && app.playing && app.game.room?.mode === 'solo' && !app.panels.current) app.panels.open('pause'); }); // Cambiar de aplicación en el móvil también para el mundo.
addEventListener('mpw:profile', () => app.panels.open('profile', app.game.me!.name));
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { mpw: { app, I, sfx, maps: () => import('../../shared/maps/index.ts') } });
