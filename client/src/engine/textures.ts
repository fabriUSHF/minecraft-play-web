import { BLOCKS, DYES } from '../../../shared/blocks.ts';
import { rng, type Rng } from '../../../shared/rng.ts';

/**
 * Todas las texturas se pintan por código, píxel a píxel: arte propio y cero descargas.
 * Como en el pixel art hecho a mano, cada material usa una paleta corta y manchas de varios píxeles,
 * no un color con ruido. Todas encajan consigo mismas al repetirse.
 */
export const T = 16;
type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const wrap = (v: number) => ((v % T) + T) % T;

class Px {
  readonly d = new Uint8ClampedArray(T * T * 4); readonly r: Rng;
  constructor(seed: number) { this.r = rng(seed); }
  set(x: number, y: number, c: string | RGB, k = 1, a = 255) { if (x < 0 || y < 0 || x >= T || y >= T) return; const q = typeof c === 'string' ? hex(c) : c, i = (y * T + x) * 4; this.d[i] = q[0] * k; this.d[i + 1] = q[1] * k; this.d[i + 2] = q[2] * k; this.d[i + 3] = a; }
  dot(x: number, y: number, c: string | RGB, k = 1, a = 255) { this.set(wrap(x), wrap(y), c, k, a); }
  rect(x0: number, y0: number, x1: number, y1: number, c: string, v = 0, a = 255) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c, 1 - v / 2 + this.r() * v, a); }
  dim(x: number, y: number, k: number) { if (x < 0 || y < 0 || x >= T || y >= T) return; const i = (y * T + x) * 4; this.d[i]! *= k; this.d[i + 1]! *= k; this.d[i + 2]! *= k; }
  /** Mezcla con otro color sin tocar la transparencia. */
  tint(x: number, y: number, c: string, t: number) { const i = (y * T + x) * 4, q = hex(c); for (let k = 0; k < 3; k++) this.d[i + k] = this.d[i + k]! * (1 - t) + q[k]! * t; }
  bevel(l = 1.18, s = 0.72, m = 0) { for (let i = m; i < T - m; i++) { this.dim(i, m, l); this.dim(m, i, l); this.dim(i, T - 1 - m, s); this.dim(T - 1 - m, i, s); } }
  art(rows: string[], pal: Record<string, string>, x0 = 0, y0 = 0) { rows.forEach((s, y) => [...s].forEach((c, x) => { if (pal[c]) this.set(x0 + x, y0 + y, pal[c]!); })); }
  /** Ruido suave que encaja en los bordes. `sx`, `sy`: tamaño de la celda (divisores de 16). */
  field(...oct: [sx: number, sy: number, w: number][]): Float32Array {
    const f = new Float32Array(T * T), s = (t: number) => t * t * (3 - 2 * t);
    for (const [sx, sy, w] of oct) { const nx = T / sx, ny = T / sy, g = Array.from({ length: nx * ny }, () => this.r()); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const a = Math.floor(x / sx), b = Math.floor(y / sy), u = s((x % sx + 0.5) / sx), v = s((y % sy + 0.5) / sy), q = (i: number, j: number) => g[(j % ny) * nx + (i % nx)]!; f[y * T + x]! += w * ((q(a, b) * (1 - u) + q(a + 1, b) * u) * (1 - v) + (q(a, b + 1) * (1 - u) + q(a + 1, b + 1) * u) * v); } }
    return f;
  }
  /** Reparte una paleta (de oscuro a claro) según el ruido: `w` es la proporción de cada tono. */
  mottle(pal: string[], w: number[], oct: [number, number, number][] = [[4, 4, 1], [2, 2, 0.7], [1, 1, 0.45]], a = 255, only?: (x: number, y: number) => boolean) {
    const f = this.field(...oct), ord = [...f.keys()].sort((p, q) => f[p]! - f[q]!), total = w.reduce((p, q) => p + q, 0); let k = 0, lim = w[0]! / total * ord.length;
    ord.forEach((i, n) => { while (n >= lim && k < pal.length - 1) lim += w[++k]! / total * ord.length; const x = i % T, y = Math.floor(i / T); if (!only || only(x, y)) this.set(x, y, pal[k]!, 1, a); });
  }
  /** Celdas irregulares: piedras, hojas, grava. Devuelve por píxel [celda, distancia al borde, dx, dy]. */
  cells(n: number, gap = 1.6): { id: number; edge: number; dx: number; dy: number }[] {
    const pts: [number, number][] = []; for (let t = 0; pts.length < n && t < 400; t++) { const p: [number, number] = [this.r() * T, this.r() * T]; if (pts.every((q) => { const dx = Math.abs(q[0] - p[0]), dy = Math.abs(q[1] - p[1]); return Math.hypot(Math.min(dx, T - dx), Math.min(dy, T - dy)) > T / Math.sqrt(n) * 0.62 * gap / 1.6; })) pts.push(p); }
    const out = []; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { let a = 99, b = 99, id = 0, ax = 0, ay = 0; pts.forEach((p, i) => { let dx = x + 0.5 - p[0], dy = y + 0.5 - p[1]; dx -= Math.round(dx / T) * T; dy -= Math.round(dy / T) * T; const q = Math.hypot(dx, dy); if (q < a) { b = a; a = q; id = i; ax = dx; ay = dy; } else if (q < b) b = q; }); out.push({ id, edge: b - a, dx: ax, dy: ay }); }
    return out;
  }
}
type Paint = (p: Px) => void;

const DIRT = ['#5d4027', '#6f4e31', '#80593a', '#8f6745', '#a07853'], GRASS = ['#579532', '#60a139', '#69ac40', '#74b74a', '#83c457'], STONE = ['#6b6e72', '#77797e', '#82858a', '#8d9095', '#9a9da2'];
const SOFT: [number, number, number][] = [[8, 4, 1], [4, 2, 0.8], [2, 1, 0.5], [1, 1, 0.2]];

