import { B } from '../blocks.ts';
import { fbm, noise2, rng } from '../rng.ts';
import { World } from '../world.ts';
import type { GameMap, P3 } from './types.ts';

export const WILD = 192, WILD_H = 80, SEA = 30;
type Biome = 'plains' | 'forest' | 'birch' | 'cherry' | 'taiga' | 'desert' | 'peaks' | 'shore';
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Isla grande para Supervivencia: biomas, montañas, cuevas, vetas, una aldea abandonada y mazmorras. Misma semilla, mismo mundo. */
export function wildMap(seed: number, rich = true): GameMap {
  const S = WILD, H = WILD_H, w = new World(S, H, S), d = w.data, L = S * S, r = rng(seed), s = seed % 100000, top = new Int16Array(L), bio: Biome[] = new Array(L);
  const id = (x: number, z: number) => z * S + x;

  // Relieve y biomas.
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const e = Math.max(Math.abs(x - S / 2), Math.abs(z - S / 2)) / (S / 2) + (fbm(x / 22, z / 22, s + 7) - 0.5) * 0.3, land = 1 - smooth(0.68, 0.94, e);
    const roll = fbm(x / 52, z / 52, s), bump = fbm(x / 17, z / 17, s + 11), ridge = smooth(0.5, 0.78, noise2(x / 62, z / 62, s + 23)) * (0.45 + (1 - Math.abs(fbm(x / 30, z / 30, s + 31) * 2 - 1)) * 0.75);
    const h = Math.round(SEA - 13 + land * (11 + roll * 11 + bump * 3.5 + ridge * 27)), t = fbm(x / 64, z / 64, s + 50), wet = fbm(x / 48, z / 48, s + 60), i = id(x, z);
    top[i] = Math.max(6, Math.min(H - 14, h)); bio[i] = h <= SEA + 1 ? 'shore' : h > SEA + 19 ? 'peaks' : t < 0.4 ? 'taiga' : t > 0.585 && wet < 0.53 ? 'desert' : wet > 0.57 ? (t > 0.52 ? 'cherry' : 'forest') : wet > 0.5 ? (t < 0.47 ? 'birch' : 'forest') : 'plains';
  }
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const i = id(x, z), h = top[i]!, b = bio[i]!, cold = b === 'taiga' || (b === 'peaks' && h > SEA + 25), dry = b === 'desert' || b === 'shore';
    const skin = dry ? B.SAND : b === 'peaks' ? (h > SEA + 25 ? B.SNOW : B.STONE) : b === 'taiga' ? B.SNOWY_GRASS : B.GRASS, under = dry ? (b === 'desert' ? B.SANDSTONE : B.SAND) : b === 'peaks' ? B.STONE : B.DIRT;
    d[i] = B.BEDROCK; for (let y = 1; y <= h; y++) d[y * L + i] = y === 1 && r() < 0.5 ? B.BEDROCK : y === h ? skin : y > h - 4 ? under : B.STONE;
    if (h < SEA) { if (h < SEA - 5 && r() < 0.4) d[h * L + i] = B.GRAVEL; for (let y = h + 1; y <= SEA; y++) d[y * L + i] = B.WATER; if (cold) d[SEA * L + i] = B.ICE; }
  }

  // Vetas.
  const vein = (n: number, block: number, y0: number, y1: number, a: number, b: number) => { for (let k = 0; k < n; k++) { let x = r.int(2, S - 3), y = r.int(y0, y1), z = r.int(2, S - 3); for (let q = r.int(a, b); q > 0; q--) { if (w.get(x, y, z) === B.STONE) w.set(x, y, z, block); const f = r.int(0, 5); if (f < 2) x += f * 2 - 1; else if (f < 4) y += f * 2 - 5; else z += f * 2 - 9; } } };
  vein(260, B.DIRT, 5, 50, 12, 26); vein(200, B.GRAVEL, 4, 45, 10, 24); vein(1000, B.COAL_ORE, 6, 62, 6, 15); vein(900, B.IRON_ORE, 3, 44, 4, 9); vein(200, B.GOLD_ORE, 3, 22, 4, 8); vein(170, B.DIAMOND_ORE, 2, 13, 3, 7); vein(90, B.EMERALD_ORE, 38, 62, 1, 3);

  // Cuevas: gusanos que se retuercen y salas amplias. Bajo el mar dejan techo.
  const carve = (cx: number, cy: number, cz: number, q: number, squash = 1) => {
    const R = Math.ceil(q);
    for (let y = Math.max(2, Math.floor(cy - R)); y <= Math.min(H - 2, cy + R); y++) for (let z = Math.max(3, Math.floor(cz - R)); z <= Math.min(S - 4, cz + R); z++) for (let x = Math.max(3, Math.floor(cx - R)); x <= Math.min(S - 4, cx + R); x++) {
      if ((x - cx) ** 2 + ((y - cy) * squash) ** 2 + (z - cz) ** 2 > q * q) continue; const i = id(x, z), h = top[i]!; if (y > h || (h <= SEA + 2 && y > h - 5)) continue; const o = y * L + i; if (d[o] !== B.WATER && d[o] !== B.BEDROCK) d[o] = 0;
    }
  };
  for (let k = 0; k < 95; k++) {
    let x = r.int(16, S - 17), z = r.int(16, S - 17), y = k < 30 ? top[id(x, z)]! - 1 : r.int(6, 38), a = r() * 6.28, p = k < 30 ? -0.7 : (r() - 0.5) * 0.8; const n = r.int(45, 120), q0 = 1.3 + r() * 1.1;
    for (let i = 0; i < n; i++) { carve(x, y, z, q0 + Math.sin(i / 9 + k) * 0.55); x += Math.cos(a) * Math.cos(p) * 1.3; z += Math.sin(a) * Math.cos(p) * 1.3; y += Math.sin(p) * 1.3; a += (r() - 0.5) * 0.65; p = p * 0.9 + (r() - 0.5) * 0.36; if (y < 5) p = Math.abs(p); if (x < 8 || z < 8 || x > S - 8 || z > S - 8) break; }
  }
  for (let k = 0; k < 16; k++) carve(r.int(24, S - 25), r.int(8, 20), r.int(24, S - 25), 5 + r() * 4, 1.8);
  for (let i = 0; i < L; i++) { let o = 2 * L + i; for (let y = 2; y < 9; y++, o += L) if (!d[o] && d[o - L] && d[o - L] !== B.MAGMA) { if (noise2((i % S) / 6, Math.floor(i / S) / 6, s + 90) > 0.66) d[o - L] = B.MAGMA; break; } }

  // Punto de partida: pradera llana y seca cerca del centro.
  const flat = (x: number, z: number, q: number) => { const h = top[id(x, z)]!; let m = 0; for (let a = -q; a <= q; a += 2) for (let b = -q; b <= q; b += 2) m = Math.max(m, Math.abs(top[id(x + a, z + b)]! - h)); return m; };
  const find = (q: number, max: number, ok: (x: number, z: number) => boolean): [number, number] | null => { for (let k = 0; k < 900; k++) { const f = Math.min(1, 0.15 + k / 500), x = Math.round(S / 2 + (r() - 0.5) * (S - 60) * f), z = Math.round(S / 2 + (r() - 0.5) * (S - 60) * f), h = top[id(x, z)]!; if (h > SEA + 1 && h < SEA + 18 && flat(x, z, q) <= max && ok(x, z)) return [x, z]; } return null; };
  const green = (x: number, z: number) => ['plains', 'forest', 'birch', 'cherry'].includes(bio[id(x, z)]!) && w.get(x, top[id(x, z)]!, z) === B.GRASS;
  const [px, pz] = find(4, 3, green) ?? [S / 2, S / 2], chests: GameMap['chests'] = [], used: [number, number, number][] = [[px, pz, 7]];
  const apart = (q: number) => (x: number, z: number) => used.every(([a, b, c]) => Math.hypot(a - x, b - z) > c + q);

  // Aldea abandonada: tres cabañas, pozo y huerto.
  const level = (x0: number, z0: number, x1: number, z1: number, y: number) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { for (let k = y + 1; k < H; k++) w.set(x, k, z, 0); for (let k = y; k > y - 6; k--) if (k === y || !w.solid(x, k, z)) w.set(x, k, z, k === y ? B.GRASS : B.DIRT); top[id(x, z)] = y; } };
  const hut = (x: number, y: number, z: number, wall: number, beam: number, ruin: number) => {
    level(x - 1, z - 1, x + 7, z + 7, y); w.fill(x, y, z, x + 6, y, z + 6, B.PLANKS); w.walls(x, y + 1, z, x + 6, y + 3, z + 6, wall); w.walls(x, y + 1, z, x + 6, y + 1, z + 6, B.COBBLE); for (const a of [0, 6]) for (const b of [0, 6]) w.fill(x + a, y + 1, z + b, x + a, y + 4, z + b, beam);
    for (let k = 0; k < 4; k++) w.shell(x - 1 + k, y + 4 + k, z - 1 + k, x + 7 - k, y + 4 + k, z + 7 - k, B.SPRUCE_PLANKS, k ? 0 : 0); w.fill(x + 1, y + 4, z + 1, x + 5, y + 4, z + 5, 0);
    w.fill(x + 3, y + 1, z + 6, x + 3, y + 2, z + 6, 0); for (const [a, b] of [[0, 3], [6, 3], [3, 0]] as const) w.set(x + a, y + 2, z + b, B.GLASS);
    for (let k = 0; k < ruin; k++) { const a = r.int(-1, 7), b = r.int(2, 7), c = r.int(-1, 7); if (w.get(x + a, y + b, z + c)) w.set(x + a, y + b, z + c, 0); }
    w.set(x + 1, y + 1, z + 1, B.CHEST); chests.push({ p: [x + 1, y + 1, z + 1], tier: 0 }); w.set(x + 5, y + 1, z + 1, r.chance(0.5) ? B.CRAFTING : B.FURNACE); w.set(x + 5, y + 1, z + 5, B.HAY);
  };
  const town = find(12, 4, (x, z) => green(x, z) && apart(20)(x, z) && Math.hypot(x - px, z - pz) < 70);
  if (town) {
    const [x, z] = town, y = top[id(x, z)]!; used.push([x, z, 18]); hut(x - 14, y, z - 12, B.PLANKS, B.LOG, 14); hut(x + 6, y, z - 13, B.BIRCH_PLANKS, B.SPRUCE_LOG, 9); hut(x - 12, y, z + 5, B.COBBLE, B.LOG, 18);
    level(x - 2, z - 2, x + 2, z + 2, y); w.walls(x - 1, y + 1, z - 1, x + 1, y + 1, z + 1, B.MOSSY_COBBLE); w.fill(x, y - 2, z, x, y + 1, z, B.WATER); for (const [a, b] of [[-1, -1], [1, 1]] as const) w.fill(x + a, y + 2, z + b, x + a, y + 3, z + b, B.FENCE); w.fill(x - 1, y + 4, z - 1, x + 1, y + 4, z + 1, B.OAK_SLAB);
    level(x + 5, z + 5, x + 13, z + 11, y); for (let a = 5; a <= 13; a++) for (let b = 5; b <= 11; b++) { const rim = a === 5 || a === 13 || b === 5 || b === 11; w.set(x + a, y, z + b, rim ? B.LOG : b === 8 ? B.WATER : B.FARMLAND); if (!rim && b !== 8 && r.chance(0.75)) w.set(x + a, y + 1, z + b, r.pick([B.WHEAT_0, B.WHEAT_1, B.WHEAT_2])); }
    for (let k = -12; k <= 12; k++) for (const [a, b] of [[k, 3], [3, k]] as const) { const h = top[id(x + a, z + b)]!; if (w.get(x + a, h, z + b) === B.GRASS && r.chance(0.8)) w.set(x + a, h, z + b, B.PATH); }
  }
  // Mazmorras bajo tierra.
  for (let k = 0; k < 9; k++) {
    const x = r.int(20, S - 30), z = r.int(20, S - 30), y = r.int(8, 26); if (top[id(x, z)]! < y + 10) continue; w.shell(x, y, z, x + 8, y + 5, z + 7, B.COBBLE); for (let q = 0; q < 70; q++) { const a = x + r.int(0, 8), b = y + r.int(0, 5), c = z + r.int(0, 7); if (w.get(a, b, c) === B.COBBLE) w.set(a, b, c, B.MOSSY_COBBLE); }
    w.fill(x + 4, y + 1, z, x + 4, y + 2, z, 0); w.fill(x, y + 1, z + 3, x, y + 2, z + 3, 0); for (const c of [[x + 1, y + 1, z + 6], [x + 7, y + 1, z + 1]] as P3[]) { w.set(...c, B.CHEST); chests.push({ p: c, tier: 1 }); } w.set(x + 7, y + 1, z + 6, B.LANTERN);
  }

  // Árboles y plantas.
  const DENS: Partial<Record<Biome, number>> = { forest: 0.06, birch: 0.05, cherry: 0.034, taiga: 0.036, plains: 0.0045, peaks: 0.002 };
  for (let z = 5; z < S - 5; z++) for (let x = 5; x < S - 5; x++) {
    const b = bio[id(x, z)]!, h = top[id(x, z)]!, g = w.get(x, h, z), k = r(); if (w.get(x, h + 1, z)) continue; const room = apart(b === 'desert' ? 0 : 1)(x, z);
    if ((g === B.GRASS || g === B.SNOWY_GRASS) && room && k < (DENS[b] ?? 0) && !w.solid(x - 1, h + 2, z) && !w.solid(x, h + 2, z - 1) && !w.solid(x - 1, h + 2, z - 1) && !w.solid(x + 1, h + 2, z - 1)) {
      if (b === 'taiga' || b === 'peaks') w.spruce(x, h + 1, z, r); else if (b === 'birch' || (b === 'forest' && r.chance(0.2))) w.tree(x, h + 1, z, r, B.BIRCH_LOG, B.LEAVES, r.int(5, 7)); else if (b === 'cherry') w.tree(x, h + 1, z, r, B.SPRUCE_LOG, B.CHERRY_LEAVES, r.int(5, 7)); else w.tree(x, h + 1, z, r); if (g === B.GRASS) w.set(x, h, z, B.DIRT);
    } else if (g === B.SAND && b === 'desert' && k < 0.008) { for (let q = r.int(1, 3); q > 0; q--) w.set(x, h + q, z, B.CACTUS); }
    else if (g === B.GRASS) { const f = noise2(x / 9, z / 9, s + 70); if (k > 0.92 - f * 0.12) w.set(x, h + 1, z, B.TALL_GRASS); else if (k > 0.81 && f > 0.6) w.set(x, h + 1, z, r.pick([B.POPPY, B.DANDELION, B.CORNFLOWER])); else if (k > 0.8085 && k < 0.81 && f < 0.3) w.set(x, h + 1, z, B.PUMPKIN); }
  }
  for (let k = 0; k < 500; k++) { const x = r.int(5, S - 6), z = r.int(5, S - 6), y = r.int(5, 30); if (y < top[id(x, z)]! - 3 && !w.get(x, y, z) && w.get(x, y - 1, z) === B.STONE) w.set(x, y, z, B.MUSHROOM); }

  // Muro invisible: el mar sigue hasta el horizonte, pero el mundo acaba aquí.
  for (let k = 0; k < S; k++) for (const [x, z] of [[0, k], [S - 1, k], [k, 0], [k, S - 1]] as const) w.fill(x, SEA + 1, z, x, H - 1, z, B.BARRIER);
  const y = top[id(px, pz)]! + 1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let k = 0; k < 3; k++) if (BLOCK_SOFT(w.get(px + a, y + k, pz + b))) w.set(px + a, y + k, pz + b, 0);
  const yaw = r() * 6.28; if (rich) enrich(w, seed, (x0, z0, x1, z1) => (x1 < px - 14 || x0 > px + 14 || z1 < pz - 14 || z0 > pz + 14) && !chests.some(({ p: [x, , z] }) => x >= x0 - 4 && x <= x1 + 4 && z >= z0 - 4 && z <= z1 + 4));
  return { world: w, env: { sky: 'day', fog: 170, music: 'calm', sea: SEA, cycle: true }, spawns: [[px + 0.5, y, pz + 0.5, yaw]], labels: [], npcs: [], chests, view: town ? [town[0] + 27, top[id(...town)]! + 17, town[1] + 25, 0.8, -0.36] : [px + 14, y + 12, pz + 14, 0.78, -0.4] };
}
const BLOCK_SOFT = (id: number) => id === B.TALL_GRASS || id === B.POPPY || id === B.DANDELION || id === B.CORNFLOWER || id === B.PUMPKIN;

