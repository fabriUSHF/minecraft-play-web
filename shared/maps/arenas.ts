import { B, concrete, stained, wool } from '../blocks.ts';
import { TEAMS } from '../modes.ts';
import { rng } from '../rng.ts';
import { World } from '../world.ts';
import { face, rot, type ChestSpot, type GameMap, type P3, type P4 } from './types.ts';

const base = (world: World, spawns: P4[], view: GameMap['view'], env: GameMap['env']): GameMap => ({ world, env, spawns, view, labels: [], npcs: [], chests: [] });

// ---------------------------------------------------------------- Bed Wars
export interface BedwarsMap extends GameMap {
  beds: [P3, P3][]; gens: P3[]; diamonds: P3[]; emeralds: P3[]; shops: P4[]; teamChests: P3[];
}
export function bedwarsMap(seed: number): BedwarsMap {
  const S = 129, C = 64, Y = 26, w = new World(S, 60, S), r = rng(seed);
  const m: BedwarsMap = { ...base(w, [], [C + 34, Y + 24, C + 34, Math.PI / 4, -0.52], { sky: 'day', fog: 150, music: 'battle' }), beds: [], gens: [], diamonds: [], emeralds: [], shops: [], teamChests: [] };
  TEAMS.forEach((t, i) => {
    // Coordenadas locales: el centro del mapa queda hacia +dz.
    const at = (dx: number, dz: number): [number, number] => { const [a, b] = rot(i, dx, dz); return [C + rot(i, 0, -46)[0] + a, C + rot(i, 0, -46)[1] + b]; };
    const put = (dx: number, y: number, dz: number, id: number) => { const [x, z] = at(dx, dz); w.set(x, Y + y, z, id); };
    const [ix, iz] = at(0, 0), W = wool(t.dye), K = concrete(t.dye);
    w.island(ix, Y, iz, 13, r);
    for (let dx = -6; dx <= 6; dx++) for (let dz = -10; dz <= 9; dz++) if (Math.abs(dx) < 5 || dz < 3) put(dx, 0, dz, Math.abs(dx) === 6 || dz === -10 ? B.STONE_BRICKS : Math.abs(dx) <= 1 ? K : B.STONE_BRICKS);
    // Casa abierta con techo a dos aguas del color del equipo.
    for (const dx of [-6, 6]) for (const dz of [-10, -4, 2]) for (let y = 1; y <= 5; y++) put(dx, y, dz, B.LOG);
    for (let dz = -10; dz <= 2; dz++) for (let k = 0; k <= 7; k++) { if (k < 7) { put(-7 + k, 5 + k, dz, W); put(7 - k, 5 + k, dz, W); } else put(0, 5 + 6, dz, B.QUARTZ); }
    for (let dx = -6; dx <= 6; dx++) for (let y = 1; y <= 4; y++) put(dx, y, -10, y === 1 ? B.COBBLE : Math.abs(dx) % 4 === 2 ? stained(t.dye) : B.PLANKS);
    put(-4, 4, -9, B.LANTERN); put(4, 4, -9, B.LANTERN);
    // Generador, cama, cofres, tendero.
    for (let dx = -1; dx <= 1; dx++) for (let dz = -9; dz <= -7; dz++) put(dx, 0, dz, dx || dz !== -8 ? B.IRON_BLOCK : B.GOLD_BLOCK);
    const g = at(0, -8); m.gens.push([g[0] + 0.5, Y + 1, g[1] + 0.5]);
    const bed = 112 + i, b0 = at(0, 5), b1 = at(0, 6);
    put(0, 1, 5, bed); put(0, 1, 6, bed); m.beds.push([[b0[0], Y + 1, b0[1]], [b1[0], Y + 1, b1[1]]]);
    put(-5, 1, -8, B.CHEST); const tc = at(-5, -8); m.teamChests.push([tc[0], Y + 1, tc[1]]);
    const s = at(4, -1), sf = at(0, -1); m.shops.push([s[0] + 0.5, Y + 1, s[1] + 0.5, face(s[0], s[1], sf[0], sf[1])]);
    const p = at(0, -4); m.spawns.push([p[0] + 0.5, Y + 1, p[1] + 0.5, face(p[0], p[1], C, C)]);
    const tr = at(-9, 3); w.tree(tr[0], Y + 1, tr[1], r); const t2 = at(9, 2); w.tree(t2[0], Y + 1, t2[1], r, B.BIRCH_LOG);
    // Estandarte.
    for (let y = 1; y <= 5; y++) put(-4, y, 8, B.FENCE);
    put(-3, 5, 8, W); put(-2, 5, 8, W); put(-3, 4, 8, W); put(-2, 4, 8, W);
    // Isla de diamantes en la diagonal.
    const d = rot(i, 27, -27), dx = C + d[0], dz = C + d[1];
    w.island(dx, Y, dz, 6.5, r, B.STONE_BRICKS, B.STONE);
    w.disc(dx, Y, dz, 2, B.DIAMOND_BLOCK); w.set(dx, Y, dz, B.SEA_LANTERN);
    for (const [a, b] of [[3, 3], [-3, 3], [3, -3], [-3, -3]] as const) { w.fill(dx + a, Y + 1, dz + b, dx + a, Y + 2, dz + b, B.PRISMARINE); w.set(dx + a, Y + 3, dz + b, B.LANTERN); }
    m.diamonds.push([dx + 0.5, Y + 1, dz + 0.5]);
  });
  // Isla central con templo y dos generadores de esmeralda.
  w.island(C, Y + 1, C, 14, r, B.GRASS, B.DIRT, B.STONE, 17);
  w.disc(C, Y + 1, C, 9, B.STONE_BRICKS); w.disc(C, Y + 1, C, 6, B.QUARTZ);
  for (let a = 0; a < 8; a++) { const x = Math.round(C + Math.cos(a / 8 * Math.PI * 2) * 7), z = Math.round(C + Math.sin(a / 8 * Math.PI * 2) * 7); w.fill(x, Y + 2, z, x, Y + 6, z, B.QUARTZ); w.set(x, Y + 7, z, B.SEA_LANTERN); }
  for (let k = 0; k < 4; k++) { w.disc(C, Y + 8 + k, C, 8.5 - k * 2.2, B.PRISMARINE); if (k < 1) w.disc(C, Y + 8, C, 5, 0); }
  for (const s of [-1, 1]) { w.disc(C + s * 4, Y + 1, C, 1, B.EMERALD_BLOCK); m.emeralds.push([C + s * 4 + 0.5, Y + 2, C + 0.5]); }
  for (let i = 0; i < 6; i++) { const a = r() * 6.28, x = Math.round(C + Math.cos(a) * 11), z = Math.round(C + Math.sin(a) * 11); if (w.get(x, Y + 1, z) === B.GRASS) w.tree(x, Y + 2, z, r); }
  return m;
}

