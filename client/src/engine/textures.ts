import { BLOCKS, DYES } from '../../../shared/blocks.ts';
import { rng, type Rng } from '../../../shared/rng.ts';

/** Todas las texturas se pintan por código, píxel a píxel: arte propio y cero descargas. */
export const T = 16;
type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
class Px {
  readonly d = new Uint8ClampedArray(T * T * 4); readonly r: Rng;
  constructor(seed: number) { this.r = rng(seed); }
  set(x: number, y: number, c: string | RGB, k = 1, a = 255) { if (x < 0 || y < 0 || x >= T || y >= T) return; const q = typeof c === 'string' ? hex(c) : c, i = (y * T + x) * 4; this.d[i] = q[0] * k; this.d[i + 1] = q[1] * k; this.d[i + 2] = q[2] * k; this.d[i + 3] = a; }
  /** Relleno con grano: cada píxel varía su brillo. */
  noise(c: string, v = 0.12, a = 255) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) this.set(x, y, c, 1 - v / 2 + this.r() * v, a); }
  rect(x0: number, y0: number, x1: number, y1: number, c: string, v = 0, a = 255) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c, 1 - v / 2 + this.r() * v, a); }
  spots(c: string, n: number, s = 1, v = 0.1) { for (let i = 0; i < n; i++) { const x = this.r.int(0, T - 1), y = this.r.int(0, T - 1); for (let k = 0; k < s; k++) this.set((x + this.r.int(0, 1) * k) % T, (y + this.r.int(0, 1)) % T, c, 1 - v / 2 + this.r() * v); } }
  dim(x: number, y: number, k: number) { const i = (y * T + x) * 4; this.d[i]! *= k; this.d[i + 1]! *= k; this.d[i + 2]! *= k; }
  bevel(l = 1.18, s = 0.72) { for (let i = 0; i < T; i++) { this.dim(i, 0, l); this.dim(0, i, l); this.dim(i, T - 1, s); this.dim(T - 1, i, s); } }
}
type Paint = (p: Px) => void;

const planks = (c: string): Paint => (p) => { p.noise(c, 0.1); for (let q = 0; q < 4; q++) { const y = q * 4 + 3, j = [5, 12, 2, 9][q]!; for (let x = 0; x < T; x++) { p.dim(x, y, 0.66); p.dim(x, y - 3, 1.07); if (p.r() < 0.35) p.dim(x, y - 1 - p.r.int(0, 1), 0.9); } for (let k = 1; k < 4; k++) p.dim(j, y - k, 0.72); } };
const bark = (c: string, dark: string): Paint => (p) => { p.noise(c, 0.12); for (let x = 0; x < T; x++) { let y = p.r.int(0, 5); while (y < T) { const l = p.r.int(3, 7); if (x % 3 !== 1) for (let k = 0; k < l; k++) p.set(x, y + k, dark, 0.9 + p.r() * 0.2); y += l + p.r.int(1, 4); } } };
const rings = (c: string, rim: string): Paint => (p) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); p.set(x, y, d > 6.6 ? rim : c, (d > 6.6 ? 0.92 : Math.floor(d) % 2 ? 0.84 : 1.04) + p.r() * 0.1); } };
const bricks = (c: string, m: string, w = 8, h = 4): Paint => (p) => { p.noise(m, 0.1); for (let r = 0; r < T / h; r++) for (let b = -1; b < T / w + 1; b++) { const x0 = b * w + (r % 2 ? w / 2 : 0), k = 0.88 + p.r() * 0.22; for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) p.set(x0 + x, r * h + y, c, k * (y === 0 ? 1.1 : y === h - 2 ? 0.88 : 1) * (0.95 + p.r() * 0.1)); } };
const stoneBricks = (c: string): Paint => (p) => { bricks(c, '#565a5e', 16, 8)(p); for (let i = 0; i < 14; i++) p.dim(p.r.int(0, 15), p.r.int(0, 15), 0.86); };
const leaves = (a: string, b: string, c: string): Paint => (p) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = p.r(); if (k < 0.16) p.set(x, y, a, 0.5, 0); else p.set(x, y, k < 0.45 ? a : k < 0.8 ? b : c, 0.88 + p.r() * 0.2); } };
const ore = (c: string, hi: string): Paint => (p) => { paint.stone!(p); for (const [x, y] of [[3, 3], [10, 2], [6, 8], [12, 10], [3, 12]] as const) { const n = p.r.int(3, 5); for (let i = 0; i < n; i++) p.set(x + p.r.int(-1, 1), y + p.r.int(-1, 1), c, 0.85 + p.r() * 0.2); p.set(x, y, hi); p.set(x + 1, y + 1, c, 0.6); } };
const metal = (c: string): Paint => (p) => { p.noise(c, 0.05); for (let i = 1; i < 15; i++) if (i % 4 === 0) for (let x = 1; x < 15; x++) p.dim(x, i, 0.9); p.bevel(1.2, 0.68); };
const gem = (c: string): Paint => (p) => { p.noise(c, 0.06); for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) if ((i + j) % 7 === 0) p.dim(i, j, 1.18); for (let i = 3; i < 13; i++) { p.dim(i, 3, 1.25); p.dim(3, i, 1.2); p.dim(i, 12, 0.72); p.dim(12, i, 0.75); } p.bevel(1.25, 0.65); };
const flower = (petal: string, heart: string): Paint => (p) => { for (let y = 8; y < T; y++) p.set(7, y, '#3f7d2c', 0.9 + p.r() * 0.2); p.set(6, 12, '#4f9637'); p.set(5, 11, '#4f9637'); p.set(8, 13, '#4f9637'); p.set(9, 12, '#5aa840'); for (const [x, y] of [[7, 3], [5, 5], [9, 5], [7, 7], [6, 4], [8, 4], [6, 6], [8, 6], [6, 5], [8, 5], [7, 4], [7, 6]] as const) p.set(x, y, petal, 0.85 + p.r() * 0.25); p.set(7, 5, heart); };
const frame = (c: string, a: number, line: string, la: number): Paint => (p) => { p.rect(0, 0, 15, 15, c, 0, a); for (let i = 0; i < T; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]] as const) p.set(x, y, line, 1, la); for (const [x, y] of [[3, 5], [4, 4], [5, 3], [9, 12], [10, 11], [11, 10], [12, 9]] as const) p.set(x, y, '#ffffff', 1, Math.min(255, a + 90)); };