/**
 * Lapislázuli y lagos de lava. Va aparte de lo demás para poder añadirlos también a un mundo empezado antes de que existieran:
 * `free` dice si una zona sigue intacta, y así nunca se toca lo que ha construido o excavado su dueño.
 */
export function enrich(w: World, seed: number, free: (x0: number, z0: number, x1: number, z1: number) => boolean) {
  const S = WILD, r = rng(seed ^ 0x1a915);
  for (let k = 0; k < 300; k++) { let x = r.int(3, S - 4), y = r.int(4, 28), z = r.int(3, S - 4); const ok = free(x - 6, z - 6, x + 6, z + 6); for (let q = r.int(4, 8); q > 0; q--) { if (ok && w.get(x, y, z) === B.STONE) w.set(x, y, z, B.LAPIS_ORE); const f = r.int(0, 5); if (f < 2) x += f * 2 - 1; else if (f < 4) y += f * 2 - 5; else z += f * 2 - 9; } }
  // Un lago es un cuenco: medio relleno de lava, aire encima y roca maciza alrededor.
  const lake = (x: number, y: number, z: number, q: number, open: boolean) => {
    for (let b = -3; b <= (open ? 5 : 3); b++) for (let c = -q - 1; c <= q + 1; c++) for (let a = -q - 1; a <= q + 1; a++) {
      const e = Math.hypot(a, c) / q, inside = b > 0 ? e < 1 : Math.hypot(e, b / 3) < 1; if (inside) w.set(x + a, y + b, z + c, b <= 0 ? B.LAVA : 0); else if (b <= 0 && !w.solid(x + a, y + b, z + c)) w.set(x + a, y + b, z + c, B.STONE);
    }
  };
  for (let k = 0; k < 34; k++) { const x = r.int(18, S - 19), z = r.int(18, S - 19), y = r.int(6, 12), q = r.int(3, 5); if (free(x - q - 3, z - q - 3, x + q + 3, z + q + 3) && w.get(x, y + 5, z) === B.STONE) lake(x, y, z, q, false); }
  for (let k = 0, n = 0; k < 400 && n < 5; k++) {
    const x = r.int(26, S - 27), z = r.int(26, S - 27), q = r.int(2, 3), y = w.top(x, z, SEA + 30) - 1; if (y <= SEA + 1 || !free(x - 9, z - 9, x + 9, z + 9)) continue; let flat = true;
    for (let c = -q - 1; c <= q + 1 && flat; c++) for (let a = -q - 1; a <= q + 1; a++) { const t = w.top(x + a, z + c, SEA + 30) - 1, id = w.get(x + a, t, z + c); if (Math.abs(t - y) > 1 || ![B.GRASS, B.SAND, B.STONE, B.DIRT, B.SNOWY_GRASS].includes(id as never)) { flat = false; break; } }
    if (flat) { lake(x, y - 1, z, q, true); n++; }
  }
}