// ---------------------------------------------------------------- SkyWars
export function skywarsMap(seed: number): GameMap {
  const S = 121, C = 60, Y = 26, w = new World(S, 62, S), r = rng(seed);
  const m = base(w, [], [C + 27, Y + 22, C + 32, 0.7, -0.5], { sky: 'sunset', fog: 140, music: 'battle' });
  const themes: [number, number, number, number, number][] = [[B.GRASS, B.DIRT, B.STONE, B.LOG, B.LEAVES], [B.SNOW, B.DIRT, B.ICE, B.SPRUCE_LOG, B.SPRUCE_LEAVES], [B.SAND, B.SANDSTONE, B.SANDSTONE, B.CACTUS, 0], [B.GRASS, B.DIRT, B.TERRACOTTA, B.BIRCH_LOG, B.CHERRY_LEAVES]];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, x = Math.round(C + Math.cos(a) * 44), z = Math.round(C + Math.sin(a) * 44), th = themes[i % 4]!;
    w.island(x, Y, z, 7.5, r, th[0], th[1], th[2], 10);
    const ax = Math.cos(a), az = Math.sin(a);
    const o = (f: number, s: number): P3 => [Math.round(x + ax * f - az * s), Y + 1, Math.round(z + az * f + ax * s)];
    const [tx, ty, tz] = o(3.5, 3);
    if (th[4]) w.tree(tx, ty, tz, r, th[3], th[4]); else w.fill(tx, ty, tz, tx, ty + 2, tz, B.CACTUS);
    const hut = o(4, -2); w.fill(hut[0] - 1, ty, hut[2] - 1, hut[0] + 1, ty, hut[2] + 1, B.COBBLE); w.fill(hut[0], ty + 1, hut[2], hut[0], ty + 1, hut[2], B.CHEST);
    m.chests.push({ p: [hut[0], ty + 1, hut[2]], tier: 0 });
    for (const [f, s] of [[2, 0], [-1, 4]] as const) { const c = o(f, s); w.set(...c, B.CHEST); m.chests.push({ p: c, tier: 0 }); }
    const ore = o(1, -4); w.set(ore[0], Y, ore[2], B.IRON_ORE); w.set(ore[0], Y - 1, ore[2], B.DIAMOND_ORE);
    m.spawns.push([x + 0.5, Y + 6, z + 0.5, face(x, z, C, C)]);
    // Isla intermedia hacia el centro.
    const a2 = a + Math.PI / 8, ix = Math.round(C + Math.cos(a2) * 27), iz = Math.round(C + Math.sin(a2) * 27);
    if (i % 2 === 0) { w.island(ix, Y + 1, iz, 4, r, B.MOSSY_BRICKS, B.STONE); w.set(ix, Y + 2, iz, B.CHEST); m.chests.push({ p: [ix, Y + 2, iz], tier: 1 }); w.set(ix + 1, Y + 2, iz + 1, B.LANTERN); }
  }
  w.island(C, Y + 2, C, 15, r, B.GRASS, B.DIRT, B.STONE, 18);
  w.disc(C, Y + 2, C, 8, B.STONE_BRICKS);
  w.walls(C - 5, Y + 3, C - 5, C + 5, Y + 12, C + 5, B.STONE_BRICKS); w.fill(C - 4, Y + 8, C - 4, C + 4, Y + 8, C + 4, B.SPRUCE_PLANKS); w.fill(C - 5, Y + 13, C - 5, C + 5, Y + 13, C + 5, B.STONE_BRICKS);
  for (let i = -5; i <= 5; i += 2) for (const s of [-5, 5]) { w.set(C + i, Y + 14, C + s, B.STONE_BRICKS); w.set(C + s, Y + 14, C + i, B.STONE_BRICKS); }
  for (const s of [-5, 5]) { w.fill(C - 1, Y + 3, C + s, C + 1, Y + 5, C + s, 0); w.fill(C + s, Y + 3, C - 1, C + s, Y + 5, C + 1, 0); w.fill(C - 3, Y + 10, C + s, C + 3, Y + 10, C + s, stained('purple')); }
  // Escalera de losas en espiral hasta la azotea.
  slabStairs(w, C - 4, Y + 3, C - 4, 1, 0, 5); w.fill(C - 4, Y + 8, C - 4, C + 1, Y + 8, C - 4, 0); w.fill(C + 2, Y + 8, C - 4, C + 4, Y + 8, C - 4, B.SPRUCE_PLANKS);
  slabStairs(w, C + 4, Y + 9, C - 4, 0, 1, 5); w.fill(C + 4, Y + 13, C - 4, C + 4, Y + 13, C + 2, 0);
  w.set(C, Y + 7, C, B.GLOWSTONE); w.set(C, Y + 12, C, B.GLOWSTONE);
  for (const p of [[C + 3, Y + 3, C + 3], [C - 3, Y + 3, C + 3], [C - 3, Y + 9, C + 3], [C, Y + 9, C + 3], [C, Y + 14, C], [C + 11, Y + 3, C], [C - 11, Y + 3, C]] as P3[]) { w.set(...p, B.CHEST); m.chests.push({ p, tier: 2 }); }
  return m;
}
/** Rampa de medias losas y bloques que se sube andando. */
function slabStairs(w: World, x: number, y: number, z: number, dx: number, dz: number, rise: number, id: number = B.OAK_SLAB, full: number = B.PLANKS) {
  for (let i = 0; i < rise * 2; i++) { const yy = y + Math.floor(i / 2); w.set(x + dx * i, yy, z + dz * i, i % 2 ? full : id); }
}

