import { B, BLOCKS, LIQ, SOLID, SPILL, liquid } from '../shared/blocks.ts';
import type { World } from '../shared/world.ts';

const SIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, LIMIT = 500;
/** Aire, plantas y fuego: el líquido se los lleva por delante. */
const gives = (id: number) => !id || BLOCKS[id]!.shape === 'cross' || id === B.TORCH;

/**
 * Agua y lava que corren. Solo se calculan las celdas despertadas por un cambio cercano, así un mar entero
 * en calma no cuesta nada. El agua llega a 7 bloques de su fuente y la lava a 3 (7 en el Nether).
 */
export class Liquids {
  private readonly due = new Map<number, number>(); private n = 0;
  private readonly w: World; private readonly put: (x: number, y: number, z: number, id: number) => void; private readonly fizz: (x: number, y: number, z: number) => void; private readonly hot: boolean;
  constructor(w: World, put: (x: number, y: number, z: number, id: number) => void, fizz: (x: number, y: number, z: number) => void, hot = false) { this.w = w; this.put = put; this.fizz = fizz; this.hot = hot; }
  get busy() { return this.due.size; }
  /** Algo ha cambiado aquí: esta celda y las de al lado se vuelven a mirar. */
  wake(x: number, y: number, z: number) { for (const [a, b, c] of [[0, 0, 0], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const) { const id = this.w.get(x + a, y + b, z + c), k = LIQ[id]; if (!k) continue; const i = this.w.idx(x + a, y + b, z + c); if (!this.due.has(i)) this.due.set(i, this.n + (k === 1 ? 5 : this.hot ? 8 : 24)); } }
  /** Un tic de 50 ms. */
  tick() { this.n++; if (!this.due.size) return; const now: number[] = []; for (const [i, at] of this.due) if (at <= this.n) { now.push(i); if (now.length >= LIMIT) break; } for (const i of now) { this.due.delete(i); const { sx, sz } = this.w; this.cell(i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz); } }

  private cell(x: number, y: number, z: number) {
    const w = this.w, id = w.get(x, y, z), k = LIQ[id]!; if (!k || this.meet(x, y, z, id, k)) return; const d = SPILL[id]!;
    if (d) { const want = this.level(x, y, z, k); if (want !== d) { this.put(x, y, z, want < 0 ? 0 : liquid(k, want)); return; } }
    if (y < 1) return; const low = w.get(x, y - 1, z); if (gives(low)) { this.put(x, y - 1, z, liquid(k, 8)); return; }
    if (LIQ[low] === k) { if (SPILL[low] && SPILL[low] !== 8) this.wake(x, y - 1, z); if (d) return; } // Por debajo ya corre: solo la fuente sigue abriéndose a los lados.
    const next = (d === 8 ? 0 : d) + this.step(k); if (next > 7) return; let best = 99; const go: [number, number][] = [];
    for (const [a, b] of SIDE) { if (!w.inside(x + a, y, z + b)) continue; const n = w.get(x + a, y, z + b); if (!gives(n) && LIQ[n] !== k) continue; const s = this.slope(x + a, y, z + b, k, a, b, 1); if (s < best) { best = s; go.length = 0; } if (s === best) go.push([a, b]); }
    for (const [a, b] of go) { const n = w.get(x + a, y, z + b); if (gives(n) || (SPILL[n]! > next && SPILL[n] !== 8)) this.put(x + a, y, z + b, liquid(k, next)); }
  }
  private step(k: number) { return k === 1 || this.hot ? 1 : 2; }
  /** Nivel que le toca a una celda que corre: 8 si le cae de arriba, 0 si se vuelve fuente, −1 si se seca. */
  private level(x: number, y: number, z: number, k: number): number {
    const w = this.w; if (LIQ[w.get(x, y + 1, z)] === k) return 8; let best = 99, src = 0;
    for (const [a, b] of SIDE) { const n = w.get(x + a, y, z + b); if (LIQ[n] !== k) continue; const d = SPILL[n]!; if (!d) src++; best = Math.min(best, d === 8 ? 0 : d); }
    if (k === 1 && src > 1) { const low = w.get(x, y - 1, z); if (SOLID[low] || low === B.WATER) return 0; }
    best += this.step(k); return best > 7 ? -1 : best;
  }
  /** Pasos hasta el desnivel más cercano, para que corra cuesta abajo y no en todas direcciones. */
  private slope(x: number, y: number, z: number, k: number, fx: number, fz: number, n: number): number {
    const w = this.w, low = w.get(x, y - 1, z); if (gives(low) || LIQ[low] === k) return n; if (n >= (this.step(k) === 1 ? 4 : 2)) return 99; let best = 99;
    for (const [a, b] of SIDE) { if (a === -fx && b === -fz) continue; const q = w.get(x + a, y, z + b); if (w.inside(x + a, y, z + b) && (gives(q) || (LIQ[q] === k && SPILL[q]))) best = Math.min(best, this.slope(x + a, y, z + b, k, a, b, n + 1)); } return best;
  }
  /** Agua y lava al tocarse: la fuente de lava se vuelve obsidiana; la que corre, roca; y la que cae sobre agua, piedra. */
  private meet(x: number, y: number, z: number, id: number, k: number): boolean {
    const w = this.w, harden = (a: number, b: number, c: number, to: number) => { this.fizz(a, b, c); this.put(a, b, c, to); };
    if (k === 2) { if (LIQ[w.get(x, y + 1, z)] === 1 || SIDE.some(([a, b]) => LIQ[w.get(x + a, y, z + b)] === 1)) { harden(x, y, z, SPILL[id] ? B.COBBLE : B.OBSIDIAN); return true; } if (LIQ[w.get(x, y - 1, z)] === 1) harden(x, y - 1, z, B.STONE); return false; }
    for (const [a, b] of SIDE) { const n = w.get(x + a, y, z + b); if (LIQ[n] === 2) harden(x + a, y, z + b, SPILL[n] ? B.COBBLE : B.OBSIDIAN); } const n = w.get(x, y - 1, z); if (LIQ[n] === 2) harden(x, y - 1, z, SPILL[n] ? B.COBBLE : B.OBSIDIAN); return false;
  }
}