/** Cuatro tablas con su propio tono, veta horizontal, junta y clavos. */
const planks = (pal: string[]): Paint => (p) => {
  p.mottle(pal.slice(1, 4), [2, 4, 2], [[16, 1, 1], [8, 1, 0.6], [2, 1, 0.35]]);
  for (let q = 0; q < 4; q++) { const y = q * 4, k = [1.04, 0.95, 1, 0.92][q]!, j = [11, 3, 14, 6][q]!; for (let x = 0; x < T; x++) { for (let i = 0; i < 3; i++) p.dim(x, y + i, k); p.dim(x, y, 1.1); p.set(x, y + 3, pal[0]!, 0.92 + p.r() * 0.16); } for (let i = 0; i < 3; i++) { p.set(j, y + i, pal[0]!, 1.05); p.dim(wrap(j + 1), y + i, 1.08); } p.dim(wrap(j + 3), y + 1, 0.72); p.dim(wrap(j - 2), y + 1, 0.72); }
};
/** Corteza: surcos verticales irregulares con luz a un lado y sombra al otro. */
const bark = (pal: string[]): Paint => (p) => {
  p.mottle(pal.slice(1, 4), [3, 4, 2], [[2, 8, 1], [1, 4, 0.7], [1, 2, 0.3]]);
  for (const x0 of [1, 4, 8, 11, 14]) { let x = x0, y = p.r.int(0, 3); const n = y + p.r.int(10, 14); for (; y < n; y++) { p.dot(x, y, pal[0]!, 0.92 + p.r() * 0.16); const i = (wrap(y) * T + wrap(x + 1)) * 4; for (let c = 0; c < 3; c++) p.d[i + c]! *= 1.1; if (p.r() < 0.22) x += p.r.pick([-1, 1]); } }
};
const rings = (wood: string[], rim: string[]): Paint => (p) => {
  const f = p.field([4, 4, 1], [2, 2, 0.5]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const a = Math.abs(x - 7.5), b = Math.abs(y - 7.5), d = Math.max(a, b) * 0.62 + Math.hypot(a, b) * 0.38 + (f[y * T + x]! - 0.75) * 0.9; if (Math.max(a, b) > 6.6) p.set(x, y, rim[1 + Math.floor(p.r() * 3)]!, a > 7 && b > 7 ? 0.75 : 1); else p.set(x, y, Math.floor(d * 1.05) % 2 ? wood[1]! : wood[3]!, 0.95 + p.r() * 0.1); }
  for (let i = 1; i < 15; i++) { for (const [x, y] of [[i, 1], [1, i]] as const) p.dim(x, y, 0.78); } p.set(7, 7, wood[0]!); p.set(8, 8, wood[1]!);
};
/** Ladrillos en hilada con mortero, bisel y un tono por pieza. */
const bricks = (pal: string[], m: string, w: number, h: number): Paint => (p) => {
  p.mottle(pal, [1, 3, 4, 3, 1].slice(0, pal.length), [[2, 2, 1], [1, 1, 0.6]]);
  for (let r = 0; r < T / h; r++) for (let b = 0; b < T / w; b++) { const x0 = b * w + (r % 2 ? w / 2 : 0), k = 0.9 + p.r() * 0.18; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = wrap(x0 + x), Y = r * h + y; if (y === h - 1 || x === w - 1) p.set(X, Y, m, 0.92 + p.r() * 0.16); else p.dim(X, Y, k * (y === 0 || x === 0 ? 1.14 : y === h - 2 || x === w - 2 ? 0.84 : 1)); } }
};
/** Cantos rodados: cada piedra tiene su tono, luz arriba y sombra abajo. */
const stones = (pal: string[], gap: string, n: number, g = 1.05): Paint => (p) => { const c = p.cells(n), k = Array.from({ length: n }, () => p.r()); c.forEach((q, i) => { const x = i % T, y = Math.floor(i / T); if (q.edge < g) p.set(x, y, gap, 0.86 + p.r() * 0.2); else { const l = k[q.id]! * 1.5 + (-q.dy - q.dx * 0.6) * 0.42 + p.r() * 0.7 + 1; p.set(x, y, pal[Math.max(0, Math.min(pal.length - 1, Math.floor(l)))]!); } }); };
/** Follaje: hojitas con luz propia y huecos entre ellas. */
const leaves = (pal: string[], hole = 0.55): Paint => (p) => { const c = p.cells(26, 1.3), k = Array.from({ length: 26 }, () => p.r()); c.forEach((q, i) => { const x = i % T, y = Math.floor(i / T); if (q.edge < 0.62) { if (p.r() < hole) p.set(x, y, pal[0]!, 0.6, 0); else p.set(x, y, pal[0]!, 0.85 + p.r() * 0.2); } else p.set(x, y, pal[Math.max(1, Math.min(pal.length - 1, Math.floor(1 + k[q.id]! * 2 + (-q.dy - q.dx) * 0.35 + p.r() * 0.6)))]!); }); };
/** Mena: vetas con borde oscuro, cuerpo y brillo incrustadas en la piedra. */
const ore = (dark: string, mid: string, hi: string): Paint => (p) => {
  paint.stone!(p); const G = ['.dd..', 'dmmd.', 'dmhmd', '.dmmd', '..dd.'], S = ['.dd.', 'dhmd', 'dmmd', '.dd.'];
  for (const [x, y, g] of [[1, 1, S], [9, 0, G], [5, 6, G], [12, 7, S], [1, 11, G], [9, 12, S]] as [number, number, string[]][]) g.forEach((r, j) => [...r].forEach((c, i) => { if (c === '.') return; if (c === 'd') { if (p.r() < 0.72) p.dot(x + i, y + j, dark, 0.92 + p.r() * 0.16); } else p.dot(x + i, y + j, c === 'h' ? hi : mid, 0.94 + p.r() * 0.12); }));
};
const metal = (pal: string[]): Paint => (p) => { p.mottle(pal.slice(1, 4), [1, 4, 1], [[16, 2, 1], [8, 1, 0.5]]); for (const y of [4, 8, 12]) for (let x = 1; x < 15; x++) { p.set(x, y, pal[1]!, 0.94); p.dim(x, y - 1, 1.05); } for (let i = 0; i < T; i++) { p.set(i, 0, pal[4]!); p.set(0, i, pal[4]!); p.set(i, 15, pal[0]!); p.set(15, i, pal[0]!); } for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]] as const) p.set(x, y, pal[0]!, 1.1); };
/** Bloque tallado de gema: facetas con luz arriba a la izquierda. */
const gem = (pal: string[]): Paint => (p) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const e = Math.min(x, y, 15 - x, 15 - y), tl = x + y < 15; p.set(x, y, e === 0 ? (tl ? pal[4]! : pal[0]!) : e === 1 ? (tl ? pal[3]! : pal[1]!) : e < 5 ? (y < 5 && x >= y && x <= 15 - y ? pal[4]! : x < 5 && y >= x && y <= 15 - x ? pal[3]! : y > 10 && x >= 15 - y && x <= y ? pal[1]! : pal[2]!) : pal[(x + y) % 9 < 2 ? 4 : 2]!, 0.97 + p.r() * 0.06); } };
const frame = (c: string, a: number, line: string, la: number): Paint => (p) => { p.rect(0, 0, 15, 15, c, 0, a); for (let i = 0; i < T; i++) { for (const [x, y] of [[i, 0], [0, i]] as const) p.set(x, y, line, 1.12, la); for (const [x, y] of [[i, 15], [15, i]] as const) p.set(x, y, line, 0.86, la); } for (const [x, y, k] of [[2, 5, 1], [3, 4, 1], [4, 3, 1], [5, 2, 1], [3, 6, 0], [4, 5, 0], [5, 4, 0], [6, 3, 0], [10, 13, 0], [11, 12, 1], [12, 11, 1], [13, 10, 0]] as const) p.set(x, y, '#ffffff', 1, Math.min(255, a + (k ? 110 : 45))); };
const stem = (p: Px, y0: number) => { for (let y = y0; y < T; y++) { p.set(7, y, y % 3 ? '#4b8a30' : '#3c7327'); if (y > 12) p.set(8, y, '#3c7327'); } p.art(['..g', '.gG', 'gG.'], { g: '#6bb045', G: '#4b8a30' }, 4, 10); p.art(['g..', 'Gg.', '.Gg'], { g: '#6bb045', G: '#4b8a30' }, 8, 11); };
const flower = (rows: string[], pal: Record<string, string>, y0 = 2): Paint => (p) => { stem(p, y0 + rows.length - 1); p.art(rows, pal, 4, y0); };
const chestWood = ['#5f3a14', '#8a5a24', '#9d6a2d', '#ad7836', '#bd8842'];
const boards = (p: Px, y0: number, y1: number) => { p.mottle(chestWood.slice(1, 4), [2, 4, 2], [[16, 1, 1], [4, 1, 0.5], [1, 1, 0.2]], 255, (_x, y) => y >= y0 && y <= y1); };
const rim = (p: Px, x0: number, y0: number, x1: number, y1: number, c: string) => { for (let x = x0; x <= x1; x++) { p.set(x, y0, c, 1.12); p.set(x, y1, c, 0.82); } for (let y = y0; y <= y1; y++) { p.set(x0, y, c, 1.05); p.set(x1, y, c, 0.86); } };
/** Costado del cofre: la tapa ocupa los cinco píxeles de arriba. El bloque mide 14 de alto: las dos primeras filas no se ven. */
const chestSide: Paint = (p) => { boards(p, 0, 15); rim(p, 1, 2, 14, 6, chestWood[0]!); rim(p, 1, 7, 14, 15, chestWood[0]!); for (let x = 2; x < 14; x++) { p.dim(x, 3, 1.12); p.dim(x, 8, 1.1); p.dim(x, 11, 0.8); } for (const y of [9, 13]) for (const x of [3, 12]) p.dim(x, y, 0.62); };
const pumpkinSide: Paint = (p) => { p.mottle(['#b8620f', '#cb741a', '#dc8524', '#e99634'], [2, 4, 4, 2], [[2, 16, 1], [1, 4, 0.4]]); for (const x of [0, 5, 10, 15]) for (let y = 0; y < T; y++) { p.set(x, y, '#a3520b', 0.92 + p.r() * 0.16); p.dim(wrap(x + 1), y, 1.08); } for (let x = 0; x < T; x++) { p.dim(x, 0, 0.86); p.dim(x, 15, 0.72); } };
const furnaceSide: Paint = (p) => { p.mottle(STONE, [2, 3, 4, 3, 1], [[4, 2, 1], [2, 1, 0.6], [1, 1, 0.3]]); p.bevel(1.16, 0.66); for (let x = 1; x < 15; x++) { p.dim(x, 5, 0.72); p.dim(x, 6, 1.1); } };
const furnaceFront = (lit: boolean): Paint => (p) => {
  furnaceSide(p); p.rect(3, 1, 12, 4, '#4d5054', 0.08); rim(p, 3, 1, 12, 4, '#5e6166'); p.rect(4, 2, 11, 3, lit ? '#6b3a1c' : '#26272a', 0.1);
  p.rect(2, 7, 13, 14, '#55585d', 0.08); p.rect(3, 8, 12, 14, '#1d1c1e', 0.1); p.set(3, 8, '#55585d'); p.set(12, 8, '#55585d'); for (let x = 3; x < 13; x++) p.set(x, 14, '#3a3c40', 0.9 + p.r() * 0.2);
  if (lit) for (let x = 4; x < 12; x++) { const h = [2, 4, 3, 5, 4, 5, 3, 2][x - 4]!; for (let y = 0; y < h; y++) p.set(x, 13 - y, y < 1 ? '#fff0a0' : y < 2 ? '#ffd24a' : y < 4 ? '#f8901f' : '#d8501a'); } else for (const [x, k] of [[4, 0], [6, 1], [7, 0], [9, 1], [11, 0]] as const) p.set(x, 13, k ? '#6d3a1c' : '#3a2a22');
};

