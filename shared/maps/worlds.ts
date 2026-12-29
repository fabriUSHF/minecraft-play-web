import { B, concrete, stained, wool } from '../blocks.ts';
import { fbm, rng, type Rng } from '../rng.ts';
import { World } from '../world.ts';
import { face, type GameMap, type P3, type P4 } from './types.ts';

// ---------------------------------------------------------------- Murder Mystery
export interface MurderMap extends GameMap { gold: P3[] }
type Room = 'library' | 'kitchen' | 'dining' | 'bedroom' | 'music' | 'trophy' | 'greenhouse' | 'study' | 'storage' | 'bath';

export function murderMap(seed: number): MurderMap {
  const SX = 77, SZ = 67, Y = 5, F2 = Y + 6, TOP = Y + 12, w = new World(SX, 34, SZ), r = rng(seed);
  const xs = [10, 28, 48, 66], zs = [10, 25, 39, 54], rooms: P3[] = [];
  // Jardín.
  w.fill(0, 0, 0, SX - 1, Y - 1, SZ - 1, B.DIRT); w.fill(0, Y, 0, SX - 1, Y, SZ - 1, B.GRASS);
  w.walls(1, Y + 1, 1, SX - 2, Y + 3, SZ - 2, B.SPRUCE_LEAVES); w.walls(0, Y + 1, 0, SX - 1, 33, SZ - 1, B.BARRIER);
  w.fill(36, Y, 54, 40, Y, SZ - 3, B.PATH); w.fill(4, Y, 58, SX - 5, Y, 60, B.PATH); w.fill(4, Y, 4, 6, Y, 60, B.PATH); w.fill(SX - 7, Y, 4, SX - 5, Y, 60, B.PATH); w.fill(4, Y, 4, SX - 5, Y, 6, B.PATH);
  w.disc(20, Y, 60, 3, B.STONE_BRICKS); w.disc(20, Y, 60, 2, B.WATER); w.disc(56, Y, 60, 3, B.STONE_BRICKS); w.disc(56, Y, 60, 2, B.WATER);
  for (const [x, z] of [[8, 8], [68, 8], [8, 56], [69, 56], [30, 62], [46, 62]] as const) w.tree(x, Y + 1, z, r, B.SPRUCE_LOG, B.SPRUCE_LEAVES);
  for (let i = 0; i < 90; i++) { const x = r.int(2, SX - 3), z = r.int(2, SZ - 3); if (w.get(x, Y, z) === B.GRASS && !w.get(x, Y + 1, z)) w.set(x, Y + 1, z, r.pick([B.TALL_GRASS, B.POPPY, B.MUSHROOM])); }
  for (const x of [35, 41]) for (const z of [57, 62]) { w.fill(x, Y + 1, z, x, Y + 2, z, B.FENCE); w.set(x, Y + 3, z, B.JACK); }

  // Casco de la mansión.
  w.fill(10, Y, 10, 66, Y, 54, B.SPRUCE_PLANKS); w.fill(10, Y + 1, 10, 66, TOP, 54, 0);
  w.fill(10, F2, 10, 66, F2, 54, B.PLANKS); w.fill(29, F2, 26, 47, F2, 38, 0);
  w.fill(9, TOP, 9, 67, TOP, 55, B.SPRUCE_PLANKS);
  for (let k = 0; k < 9; k++) w.fill(9 + k, TOP + 1 + k, 9 + k, 67 - k, TOP + 1 + k, 55 - k, k === 8 ? B.SPRUCE_PLANKS : concrete('gray'));
  for (const x of xs) w.fill(x, Y + 1, 10, x, TOP - 1, 54, B.BIRCH_PLANKS);
  for (const z of zs) w.fill(10, Y + 1, z, 66, TOP - 1, z, B.BIRCH_PLANKS);
  w.walls(10, Y + 1, 10, 66, TOP - 1, 54, B.BRICKS);
  for (const x of xs) for (const z of zs) w.fill(x, Y + 1, z, x, TOP - 1, z, B.SPRUCE_LOG);
  w.walls(10, F2, 10, 66, F2, 54, B.SPRUCE_LOG);
  // Puertas entre salas contiguas en ambas plantas, y ventanas al exterior.
  for (const y of [Y, F2]) {
    for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) {
      const cx = (xs[c]! + xs[c + 1]!) >> 1, cz = (zs[q]! + zs[q + 1]!) >> 1;
      if (c < 2) w.fill(xs[c + 1]!, y + 1, cz, xs[c + 1]!, y + 3, cz + 1, 0);
      if (q < 2) w.fill(cx, y + 1, zs[q + 1]!, cx + 1, y + 3, zs[q + 1]!, 0);
      for (const [a, b] of [[-5, -2], [3, 6]] as const) {
        if (q === 0) w.fill(cx + a, y + 2, 10, cx + b, y + 3, 10, B.GLASS); if (q === 2) w.fill(cx + a, y + 2, 54, cx + b, y + 3, 54, B.GLASS);
        if (c === 0) w.fill(10, y + 2, cz + a, 10, y + 3, cz + b - 1, B.GLASS); if (c === 2) w.fill(66, y + 2, cz + a, 66, y + 3, cz + b - 1, B.GLASS);
      }
    }
  }
  w.fill(37, Y + 1, 54, 39, Y + 3, 54, 0);
  // Barandilla de la galería: el gran salón es de doble altura, con pasarela alrededor.
  w.fill(29, F2, 26, 30, F2, 38, B.PLANKS); w.fill(46, F2, 26, 47, F2, 38, B.PLANKS); w.fill(29, F2, 26, 47, F2, 27, B.PLANKS);
  for (let x = 31; x <= 45; x++) w.set(x, F2 + 1, 27, B.FENCE);
  for (let z = 28; z <= 38; z++) { w.set(30, F2 + 1, z, B.FENCE); w.set(46, F2 + 1, z, B.FENCE); }
  // Escalinata central con descansillo hacia la galería norte.
  for (let i = 0; i < 12; i++) for (let x = 36; x <= 40; x++) { const y = Y + 1 + Math.floor(i / 2); w.fill(x, Y + 1, 37 - i + 1, x, y, 37 - i + 1, x === 36 || x === 40 ? B.QUARTZ : wool('red')); if (i % 2 === 0) w.set(x, y, 38 - i, B.QUARTZ_SLAB); }
  for (let x = 36; x <= 40; x++) w.set(x, F2 + 1, 27, 0);
  w.fill(36, F2, 26, 40, F2, 27, wool('red'));
  w.fill(38, TOP - 3, 32, 38, TOP - 1, 32, B.FENCE); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]] as const) w.set(38 + a, TOP - 4, 32 + b, B.GLOWSTONE);
  w.disc(38, Y, 40, 1, B.SPRUCE_PLANKS); w.fill(31, Y, 28, 34, Y, 37, wool('red')); w.fill(42, Y, 28, 45, Y, 37, wool('red'));

  const kinds = r.shuffle<Room>(['library', 'kitchen', 'dining', 'bedroom', 'music', 'trophy', 'greenhouse', 'study', 'storage', 'bedroom', 'bath', 'library', 'study', 'bedroom', 'trophy', 'storage']);
  for (const y of [Y, F2]) for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) {
    if (c === 1 && q === 1) continue;
    furnish(w, r, kinds.pop()!, xs[c]! + 1, y, zs[q]! + 1, xs[c + 1]! - 1, zs[q + 1]! - 1);
    rooms.push([(xs[c]! + xs[c + 1]!) >> 1, y + 1, (zs[q]! + zs[q + 1]!) >> 1]);
  }
  // Puntos de oro: celdas libres repartidas por la casa y el jardín.
  const gold: P3[] = [];
  for (let i = 0; i < 4000 && gold.length < 70; i++) {
    const x = r.int(4, SX - 5), z = r.int(4, SZ - 5), y = r.pick([Y + 1, F2 + 1]), inside = x > 10 && x < 66 && z > 10 && z < 54;
    if (!inside && y !== Y + 1) continue;
    if (w.get(x, y, z) || w.get(x, y + 1, z) || !w.solid(x, y - 1, z) || gold.some((g) => g[1] === y && Math.hypot(g[0] - x, g[2] - z) < 4)) continue;
    gold.push([x, y, z]);
  }
  const spawns: P4[] = r.shuffle(rooms.slice()).map((p) => { const s = freeSpot(w, p); return [s[0] + 0.5, s[1], s[2] + 0.5, r() * 6.28]; });
  return { world: w, env: { sky: 'night', fog: 90, ambient: 0.62, music: 'mystery' }, spawns, labels: [], npcs: [], chests: [], gold, view: [38.5, Y + 13, SZ - 4, 0.25, -0.12] };
}
function freeSpot(w: World, [x, y, z]: P3): P3 {
  for (let rad = 0; rad < 6; rad++) for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++)
    if (!w.get(x + a, y, z + b) && !w.get(x + a, y + 1, z + b) && w.solid(x + a, y - 1, z + b)) return [x + a, y, z + b];
  return [x, y, z];
}
function furnish(w: World, r: Rng, k: Room, x0: number, y: number, z0: number, x1: number, z1: number) {
  const cx = (x0 + x1) >> 1, cz = (z0 + z1) >> 1, f = y + 1;
  const put = (x: number, yy: number, z: number, id: number) => { // Nunca tapa los pasos de puerta.
    const door = (Math.abs(x - cx) <= 2 && (z <= z0 + 1 || z >= z1 - 1)) || (Math.abs(z - cz) <= 2 && (x <= x0 + 1 || x >= x1 - 1));
    if (!door || yy >= f + 3) w.set(x, yy, z, id);
  };
  const box = (a: number, b: number, c: number, d: number, e: number, g: number, id: number) => { for (let x = a; x <= d; x++) for (let yy = b; yy <= e; yy++) for (let z = c; z <= g; z++) put(x, yy, z, id); };
  const rug = (id: number) => w.fill(cx - 3, y, cz - 2, cx + 3, y, cz + 2, id);
  for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] as const) put(a, f + 3, b, B.LANTERN);
  w.set(cx, f + 4, cz, B.GLOWSTONE);
  switch (k) {
    case 'library': rug(wool('green')); for (let x = x0 + 1; x < x1; x += 4) { box(x, f, z0 + 2, x + 1, f + 2, cz - 3, B.BOOKSHELF); box(x, f, cz + 3, x + 1, f + 2, z1 - 2, B.BOOKSHELF); } box(x0, f, z0, x1, f + 2, z0, B.BOOKSHELF); break;
    case 'kitchen': w.fill(x0, y, z0, x1, y, z1, B.QUARTZ); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if ((x + z) & 1) w.set(x, y, z, concrete('gray')); box(x0, f, z0, x1, f, z0, B.QUARTZ); box(x0 + 2, f, z0, x0 + 4, f, z0, B.FURNACE); box(cx - 3, f, cz, cx + 3, f, cz, B.PLANKS); put(cx - 3, f + 1, cz, B.JACK); box(x1, f, z0, x1, f + 1, z0 + 3, concrete('white')); break;
    case 'dining': rug(wool('red')); box(cx - 5, f, cz, cx + 5, f, cz + 1, B.OAK_SLAB); for (let i = -5; i <= 5; i += 2) { put(cx + i, f, cz - 2, B.OAK_SLAB); put(cx + i, f, cz + 3, B.OAK_SLAB); } put(cx - 5, f, cz, B.PLANKS); put(cx - 5, f + 1, cz, B.LANTERN); break;
    case 'bedroom': rug(wool('light_blue')); { const bed = r.pick([B.BED_RED, B.BED_BLUE, B.BED_GREEN]); box(x0 + 2, f, z0, x0 + 3, f, z0 + 1, bed); box(x1 - 3, f, z0, x1 - 2, f, z0 + 1, bed); } box(x0, f, z1, x0 + 2, f + 2, z1, B.SPRUCE_PLANKS); put(x1, f, z1, B.CHEST); break;
    case 'music': rug(wool('purple')); box(cx - 2, f, cz - 1, cx + 2, f, cz, concrete('black')); box(cx - 2, f, cz + 1, cx + 2, f, cz + 1, B.QUARTZ_SLAB); put(cx, f, cz + 3, B.OAK_SLAB); for (let i = 0; i < 5; i++) put(x0 + 1, f, z0 + 1 + i * 2, B.NOTE); break;
    case 'trophy': rug(wool('orange')); for (let x = x0 + 1; x <= x1 - 1; x += 3) for (const z of [z0 + 1, z1 - 1]) { put(x, f, z, B.QUARTZ); put(x, f + 1, z, r.pick([B.GOLD_BLOCK, B.DIAMOND_BLOCK, B.BELL, B.EMERALD_BLOCK, B.JACK])); } break;
    case 'greenhouse': w.fill(x0 + 1, y, z0 + 1, x1 - 1, y, z1 - 1, B.GRASS); for (let i = 0; i < 26; i++) put(r.int(x0 + 1, x1 - 1), f, r.int(z0 + 1, z1 - 1), r.pick([B.POPPY, B.CORNFLOWER, B.DANDELION, B.TALL_GRASS])); for (const [a, b] of [[x0 + 3, z0 + 3], [x1 - 3, z1 - 3]] as const) { box(a, f, b, a, f + 2, b, B.LOG); box(a - 1, f + 2, b - 1, a + 1, f + 3, b + 1, B.LEAVES); } break;
    case 'study': rug(wool('brown')); box(cx - 2, f, cz - 2, cx + 2, f, cz - 2, B.SPRUCE_PLANKS); put(cx, f, cz - 4, B.OAK_SLAB); put(cx + 2, f + 1, cz - 2, B.LANTERN); box(x0, f, z0, x0 + 4, f + 2, z0, B.BOOKSHELF); put(x1, f, z0, B.BRICKS); box(x1 - 4, f, z1, x1, f + 3, z1, B.BRICKS); put(x1 - 2, f, z1, B.MAGMA); break;
    case 'storage': for (let i = 0; i < 16; i++) { const x = r.int(x0 + 1, x1 - 1), z = r.int(z0 + 1, z1 - 1), h = r.int(0, 2); for (let q = 0; q <= h; q++) put(x, f + q, z, r.pick([B.PLANKS, B.SPRUCE_PLANKS, B.CHEST, B.HAY])); } break;
    case 'bath': w.fill(x0, y, z0, x1, y, z1, B.PRISMARINE); box(cx - 3, f, cz - 2, cx + 3, f, cz + 2, B.QUARTZ); box(cx - 2, f, cz - 1, cx + 2, f, cz + 1, B.WATER); for (const x of [x0 + 1, x1 - 1]) box(x, f, z0, x, f + 3, z0, B.QUARTZ); break;
  }
}

