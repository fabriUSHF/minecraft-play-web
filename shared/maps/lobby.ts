import { B, BLOCKS, concrete, stained, wool } from '../blocks.ts';
import { defaultLook, type Look } from '../cosmetics.ts';
import { MODES, type GameId } from '../modes.ts';
import { fbm, rng } from '../rng.ts';
import { World } from '../world.ts';
import { face, type GameMap, type P3 } from './types.ts';

export const LOBBY_C = 76, LOBBY_Y = 30;
export interface Gate { mode: GameId; min: P3; max: P3; front: P3 }
export interface LobbyMap extends GameMap { gates: Gate[]; dailyChest: P3; pads: { p: P3; v: P3 }[] }
const byKey = (k: string) => BLOCKS.findIndex((b) => b.key === k);

const NPC_SKIN: Record<GameId, Partial<Look>> = {
  bedwars: { skin: 'knight' }, skywars: { skin: 'astronaut' }, tntrun: { skin: 'lava' }, spleef: { skin: 'robot' }, build: { shirtStyle: 3, shirt: 3, hat: 'cap' },
  parkour: { skin: 'slimeman' }, murder: { skin: 'ninja', hat: 'tophat' }, bridge: { shirt: 1, pants: 2, shirtStyle: 1 }, survival: { skin: 'pirate' }, oneblock: { skin: 'wizard' }, solo: { hat: 'cap', shirt: 8, shirtStyle: 5, pants: 9 },
};