// ---------------------------------------------------------------- TNT Run y Spleef
export const TNT_FLOORS = [44, 32, 20];
export function tntrunMap(seed: number): GameMap {
  const S = 61, C = 30, w = new World(S, 62, S), r = rng(seed);
  TNT_FLOORS.forEach((y, i) => {
    for (let z = -23; z <= 23; z++) for (let x = -23; x <= 23; x++) {
      const d = Math.hypot(x, z); if (d > 23) continue;
      const band = i === 0 ? Math.floor(d / 4) % 2 : i === 1 ? (Math.floor((x + 40) / 5) + Math.floor((z + 40) / 5)) % 2 : Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 12) % 2;
      w.set(C + x, y, C + z, band ? B.GRAVEL : i === 2 ? B.RED_SAND : B.SAND); w.set(C + x, y - 1, C + z, B.TNT);
    }
  });
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; w.fill(Math.round(C + Math.cos(a) * 27), 10, Math.round(C + Math.sin(a) * 27), Math.round(C + Math.cos(a) * 27), 48, Math.round(C + Math.sin(a) * 27), i % 2 ? B.TERRACOTTA : B.SANDSTONE); w.set(Math.round(C + Math.cos(a) * 27), 49, Math.round(C + Math.sin(a) * 27), B.GLOWSTONE); }
  void r;
  return base(w, ringSpawns(C, TNT_FLOORS[0]! + 1, 14, 16), [C + 28, 66, C + 28, Math.PI / 4, -0.62], { sky: 'sunset', fog: 130, music: 'rush' });
}
export const SPLEEF_FLOORS = [40, 30, 20];
export function spleefMap(seed: number): GameMap {
  const S = 65, C = 32, w = new World(S, 62, S), r = rng(seed);
  SPLEEF_FLOORS.forEach((y, i) => {
    const R = 21 - i * 2;
    for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) if (Math.hypot(x, z) <= R) w.set(C + x, y, C + z, i === 0 && Math.hypot(x, z) < 3.5 ? wool('light_blue') : B.SNOW);
  });
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * 6.283, x = Math.round(C + Math.cos(a) * 26), z = Math.round(C + Math.sin(a) * 26), h = r.int(34, 52);
    for (let y = 14; y < h; y++) w.disc(x, y, z, Math.min(2.4, (h - y) / 5, (y - 12) / 3), r.chance(0.25) ? B.SNOW : B.ICE);
  }
  return base(w, ringSpawns(C, SPLEEF_FLOORS[0]! + 1, 14, 16), [C + 27, 62, C + 27, Math.PI / 4, -0.62], { sky: 'night', fog: 130, ambient: 0.75, music: 'rush' });
}
const ringSpawns = (C: number, y: number, rad: number, n: number): P4[] => Array.from({ length: n }, (_, i) => {
  const a = i / n * Math.PI * 2, x = C + 0.5 + Math.cos(a) * rad, z = C + 0.5 + Math.sin(a) * rad;
  return [x, y, z, face(x, z, C + 0.5, C + 0.5)];
});

