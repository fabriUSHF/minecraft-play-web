import { tile } from '../engine/textures.ts';

/** Transición entre salas: la pantalla se tapia bloque a bloque y luego se desmorona. */
export class Wipe {
  readonly el = document.createElement('canvas'); private g = this.el.getContext('2d')!; private order: number[] = []; private cols = 0; private rows = 0; private s = 0; private k = 0; private to = 0; private raf = 0; private last = 0; private done: (() => void)[] = []; private tex: HTMLCanvasElement[] = [];
  constructor() { this.el.id = 'wipe'; this.el.setAttribute('aria-hidden', 'true'); }
  get shut() { return this.k >= 1; }
  private prep() { const w = innerWidth, h = innerHeight; this.s = Math.ceil(Math.max(w / 18, 48) / 16) * 16; this.el.width = w; this.el.height = h; this.cols = Math.ceil(w / this.s); this.rows = Math.ceil(h / this.s); this.order = Array.from({ length: this.cols * this.rows }, (_, i) => this.rows - 1 - Math.floor(i / this.cols) + Math.random() * 5); if (!this.tex.length) this.tex = ['dirt', 'stone', 'cobble', 'dirt'].map((q) => tile(q)); }
  close(): Promise<void> { return this.go(1); }
  open(): Promise<void> { return this.go(0); }
  private go(to: number) { if (this.k === 0 || to === 1) this.prep(); this.to = to; this.el.style.display = 'block'; this.el.style.pointerEvents = to ? 'auto' : 'none'; /* al abrirse ya se puede jugar */ this.last = performance.now(); cancelAnimationFrame(this.raf); return new Promise<void>((r) => { this.done.push(r); this.draw(performance.now()); }); }
  private draw = (t: number) => {
    const d = Math.min(0.05, (t - this.last) / 1000) / 0.42; this.last = t; this.k = this.to > this.k ? Math.min(this.to, this.k + d) : Math.max(this.to, this.k - d); const g = this.g, m = (this.rows + 5) * this.k; g.imageSmoothingEnabled = false; g.clearRect(0, 0, this.el.width, this.el.height);
    for (let i = 0; i < this.order.length; i++) { const a = Math.min(1, Math.max(0, m - this.order[i]!)); if (!a) continue; const x = i % this.cols * this.s, y = Math.floor(i / this.cols) * this.s, z = this.s * (0.3 + a * 0.7), o = (this.s - z) / 2; g.drawImage(this.tex[(i * 7) % this.tex.length]!, x + o, y + o, z, z); g.fillStyle = 'rgba(18,12,26,.6)'; g.fillRect(x + o, y + o, z, z); }
    if (this.k !== this.to) this.raf = requestAnimationFrame(this.draw); else { if (this.k === 0) this.el.style.display = 'none'; const l = this.done; this.done = []; for (const f of l) f(); }
  };
}