export function lobbyMap(): LobbyMap {
  const S = LOBBY_C * 2 + 1, C = LOBBY_C, Y = LOBBY_Y, w = new World(S, 76, S), r = rng(20240);
  const labels: GameMap['labels'] = [], npcs: GameMap['npcs'] = [], gates: Gate[] = [];

  // Terreno: meseta plana en el centro y colinas hacia el borde.
  const hill = (x: number, z: number) => {
    const d = Math.max(Math.abs(x - C) - 46, Math.abs(z - C) - 50, 0);
    return Math.min(1, d / 10) * Math.max(0, fbm(x / 17, z / 17, 9) - 0.3) * 17;
  };
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const dx = x - C, dz = z - C, edge = 64 + fbm(x / 11, z / 11, 4) * 11, d = Math.hypot(dx, dz) / edge;
    if (d > 1) continue;
    const h = Y + Math.floor(hill(x, z)), low = Math.max(1, Math.floor(Y - 3 - (1 - d ** 2.2) * 22 - fbm(x / 6, z / 6, 7) * 7));
    for (let y = low; y <= h; y++) w.set(x, y, z, y === h ? B.GRASS : y > h - 3 ? B.DIRT : fbm(x / 5, (z + y * 3) / 5, 12) > 0.72 ? B.MOSSY_BRICKS : B.STONE);
  }

  // Plaza de baldosas con anillos, y avenidas hacia los portales.
  const ring = concrete('light_gray');
  for (let z = -22; z <= 22; z++) for (let x = -22; x <= 22; x++) {
    const d = Math.hypot(x, z);
    if (d > 22) continue;
    w.set(C + x, Y, C + z, d > 20.6 ? B.STONE_BRICKS : Math.abs(d - 13) < 0.7 ? B.QUARTZ : (x + z) % 7 === 0 && d > 14 ? ring : r.chance(0.12) ? B.MOSSY_BRICKS : B.STONE_BRICKS);
  }
  const road = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
    for (let i = 0; i <= n; i++) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      if (Math.abs(a) + Math.abs(b) > 3) continue;
      const x = Math.round(x0 + (x1 - x0) * i / n) + a, z = Math.round(z0 + (z1 - z0) * i / n) + b;
      if (Math.hypot(x - C, z - C) > 22 && w.get(x, Y, z) === B.GRASS) w.set(x, Y, z, r.chance(0.2) ? B.GRAVEL : B.PATH);
    }
  };

  // Once portales: tres al norte, tres al sur, dos al este y tres al oeste.
  const spots: [number, number, 0 | 1 | 2 | 3][] = [
    [-25, -38, 0], [0, -41, 0], [25, -38, 0], [41, -13, 1], [41, 13, 1], [25, 38, 2], [0, 41, 2], [-25, 38, 2], [-42, 17, 3], [-42, 0, 3], [-42, -17, 3],
  ];
  const order: GameId[] = ['skywars', 'bedwars', 'bridge', 'tntrun', 'spleef', 'survival', 'oneblock', 'build', 'parkour', 'solo', 'murder'];
  spots.forEach(([dx, dz, side], i) => {
    const m = MODES.find((q) => q.id === order[i])!, bl = byKey(m.block);
    const px = C + dx, pz = C + dz;
    road(C + Math.sign(dx) * Math.min(Math.abs(dx), 15), C + Math.sign(dz) * Math.min(Math.abs(dz), 15), px, pz);
    // Sistema local: u a lo ancho del arco, v hacia fuera del centro.
    const ax = side === 0 || side === 2, out = side === 0 ? -1 : side === 2 ? 1 : side === 1 ? 1 : -1;
    const at = (u: number, v: number): [number, number] => (ax ? [px + u, pz + v * out] : [px + v * out, pz + u]);
    const put = (u: number, y: number, v: number, id: number) => { const [x, z] = at(u, v); w.set(x, Y + y, z, id); };
    for (let u = -7; u <= 7; u++) for (let v = -4; v <= 5; v++) {
      put(u, 0, v, Math.abs(u) === 7 || v === -4 || v === 5 ? B.STONE_BRICKS : B.QUARTZ);
      for (let y = 1; y < 18; y++) put(u, y, v, 0);
    }
    for (let y = 1; y <= 8; y++) for (let u = -4; u <= 4; u++) {
      const inside = Math.abs(u) <= 2 && y <= 6 && !(Math.abs(u) === 2 && y === 6);
      if (inside) { put(u, y, 1, B.PORTAL); put(u, y, 2, B.STONE_BRICKS); put(u, y, 3, B.STONE_BRICKS); }
      else if (!(Math.abs(u) === 4 && y === 8)) for (let v = 0; v <= 3; v++) put(u, y, v, Math.abs(u) === 4 || y === 8 ? B.STONE_BRICKS : bl);
    }
    for (const u of [-6, 6]) { for (let y = 1; y <= 4; y++) put(u, y, -1, y === 4 ? B.LANTERN : B.FENCE); }
    crown(m.id, put, r);
    const [lx, lz] = at(0, -0.4), [nx, nz] = at(4.5, -2), [fx, fz] = at(0, -6);
    labels.push({ x: lx + 0.5, y: Y + 9.6, z: lz + 0.5, text: m.name, color: m.accent, size: 1.7 }, { id: 'n:' + m.id, x: lx + 0.5, y: Y + 8.3, z: lz + 0.5, text: '0 jugando', color: '#ffffff', size: 0.75 });
    const yaw = face(nx, nz, at(4.5, -8)[0], at(4.5, -8)[1]);
    npcs.push({ id: m.id, name: m.name, sub: 'Háblame para jugar', x: nx + 0.5, y: Y + 1, z: nz + 0.5, yaw, look: { ...defaultLook(i * 5 + 1), ...NPC_SKIN[m.id] } });
    const a = at(-2, 1), b = at(2, 1);
    gates.push({ mode: m.id, min: [Math.min(a[0], b[0]), Y + 1, Math.min(a[1], b[1])], max: [Math.max(a[0], b[0]) + 1, Y + 7, Math.max(a[1], b[1]) + 1], front: [fx + 0.5, Y + 1, fz + 0.5] });
  });

  // Cerezo gigante sobre una fuente en el centro.
  for (let z = -7; z <= 7; z++) for (let x = -7; x <= 7; x++) {
    const d = Math.hypot(x, z);
    if (d <= 7.2 && d > 6.1) w.set(C + x, Y + 1, C + z, B.QUARTZ);
    else if (d <= 6.1 && d > 3.4) w.set(C + x, Y + 1, C + z, B.WATER);
    else if (d <= 3.4) w.set(C + x, Y + 1, C + z, B.GRASS);
  }
  for (let y = 1; y <= 17; y++) {
    const rad = y < 4 ? 2.3 - y * 0.2 : y < 12 ? 1.45 : 1;
    w.disc(C + Math.round(Math.sin(y / 5) * 0.9), Y + y, C, rad, B.SPRUCE_LOG);
  }
  const blobs: [number, number, number, number][] = [[0, 21, 0, 6], [7, 17, 3, 4.6], [-7, 18, 2, 4.8], [2, 17, -7, 4.6], [-3, 16, 7, 4.3], [5, 20, -4, 4]];
  for (const [bx, by, bz, br] of blobs) {
    for (let i = 0; i <= 8; i++) w.set(C + Math.round(bx * i / 8), Y + 12 + Math.round((by - 12) * i / 8), C + Math.round(bz * i / 8), B.SPRUCE_LOG);
    for (let y = -Math.ceil(br); y <= br; y++) for (let z = -7; z <= 7; z++) for (let x = -7; x <= 7; x++)
      if (Math.hypot(x, y * 1.45, z) < br - r() * 0.9 && !w.get(C + bx + x, Y + by + y, C + bz + z)) w.set(C + bx + x, Y + by + y, C + bz + z, B.CHERRY_LEAVES);
  }
  for (const [bx, by, bz, br] of blobs) { let y = Y + by - Math.floor(br / 1.45); while (w.get(C + bx, y, C + bz) === B.CHERRY_LEAVES) y--; w.set(C + bx, y, C + bz, B.FENCE); w.set(C + bx, y - 1, C + bz, B.GLOWSTONE); }

  // Farolas, bancos y jardineras alrededor de la plaza.
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) / 12 * Math.PI * 2, x = Math.round(C + Math.cos(a) * 18), z = Math.round(C + Math.sin(a) * 18);
    if (i % 2) { w.fill(x, Y + 1, z, x, Y + 4, z, B.FENCE); w.set(x, Y + 5, z, B.LANTERN); }
    else for (let k = -1; k <= 1; k++) w.set(x + (Math.abs(Math.sin(a)) > 0.7 ? k : 0), Y + 1, z + (Math.abs(Math.sin(a)) > 0.7 ? 0 : k), B.OAK_SLAB);
  }
  // Castillo tras el portal norte.
  castle(w, C, Y, C - 58);
  // Casas del pueblo en las esquinas.
  house(w, C - 47, Y, C - 33, B.SPRUCE_PLANKS, B.SPRUCE_LOG, concrete('red'));
  house(w, C + 40, Y, C - 33, B.PLANKS, B.LOG, concrete('blue'));
  house(w, C - 47, Y, C + 25, B.BIRCH_PLANKS, B.LOG, concrete('green'));
  house(w, C + 40, Y, C + 25, B.BRICKS, B.STONE_BRICKS, concrete('gray'));
  // Molino al sur, tras el portal de OneBlock.
  mill(w, C + 14, Y, C + 55);

  // Estanque con cascada.
  for (let z = -6; z <= 6; z++) for (let x = -8; x <= 8; x++) if (Math.hypot(x / 8, z / 6) < 1) { const gx = C + 56 + x, gz = C + z; if (w.get(gx, Y, gz)) { for (let y = Y + 1; y < Y + 12; y++) w.set(gx, y, gz, 0); w.set(gx, Y, gz, B.WATER); w.set(gx, Y - 1, gz, B.SAND); } }
  for (let x = C + 60; x < S; x++) for (let z = C - 1; z <= C + 1; z++) {
    if (w.get(x, Y, z) || w.get(x, Y - 1, z)) { w.fill(x, Y, z, x, Y + 9, z, 0); w.set(x, Y, z, B.WATER); }
    else { for (let y = Y; y > 6; y--) w.set(x, y, z, B.WATER); break; }
  }

  // Vegetación.
  const free = (x: number, z: number, rad: number) => {
    for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) { const t = w.top(x + a, z + b); if (w.get(x + a, t - 1, z + b) !== B.GRASS || t > Y + 9) return false; }
    return true;
  };
  for (let i = 0; i < 900; i++) {
    const x = r.int(4, S - 5), z = r.int(4, S - 5);
    if (Math.hypot(x - C, z - C) < 25 || !free(x, z, 2)) continue;
    const y = w.top(x, z), k = r();
    if (k < 0.1) w.tree(x, y, z, r, B.BIRCH_LOG, B.LEAVES);
    else if (k < 0.18) w.tree(x, y, z, r, B.SPRUCE_LOG, B.CHERRY_LEAVES);
    else if (k < 0.3) w.spruce(x, y, z, r);
    else if (k < 0.42) w.tree(x, y, z, r);
  }
  const flora = [B.TALL_GRASS, B.TALL_GRASS, B.TALL_GRASS, B.POPPY, B.DANDELION, B.CORNFLOWER];
  for (let i = 0; i < 2600; i++) { const x = r.int(2, S - 3), z = r.int(2, S - 3), y = w.top(x, z); if (w.get(x, y - 1, z) === B.GRASS && !w.get(x, y, z)) w.set(x, y, z, r.pick(flora)); }

  // Elementos interactivos.
  const daily: P3 = [C + 9, Y + 1, C + 12];
  w.set(C + 9, Y, C + 12, B.GOLD_BLOCK); w.set(...daily, B.CHEST);
  labels.push({ x: daily[0] + 0.5, y: Y + 2.9, z: daily[2] + 0.5, text: 'Cofre diario', color: '#ffd83d', size: 0.8 });
  w.set(C - 9, Y + 1, C + 12, B.STONE_BRICKS); w.set(C - 9, Y + 2, C + 12, B.BELL);
  labels.push({ x: C - 8.5, y: Y + 3.7, z: C + 12.5, text: 'Campana', color: '#ffe7a8', size: 0.7 });
  for (let i = 0; i < 7; i++) w.set(C - 19, Y + 1, C - 3 + i, B.NOTE);
  labels.push({ x: C - 18.5, y: Y + 2.8, z: C + 0.5, text: 'Toca los bloques musicales', color: '#c9f2ff', size: 0.6 });
  const pads: LobbyMap['pads'] = [];
  for (const [x, z] of [[-14, -14], [14, -14], [-14, 14], [14, 14]] as const) {
    w.set(C + x, Y, C + z, B.SLIME);
    pads.push({ p: [C + x, Y + 1, C + z], v: [Math.sign(x) * 11, 19, Math.sign(z) * 11] });
  }
  labels.push({ x: C + 0.5, y: Y + 5.6, z: C + 9, text: 'MINECRAFT PLAY WEB', color: '#ffd1e3', size: 2 }, { x: C + 0.5, y: Y + 4.3, z: C + 9, text: 'Camina hasta un portal para elegir minijuego', color: '#ffffff', size: 1 });

  return {
    world: w, env: { sky: 'day', fog: 130, music: 'lobby' }, labels, npcs, chests: [], gates, dailyChest: daily, pads,
    spawns: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [C - 1.9 + (i % 4) * 1.6, Y + 1, C + 18.5 + (i >> 2) * 1.8, 0]),
    view: [C + 32, Y + 21, C + 34, 0.74, -0.28],
  };
}