// ---------------------------------------------------------------- Build Battle
export interface BuildMap extends GameMap { plots: { min: P3; max: P3 }[] }
export const PLOT = 23, PLOT_H = 26, BUILD_Y = 6;
export function buildMap(): BuildMap {
  const pitch = PLOT + 10, w = new World(pitch * 4 + 10, BUILD_Y + PLOT_H + 4, pitch * 2 + 10), plots: BuildMap['plots'] = [], spawns: P4[] = [];
  w.fill(0, 0, 0, w.sx - 1, BUILD_Y - 2, w.sz - 1, B.STONE);
  w.fill(0, BUILD_Y - 1, 0, w.sx - 1, BUILD_Y - 1, w.sz - 1, B.QUARTZ);
  for (let x = 0; x < w.sx; x++) for (let z = 0; z < w.sz; z++) if ((x + z) % 6 === 0) w.set(x, BUILD_Y - 1, z, concrete('light_gray'));
  for (let k = 0; k < 8; k++) {
    const x = 10 + (k % 4) * pitch, z = 10 + Math.floor(k / 4) * pitch;
    w.walls(x - 1, BUILD_Y - 1, z - 1, x + PLOT, BUILD_Y, z + PLOT, B.SPRUCE_PLANKS);
    w.fill(x, BUILD_Y - 1, z, x + PLOT - 1, BUILD_Y - 1, z + PLOT - 1, B.GRASS);
    for (const [a, b] of [[-1, -1], [PLOT, -1], [-1, PLOT], [PLOT, PLOT]] as const) { w.fill(x + a, BUILD_Y, z + b, x + a, BUILD_Y + 2, z + b, B.SPRUCE_LOG); w.set(x + a, BUILD_Y + 3, z + b, B.LANTERN); }
    plots.push({ min: [x, BUILD_Y - 1, z], max: [x + PLOT - 1, BUILD_Y + PLOT_H - 1, z + PLOT - 1] });
    spawns.push([x + PLOT / 2, BUILD_Y, z + PLOT - 2.5, 0]);
  }
  return { ...base(w, spawns, [w.sx / 2 + 26, 32, w.sz - 2, 0.5, -0.5], { sky: 'day', fog: 170, music: 'calm' }), plots };
}

