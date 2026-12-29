import type { Extra } from '../shared/enchants.ts';
import { INV_SIZE, itemDef, maxStack, RECIPES, type Slot } from '../shared/items.ts';

/** Operaciones puras de inventario. Todas conservan el número total de objetos. */
export const emptyInv = (n = INV_SIZE): Slot[] => Array<Slot>(n).fill(null);

export const slot = (id: number, n: number, x?: Extra): NonNullable<Slot> => (x ? [id, n, x] : [id, n]);
/** Añade objetos y devuelve los que no cupieron. Lo gastado o encantado no se apila: ocupa su propia casilla. */
export function add(inv: Slot[], id: number, n: number, x?: Extra): number {
  if (x) { const i = inv.indexOf(null); if (i < 0) return n; inv[i] = [id, n, x]; return 0; }
  const max = maxStack(id);
  for (const s of inv) if (s && s[0] === id && s[1] < max && n > 0) { const k = Math.min(max - s[1], n); s[1] += k; n -= k; }
  for (let i = 0; i < inv.length && n > 0; i++) if (!inv[i]) { const k = Math.min(max, n); inv[i] = [id, k]; n -= k; }
  return n;
}
export const count = (inv: Slot[], id: number) => inv.reduce((a, s) => a + (s && s[0] === id ? s[1] : 0), 0);
/** Quita n unidades; si no hay suficientes no toca nada. */
export function take(inv: Slot[], id: number, n: number): boolean {
  if (count(inv, id) < n) return false;
  for (let i = inv.length - 1; i >= 0 && n > 0; i--) { const s = inv[i]; if (s && s[0] === id) { const k = Math.min(s[1], n); s[1] -= k; n -= k; if (!s[1]) inv[i] = null; } }
  return true;
}
export function move(from: Slot[], a: number, to: Slot[], b: number, half = false): boolean {
  if (!valid(from, a) || !valid(to, b) || (from === to && a === b)) return false;
  const s = from[a], d = to[b];
  if (!s) return false;
  const n = half ? Math.ceil(s[1] / 2) : s[1];
  if (!d) { to[b] = slot(s[0], n, s[2]); }
  else if (d[0] === s[0] && !d[2] && !s[2] && maxStack(s[0]) > 1) { const k = Math.min(n, maxStack(s[0]) - d[1]); if (!k) return false; d[1] += k; s[1] -= k; if (!s[1]) from[a] = null; return true; }
  else { if (half) return false; from[a] = d; to[b] = s; return true; }
  s[1] -= n; if (!s[1]) from[a] = null;
  return true;
}
/** Mayús+clic: pasa la pila al otro lado (cofre) o entre barra y mochila. */
export function quick(from: Slot[], a: number, to: Slot[] | null): boolean {
  if (!valid(from, a) || !from[a]) return false;
  const s = from[a]!;
  if (to) { const left = add(to, s[0], s[1], s[2]); if (left === s[1]) return false; from[a] = left ? slot(s[0], left, s[2]) : null; return true; }
  const [lo, hi] = a < 9 ? [9, from.length] : [0, 9];
  for (let i = lo; i < hi; i++) if (!from[i]) { from[i] = s; from[a] = null; return true; }
  return false;
}
export function craft(inv: Slot[], i: number, table: boolean): number | null {
  const r = RECIPES[i];
  if (!r || (r.table && !table) || !r.in.every(([id, n]) => count(inv, id) >= n)) return null;
  const copy = inv.map((s) => (s ? ([...s] as Slot) : null));
  for (const [id, n] of r.in) take(copy, id, n);
  if (add(copy, r.out[0], r.out[1])) return null;
  copy.forEach((s, k) => (inv[k] = s));
  return r.out[0];
}
const valid = (inv: Slot[], i: number) => Number.isInteger(i) && i >= 0 && i < inv.length;
export const isArmor = (id: number) => itemDef(id)?.kind === 'armor';