const paint: Record<string, Paint> = {
  grass_top: (p) => { p.noise('#67a53b', 0.2); p.spots('#7cbd4a', 34); p.spots('#558e30', 30); },
  dirt: (p) => { p.noise('#86613f', 0.16); p.spots('#6d4d31', 22); p.spots('#9b7552', 16); p.spots('#77787a', 3); },
  grass_side: (p) => { paint.dirt!(p); for (let x = 0; x < T; x++) { const h = p.r.int(2, 5); for (let y = 0; y < h; y++) p.set(x, y, y === h - 1 ? '#4f862d' : '#67a53b', 0.9 + p.r() * 0.2); } },
  path_top: (p) => { p.noise('#b1925b', 0.12); p.spots('#9a7d4a', 22); p.spots('#c5a86f', 16); },
  path_side: (p) => { paint.dirt!(p); for (let x = 0; x < T; x++) { p.set(x, 0, '#b1925b'); p.set(x, 1, '#a08250'); if (p.r() < 0.5) p.set(x, 2, '#94774a'); } },
  stone: (p) => { p.noise('#83868a', 0.08); for (let i = 0; i < 9; i++) { const x = p.r.int(0, 12), y = p.r.int(0, 15), l = p.r.int(2, 5); for (let k = 0; k < l; k++) p.set((x + k) % T, y, i % 2 ? '#72757a' : '#93969a', 0.96 + p.r() * 0.08); } },
  cobble: (p) => { p.noise('#55585c', 0.1); for (const [x, y, w, h] of [[0, 0, 5, 4], [6, 0, 4, 3], [11, 1, 4, 4], [1, 5, 4, 4], [6, 4, 5, 5], [12, 6, 4, 4], [0, 10, 5, 5], [6, 10, 4, 5], [11, 11, 4, 4]] as const) { const k = 0.88 + p.r() * 0.24; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!((i === 0 || i === w - 1) && (j === 0 || j === h - 1))) p.set(x + i, y + j, '#8d9094', k * (j === 0 ? 1.1 : j === h - 1 ? 0.84 : 1)); } },
  planks: planks('#b88d54'), spruce_planks: planks('#79552f'), birch_planks: planks('#d3c186'),
  log: bark('#6f5533', '#54401f'), log_top: rings('#b88d54', '#5f4827'), spruce_log: bark('#452f1a', '#2f1f10'), spruce_log_top: rings('#79552f', '#3a2714'),
  birch_log: (p) => { p.noise('#dcdcd2', 0.07); for (let i = 0; i < 9; i++) { const x = p.r.int(0, 13), y = p.r.int(0, 15); for (let k = 0; k < p.r.int(2, 4); k++) p.set(x + k, y, '#34322c'); } }, birch_log_top: rings('#d3c186', '#dcdcd2'),
  leaves: leaves('#356b22', '#458a2d', '#5ba43c'), spruce_leaves: leaves('#234a30', '#2f5e3c', '#3f7450'), cherry_leaves: leaves('#d87fa8', '#efa6c6', '#ffd0e2'),
  sand: (p) => { p.noise('#dccf9c', 0.09); p.spots('#c9ba82', 20); p.spots('#eae0b6', 14); }, red_sand: (p) => { p.noise('#be6726', 0.1); p.spots('#a55518', 20); p.spots('#d17a37', 14); },
  gravel: (p) => { p.noise('#807b78', 0.18); p.spots('#5f5b59', 26, 2); p.spots('#a59f9b', 20, 2); p.spots('#8d7565', 8); },
  snow: (p) => { p.noise('#f2f8fa', 0.04); p.spots('#dfecf1', 20); }, ice: (p) => { p.noise('#93bdf3', 0.06); for (let i = 0; i < 5; i++) { let x = p.r.int(0, 15), y = 0; while (y < T) { p.set(x, y, '#c4dcff'); y++; if (p.r() < 0.5) x = (x + 1) % T; if (p.r() < 0.25) break; } } },
  water: (p) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, Math.sin((x + y * 2) * 0.8) + Math.sin(x * 0.7 - y) > 1.1 ? '#6fb0f0' : '#3672cf', 0.92 + p.r() * 0.12, 175); },
  glass: (p) => frame('#d7eef4', 0, '#c3dde6', 255)(p),
  bricks: bricks('#a3513c', '#b7aba0'), stone_bricks: stoneBricks('#8b8e93'), mossy_bricks: (p) => { stoneBricks('#858a86')(p); p.spots('#5b8a3a', 26, 2); p.spots('#719f48', 14); },
  bookshelf: (p) => { planks('#b88d54')(p); const c = ['#a33327', '#2f6fa8', '#3f8a3c', '#c9a227', '#6d3b8c', '#8a5a2b', '#d8d2bf']; for (const y0 of [1, 9]) { p.rect(1, y0, 14, y0 + 5, '#3a2814'); let x = 1; while (x < 15) { const w = p.r.int(1, 2), k = p.r.pick(c), h = p.r.int(4, 5); for (let i = 0; i < w && x + i < 15; i++) for (let y = 0; y <= h; y++) p.set(x + i, y0 + 5 - y, k, y === h ? 1.2 : i ? 0.8 : 1); x += w; if (p.r() < 0.12) x++; } } },
  obsidian: (p) => { p.noise('#1a1228', 0.3); p.spots('#3b2a5c', 16, 2); p.spots('#0d0916', 20, 2); p.spots('#5c4491', 5); },
  bedrock: (p) => { p.noise('#565656', 0.3); p.spots('#2b2b2b', 40, 2); p.spots('#8d8d8d', 22, 2); },
  iron_ore: ore('#d9ae93', '#f0d3c2'), gold_ore: ore('#f2cf3c', '#fff39a'), diamond_ore: ore('#4fe0dc', '#c9fffb'), coal_ore: ore('#2d2e31', '#4a4c50'), emerald_ore: ore('#2bd763', '#a9ffc6'),
  iron_block: metal('#dcdcdc'), gold_block: metal('#f6d13c'), diamond_block: gem('#5fe3da'), emerald_block: gem('#2cc75c'),
  tnt: (p) => { p.noise('#d2381f', 0.12); for (let x = 3; x < T; x += 4) for (let y = 0; y < T; y++) p.dim(x, y, 0.72); p.rect(0, 5, 15, 10, '#efe9df', 0.05); const w = ['111', '010', '010', '010'], n = ['101', '111', '111', '101']; [w, n, w].forEach((g, i) => g.forEach((r, y) => [...r].forEach((c, x) => { if (c === '1') p.set(1 + i * 5 + x, 6 + y, '#2a2a2a'); }))); },
  tnt_top: (p) => { p.noise('#d2381f', 0.12); for (const x of [2, 6, 10]) for (const y of [2, 6, 10]) { p.rect(x, y, x + 3, y + 3, '#efe0c8', 0.08); p.set(x + 1, y + 1, '#3a3a3a'); p.set(x + 2, y + 2, '#6a6a6a'); } },
  chest: (p) => { p.noise('#a06c2b', 0.1); for (let i = 0; i < T; i++) { p.dim(i, 0, 0.5); p.dim(i, 15, 0.45); p.dim(0, i, 0.5); p.dim(15, i, 0.5); p.dim(i, 6, 0.45); p.dim(i, 7, 1.15); } p.rect(7, 5, 8, 8, '#c9ced1'); p.set(7, 8, '#7d8488'); p.set(8, 8, '#7d8488'); }, chest_top: (p) => { p.noise('#a06c2b', 0.1); p.bevel(0.5, 0.45); for (let x = 1; x < 15; x++) p.dim(x, 8, 0.86); },
  crafting_top: (p) => { planks('#a87641')(p); p.bevel(0.6, 0.55); for (const k of [5, 10]) for (let i = 2; i < 14; i++) { p.set(k, i, '#4d331a'); p.set(i, k, '#4d331a'); } }, crafting: (p) => { planks('#b88d54')(p); p.rect(0, 0, 15, 2, '#6d4a25', 0.1); for (let i = 4; i < 11; i++) p.set(3, i, '#5b4120'); p.rect(2, 4, 5, 5, '#9aa0a4', 0.1); for (let i = 0; i < 7; i++) { p.set(9 + (i >> 1), 5 + i, '#c9ced1'); p.set(10 + (i >> 1), 5 + i, '#7d8488'); } },
  furnace: (p) => { paint.cobble!(p); p.rect(3, 8, 12, 13, '#1c1a19'); for (let x = 4; x < 12; x++) { const h = p.r.int(1, 4); for (let y = 0; y < h; y++) p.set(x, 13 - y, y < 2 ? '#ffd34a' : '#f2801c'); } p.rect(3, 3, 12, 5, '#3f4144', 0.1); }, furnace_top: (p) => { p.noise('#7b7e82', 0.08); p.bevel(1.1, 0.7); },
  glowstone: (p) => { p.noise('#c08b3e', 0.2); for (let i = 0; i < 13; i++) { const x = p.r.int(0, 13), y = p.r.int(0, 13); p.rect(x, y, x + p.r.int(1, 2), y + p.r.int(1, 2), p.r.pick(['#ffe79a', '#fff6cf', '#ffd466'])); } },
  sandstone: (p) => { p.noise('#dccf9c', 0.06); for (const [y, k] of [[3, 0.88], [4, 1.05], [9, 0.9], [13, 0.86], [15, 0.8]] as const) for (let x = 0; x < T; x++) p.dim(x, y, k); }, sandstone_top: (p) => p.noise('#e2d6a6', 0.05),
  netherrack: (p) => { p.noise('#72302f', 0.2); p.spots('#4f1d1e', 26, 2); p.spots('#96504c', 20, 2); }, end_stone: (p) => { p.noise('#dcdfa0', 0.08); p.spots('#c3c785', 22, 2); p.spots('#eff1c4', 12, 2); },
  quartz: (p) => { p.noise('#ece7df', 0.03); for (let i = 0; i < T; i++) { p.dim(i, 15, 0.92); p.dim(15, i, 0.94); } }, terracotta: (p) => p.noise('#985f45', 0.07),
  prismarine: (p) => { bricks('#66a896', '#3f7a70', 8, 8)(p); p.spots('#83c7b3', 18); p.spots('#4a8a7e', 16); }, sea_lantern: (p) => { p.noise('#b5d6cd', 0.08); p.rect(3, 3, 12, 12, '#e4fbf3', 0.06); p.rect(5, 5, 10, 10, '#ffffff'); p.bevel(0.9, 0.8); },
  hay: (p) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, y % 3 ? '#cba62a' : '#a9851c', 0.86 + p.r() * 0.28); for (const x of [3, 12]) for (let y = 0; y < T; y++) p.set(x, y, '#a3452a'); }, hay_top: rings('#cba62a', '#a9851c'),
  pumpkin_top: (p) => { p.noise('#c8761b', 0.08); for (let i = 0; i < T; i += 4) for (let y = 0; y < T; y++) p.dim(i, y, 0.84); p.rect(6, 6, 9, 9, '#6d6a2a', 0.1); }, jack: (p) => { p.noise('#d07f1f', 0.07); for (let i = 0; i < T; i += 4) for (let y = 0; y < T; y++) p.dim(i, y, 0.8); for (const x of [3, 10]) { p.rect(x, 4, x + 2, 6, '#ffe04a'); p.set(x + 1, 3, '#ffe04a'); } p.rect(3, 10, 12, 11, '#ffd23a'); for (const x of [4, 7, 10]) p.rect(x, 9, x + 1, 9, '#ffe04a'); for (const x of [5, 9]) p.set(x, 12, '#ffc02a'); },
  melon: (p) => { for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) p.set(x, y, x % 4 < 2 ? '#6c9a2a' : '#4d7a1c', 0.9 + p.r() * 0.2); }, melon_top: (p) => { p.noise('#6c9a2a', 0.14); p.spots('#4d7a1c', 24, 2); },
  cactus: (p) => { for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) p.set(x, y, x % 4 === 0 ? '#3d6b22' : '#5a8f31', 0.94 + p.r() * 0.12); for (let i = 0; i < 12; i++) p.set(p.r.int(0, 3) * 4 + 2, p.r.int(0, 15), '#e8ecc8'); }, cactus_top: (p) => { p.noise('#6ba23c', 0.08); p.bevel(0.7, 0.7); },
  slime: (p) => { p.rect(0, 0, 15, 15, '#7bd05f', 0.05, 170); p.rect(3, 3, 12, 12, '#5fb845', 0.06, 235); for (let i = 0; i < T; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]] as const) p.set(x, y, '#a2e88b', 1, 210); },
  note: (p) => { planks('#7a5236')(p); p.bevel(0.75, 0.6); for (const [x, y] of [[9, 3], [9, 4], [10, 4], [9, 5], [11, 5], [9, 6], [9, 7], [9, 8], [9, 9], [8, 10], [7, 10], [7, 9], [8, 9], [8, 11], [7, 11]] as const) p.set(x, y, '#f2d8a0'); },
  lantern: (p) => { p.rect(0, 0, 15, 15, '#ffd98a', 0.08); p.rect(0, 0, 15, 3, '#3f4650', 0.1); p.rect(0, 13, 15, 15, '#3f4650', 0.1); for (const x of [0, 5, 10, 15]) p.rect(x, 0, x, 15, '#4d5560'); p.rect(6, 6, 9, 10, '#fffbe0'); },
  torch: (p) => { p.rect(0, 0, 15, 15, '#7a5a34', 0.12); p.rect(0, 0, 15, 6, '#ffcf4a', 0.1); p.rect(0, 0, 15, 2, '#fff6b8'); }, torch_top: (p) => p.rect(0, 0, 15, 15, '#fff2a8'),
  tall_grass: (p) => { for (let i = 0; i < 11; i++) { let x = p.r.int(1, 14); const h = p.r.int(5, 13), k = p.r.pick(['#5c9a35', '#6fb043', '#4b812a']), s = p.r.chance(0.5) ? 1 : -1; for (let y = 0; y < h; y++) { p.set(x, 15 - y, k, 0.8 + y / h * 0.35); if (y > h * 0.6 && p.r() < 0.45) x += s; } } },
  poppy: flower('#d8342b', '#2a1512'), dandelion: flower('#ffd935', '#e09a18'), cornflower: flower('#4f7be8', '#c7d5ff'),
  mushroom: (p) => { p.rect(6, 10, 9, 15, '#e3d8c2', 0.08); p.rect(3, 7, 12, 9, '#c23a2c', 0.08); p.rect(4, 5, 11, 6, '#d84a3a', 0.08); p.rect(6, 4, 9, 4, '#d84a3a'); for (const [x, y] of [[5, 7], [9, 6], [11, 8], [7, 5]] as const) p.set(x, y, '#ffffff'); },
  portal: (p) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const v = Math.sin((x * 2 + y) * Math.PI / 8) + Math.cos((y * 2 - x) * Math.PI / 8); p.set(x, y, v > 0.8 ? '#e6c2ff' : v > 0 ? '#a558ec' : '#6a24b8', 0.92 + p.r() * 0.16, v > 0.8 ? 225 : 185); } },
  end_portal: (p) => { p.noise('#0c1626', 0.4); p.spots('#36d6c0', 16); p.spots('#7a5cff', 14); p.spots('#ffffff', 8); }, magma: (p) => { p.noise('#3b1a12', 0.24); for (let i = 0; i < 5; i++) { let x = p.r.int(0, 15), y = p.r.int(0, 15); for (let k = 0; k < 10; k++) { p.set(x, y, p.r.pick(['#ff9a2e', '#ffc84a', '#e8541a'])); if (p.r() < 0.5) x = (x + 1) % T; else y = (y + 1) % T; } } },
};
for (const [k, c] of [['red', '#b3312c'], ['blue', '#3b52b8'], ['green', '#5fae22'], ['yellow', '#edc12c']] as const) {
  paint['bed_' + k] = (p) => { p.noise(c, 0.07); p.rect(1, 1, 14, 5, '#f1f1ea', 0.04); for (let x = 0; x < T; x++) p.dim(x, 6, 0.75); p.bevel(1.05, 0.8); };
  paint[`bed_${k}_side`] = (p) => { p.noise('#8a6535', 0.1); p.rect(0, 7, 15, 11, c, 0.08); for (let x = 0; x < T; x++) p.dim(x, 11, 0.75); };
}
for (const [k, , c] of DYES) {
  paint['wool_' + k] = (p) => { p.noise(c, 0.08); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const s = (x + (y >> 1) * 3) % 5; if (s === 0) p.dim(x, y, 0.87); else if (s === 1 && y % 2) p.dim(x, y, 1.1); } };
  paint['concrete_' + k] = (p) => p.noise(c, 0.03); paint['stained_' + k] = (p) => frame(c, 105, c, 215)(p);
}