// ---------------------------------------------------------------- Survival Games
export interface SurvivalMap extends GameMap { center: [number, number]; radius: number }
export function survivalMap(seed: number): SurvivalMap {
  const S = 161, C = 80, SEA = 14, w = new World(S, 64, S), r = rng(seed), R = 72;
  const H = new Int16Array(S * S);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - C, z - C), coast = R + (fbm(x / 13, z / 13, seed + 3) - 0.5) * 14;
    let h = SEA + 3 + (fbm(x / 26, z / 26, seed) - 0.35) * 24;
    const flat = Math.min(1, Math.max(0, (d - 24) / 14));
    h = (SEA + 5) * (1 - flat) + h * flat;
    h -= Math.max(0, (d - coast + 12) / 12) ** 1.5 * 16;
    const y = Math.max(3, Math.round(h)); H[z * S + x] = y;
    const cold = z < C - 22 + (fbm(x / 9, z / 9, 8) - 0.5) * 14, dry = !cold && x > C + 24 + (fbm(x / 9, z / 9, 5) - 0.5) * 14;
    const top = y <= SEA ? B.SAND : cold ? B.SNOW : dry ? B.RED_SAND : B.GRASS, mid = y <= SEA || dry ? (dry ? B.TERRACOTTA : B.SAND) : B.DIRT;
    for (let k = 0; k <= y; k++) w.set(x, k, z, k === 0 ? B.BEDROCK : k === y ? top : k > y - 4 ? mid : B.STONE);
    for (let k = y + 1; k <= SEA; k++) w.set(x, k, z, B.WATER);
  }
  const chests: GameMap['chests'] = [], chest = (x: number, y: number, z: number, tier: number) => { w.set(x, y, z, B.CHEST); chests.push({ p: [x, y, z], tier }); };
  const G = SEA + 5;
  // Cornucopia y pedestales.
  w.disc(C, G, C, 21, B.GRASS); w.disc(C, G, C, 7, B.STONE_BRICKS); w.disc(C, G, C, 5, B.GOLD_BLOCK); w.disc(C, G, C, 4, B.QUARTZ);
  for (let k = 0; k < 7; k++) { const rad = 3.6 - k * 0.35; for (let a = -4; a <= 4; a++) for (let b = 0; b <= 5; b++) { const q = Math.hypot(a, b - 0.5); if (q <= rad && q > rad - 1.2) w.set(C + a, G + 1 + b, C - 3 + k, k % 3 === 1 ? B.GOLD_BLOCK : wool('yellow')); } }
  for (const [a, b] of [[0, 0], [1, -1], [-1, -1], [0, -2], [5, 3], [-5, 3], [5, -4], [-5, -4]] as const) chest(C + a, G + 1, C + b, 2);
  const spawns: P4[] = [];
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, x = Math.round(C + Math.cos(a) * 17), z = Math.round(C + Math.sin(a) * 17); w.fill(x - 1, G, z - 1, x + 1, G, z + 1, B.STONE_BRICKS); w.set(x, G + 1, z, B.STONE_SLAB); spawns.push([x + 0.5, G + 1.5, z + 0.5, face(x, z, C, C)]); }

  // Estructuras repartidas en dos anillos.
  const flatten = (x: number, z: number, rad: number) => { const y = Math.max(SEA + 1, H[z * S + x]!); for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) { for (let k = y + 1; k < y + 14; k++) w.set(x + a, k, z + b, 0); const old = w.get(x + a, H[(z + b) * S + x + a]!, z + b); for (let k = SEA - 6; k <= y; k++) w.set(x + a, k, z + b, k === y ? (old === B.WATER || !old ? B.GRASS : old) : B.STONE); } return y; };
  const builds = [cabin, ruin, tower, camp, ruin, cabin, tower, camp];
  for (let i = 0; i < 14; i++) {
    const inner = i < 6, n = inner ? 6 : 8, a = (inner ? i : i - 6) / n * Math.PI * 2 + (inner ? 0.3 : 0), d = inner ? 36 : 56;
    const x = Math.round(C + Math.cos(a) * d), z = Math.round(C + Math.sin(a) * d);
    builds[i % 8]!(w, r, x, flatten(x, z, 5), z, chest);
  }
  // Bosques.
  for (let i = 0; i < 1100; i++) {
    const x = r.int(8, S - 9), z = r.int(8, S - 9), d = Math.hypot(x - C, z - C), y = w.top(x, z), g = w.get(x, y - 1, z);
    if (d < 22 || w.get(x, y, z)) continue;
    let near = false; for (let a = -2; a <= 2 && !near; a++) for (let b = -2; b <= 2; b++) { const t = w.top(x + a, z + b); if (Math.abs(t - y) > 2) near = true; }
    if (near) continue;
    if (g === B.GRASS && r.chance(0.6)) r.chance(0.25) ? w.tree(x, y, z, r, B.BIRCH_LOG) : w.tree(x, y, z, r);
    else if (g === B.SNOW && r.chance(0.6)) w.spruce(x, y, z, r);
    else if (g === B.RED_SAND && r.chance(0.35)) w.fill(x, y, z, x, y + r.int(1, 3), z, B.CACTUS);
  }
  for (let i = 0; i < 3000; i++) { const x = r.int(4, S - 5), z = r.int(4, S - 5), y = w.top(x, z); if (w.get(x, y - 1, z) === B.GRASS && !w.get(x, y, z)) w.set(x, y, z, r.pick([B.TALL_GRASS, B.TALL_GRASS, B.POPPY, B.DANDELION, B.MUSHROOM])); }
  for (let n = 0, i = 0; i < 500 && n < 10; i++) { const a = r() * 6.28, d = r.int(28, 62), x = Math.round(C + Math.cos(a) * d), z = Math.round(C + Math.sin(a) * d), y = w.top(x, z); if (w.get(x, y, z) !== B.WATER && w.get(x, y - 1, z) < 12 && w.get(x, y - 1, z) !== B.LEAVES) { chest(x, y, z, 0); n++; } }
  w.walls(0, 0, 0, S - 1, 63, S - 1, B.BARRIER);
  return { world: w, env: { sky: 'day', fog: 120, music: 'battle' }, spawns, labels: [], npcs: [], chests, center: [C + 0.5, C + 0.5], radius: 76, view: [C + 26, G + 17, C + 30, 0.7, -0.4] };
}
type Chest = (x: number, y: number, z: number, tier: number) => void;
type Build = (w: World, r: Rng, x: number, y: number, z: number, chest: Chest) => void;
const cabin: Build = (w, _r, x, y, z, chest) => {
  w.fill(x - 4, y, z - 3, x + 4, y, z + 3, B.SPRUCE_PLANKS); w.walls(x - 4, y + 1, z - 3, x + 4, y + 3, z + 3, B.SPRUCE_PLANKS);
  for (const a of [-4, 4]) for (const b of [-3, 3]) w.fill(x + a, y + 1, z + b, x + a, y + 4, z + b, B.SPRUCE_LOG);
  for (let k = 0; k < 5; k++) { w.fill(x - 5, y + 4 + k, z - 4 + k, x + 5, y + 4 + k, z - 4 + k, B.COBBLE); w.fill(x - 5, y + 4 + k, z + 4 - k, x + 5, y + 4 + k, z + 4 - k, B.COBBLE); if (k) for (const a of [-4, 4]) w.fill(x + a, y + 3 + k, z - 4 + k, x + a, y + 3 + k, z + 4 - k, B.SPRUCE_PLANKS); }
  w.fill(x, y + 1, z + 3, x, y + 2, z + 3, 0); w.fill(x - 2, y + 2, z - 3, x + 2, y + 2, z - 3, B.GLASS); w.set(x - 3, y + 3, z - 2, B.LANTERN);
  chest(x + 3, y + 1, z - 2, 1); w.set(x - 3, y + 1, z - 2, B.CRAFTING); w.set(x - 2, y + 1, z - 2, B.FURNACE);
};
const ruin: Build = (w, r, x, y, z, chest) => {
  w.disc(x, y, z, 5, B.MOSSY_BRICKS);
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, h = r.int(1, 6); w.fill(Math.round(x + Math.cos(a) * 5), y + 1, Math.round(z + Math.sin(a) * 5), Math.round(x + Math.cos(a) * 5), y + h, Math.round(z + Math.sin(a) * 5), r.chance(0.5) ? B.MOSSY_BRICKS : B.STONE_BRICKS); }
  w.set(x, y + 1, z, B.STONE_BRICKS); chest(x, y + 2, z, 1); w.set(x + 2, y + 1, z + 1, B.TORCH);
};
const tower: Build = (w, _r, x, y, z, chest) => {
  w.walls(x - 3, y + 1, z - 3, x + 3, y + 9, z + 3, B.STONE_BRICKS); w.fill(x - 3, y + 10, z - 3, x + 3, y + 10, z + 3, B.SPRUCE_PLANKS);
  for (let i = -3; i <= 3; i += 2) for (const s of [-3, 3]) { w.set(x + i, y + 11, z + s, B.STONE_BRICKS); w.set(x + s, y + 11, z + i, B.STONE_BRICKS); }
  w.fill(x, y + 1, z + 3, x, y + 2, z + 3, 0);
  // Escalera de caracol pegada a la pared: media losa por paso.
  const ringPath: [number, number][] = []; for (let i = -2; i < 2; i++) ringPath.push([i, -2]); for (let i = -2; i < 2; i++) ringPath.push([2, i]); for (let i = 2; i > -2; i--) ringPath.push([i, 2]); for (let i = 2; i > -2; i--) ringPath.push([-2, i]);
  for (let i = 0; i < 20; i++) { const [a, b] = ringPath[i % 16]!; w.set(x + a, y + 1 + (i >> 1), z + b, i % 2 ? B.PLANKS : B.OAK_SLAB); }
  for (let i = 12; i < 20; i++) { const [a, b] = ringPath[i % 16]!; w.set(x + a, y + 10, z + b, i === 19 ? B.PLANKS : i === 18 ? B.OAK_SLAB : 0); }
  w.set(x, y + 1, z, B.LANTERN); chest(x + 1, y + 11, z + 1, 1); chest(x - 1, y + 1, z + 1, 0);
};
const camp: Build = (w, r, x, y, z, chest) => {
  const c = wool(r.pick(['red', 'orange', 'blue', 'green']));
  for (const s of [-1, 1]) { const tx = x + s * 3; for (let k = 0; k < 3; k++) { w.fill(tx - 2 + k, y + 1 + k, z - 3, tx - 2 + k, y + 1 + k, z, c); w.fill(tx + 2 - k, y + 1 + k, z - 3, tx + 2 - k, y + 1 + k, z, c); } }
  w.set(x, y, z + 3, B.MAGMA); for (const [a, b] of [[2, 3], [-2, 3], [0, 5]] as const) w.set(x + a, y + 1, z + b, B.SPRUCE_LOG);
  chest(x + 3, y + 1, z - 2, 0); chest(x - 3, y + 1, z - 2, 0);
};
void stained;
