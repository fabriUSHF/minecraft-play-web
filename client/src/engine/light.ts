import { BLOCKS, LIQ, OPAQUE } from '../../../shared/blocks.ts';
import type { World } from '../../../shared/world.ts';

const EMIT = Uint8Array.from(BLOCKS, (b) => b.light);
/** Cuánta luz pierde el cielo al cruzar cada bloque: nada en aire, un poco en hojas y agua. */
const SOAK = Uint8Array.from(BLOCKS, (b, i) => (OPAQUE[i] ? 15 : b.key.includes('leaves') || LIQ[i] === 1 ? 2 : 0));

/** ¿Se puede cambiar un bloque por otro sin tocar la luz? 0 sí, 1 cambia la sombra, 2 cambia una fuente de luz. */
export const relight = (a: number, b: number) => (EMIT[a] !== EMIT[b] ? 2 : SOAK[a] !== SOAK[b] ? 1 : 0);

/** Luz propagada por inundación: 4 bits de cielo y 4 de bloque por celda. */
export class Light {
  readonly w: World; readonly sky: Uint8Array; readonly blk: Uint8Array;
  constructor(w: World) { this.w = w; this.sky = new Uint8Array(w.data.length); this.blk = new Uint8Array(w.data.length); this.region(0, 0, w.sx - 1, w.sz - 1); }

  /** Recalcula una zona completa en altura, tomando el borde exterior como fuente. */
  region(x0: number, z0: number, x1: number, z1: number) {
    const { w, sky, blk } = this, { sx, sy, sz, data } = w, layer = sx * sz;
    x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(sx - 1, x1); z1 = Math.min(sz - 1, z1);
    const qs: number[] = [], qb: number[] = [];
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      let l = 15;
      for (let y = sy - 1, i = (y * sz + z) * sx + x; y >= 0; y--, i -= layer) { const id = data[i]!; l = Math.max(0, l - SOAK[id]!); sky[i] = l; const e = EMIT[id]!; blk[i] = e; if (e) qb.push(i); }
    }
    // Semillas de cielo: celdas iluminadas junto a otras más oscuras.
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (let y = 0, i = z * sx + x; y < sy; y++, i += layer) {
      const l = sky[i]!; if (l < 2) continue;
      if ((x > x0 && sky[i - 1]! < l - 1 && !OPAQUE[data[i - 1]!]) || (x < x1 && sky[i + 1]! < l - 1 && !OPAQUE[data[i + 1]!]) || (z > z0 && sky[i - sx]! < l - 1 && !OPAQUE[data[i - sx]!]) || (z < z1 && sky[i + sx]! < l - 1 && !OPAQUE[data[i + sx]!])) qs.push(i);
    }
    const rim = (x: number, z: number) => { if (x < 0 || z < 0 || x >= sx || z >= sz) return; for (let y = 0, i = z * sx + x; y < sy; y++, i += layer) { if (sky[i]! > 1) qs.push(i); if (blk[i]! > 1) qb.push(i); } };
    if (x0 > 0 || z0 > 0 || x1 < sx - 1 || z1 < sz - 1) { for (let x = x0; x <= x1; x++) { rim(x, z0 - 1); rim(x, z1 + 1); } for (let z = z0; z <= z1; z++) { rim(x0 - 1, z); rim(x1 + 1, z); } }
    this.flood(sky, qs); this.flood(blk, qb);
  }
  private flood(a: Uint8Array, q: number[]) {
    const { sx, sy, sz, data } = this.w, layer = sx * sz;
    for (let h = 0; h < q.length; h++) {
      const i = q[h]!, l = a[i]! - 1; if (l < 1) continue;
      const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / layer);
      const go = (j: number) => { const n = l - (SOAK[data[j]!]! && !OPAQUE[data[j]!] ? 1 : 0); if (!OPAQUE[data[j]!] && a[j]! < n) { a[j] = n; q.push(j); } };
      if (x > 0) go(i - 1); if (x < sx - 1) go(i + 1); if (z > 0) go(i - sx); if (z < sz - 1) go(i + sx); if (y > 0) go(i - layer); if (y < sy - 1) go(i + layer);
    }
  }
}