const cache = new Map<string, Px>();
function px(key: string): Px { let p = cache.get(key); if (!p) { let h = 7; for (const c of key) h = Math.imul(h, 31) + c.charCodeAt(0); p = new Px(h >>> 0); (paint[key] ?? ((q: Px) => q.noise('#ff00ff', 0.2)))(p); cache.set(key, p); } return p; }

/** Capa de cada textura dentro del array que usa el sombreador. */
export const LAYERS = [...new Set(BLOCKS.filter((b) => b.shape !== 'none').flatMap((b) => b.tex))];
export const layerOf = (key: string) => LAYERS.indexOf(key);
export function layerData(): Uint8Array {
  const out = new Uint8Array(LAYERS.length * T * T * 4);
  LAYERS.forEach((k, i) => { // La imagen se guarda invertida en vertical: v=0 es el borde inferior.
    const d = px(k).d; for (let y = 0; y < T; y++) out.set(d.subarray((T - 1 - y) * T * 4, (T - y) * T * 4), (i * T + y) * T * 4);
  });
  return out;
}
const tiles = new Map<string, HTMLCanvasElement>();
export function tile(key: string): HTMLCanvasElement { let c = tiles.get(key); if (!c) { c = document.createElement('canvas'); c.width = c.height = T; c.getContext('2d')!.putImageData(new ImageData(px(key).d as Uint8ClampedArray<ArrayBuffer>, T, T), 0, 0); tiles.set(key, c); } return c; }
/** Colores representativos para las partículas al romper un bloque. */
export function sample(key: string, r: () => number): RGB { const d = px(key).d; for (let i = 0; i < 8; i++) { const k = Math.floor(r() * 256) * 4; if (d[k + 3]! > 40) return [d[k]! / 255, d[k + 1]! / 255, d[k + 2]! / 255]; } return [0.6, 0.6, 0.6]; }