const paint: Record<string, Paint> = {
  grass_top: (p) => { p.mottle(GRASS, [2, 5, 6, 4, 1.4], [[4, 4, 0.6], [2, 2, 0.9], [1, 1, 0.9]]); for (let i = 0; i < 9; i++) { const x = p.r.int(0, 15), y = p.r.int(0, 15); p.dot(x, y, GRASS[4]!); p.dot(x, y + 1, GRASS[1]!); } },
  dirt: (p) => { p.mottle(DIRT, [2, 5, 6, 4, 1.5], [[4, 4, 0.7], [2, 2, 1], [1, 1, 0.6]]); for (const [x, y] of [[3, 4], [11, 2], [7, 10], [13, 12], [1, 13]] as const) { p.dot(x, y, '#8f8b86'); p.dot(x + 1, y, '#7a7672'); p.dot(x, y + 1, DIRT[0]!); p.dot(x + 1, y + 1, DIRT[0]!); } },
  grass_side: (p) => { paint.dirt!(p); const h = [4, 3, 3, 5, 4, 2, 3, 4, 5, 3, 2, 3, 4, 3, 5, 3]; for (let x = 0; x < T; x++) { for (let y = 0; y < h[x]!; y++) p.set(x, y, GRASS[y === 0 ? 3 : y === h[x]! - 1 ? 0 : p.r() < 0.5 ? 2 : 1]!); p.dim(x, h[x]!, 0.74); } },
  snowy_side: (p) => { paint.dirt!(p); const h = [5, 4, 4, 5, 6, 5, 4, 3, 4, 5, 5, 4, 3, 4, 5, 6]; for (let x = 0; x < T; x++) { for (let y = 0; y < h[x]!; y++) p.set(x, y, y === h[x]! - 1 ? '#c3d8e4' : '#f4fafc', 0.97 + p.r() * 0.04); p.dim(x, h[x]!, 0.74); } },
  path_top: (p) => { p.mottle(['#8d7040', '#a18250', '#b3945f', '#c3a56f', '#d2b680'], [2, 4, 6, 4, 1], SOFT); for (const [x, y] of [[2, 3], [9, 6], [13, 13], [5, 12]] as const) { p.dot(x, y, '#8d7040'); p.dot(x + 1, y, '#8d7040'); p.dot(x, y - 1, '#d2b680'); } },
  path_side: (p) => { paint.dirt!(p); for (let x = 0; x < T; x++) { p.set(x, 0, '#c3a56f'); p.set(x, 1, '#b3945f', 0.94 + p.r() * 0.1); if (p.r() < 0.6) p.set(x, 2, '#8d7040'); } },
  farmland: (p) => { p.mottle(['#3f2a19', '#4a3220', '#573b26', '#64462e'], [2, 4, 4, 2], [[16, 1, 0.6], [2, 1, 0.8], [1, 1, 0.5]]); for (const y of [0, 4, 8, 12]) for (let x = 0; x < T; x++) { p.dim(x, y, 0.72); p.dim(x, y + 2, 1.2); } },
  stone: (p) => p.mottle(STONE, [1.6, 4, 6, 3.6, 1], SOFT),
  cobble: stones(['#6d7074', '#7e8186', '#8f9297', '#9fa2a7', '#b0b3b8'], '#4b4d51', 11),
  mossy_cobble: (p) => { paint.cobble!(p); p.mottle(['#3f6b28', '#4f8232', '#639a42'], [2, 4, 2], [[4, 4, 1], [1, 1, 0.8]], 255, (x, y) => ((x * 5 + y * 3 + ((x >> 2) * 7 + (y >> 2) * 11)) % 13) < 5); },
  planks: planks(['#6e4f2a', '#a37c47', '#b48c54', '#c39c63']), spruce_planks: planks(['#3f2a15', '#694a28', '#7a5832', '#8b673e']), birch_planks: planks(['#8f8052', '#c2b077', '#d0bf87', '#dccd99']),
  log: bark(['#3f2f19', '#5b4526', '#6d5430', '#80653c']), log_top: rings(['#8a6938', '#a37c47', '#b48c54', '#c39c63'], ['#3f2f19', '#5b4526', '#6d5430', '#80653c']),
  spruce_log: bark(['#24170b', '#3a2612', '#4a321a', '#5b4024']), spruce_log_top: rings(['#54391d', '#694a28', '#7a5832', '#8b673e'], ['#24170b', '#3a2612', '#4a321a', '#5b4024']),
  birch_log: (p) => { p.mottle(['#c6c7bd', '#d8d9d0', '#e6e7df', '#f2f3ec'], [2, 4, 5, 3], [[2, 8, 1], [1, 4, 0.5]]); for (const [x, y, l] of [[1, 2, 4], [9, 1, 3], [5, 6, 5], [13, 7, 3], [0, 10, 3], [8, 11, 4], [4, 14, 3], [12, 13, 2]] as const) for (let k = 0; k < l; k++) { p.dot(x + k, y, k === 0 || k === l - 1 ? '#5c5a50' : '#2c2a25'); if (k && k < l - 1 && l > 3) p.dot(x + k, y + 1, '#8f8d82'); } },
  birch_log_top: rings(['#b3a169', '#c2b077', '#d0bf87', '#dccd99'], ['#8f8d82', '#d8d9d0', '#e6e7df', '#c6c7bd']),
  leaves: leaves(['#1f4a14', '#2f6a1e', '#3f8329', '#529a36', '#6bb249']), spruce_leaves: leaves(['#132e1e', '#1f4a30', '#2b5d3d', '#3a704b', '#4d855d']), cherry_leaves: leaves(['#b05a86', '#dc86ac', '#eda3c3', '#f8bfd7', '#ffdcea'], 0.4),
  sand: (p) => p.mottle(['#c9b97f', '#d5c78f', '#dfd29e', '#e8dcae', '#f1e7c0'], [1.4, 4, 6, 4, 1.2], [[8, 2, 0.7], [4, 2, 0.6], [1, 1, 0.7]]), red_sand: (p) => p.mottle(['#9d4f17', '#af5b1e', '#bf6826', '#ce7631', '#dc8742'], [1.4, 4, 6, 4, 1.2], [[8, 2, 0.7], [4, 2, 0.6], [1, 1, 0.7]]),
  gravel: stones(['#625e5c', '#767170', '#8a8583', '#9d9896', '#b3adaa'], '#6b6664', 24, 0.42),
  snow: (p) => p.mottle(['#dcebf2', '#e8f3f7', '#f3f9fb', '#fdfeff'], [1.4, 4, 7, 3], SOFT),
  ice: (p) => { p.mottle(['#7eaaeb', '#8fb8f2', '#9fc5f7', '#b0d2fb'], [2, 5, 5, 2], SOFT); for (const [x, y, n, d] of [[2, 1, 6, 1], [9, 3, 5, 1], [4, 10, 5, -1], [12, 9, 6, 1], [7, 7, 3, -1]] as const) for (let k = 0; k < n; k++) { p.dot(x + (k >> 1) * d, y + k, '#dcecff'); if (k % 2) p.dot(x + (k >> 1) * d + 1, y + k, '#c4dcff'); } },
  water: (p) => { const f = p.field([8, 8, 1], [4, 4, 0.7]); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const v = Math.abs(((f[y * T + x]! * 3.1) % 1) - 0.5); p.set(x, y, v < 0.06 ? '#5fa3e2' : v < 0.16 ? '#4483d4' : '#3570c8', 0.97 + p.r() * 0.06, v < 0.06 ? 195 : 180); } },
  glass: frame('#d7eef4', 0, '#c8e2ea', 255),
  bricks: bricks(['#8a3f2e', '#9a4a37', '#a85542', '#b5624e'], '#b9ada2', 8, 4), stone_bricks: bricks(['#74777b', '#808388', '#8b8e93', '#96999e'], '#54575b', 16, 8),
  mossy_bricks: (p) => { paint.stone_bricks!(p); const f = p.field([4, 4, 1], [2, 2, 0.6], [1, 1, 0.4]); f.forEach((v, i) => { const x = i % T, y = Math.floor(i / T), e = y % 8 > 5 || y % 8 === 0 ? 0.16 : 0; if (v + e > 1.12) p.set(x, y, ['#48762c', '#5a8c38', '#6da047'][Math.floor(p.r() * 3)]!); }); },
  bookshelf: (p) => { planks(['#6e4f2a', '#a37c47', '#b48c54', '#c39c63'])(p); for (const y of [0, 7, 8, 15]) for (let x = 0; x < T; x++) p.dim(x, y, y % 8 ? 0.82 : 1.1); const c = ['#a33327', '#2f6fa8', '#3f8a3c', '#c9a227', '#6d3b8c', '#8a5a2b', '#d8d2bf', '#1f7f7a']; for (const y0 of [1, 9]) { p.rect(1, y0, 14, y0 + 5, '#2b1c0d'); let x = 1, last = ''; while (x < 15) { const w = p.r.int(1, 2), k = p.r.pick(c.filter((q) => q !== last)), h = p.r.int(4, 6); last = k; for (let i = 0; i < w && x + i < 15; i++) for (let y = 0; y < h; y++) p.set(x + i, y0 + 5 - y, k, y === h - 1 ? 1.25 : i ? 0.78 : 1); if (h > 4) p.set(x, y0 + 3, '#ffe9a8', 0.95); x += w; if (p.r() < 0.1) x++; } } },
  obsidian: (p) => { p.mottle(['#0c0815', '#150f22', '#1f1733', '#2d2149', '#46356c'], [3, 5, 5, 2.4, 0.8], [[4, 4, 1], [2, 2, 0.8], [1, 1, 0.4]]); for (const [x, y] of [[3, 3], [11, 6], [6, 12]] as const) { p.dot(x, y, '#7457b0'); p.dot(x + 1, y - 1, '#46356c'); } },
  bedrock: (p) => p.mottle(['#1f1f20', '#3a3a3c', '#5b5b5e', '#7d7d80', '#a2a2a6'], [3, 4, 4, 3, 1.6], [[4, 4, 1], [2, 2, 0.9]]),
  iron_ore: ore('#8b6a56', '#d9ae93', '#f6dccd'), gold_ore: ore('#a8801c', '#f2cf3c', '#fff6b0'), diamond_ore: ore('#1f8f90', '#4fe0dc', '#dcfffd'), coal_ore: ore('#3c3e42', '#27282b', '#55585e'), emerald_ore: ore('#0f7a38', '#2bd763', '#b9ffd0'),
  iron_block: metal(['#9d9fa3', '#cbcdd0', '#dcdee0', '#e9ebec', '#ffffff']), gold_block: metal(['#b07a17', '#e6b52c', '#f6cf3f', '#fde068', '#fff6b5']), diamond_block: gem(['#2a9f9c', '#43c6c0', '#63e3db', '#8df2ec', '#d6fffc']), emerald_block: gem(['#0d7a36', '#1fa84c', '#31c964', '#5fe08a', '#c0ffd6']),
  coal_block: (p) => { p.mottle(['#0f0f11', '#1a1a1d', '#242529', '#323338', '#45474d'], [2, 4, 5, 3, 1], [[4, 4, 1], [2, 1, 0.8]]); p.bevel(1.35, 0.6); },
  tnt: (p) => { for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) p.set(x, y, ['#a3240f', '#d8402a', '#e2553e', '#c5331d'][x % 4]!, 0.96 + p.r() * 0.08); for (let x = 0; x < T; x++) { p.set(x, 0, '#7d1a0a'); p.set(x, 15, '#7d1a0a'); p.set(x, 4, '#8a1f0d'); p.set(x, 11, '#8a1f0d'); } p.rect(0, 5, 15, 10, '#f1ebe0', 0.04); for (let x = 0; x < T; x++) p.dim(x, 10, 0.86); const w = ['###', '.#.', '.#.', '.#.'], n = ['#.#', '###', '###', '#.#']; [w, n, w].forEach((g, i) => p.art(g, { '#': '#2a2a2a' }, 1 + i * 5, 6)); },
  tnt_top: (p) => { p.rect(0, 0, 15, 15, '#a3240f', 0.1); for (const x of [0, 4, 8, 12]) for (const y of [0, 4, 8, 12]) { p.art(['.oo.', 'orro', 'orRo', '.oo.'], { o: '#c5331d', r: '#f0dfc4', R: '#d8c4a4' }, x, y); } for (const [x, y] of [[5, 5], [9, 9], [9, 5], [5, 9]] as const) { p.set(x, y, '#3a3a3a'); p.set(x + 1, y + 1, '#6a6a6a'); } },
  chest: (p) => { chestSide(p); p.rect(7, 5, 8, 9, '#5f3a14'); }, chest_side: chestSide, chest_lock: (p) => { p.rect(0, 0, 15, 15, '#c3c9ce', 0.06); for (let x = 0; x < T; x++) { p.set(x, 5, '#eef2f4'); p.set(x, 8, '#7d8488'); } p.set(7, 7, '#4d5358'); p.set(8, 7, '#4d5358'); },
  chest_top: (p) => { boards(p, 0, 15); rim(p, 1, 1, 14, 14, chestWood[0]!); for (let x = 2; x < 14; x++) { p.dim(x, 2, 1.12); p.dim(x, 5, 0.84); p.dim(x, 9, 0.84); } },
  crafting_top: (p) => { planks(['#6e4f2a', '#a37c47', '#b48c54', '#c39c63'])(p); rim(p, 0, 0, 15, 15, '#5a3d1e'); rim(p, 1, 1, 14, 14, '#7a5630'); for (const k of [5, 10]) for (let i = 2; i < 14; i++) { p.set(k, i, '#4d331a'); p.set(i, k, '#4d331a'); } for (const x of [2, 6, 11]) for (const y of [2, 6, 11]) p.dim(x, y, 1.14); },
  crafting: (p) => { planks(['#6e4f2a', '#a37c47', '#b48c54', '#c39c63'])(p); p.rect(0, 0, 15, 3, '#7a5630', 0.08); for (let x = 0; x < T; x++) { p.dim(x, 0, 1.2); p.set(x, 3, '#4d331a'); } for (const x of [0, 15]) for (let y = 4; y < T; y++) p.set(x, y, '#7a5630', 0.95 + p.r() * 0.1); p.art(['mmm.', 'mMMm', '.hh.', '.hh.', '.hh.', '.hh.', '.hh.', '.HH.'], { m: '#c9ced1', M: '#8d959a', h: '#6d4a25', H: '#4d331a' }, 2, 5); p.art(['.....ss', '....sSs', '...sSs.', '..sSs..', '.sSs...', 'hSs....', 'Hh.....'], { s: '#d5dade', S: '#8d959a', h: '#6d4a25', H: '#4d331a' }, 7, 6); },
  crafting_side: (p) => { planks(['#6e4f2a', '#a37c47', '#b48c54', '#c39c63'])(p); p.rect(0, 0, 15, 3, '#7a5630', 0.08); for (let x = 0; x < T; x++) { p.dim(x, 0, 1.2); p.set(x, 3, '#4d331a'); } for (const x of [0, 15]) for (let y = 4; y < T; y++) p.set(x, y, '#7a5630', 0.95 + p.r() * 0.1); p.rect(3, 6, 12, 7, '#5a3d1e', 0.08); p.art(['.kk.....', 'k..k.rr.', '.kk..rr.', '..k..RR.', '..K..RR.'], { k: '#c9ced1', K: '#8d959a', r: '#b3412c', R: '#8a2f20' }, 4, 8); },
  furnace: furnaceFront(false), furnace_lit: furnaceFront(true), furnace_side: furnaceSide, furnace_top: (p) => { p.mottle(STONE, [2, 4, 5, 3, 1], [[4, 4, 1], [2, 2, 0.6], [1, 1, 0.3]]); p.bevel(1.14, 0.66); rim(p, 3, 3, 12, 12, '#6b6e72'); },
  glowstone: (p) => { const c = p.cells(14, 1.4), k = Array.from({ length: 14 }, () => p.r()); c.forEach((q, i) => p.set(i % T, Math.floor(i / T), q.edge < 0.9 ? '#a86f28' : ['#e8b04a', '#ffd873', '#fff0ad', '#fffbe0'][Math.min(3, Math.floor(k[q.id]! * 2.4 + (q.edge > 2.4 ? 1.2 : 0)))]!)); },
  sandstone: (p) => { p.mottle(['#cdbd86', '#d9ca95', '#e3d5a3'], [2, 5, 3], [[16, 1, 0.7], [4, 1, 0.8], [1, 1, 0.3]]); for (let x = 0; x < T; x++) { p.set(x, 0, '#e9dcae'); p.set(x, 3, '#b9a873'); p.set(x, 4, '#eadfb4'); p.set(x, 10, '#c4b47d'); p.set(x, 15, '#b09e69'); if (p.r() < 0.4) p.set(x, 11, '#c4b47d'); } }, sandstone_top: (p) => { p.mottle(['#d5c78f', '#dfd29e', '#e8dcae'], [2, 5, 3], SOFT); p.bevel(1.04, 0.9); },
  lava: (p) => { p.mottle(['#a5300a', '#cf4d10', '#e8701a', '#f79a2e', '#ffd05c'], [2.6, 4, 5, 3, 1.2], [[8, 8, 0.7], [4, 4, 1], [2, 2, 0.35]]); },
  lapis_ore: ore('#16307a', '#2f5fd0', '#8fb4ff'), quartz_ore: (p) => { paint.netherrack!(p); const G = ['.dd..', 'dmmd.', 'dmhmd', '.dmmd', '..dd.'], S = ['.dd.', 'dhmd', 'dmmd', '.dd.']; for (const [x, y, g] of [[1, 2, G], [9, 0, S], [10, 7, G], [4, 10, S], [14, 13, S]] as [number, number, string[]][]) g.forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.') p.dot(x + i, y + j, c === 'd' ? '#8f6a60' : c === 'h' ? '#ffffff' : '#e6ddd2', 0.95 + p.r() * 0.1); })); },
  nether_gold: (p) => { paint.netherrack!(p); const S = ['.dd.', 'dhmd', 'dmmd', '.dd.']; for (const [x, y] of [[1, 1], [8, 3], [12, 9], [3, 8], [8, 12]] as const) S.forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.' && (c !== 'd' || p.r() < 0.7)) p.dot(x + i, y + j, c === 'd' ? '#8a5a18' : c === 'h' ? '#fff3a8' : '#f2c53c', 0.95 + p.r() * 0.1); })); },
  soul_sand: (p) => { p.mottle(['#3b2a20', '#4a362a', '#594235', '#685041'], [2, 4, 4, 2], [[4, 2, 1], [2, 1, 0.7], [1, 1, 0.3]]); for (const [x, y] of [[2, 3], [10, 1], [6, 9], [12, 11]] as const) { for (const [i, j] of [[0, 0], [3, 0], [0, 1], [3, 1], [1, 3], [2, 3], [1, 4]] as const) p.dot(x + i, y + j, '#2a1c14'); p.dot(x + 1, y + 1, '#7a6050'); p.dot(x + 2, y + 1, '#7a6050'); } },
  nether_bricks: bricks(['#241015', '#2e151b', '#391b22', '#45222a'], '#16080b', 8, 4),
  nylium: (p) => { p.mottle(['#6d1016', '#87161d', '#a01f26', '#bd2f33'], [2, 5, 4, 1.6], [[4, 4, 0.7], [2, 2, 1], [1, 1, 0.7]]); for (let i = 0; i < 6; i++) p.dot(p.r.int(0, 15), p.r.int(0, 15), '#dd5a4c'); },
  nylium_side: (p) => { paint.netherrack!(p); const h = [3, 4, 2, 3, 5, 4, 3, 2, 4, 3, 5, 3, 2, 4, 3, 4]; for (let x = 0; x < T; x++) { for (let y = 0; y < h[x]!; y++) p.set(x, y, y === 0 ? '#bd2f33' : y === h[x]! - 1 ? '#6d1016' : p.r() < 0.5 ? '#a01f26' : '#87161d'); p.dim(x, h[x]!, 0.72); } },
  crimson_stem: (p) => { bark(['#331318', '#4a1b24', '#5c2230', '#6e2b3c'])(p); for (const [x, y, n] of [[2, 2, 5], [9, 7, 6], [13, 0, 4], [5, 11, 4]] as const) for (let i = 0; i < n; i++) { p.dot(x, y + i, i % 3 === 1 ? '#ff7a5a' : '#c22f3a'); } }, crimson_stem_top: rings(['#6a2a3e', '#7f3550', '#93405e', '#a54e6c'], ['#331318', '#4a1b24', '#5c2230', '#6e2b3c']),
  crimson_planks: planks(['#4a1f2f', '#5f2b40', '#6f344b', '#7e3f57', '#8e4b65']),
  wart_block: (p) => { const c = p.cells(16, 1.4); c.forEach((q, i) => p.set(i % T, Math.floor(i / T), q.edge < 0.9 ? '#4a0608' : q.dy + q.dx < -0.8 ? '#b8242a' : q.dy + q.dx < 0.8 ? '#8f1419' : '#6e0c10', 0.95 + p.r() * 0.1)); },
  crimson_roots: (p) => { for (const [x, h, d] of [[3, 7, -1], [5, 11, 0], [7, 8, 1], [8, 13, 0], [10, 9, -1], [12, 10, 1], [13, 6, 1]] as const) for (let y = 0; y < h; y++) p.set(x + (y > h * 0.6 ? d : 0), 15 - y, y === h - 1 ? '#ff6a5a' : y > h * 0.5 ? '#c4303a' : '#7d1420'); },
  fire: (p) => { const h = [5, 8, 7, 11, 13, 10, 8, 12, 15, 13, 9, 11, 14, 10, 7, 4]; for (let x = 0; x < T; x++) for (let y = 0; y < h[x]!; y++) { const q = y / h[x]!; if (q > 0.72 && p.r() < 0.28) continue; p.set(x, 15 - y, q < 0.2 ? '#fff3b0' : q < 0.42 ? '#ffd24a' : q < 0.68 ? '#ff9a22' : '#e2500f'); } },
  enchant_top: (p) => { paint.obsidian!(p); p.rect(2, 2, 13, 13, '#8e1f2a', 0.12); rim(p, 2, 2, 13, 13, '#c8a24a'); for (const [x, y] of [[0, 0], [14, 0], [0, 14], [14, 14]] as const) p.rect(x, y, x + 1, y + 1, '#4fe0dc', 0.2); p.rect(6, 6, 9, 9, '#c8a24a', 0.1); p.rect(7, 7, 8, 8, '#8e1f2a'); },
  enchant_side: (p) => { paint.obsidian!(p); p.rect(0, 4, 15, 7, '#8e1f2a', 0.14); for (let x = 0; x < T; x++) { p.set(x, 8, x % 4 < 2 ? '#c8a24a' : '#8e1f2a'); p.set(x, 4, '#c8a24a', 0.95); } for (const x of [0, 14]) p.rect(x, 4, x + 1, 6, '#4fe0dc', 0.2); },
  enchant_book: (p) => { p.rect(0, 0, 15, 15, '#efe6cc', 0.06); for (let y = 2; y < 15; y += 2) for (let x = 1; x < 15; x++) if (x !== 7 && x !== 8 && p.r() < 0.72) p.set(x, y, '#6b5a86'); for (let y = 0; y < T; y++) { p.dim(7, y, 0.72); p.dim(8, y, 0.82); } rim(p, 0, 0, 15, 15, '#7a4a24'); },
  anvil: (p) => { p.mottle(['#35373b', '#404247', '#4b4e53', '#575a60'], [2, 5, 4, 1.5], [[4, 2, 1], [2, 1, 0.6], [1, 1, 0.3]]); p.bevel(1.22, 0.7); }, anvil_top: (p) => { p.mottle(['#4b4e53', '#575a60', '#64686e', '#72767d'], [2, 5, 4, 1.5], [[8, 1, 1], [2, 1, 0.6]]); p.bevel(1.2, 0.72); for (const [x, y] of [[4, 6], [5, 6], [9, 9], [10, 9], [11, 8], [6, 11]] as const) p.dim(x, y, 0.72); },
  netherrack: (p) => p.mottle(['#4a1a1b', '#5f2626', '#743433', '#8b4643', '#a65d58'], [2.4, 4, 5, 3, 1], [[4, 2, 1], [2, 1, 0.8], [1, 1, 0.4]]), end_stone: (p) => { p.mottle(['#b9bd7b', '#cfd293', '#dee1a8', '#ebedbe'], [1.8, 4, 6, 3], [[4, 4, 1], [2, 2, 0.9]]); },
  quartz: (p) => { p.mottle(['#e2dcd2', '#ebe6dd', '#f3efe8'], [2, 6, 4], [[16, 4, 1], [8, 2, 0.6]]); p.bevel(1.03, 0.9); }, terracotta: (p) => p.mottle(['#8a5339', '#965d42', '#a1674b'], [2, 6, 2], SOFT),
  prismarine: (p) => { stones(['#4f9484', '#5fa694', '#74baa6', '#8fcdb9'], '#33695f', 9, 1)(p); }, sea_lantern: (p) => { p.rect(0, 0, 15, 15, '#9cc8bd', 0.05); p.bevel(1.12, 0.75); p.rect(2, 2, 13, 13, '#d5f0e8', 0.04); for (let i = 2; i < 14; i++) { p.set(i, 7, '#a9d8cc'); p.set(7, i, '#a9d8cc'); p.set(i, 8, '#ffffff'); p.set(8, i, '#ffffff'); } p.rect(5, 5, 10, 10, '#ffffff'); p.rect(6, 6, 9, 9, '#eafff8'); },
  hay: (p) => { p.mottle(['#96730f', '#b38d1f', '#cba62f', '#dfbd49'], [2, 4, 4, 2], [[2, 16, 0.6], [1, 4, 1]]); for (const y of [3, 4, 11, 12]) for (let x = 0; x < T; x++) p.set(x, y, y % 2 ? '#b0432b' : '#8a2f1d', 0.95 + p.r() * 0.1); }, hay_top: rings(['#96730f', '#b38d1f', '#cba62f', '#dfbd49'], ['#96730f', '#b38d1f', '#cba62f', '#dfbd49']),
  pumpkin: pumpkinSide, pumpkin_top: (p) => { p.mottle(['#b8620f', '#cb741a', '#dc8524', '#e99634'], [2, 4, 4, 2], [[4, 4, 1], [1, 1, 0.4]]); for (let i = 0; i < T; i++) for (const [x, y] of [[i, i], [i, 15 - i], [7, i], [i, 7]] as const) p.set(x, y, '#a3520b', 0.92 + p.r() * 0.16); p.rect(6, 6, 9, 9, '#6f7a2c', 0.12); p.set(7, 7, '#93a045'); p.set(8, 7, '#93a045'); },
  jack: (p) => { pumpkinSide(p); p.art(['..o....o..', '.oyo..oyo.', 'oywyooywyo', 'oyyyooyyyo', '...o..o...', '....oo....', 'oo......oo', 'oyooooooyo', 'oyyoyyoyyo', '.oywwwwyo.', '..oooooo..'], { o: '#7a3606', y: '#ffd23a', w: '#fff6b8' }, 3, 3); },
  melon: (p) => { p.mottle(['#4c7a1d', '#5b8d27', '#6da034', '#83b447'], [2, 4, 4, 2], [[2, 16, 1], [1, 4, 0.5]]); for (const x of [2, 6, 10, 14]) for (let y = 0; y < T; y++) { p.set(x, y, '#3b6413', 0.95 + p.r() * 0.1); if (p.r() < 0.3) p.set(wrap(x + 1), y, '#4c7a1d'); } }, melon_top: (p) => p.mottle(['#3b6413', '#4c7a1d', '#6da034', '#83b447'], [2, 4, 4, 2], [[4, 4, 1], [1, 1, 0.8]]),
  cactus: (p) => { for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) p.set(x, y, ['#3c6d25', '#4f8a30', '#62a03e', '#4f8a30'][x % 4]!, 0.96 + p.r() * 0.08); for (const x of [2, 6, 10, 14]) for (let y = (x >> 2) % 2 ? 1 : 3; y < T; y += 4) { p.set(x, y, '#f0f2d4'); p.set(x, wrap(y + 1), '#2f5a1c'); } }, cactus_top: (p) => { p.mottle(['#4f8a30', '#62a03e', '#74b04c'], [2, 4, 3]); rim(p, 1, 1, 14, 14, '#3c6d25'); for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11], [7, 8]] as const) p.set(x, y, '#f0f2d4'); },
  slime: (p) => { p.rect(0, 0, 15, 15, '#7bd05f', 0.05, 165); p.mottle(['#4fa837', '#5fb845', '#6cc552'], [2, 4, 2], [[4, 4, 1], [2, 2, 0.5]], 235, (x, y) => x > 2 && x < 13 && y > 2 && y < 13); for (let i = 0; i < T; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]] as const) p.set(x, y, '#a6ec8f', 1, 215); p.set(4, 4, '#d6ffc8', 1, 240); p.set(5, 4, '#d6ffc8', 1, 240); p.set(4, 5, '#d6ffc8', 1, 240); },
  note: (p) => { planks(['#3d2413', '#6a4326', '#7b5131', '#8c603d'])(p); rim(p, 0, 0, 15, 15, '#4d2f18'); p.art(['...nn.', '...nNn', '...n.n', '...n..', '...n..', '.nnn..', 'nnnn..', '.nn...'], { n: '#f2d8a0', N: '#d9b878' }, 5, 4); },
  lantern: (p) => { p.rect(0, 0, 15, 15, '#ffcf73', 0.06); for (let y = 9; y < T; y++) for (const x of [5, 10]) p.set(x, y, '#3c424c', 0.95 + p.r() * 0.1); for (let x = 0; x < T; x++) { p.set(x, 9, '#4d5560'); p.set(x, 15, '#3c424c'); } p.rect(6, 11, 9, 13, '#fff6cf'); for (const [x, y] of [[5, 5], [10, 5], [5, 10], [10, 10]] as const) p.set(x, y, '#3c424c'); }, lantern_cap: (p) => { p.rect(0, 0, 15, 15, '#4d5560', 0.1); },
  // La antorcha mide 2×10 píxeles centrados: solo se ve esa franja.
  torch: (p) => { p.rect(0, 0, 15, 15, '#7a5a34', 0); for (let y = 8; y < T; y++) for (const x of [7, 8]) p.set(x, y, y % 3 ? (x === 7 ? '#8f6c40' : '#6b4d2a') : '#5a3f20'); p.rect(6, 6, 9, 6, '#fff6b8'); p.rect(6, 7, 9, 7, '#ffc23a'); p.set(8, 8, '#e8761c'); p.set(7, 8, '#ffa52a'); }, torch_top: (p) => p.rect(0, 0, 15, 15, '#fff2a8'),
  tall_grass: (p) => { for (const [x0, h, s, k] of [[1, 8, 1, 1], [3, 12, -1, 0], [4, 7, 1, 2], [6, 14, 1, 1], [8, 9, -1, 2], [9, 13, 1, 0], [11, 10, -1, 1], [12, 14, 1, 2], [14, 8, -1, 0], [7, 6, 1, 0]] as const) { let x: number = x0; for (let y = 0; y < h; y++) { p.dot(x, 15 - y, GRASS[Math.min(4, Math.floor(y / h * 3.4) + (k === 2 ? 1 : 0))]!, k ? 1 : 0.92); if (y > h * 0.5 && y % 3 === 0) x += s; } } },
  poppy: flower(['..rr...', '.rRRr..', 'rRwRRr.', 'rRRkRr.', '.rRRr..', '..rr...'], { r: '#c22a20', R: '#e8463a', w: '#ff8a7c', k: '#2a1512' }), dandelion: flower(['..yy...', '.yYYy..', 'yYYoYy.', '.yYYy..', '..yy...'], { y: '#e8b010', Y: '#ffd935', o: '#fff2a0' }, 4), cornflower: flower(['b..b..b', '.bBBb..', 'bBlBBb.', '.bBBb..', 'b..b.b.'], { b: '#3a5fd0', B: '#5f8bf2', l: '#d5e0ff' }, 3),
  mushroom: (p) => { p.art(['...rrrr...', '.rrRRwwrr.', 'rRwRRRwRRr', 'rRRRwRRRRr', 'rrrrrrrrrr', '...sSSs...', '...sSSs...', '...sSSs...', '..ssSSss..'], { r: '#a32a1e', R: '#d5432f', w: '#fff4ea', s: '#c9bca2', S: '#efe6d2' }, 3, 7); },
  sapling: (p) => { for (let y = 9; y < T; y++) { p.set(7, y, '#6d5430'); p.set(8, y, '#5b4526'); } p.art(['....gg....', '..gGGgg...', '.gGlGGGg..', 'gGGGGlGGg.', '.dGGGGGGGg', 'gGlGGdGGd.', '.dGGdGGg..', '..dd..dd..'], { g: '#3f8329', G: '#529a36', l: '#83c45c', d: '#2f6a1e' }, 3, 2); },
  wheat_0: (p) => { for (const x of [1, 4, 7, 10, 13]) for (let y = 0; y < 3 + (x % 2); y++) { p.set(x + (y > 2 ? 1 : 0), 15 - y, y > 1 ? '#6fbf4a' : '#4b9a30'); } }, wheat_1: (p) => { for (const x of [1, 3, 6, 8, 11, 13]) for (let y = 0; y < 8 + (x % 3); y++) { p.set(x, 15 - y, y > 6 ? '#a3c94a' : '#5fa838'); if (y === 5) p.set(x + 1, 14 - y, '#7fc04e'); } }, wheat_2: (p) => { for (const x of [1, 4, 7, 10, 13]) { for (let y = 0; y < 8; y++) p.set(x, 15 - y, '#b08d2a', 0.92 + p.r() * 0.16); p.art(['.y.', 'yYy', 'YyY', 'yYy', 'YyY', '.y.'], { y: '#cfa534', Y: '#edca5a' }, x - 1, 2 + (x % 3)); } },
  portal: (p) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const v = Math.sin((x * 2 + y) * Math.PI / 8) + Math.cos((y * 2 - x) * Math.PI / 8) + Math.sin((x - y) * Math.PI / 4) * 0.5; p.set(x, y, v > 1.3 ? '#f0d6ff' : v > 0.6 ? '#c17bf7' : v > -0.3 ? '#8d3fdc' : '#5a1aa8', 0.96 + p.r() * 0.08, v > 1.3 ? 225 : 185); } },
  end_portal: (p) => { p.mottle(['#070d18', '#0c1626', '#13243a'], [3, 5, 3], [[4, 4, 1], [1, 1, 0.6]]); for (let i = 0; i < 26; i++) p.set(p.r.int(0, 15), p.r.int(0, 15), p.r.pick(['#36d6c0', '#7a5cff', '#ffffff', '#2f8fae'])); }, magma: (p) => { const c = p.cells(8, 1.4); c.forEach((q, i) => p.set(i % T, Math.floor(i / T), q.edge < 0.7 ? '#ffd35a' : q.edge < 1.4 ? '#f07a1f' : q.edge < 2 ? '#7a2a12' : ['#2d1510', '#3a1c14', '#4a251a'][Math.floor(p.r() * 3)]!)); },
  bed_head: (p) => { planks(['#4d331a', '#7a5630', '#8a6535', '#9b7442'])(p); p.rect(1, 7, 14, 10, '#eceae2', 0.04); for (let x = 1; x < 15; x++) p.dim(x, 10, 0.82); rim(p, 0, 7, 15, 15, '#5a3d1e'); },
};
const shade = (c: string, k: number) => '#' + hex(c).map((v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0')).join('');
for (const [k, c] of [['red', '#b3312c'], ['blue', '#3b52b8'], ['green', '#5fae22'], ['yellow', '#edc12c']] as const) {
  const cloth = [shade(c, 0.8), shade(c, 0.92), c, shade(c, 1.12)], blanket = (p: Px, only: (x: number, y: number) => boolean) => p.mottle(cloth, [1, 3, 5, 2], [[8, 2, 1], [2, 2, 0.5]], 255, only);
  paint['bed_' + k] = (p) => { blanket(p, () => true); p.rect(0, 0, 15, 5, cloth[1]!); p.rect(1, 1, 14, 4, '#f3f2ec', 0.03); for (let x = 2; x < 14; x++) p.dim(x, 4, 0.88); for (let x = 0; x < T; x++) { p.set(x, 6, '#ffffff', 0.93); p.set(x, 7, cloth[0]!); } for (let y = 6; y < T; y++) { p.dim(0, y, 0.82); p.dim(15, y, 0.82); } for (let x = 0; x < T; x++) p.dim(x, 15, 0.8); };
  const side = (flip: boolean): Paint => (p) => { planks(['#4d331a', '#7a5630', '#8a6535', '#9b7442'])(p); blanket(p, (_x, y) => y > 6 && y < 12); for (let x = 0; x < T; x++) { p.dim(x, 7, 1.12); p.dim(x, 11, 0.72); } for (let i = 0; i < 6; i++) { const x = flip ? 15 - i : i; for (let y = 7; y < 11; y++) p.set(x, y, i === 5 ? '#d5d3ca' : '#f3f2ec', y === 10 ? 0.86 : 1); } for (const x of [0, 1, 14, 15]) for (let y = 12; y < T; y++) p.set(x, y, '#5a3d1e', 0.95 + p.r() * 0.1); };
  paint[`bed_${k}_side`] = side(true); paint[`bed_${k}_side2`] = side(false); paint[`bed_${k}_foot`] = (p) => { planks(['#4d331a', '#7a5630', '#8a6535', '#9b7442'])(p); blanket(p, (_x, y) => y > 6 && y < 12); for (let x = 0; x < T; x++) { p.dim(x, 7, 1.12); p.dim(x, 11, 0.72); } for (const x of [0, 1, 14, 15]) for (let y = 12; y < T; y++) p.set(x, y, '#5a3d1e', 0.95 + p.r() * 0.1); };
}
for (const [k, , c] of DYES) {
  paint['wool_' + k] = (p) => { p.mottle([shade(c, 0.84), shade(c, 0.94), shade(c, 1.02), shade(c, 1.12)], [2, 4, 5, 2], [[4, 4, 0.8], [2, 2, 0.8], [1, 1, 0.5]]); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const s = (x + (y >> 1) * 2) % 4; if (y % 2 === 0 && s === 0) p.dim(x, y, 1.1); else if (y % 2 && s === 1) p.dim(x, y, 0.86); } };
  paint['concrete_' + k] = (p) => p.mottle([shade(c, 0.96), c, shade(c, 1.04)], [2, 7, 2], SOFT); paint['stained_' + k] = frame(c, 105, c, 215);
}

const cache = new Map<string, Px>(), pack = new Map<string, Uint8ClampedArray>();
function px(key: string): Uint8ClampedArray { const o = pack.get(key); if (o) return o; let p = cache.get(key); if (!p) { let h = 7; for (const c of key) h = Math.imul(h, 31) + c.charCodeAt(0); p = new Px(h >>> 0); (paint[key] ?? ((q: Px) => q.rect(0, 0, 15, 15, '#ff00ff', 0.2)))(p); cache.set(key, p); } return p.d; }
/** Sustituye dibujos por los del paquete que ha cargado el jugador. Solo se llama al arrancar, antes de pintar nada. */
export function usePack(t: Record<string, Uint8ClampedArray>) { for (const [k, d] of Object.entries(t)) if (d.length === T * T * 4) pack.set(k, d); }
export const packed = (key: string) => pack.get(key);

/** Capa de cada textura dentro del array que usa el sombreador. */
export const LAYERS = [...new Set(BLOCKS.filter((b) => b.shape !== 'none').flatMap((b) => [...b.faces, b.tex[1], ...(b.parts ?? []).map((q) => q.tex)]))];
export const layerOf = (key: string) => LAYERS.indexOf(key);
export function layerData(): Uint8Array {
  const out = new Uint8Array(LAYERS.length * T * T * 4);
  LAYERS.forEach((k, i) => { // La imagen se guarda invertida en vertical: v=0 es el borde inferior.
    const d = px(k); for (let y = 0; y < T; y++) out.set(d.subarray((T - 1 - y) * T * 4, (T - y) * T * 4), (i * T + y) * T * 4);
  });
  return out;
}
const tiles = new Map<string, HTMLCanvasElement>();
export function tile(key: string): HTMLCanvasElement { let c = tiles.get(key); if (!c) { c = document.createElement('canvas'); c.width = c.height = T; c.getContext('2d')!.putImageData(new ImageData(px(key) as Uint8ClampedArray<ArrayBuffer>, T, T), 0, 0); tiles.set(key, c); } return c; }
/** Colores representativos para las partículas al romper un bloque. */
export function sample(key: string, r: () => number): RGB { const d = px(key); for (let i = 0; i < 8; i++) { const k = Math.floor(r() * 256) * 4; if (d[k + 3]! > 40) return [d[k]! / 255, d[k + 1]! / 255, d[k + 2]! / 255]; } return [0.6, 0.6, 0.6]; }