type Put = (u: number, y: number, v: number, id: number) => void;
/** Remate temático sobre cada portal. */
function crown(mode: GameId, put: Put, r: ReturnType<typeof rng>) {
  const box = (u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, id: number) => { for (let u = u0; u <= u1; u++) for (let y = y0; y <= y1; y++) for (let v = v0; v <= v1; v++) put(u, y, v, id); };
  switch (mode) {
    case 'bedwars': box(-3, 11, 0, 3, 11, 3, B.PLANKS); box(-3, 12, 0, 1, 12, 3, wool('red')); box(2, 12, 0, 3, 12, 3, wool('white')); for (const u of [-3, 3]) for (const v of [0, 3]) put(u, 10, v, B.FENCE); break;
    case 'skywars': box(-2, 13, 0, 2, 13, 3, B.GRASS); box(-1, 12, 0, 1, 12, 3, B.DIRT); box(0, 11, 1, 0, 11, 2, B.STONE); put(-1, 14, 1, B.CHEST); box(1, 14, 2, 1, 16, 2, B.LOG); box(0, 16, 1, 2, 17, 3, B.LEAVES); break;
    case 'tntrun': box(-2, 11, 0, 2, 11, 2, B.TNT); box(-1, 12, 0, 1, 12, 2, B.TNT); put(0, 13, 1, B.TNT); put(0, 14, 1, B.TORCH); break;
    case 'spleef': box(-3, 11, 0, 3, 11, 3, B.SNOW); box(-1, 12, 1, 1, 14, 2, B.SNOW); box(0, 15, 1, 0, 15, 1, B.JACK); put(-3, 12, 1, B.ICE); put(3, 12, 1, B.ICE); put(3, 13, 1, B.ICE); break;
    case 'build': box(-3, 11, 1, -3, 15, 1, wool('yellow')); box(-3, 16, 1, 3, 16, 1, wool('yellow')); box(2, 13, 1, 2, 15, 1, B.FENCE); box(1, 12, 0, 3, 12, 2, concrete('light_blue')); break;
    case 'parkour': put(-3, 11, 1, B.SLIME); put(-1, 12, 1, B.SLIME); put(1, 13, 1, B.SLIME); put(3, 14, 1, B.GOLD_BLOCK); put(3, 15, 1, B.CHECKPOINT); break;
    case 'murder': box(-3, 11, 0, 3, 13, 3, B.SPRUCE_PLANKS); box(-2, 12, 0, -1, 12, 0, stained('yellow')); box(1, 12, 0, 2, 12, 0, stained('yellow')); box(-2, 14, 0, 2, 14, 3, concrete('purple')); box(-1, 15, 1, 1, 15, 2, concrete('purple')); break;
    case 'bridge': box(-4, 11, 1, -1, 11, 2, concrete('red')); box(0, 11, 1, 0, 11, 2, B.QUARTZ); box(1, 11, 1, 4, 11, 2, concrete('blue')); put(-4, 12, 1, wool('red')); put(-4, 13, 1, wool('red')); put(4, 12, 1, wool('blue')); put(4, 13, 1, wool('blue')); break;
    case 'survival': box(-2, 11, 0, -2, 14, 0, B.LOG); box(2, 11, 0, 2, 14, 0, B.LOG); box(-3, 15, 0, 3, 16, 3, B.LEAVES); put(0, 11, 1, B.CHEST); put(-1, 11, 2, B.HAY); break;
    case 'solo': box(-3, 11, 0, 3, 11, 3, B.GRASS); box(-3, 12, 1, -1, 13, 3, B.PLANKS); box(-3, 14, 1, -1, 14, 3, B.SPRUCE_PLANKS); put(-2, 12, 1, 0); put(0, 12, 1, B.CRAFTING); put(1, 12, 1, B.CHEST); box(2, 12, 2, 2, 14, 2, B.LOG); box(1, 15, 1, 3, 16, 3, B.LEAVES); put(0, 12, 0, B.TORCH); break;
    case 'oneblock': put(0, 12, 1, B.GRASS); put(0, 13, 1, B.POPPY); for (let i = 0; i < 6; i++) put(r.int(-3, 3), 11 + r.int(0, 4), 3, stained('lime')); break;
  }
}
function castle(w: World, cx: number, y: number, cz: number) {
  const br = () => ((cx + cz) & 1 ? B.STONE_BRICKS : B.STONE_BRICKS);
  for (let x = cx - 17; x <= cx + 17; x++) for (let z = cz - 6; z <= cz + 7; z++) { for (let k = y + 1; k < y + 20; k++) w.set(x, k, z, 0); w.set(x, y, z, B.STONE_BRICKS); for (let k = y - 6; k < y; k++) w.set(x, k, z, B.STONE); }
  w.walls(cx - 14, y + 1, cz - 5, cx + 14, y + 9, cz + 5, br());
  for (let x = cx - 14; x <= cx + 14; x += 2) { w.set(x, y + 10, cz + 5, br()); w.set(x, y + 10, cz - 5, br()); }
  w.fill(cx - 13, y + 8, cz - 4, cx + 13, y + 8, cz + 4, B.SPRUCE_PLANKS);
  for (const x of [cx - 15, cx + 15]) {
    for (let k = 1; k <= 17; k++) { w.disc(x, y + k, cz + 4, 3.3, B.STONE_BRICKS); if (k < 16) w.disc(x, y + k, cz + 4, 2.2, 0); }
    for (let k = 0; k < 7; k++) w.disc(x, y + 18 + k, cz + 4, 4 - k * 0.6, concrete('purple'));
    w.fill(x, y + 25, cz + 4, x, y + 28, cz + 4, B.FENCE); w.fill(x + 1, y + 27, cz + 4, x + 3, y + 28, cz + 4, wool('magenta'));
    for (const k of [6, 12]) w.fill(x, y + k, cz + 7, x, y + k + 1, cz + 7, stained('yellow'));
  }
  w.fill(cx - 5, y + 1, cz - 5, cx + 5, y + 18, cz + 2, B.STONE_BRICKS); w.fill(cx - 4, y + 1, cz - 4, cx + 4, y + 17, cz + 1, 0);
  for (let k = 0; k < 5; k++) w.fill(cx - 6 + k, y + 19 + k, cz - 6 + k, cx + 6 - k, y + 19 + k, cz + 3 - k, concrete('purple'));
  w.fill(cx - 2, y + 11, cz + 2, cx + 2, y + 15, cz + 2, stained('light_blue')); w.fill(cx, y + 11, cz + 2, cx, y + 15, cz + 2, stained('white'));
  w.fill(cx - 2, y + 1, cz + 5, cx + 2, y + 5, cz + 5, 0); w.fill(cx - 1, y + 1, cz + 2, cx + 1, y + 4, cz + 2, 0);
  for (const x of [cx - 8, cx + 8]) { w.fill(x, y + 3, cz + 5, x, y + 6, cz + 5, stained('light_blue')); w.fill(x - 3, y + 3, cz + 6, x - 3, y + 7, cz + 6, wool('purple')); }
  w.set(cx - 3, y + 4, cz + 6, B.LANTERN); w.set(cx + 3, y + 4, cz + 6, B.LANTERN);
  for (const x of [-10, -5, 5, 10]) w.set(cx + x, y + 7, cz, B.GLOWSTONE);
}
function house(w: World, x: number, y: number, z: number, wall: number, beam: number, roof: number) {
  for (let a = -2; a <= 11; a++) for (let b = -2; b <= 10; b++) { for (let k = 1; k < 14; k++) w.set(x + a, y + k, z + b, 0); w.set(x + a, y, z + b, a >= 0 && a <= 9 && b >= 0 && b <= 8 ? B.PLANKS : B.GRASS); }
  w.walls(x, y + 1, z, x + 9, y + 4, z + 8, wall); w.fill(x, y + 1, z, x + 9, y + 1, z, B.COBBLE); w.fill(x, y + 1, z + 8, x + 9, y + 1, z + 8, B.COBBLE);
  for (const a of [0, 9]) for (const b of [0, 8]) w.fill(x + a, y + 1, z + b, x + a, y + 5, z + b, beam);
  for (let k = 0; k <= 5; k++) {
    w.fill(x - 1, y + 5 + k, z - 1 + k, x + 10, y + 5 + k, z - 1 + k, roof); w.fill(x - 1, y + 5 + k, z + 9 - k, x + 10, y + 5 + k, z + 9 - k, roof);
    if (k) for (const a of [0, 9]) w.fill(x + a, y + 4 + k, z - 1 + k, x + a, y + 4 + k, z + 9 - k, wall);
  }
  for (const b of [0, 8]) { w.fill(x + 2, y + 2, z + b, x + 3, y + 3, z + b, B.GLASS); w.fill(x + 6, y + 2, z + b, x + 7, y + 3, z + b, B.GLASS); }
  const dx = x < 76 ? x + 9 : x; w.fill(dx, y + 1, z + 4, dx, y + 2, z + 4, 0);
  w.set(x + 4, y + 4, z + 4, B.LANTERN); w.set(x + 2, y + 1, z + 2, B.BOOKSHELF); w.set(x + 2, y + 2, z + 2, B.BOOKSHELF); w.set(x + 7, y + 1, z + 6, B.CRAFTING); w.set(x + 6, y + 1, z + 6, B.FURNACE);
  w.set(dx + (x < 76 ? 1 : -1), y + 1, z + 2, B.JACK);
}
function mill(w: World, x: number, y: number, z: number) {
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { for (let k = 1; k < 24; k++) w.set(x + a, y + k, z + b, 0); w.set(x + a, y, z + b, B.PATH); for (let k = y - 5; k < y; k++) if (!w.get(x + a, k, z + b)) w.set(x + a, k, z + b, B.STONE); }
  for (let k = 1; k <= 13; k++) { const rad = 3.6 - k * 0.09; w.disc(x, y + k, z, rad, k < 4 ? B.COBBLE : k % 5 === 0 ? B.SPRUCE_LOG : B.BIRCH_PLANKS); w.disc(x, y + k, z, rad - 1.1, 0); }
  for (let k = 0; k < 5; k++) w.disc(x, y + 14 + k, z, 3.6 - k * 0.75, B.SPRUCE_PLANKS);
  w.fill(x, y + 1, z - 4, x, y + 2, z - 2, 0);
  for (let i = -7; i <= 7; i++) for (const s of [1, -1]) { const by = y + 12 + i * s; w.set(x + i, by, z - 5, Math.abs(i) < 2 ? B.SPRUCE_LOG : B.FENCE); if (Math.abs(i) > 1) { w.set(x + i, by + 1, z - 5, wool('white')); } }
  w.fill(x, y + 12, z - 5, x, y + 12, z - 3, B.SPRUCE_LOG);
}
