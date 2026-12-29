import { touch } from '../device.ts';
import { settings } from '../settings.ts';
import type { Input } from '../../../shared/physics.ts';
import type { Game } from './game.ts';

const a2 = (k: Set<string>) => k.has('ControlLeft') || k.has('ControlRight') || k.has('MetaLeft');
/** Teclado, ratón y, a través de `stick`, `look` y `press`, el mando táctil. `enabled` lo gobierna la interfaz: hay control cuando no hay ventanas abiertas. */
export class Controls {
  yaw = 0; pitch = 0; left = false; right = false; enabled = false; sprinting = false; virtual = false;
  onUnlock: () => void = () => {}; onKey: (code: string, e: KeyboardEvent) => boolean = () => false;
  onRelease: () => void = () => {}; /** ¿Hay partida en pantalla, aunque haya una ventana encima? */ inGame: () => boolean = () => false; readonly stick = { x: 0, y: 0 };
  private keys = new Set<string>(); private game: Game; private canvas: HTMLCanvasElement; private lastW = 0; private lastSpace = 0; private dbl = false; private wheel = 0; private lockedAt = 0; walk = false; private leaving = false; private want = false;
  constructor(canvas: HTMLCanvasElement, game: Game) {
    this.canvas = canvas; this.game = game;
    document.addEventListener('pointerlockchange', () => { if (this.locked) { if (!this.want) { this.leaving = true; document.exitPointerLock(); return; } this.enabled = true; this.lockedAt = performance.now(); } else if (this.leaving) { this.leaving = false; if (this.want) this.lock(); } /* la interfaz soltó el ratón y quizá ya lo quiere de vuelta */ else if (!this.virtual) { this.want = false; this.release(); this.onUnlock(); } });
    document.addEventListener('pointerlockerror', () => this.goVirtual());
    canvas.addEventListener('mousedown', (e) => { if (!this.enabled) return; e.preventDefault(); if (!this.locked && !this.virtual) { this.lock(); return; } if (e.button === 0) { this.left = true; game.leftDown(); } else if (e.button === 2) { this.right = true; game.rightDown(); } else if (e.button === 1) game.pickBlock(); });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.left = false; if (e.button === 2) { this.right = false; game.rightUp(); } });
    addEventListener('mousemove', (e) => { if (!this.enabled || (!this.locked && !this.virtual) || performance.now() - this.lockedAt < 60) return; this.look(Math.max(-300, Math.min(300, e.movementX)), Math.max(-300, Math.min(300, e.movementY))); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (e.ctrlKey && this.inGame()) e.preventDefault(); /* Ctrl (correr) + rueda ampliaría la página */ if (!this.enabled) return; this.wheel += Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 60); if (Math.abs(this.wheel) >= 1) { game.setSlot(game.slot + Math.sign(this.wheel)); this.wheel = 0; } }, { passive: false });
    addEventListener('keydown', (e) => {
      if (this.enabled && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) e.preventDefault(); // Ctrl es la tecla de correr: nada de guardar, buscar, recargar ni ampliar.
      if (e.repeat && this.enabled) { if (['Tab', 'Space'].includes(e.code)) e.preventDefault(); return; } if (this.onKey(e.code, e)) { e.preventDefault(); return; } if (!this.enabled) return; if (['Space', 'Tab', 'F5', 'Slash', 'Quote'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code); const now = performance.now(); if (e.code === 'KeyW') { this.dbl = now - this.lastW < 280; this.lastW = now; } if (e.code === 'Space') { const d = now - this.lastSpace < 300; game.jumpTap(d); this.lastSpace = d ? 0 : now; }
      const n = /^Digit([1-9])$/.exec(e.code); if (n) game.setSlot(+n[1]! - 1); if (e.code === 'KeyQ') game.send({ t: 'inv', op: 'drop', from: 'i', a: game.slot, all: e.shiftKey }); if (e.code === 'KeyV' || e.code === 'F5') game.persp = (game.persp + 1) % 3; if (e.code === 'KeyR') this.walk = !this.walk;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.release(false));
    // Ctrl+W cierra la pestaña y ninguna web puede impedirlo: al menos pide confirmación. A pantalla completa sí se puede retener.
    addEventListener('beforeunload', (e) => { if (this.enabled && a2(this.keys)) { this.keys.clear(); e.preventDefault(); } });
    document.addEventListener('fullscreenchange', () => { const kb = (navigator as unknown as { keyboard?: { lock(k?: string[]): Promise<void>; unlock(): void } }).keyboard; try { if (document.fullscreenElement) void kb?.lock(['KeyW', 'KeyS', 'KeyD', 'KeyA', 'KeyT', 'KeyN', 'ControlLeft']).catch(() => {}); else kb?.unlock(); } catch { /* no disponible */ } });
  }
  look(dx: number, dy: number) { const s = 0.0022 * settings.sens; this.yaw -= dx * s; this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - dy * s * (settings.invertY ? -1 : 1))); }
  press(c: string, on: boolean) { if (on) this.keys.add(c); else this.keys.delete(c); }
  get locked() { return document.pointerLockElement === this.canvas; }
  private goVirtual() { this.virtual = true; this.enabled = true; document.body.classList.add('vlock'); }
  /** Pide capturar el ratón. Si el navegador lo impide, se juega con el puntero oculto. */
  lock() { this.enabled = this.want = true; if (touch.on || this.locked || this.virtual) return; try { const p = this.canvas.requestPointerLock() as Promise<void> | undefined; p?.catch?.((e: DOMException) => { if (e?.name === 'NotSupportedError' || e?.name === 'WrongDocumentError') this.goVirtual(); }); } catch { this.goVirtual(); } }
  unlock() { this.want = false; this.release(); if (this.virtual) { this.virtual = false; document.body.classList.remove('vlock'); } if (this.locked && !this.leaving) { this.leaving = true; document.exitPointerLock(); } }
  private release(off = true) { if (off) this.enabled = false; this.keys.clear(); this.left = false; if (this.right) { this.right = false; this.game.rightUp(); } this.onRelease(); }
  down(c: string) { return this.keys.has(c); }
  input(): Input {
    const k = this.keys, st = this.stick, on = this.enabled, a = (...c: string[]) => on && c.some((q) => k.has(q)), fwd = on && st.y ? st.y : (a('KeyW', 'ArrowUp') ? 1 : 0) - (a('KeyS', 'ArrowDown') ? 1 : 0), side = on && st.x ? st.x : (a('KeyD', 'ArrowRight') ? 1 : 0) - (a('KeyA', 'ArrowLeft') ? 1 : 0), sneak = a('ShiftLeft', 'ShiftRight', 'KeyC'); if (fwd <= 0) this.dbl = false;
    this.sprinting = (st.x || st.y ? fwd > 0.35 && Math.hypot(st.x, st.y) > 0.8 : fwd > 0) && !sneak && (settings.autorun !== this.walk || this.dbl || a('ControlLeft', 'ControlRight')); return { fwd, side, jump: a('Space'), sneak, sprint: this.sprinting, yaw: this.yaw };
  }
}
