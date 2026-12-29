import { B, LIQ, liquid } from '../blocks.ts';
import { fbm, noise3, rng } from '../rng.ts';
import { World } from '../world.ts';
import type { GameMap, P3 } from './types.ts';

export const NETHER = 128, NETHER_H = 64, LAVA_Y = 12;
export const NETHER_ENV: GameMap['env'] = { sky: 'nether', fog: 78, ambient: 2.3, music: 'mystery' };

/** El Nether de cada mundo: cavernas sobre un mar de lava, valle de almas, bosque carmesí y una fortaleza. Misma semilla, mismo Nether. */
export function netherMap(seed: number): GameMap {
  const S = NETHER, H = NETHER_H, L = S * S, w = new World(S, H, S), d = w.data, r = rng(seed ^ 0x4e7e), s = seed % 90000 + 311;
  // Densidad en una rejilla de 4×4×4, interpolada: cavernas amplias a coste bajo.
  const G = S / 4 + 1, V = H / 4 + 1, g = new Float32Array(G * G * V), at = (x: number, y: number, z: number) => g[(y * G + z) * G + x]!;
  for (let y = 0; y < V; y++) for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) {
    const X = x * 4, Y = y * 4, Z = z * 4, edge = Math.max(0, 8 - Math.min(X, Z, S - X, S - Z)) / 8, low = Math.max(0, 13 - Y) / 13, high = Math.max(0, Y - 45) / 15;
    g[(y * G + z) * G + x] = noise3(X / 25, Y / 15, Z / 25, s) * 0.62 + noise3(X / 11, Y / 8, Z / 11, s + 40) * 0.38 + low * 0.2 + high * 0.5 + edge * 0.7;
  }
  for (let y = 0; y < H; y++) { const b = y >> 2, v = (y & 3) / 4; for (let z = 0; z < S; z++) { const c = z >> 2, q = (z & 3) / 4; for (let x = 0; x < S; x++) {
    const a = x >> 2, u = (x & 3) / 4, f = (Y: number) => (at(a, Y, c) * (1 - u) + at(a + 1, Y, c) * u) * (1 - q) + (at(a, Y, c + 1) * (1 - u) + at(a + 1, Y, c + 1) * u) * q, i = (y * S + z) * S + x;
    d[i] = y === 0 || y === H - 1 || x === 0 || z === 0 || x === S - 1 || z === S - 1 || ((y === 1 || y === H - 2) && r() < 0.5) ? B.BEDROCK : f(b) * (1 - v) + f(b + 1) * v > 0.55 ? B.NETHERRACK : y <= LAVA_Y ? B.LAVA : 0;
  } } }
  // Vetas.
  const vein = (n: number, block: number, y0: number, y1: number, a: number, b: number) => { for (let k = 0; k < n; k++) { let x = r.int(2, S - 3), y = r.int(y0, y1), z = r.int(2, S - 3); for (let q = r.int(a, b); q > 0; q--) { if (w.get(x, y, z) === B.NETHERRACK) w.set(x, y, z, block); const f = r.int(0, 5); if (f < 2) x += f * 2 - 1; else if (f < 4) y += f * 2 - 5; else z += f * 2 - 9; } } };
  vein(620, B.QUARTZ_ORE, 4, 58, 5, 11); vein(190, B.NETHER_GOLD, 4, 50, 4, 8);
  // Suelos: bosque carmesí, valle de almas y orillas de magma.
  for (let z = 1; z < S - 1; z++) for (let x = 1; x < S - 1; x++) { const t = fbm(x / 38, z / 38, s + 77); for (let y = 2, i = (y * S + z) * S + x; y < H - 3; y++, i += L) { if (d[i] !== B.NETHERRACK || d[i + L]) { if (d[i] === B.NETHERRACK && LIQ[d[i + L]!] && r() < 0.12) d[i] = B.MAGMA; continue; } if (y <= LAVA_Y + 1 && r() < 0.35) d[i] = r() < 0.4 ? B.MAGMA : B.GRAVEL; else if (t > 0.56) d[i] = B.NYLIUM; else if (t < 0.41) { d[i] = B.SOUL_SAND; if (d[i - L] === B.NETHERRACK) d[i - L] = B.SOUL_SAND; } } }
  fortress(w, r);
  const chests: GameMap['chests'] = []; for (let i = 0; i < d.length; i++) if (d[i] === B.CHEST) chests.push({ p: [i % S, Math.floor(i / L), Math.floor(i / S) % S], tier: 2 });
  // Hongos gigantes, raíces y fuegos.
  for (let z = 4; z < S - 4; z++) for (let x = 4; x < S - 4; x++) for (let y = 3; y < H - 14; y++) {
    const id = w.get(x, y, z); if (w.get(x, y + 1, z) || !id) continue; const k = r();
    if (id === B.NYLIUM) { if (k < 0.022) fungus(w, x, y + 1, z, r); else if (k < 0.16) w.set(x, y + 1, z, B.CRIMSON_ROOTS); } else if (id === B.NETHERRACK && k < 0.006) w.set(x, y + 1, z, B.FIRE);
  }
  // Racimos de piedra luminosa en el techo y cascadas de lava.
  for (let k = 0, n = 0; k < 9000 && n < 95; k++) { const x = r.int(4, S - 5), y = r.int(22, H - 4), z = r.int(4, S - 5); if (d[w.idx(x, y, z)] || w.get(x, y + 1, z) !== B.NETHERRACK) continue; n++; let a = x, b = y, c = z; for (let q = r.int(7, 15); q > 0; q--) { if (!w.get(a, b, c)) w.set(a, b, c, B.GLOWSTONE); const f = r.int(0, 6); if (f < 2) a += f * 2 - 1; else if (f < 4) c += f * 2 - 5; else b--; if (y - b > 3) b = y; if (Math.abs(a - x) > 2) a = x; if (Math.abs(c - z) > 2) c = z; } }
  for (let k = 0, n = 0; k < 4000 && n < 26; k++) { const x = r.int(4, S - 5), y = r.int(26, H - 5), z = r.int(4, S - 5); if (w.get(x, y, z) || w.get(x, y + 1, z) !== B.NETHERRACK || w.get(x, y - 6, z)) continue; n++; w.set(x, y + 1, z, B.LAVA); for (let b = y; b > 0 && !w.get(x, b, z); b--) w.set(x, b, z, liquid(2, 8)); }
  return { world: w, env: NETHER_ENV, spawns: [[S / 2, 40, S / 2, 0]], labels: [], npcs: [], chests, view: [S / 2, 38, S / 2 + 20, 0, -0.2] };
}
function fungus(w: World, x: number, y: number, z: number, r: ReturnType<typeof rng>) {
  const h = r.int(5, 9); for (let k = 0; k <= h; k++) if (w.get(x, y + k, z)) return;
  for (let k = -2; k <= 1; k++) { const q = k < 0 ? 2 : 1; for (let c = -q; c <= q; c++) for (let a = -q; a <= q; a++) { if (Math.abs(a) === q && Math.abs(c) === q && r() < 0.7) continue; if (k === -2 && Math.max(Math.abs(a), Math.abs(c)) < 2) continue; if (!w.get(x + a, y + h + k, z + c)) w.set(x + a, y + h + k, z + c, r() < 0.07 ? B.GLOWSTONE : B.WART_BLOCK); } }
  for (let k = 0; k < h; k++) w.set(x, y + k, z, B.CRIMSON_STEM);
}
/** Puentes de ladrillo en cruz sobre pilares, una sala central y otra al final de cada brazo. */
function fortress(w: World, r: ReturnType<typeof rng>) {
  const N = B.NETHER_BRICKS, cx = Math.round(NETHER / 2 + r.int(-14, 14)), cz = Math.round(NETHER / 2 + r.int(-14, 14)), y = 26;
  const pillar = (x: number, z: number) => { for (let k = y - 1; k > 1; k--) { const id = w.get(x, k, z); if (id && !LIQ[id]) break; w.set(x, k, z, N); } };
  const room = (x: number, z: number, q: number, h: number, chests: P3[]) => {
    w.shell(x - q, y, z - q, x + q, y + h, z + q, N); for (const a of [-q, q]) for (const b of [-q, q]) pillar(x + a, z + b); for (const [a, b] of [[q, 0], [-q, 0], [0, q], [0, -q]] as const) for (let k = -1; k <= 1; k++) w.fill(x + a + (b ? k : 0), y + 1, z + b + (a ? k : 0), x + a + (b ? k : 0), y + 3, z + b + (a ? k : 0), 0);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { w.fill(x + a * (q - 1), y + 1, z + b * (q - 1), x + a * (q - 1), y + 2, z + b * (q - 1), N); w.set(x + a * (q - 1), y + 3, z + b * (q - 1), B.GLOWSTONE); } for (const c of chests) w.set(...c, B.CHEST);
  };
  const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, len = arms.map(() => r.int(26, 34));
  arms.forEach(([a, b], i) => { for (let k = 6; k < len[i]!; k++) for (let q = -2; q <= 2; q++) { const x = cx + a * k + b * q, z = cz + b * k + a * q; w.fill(x, y + 1, z, x, y + 4, z, 0); w.set(x, y, z, N); if (Math.abs(q) === 2) { w.set(x, y + 1, z, N); if (k % 7 === 0) pillar(x, z); } } });
  room(cx, cz, 6, 7, [[cx + 4, y + 1, cz - 2], [cx - 4, y + 1, cz + 2]]); arms.forEach(([a, b], i) => { const x = cx + a * (len[i]! + 3), z = cz + b * (len[i]! + 3); room(x, z, 4, 5, [[x + (a ? a * 2 : 2), y + 1, z + (b ? b * 2 : 2)]]); });
}