// ---------------------------------------------------------------- The Bridge
export interface BridgeMap extends GameMap { goals: { min: P3; max: P3 }[]; teamSpawns: P4[][] }
export function bridgeMap(seed: number): BridgeMap {
  const SX = 91, SZ = 41, CX = 45, CZ = 20, Y = 26, w = new World(SX, 56, SZ), r = rng(seed);
  const goals: BridgeMap['goals'] = [], teamSpawns: P4[][] = [];
  [0, 1].forEach((t) => {
    const s = t === 0 ? -1 : 1, K = concrete(TEAMS[t]!.dye), W = wool(TEAMS[t]!.dye), X = (d: number) => CX + s * d;
    for (let d = 22; d <= 40; d++) for (let z = -8; z <= 8; z++) {
      if (Math.hypot(Math.max(0, d - 34), Math.max(0, Math.abs(z) - 3)) > 7.5) continue;
      const deep = 4 + Math.round((1 - Math.abs(z) / 9) * 7 + r() * 2);
      for (let k = 0; k < deep; k++) w.set(X(d), Y - k, CZ + z, k === 0 ? (Math.abs(z) > 6 || d > 38 ? B.GRASS : (d + z) & 1 ? K : B.QUARTZ) : k < 3 ? K : B.TERRACOTTA);
    }
    // Portería: foso con portal.
    for (let d = 30; d <= 34; d++) for (let z = -2; z <= 2; z++) { w.fill(X(d), Y - 12, CZ + z, X(d), Y, CZ + z, 0); w.set(X(d), Y - 4, CZ + z, B.END_PORTAL); w.set(X(d), Y - 5, CZ + z, B.OBSIDIAN); }
    goals.push({ min: [Math.min(X(30), X(34)), Y - 6, CZ - 2], max: [Math.max(X(30), X(34)) + 1, Y - 2, CZ + 3] });
    for (const z of [-3, 3]) for (const d of [29, 35]) { w.fill(X(d), Y + 1, CZ + z, X(d), Y + 3, CZ + z, W); w.set(X(d), Y + 4, CZ + z, B.LANTERN); }
    // Torre de salida elevada.
    w.fill(X(36), Y + 7, CZ - 3, X(40), Y + 7, CZ + 3, K); for (const z of [-3, 3]) for (const d of [36, 40]) w.fill(X(d), Y + 1, CZ + z, X(d), Y + 6, CZ + z, B.QUARTZ);
    teamSpawns.push([-2, -1, 1, 2].map((z) => [X(38) + 0.5, Y + 8, CZ + z + 0.5, face(X(38), 0, CX, 0)] as P4));
    // Mitad del puente.
    for (let d = 1; d <= 22; d++) w.set(X(d), Y, CZ, K);
    for (const d of [7, 15]) w.fill(X(d), 4, CZ, X(d), Y - 1, CZ, B.QUARTZ);
  });
  w.set(CX, Y, CZ, B.QUARTZ); w.fill(CX, 4, CZ, CX, Y - 1, CZ, B.QUARTZ);
  return { ...base(w, teamSpawns.flat(), [CX + 20, Y + 20, CZ + 29, 0.6, -0.5], { sky: 'day', fog: 140, music: 'battle' }), goals, teamSpawns };
}

// ---------------------------------------------------------------- OneBlock
export interface OneBlockMap extends GameMap { cores: P3[] }
export function oneblockMap(n: number): OneBlockMap {
  const S = 97, C = 48, Y = 30, w = new World(S, 72, S);
  const cores: P3[] = n === 1 ? [[C, Y, C]] : ([[C - 22, Y, C - 22], [C + 22, Y, C + 22], [C + 22, Y, C - 22], [C - 22, Y, C + 22]] as P3[]).slice(0, n);
  for (const c of cores) w.set(...c, B.GRASS);
  return { ...base(w, cores.map((c) => [c[0] + 0.5, Y + 1, c[2] + 0.5, 0]), [C + 7, Y + 6, C + 7, Math.PI / 4, -0.45], { sky: 'day', fog: 120, music: 'calm' }), cores };
}
export type { ChestSpot };
