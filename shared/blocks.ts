// Registro de bloques. Los ids caben en un byte: el mundo es un Uint8Array.
export type Tool = 'pickaxe' | 'axe' | 'shovel' | 'shears' | 'sword';
export type Box = [number, number, number, number, number, number];
export type Faces = [string, string, string, string, string, string];
export interface BlockDef {
  id: number; key: string; name: string;
  /** Textura [arriba, lados, abajo]. */
  tex: [string, string, string];
  /** Textura de cada cara: arriba, abajo, +Z, −Z, +X, −X. El frente de un cofre u horno mira a +Z y solo ocupa esa cara. */
  faces: Faces;
  /** Cajitas añadidas al cuerpo (cierre del cofre, asa del farol). Solo se ven, no chocan. */
  parts?: { box: Box; tex: string }[];
  /** Id del bloque original: las versiones giradas se rompen, se recogen y se usan como él. */
  base: number;
  /** Hacia dónde mira el frente: 0 +Z, 1 +X, 2 −Z, 3 −X. */
  face: number;
  /** No existe como objeto de inventario (cultivos, horno encendido…). */
  hidden?: boolean;
  /** Segundos para romperlo con la mano. Infinity = irrompible. */
  hard: number;
  tool?: Tool;
  solid: boolean;
  /** Tapa por completo la cara del vecino. */
  opaque: boolean;
  shape: 'cube' | 'cross' | 'box' | 'none';
  /** Caja en unidades de bloque para formas no cúbicas. */
  box: Box;
  /** Zona que se señala con el punto de mira cuando la figura no es una sola caja (yunque). */
  hit?: Box;
  light: number;
  /** Mezcla alfa (agua, cristal de color, portal). */
  blend: boolean;
  /** Item que suelta al romperse (0 = nada). Por defecto él mismo. */
  drop?: number;
  sound: 'stone' | 'wood' | 'grass' | 'sand' | 'wool' | 'glass' | 'snow';
}

export const BLOCKS: BlockDef[] = [];
const FULL: Box = [0, 0, 0, 1, 1, 1];
type Opt = Partial<Omit<BlockDef, 'tex' | 'faces'>> & { tex?: string | [string, string, string]; front?: string; faces?: Faces };

function def<T extends number>(id: T, key: string, name: string, hard: number, sound: BlockDef['sound'], o: Opt = {}): T {
  const t = o.tex ?? key;
  const shape = o.shape ?? 'cube', [a, b, c] = typeof t === 'string' ? [t, t, t] : t, { front, ...rest } = o;
  BLOCKS[id] = {
    solid: true, opaque: shape === 'cube', box: FULL, light: 0, blend: false, base: id, face: 0,
    faces: [a, c, front ?? b, b, b, b],
    ...rest, id, key, name, hard, sound, shape, tex: [a, b, c],
  };
  return id;
}
const px = (a: number, b: number, c: number, d: number, e: number, f: number): Box => [a / 16, b / 16, c / 16, d / 16, e / 16, f / 16];
/** La almohada queda en −Z: cabecero, pies y los dos costados llevan cada uno su dibujo. */
const bed = (k: string): Faces => [`bed_${k}`, 'planks', `bed_${k}_foot`, 'bed_head', `bed_${k}_side`, `bed_${k}_side2`];
const plant: Opt = { shape: 'cross', solid: false, opaque: false };

export const B = {
  AIR: def(0, 'air', 'Aire', Infinity, 'stone', { shape: 'none', solid: false, opaque: false }),
  GRASS: def(1, 'grass', 'Césped', 0.7, 'grass', { tex: ['grass_top', 'grass_side', 'dirt'], tool: 'shovel', drop: 2 }),
  DIRT: def(2, 'dirt', 'Tierra', 0.65, 'grass', { tool: 'shovel' }),
  STONE: def(3, 'stone', 'Piedra', 2.4, 'stone', { tool: 'pickaxe', drop: 4 }),
  COBBLE: def(4, 'cobble', 'Roca', 2.6, 'stone', { tool: 'pickaxe' }),
  PLANKS: def(5, 'planks', 'Tablones de roble', 1.6, 'wood', { tool: 'axe' }),
  LOG: def(6, 'log', 'Tronco de roble', 1.8, 'wood', { tex: ['log_top', 'log', 'log_top'], tool: 'axe' }),
  LEAVES: def(7, 'leaves', 'Hojas de roble', 0.3, 'grass', { opaque: false, tool: 'shears' }),
  SAND: def(8, 'sand', 'Arena', 0.6, 'sand', { tool: 'shovel' }),
  GRAVEL: def(9, 'gravel', 'Grava', 0.7, 'sand', { tool: 'shovel' }),
  SNOW: def(10, 'snow', 'Nieve', 0.4, 'snow', { tool: 'shovel' }),
  ICE: def(11, 'ice', 'Hielo', 0.7, 'glass', { tool: 'pickaxe' }),
  WATER: def(12, 'water', 'Agua', Infinity, 'glass', { shape: 'box', box: px(0, 0, 0, 16, 14, 16), solid: false, opaque: false, blend: true }),
  GLASS: def(13, 'glass', 'Cristal', 0.45, 'glass', { opaque: false }),
  BRICKS: def(14, 'bricks', 'Ladrillos', 2.4, 'stone', { tool: 'pickaxe' }),
  STONE_BRICKS: def(15, 'stone_bricks', 'Ladrillos de piedra', 2.4, 'stone', { tool: 'pickaxe' }),
  MOSSY_BRICKS: def(16, 'mossy_bricks', 'Ladrillos musgosos', 2.4, 'stone', { tool: 'pickaxe' }),
  BOOKSHELF: def(17, 'bookshelf', 'Librería', 1.5, 'wood', { tex: ['planks', 'bookshelf', 'planks'], tool: 'axe' }),
  OBSIDIAN: def(18, 'obsidian', 'Obsidiana', 30, 'stone', { tool: 'pickaxe' }),
  BEDROCK: def(19, 'bedrock', 'Piedra base', Infinity, 'stone'),
  IRON_ORE: def(20, 'iron_ore', 'Mena de hierro', 2.8, 'stone', { tool: 'pickaxe' }),
  GOLD_ORE: def(21, 'gold_ore', 'Mena de oro', 2.8, 'stone', { tool: 'pickaxe' }),
  DIAMOND_ORE: def(22, 'diamond_ore', 'Mena de diamante', 3, 'stone', { tool: 'pickaxe', drop: 286 }),
  COAL_ORE: def(23, 'coal_ore', 'Mena de carbón', 2.6, 'stone', { tool: 'pickaxe', drop: 288 }),
  EMERALD_ORE: def(24, 'emerald_ore', 'Mena de esmeralda', 3, 'stone', { tool: 'pickaxe', drop: 287 }),
  IRON_BLOCK: def(25, 'iron_block', 'Bloque de hierro', 4, 'stone', { tool: 'pickaxe' }),
  GOLD_BLOCK: def(26, 'gold_block', 'Bloque de oro', 3.5, 'stone', { tool: 'pickaxe' }),
  DIAMOND_BLOCK: def(27, 'diamond_block', 'Bloque de diamante', 4.5, 'stone', { tool: 'pickaxe' }),
  EMERALD_BLOCK: def(28, 'emerald_block', 'Bloque de esmeralda', 4.5, 'stone', { tool: 'pickaxe' }),
  TNT: def(29, 'tnt', 'Dinamita', 0.2, 'grass', { tex: ['tnt_top', 'tnt', 'tnt_top'] }),
  CHEST: def(30, 'chest', 'Cofre', 2, 'wood', { tex: ['chest_top', 'chest_side', 'chest_top'], front: 'chest', parts: [{ box: px(7, 7, 15, 9, 11, 16), tex: 'chest_lock' }], shape: 'box', box: px(1, 0, 1, 15, 14, 15), opaque: false, tool: 'axe' }),
  CRAFTING: def(31, 'crafting', 'Mesa de trabajo', 1.8, 'wood', { tex: ['crafting_top', 'crafting', 'planks'], faces: ['crafting_top', 'planks', 'crafting', 'crafting', 'crafting_side', 'crafting_side'], tool: 'axe' }),
  FURNACE: def(32, 'furnace', 'Horno', 2.6, 'stone', { tex: ['furnace_top', 'furnace_side', 'furnace_top'], front: 'furnace', tool: 'pickaxe' }),
  GLOWSTONE: def(33, 'glowstone', 'Piedra luminosa', 0.5, 'glass', { light: 15 }),
  SANDSTONE: def(34, 'sandstone', 'Arenisca', 1.8, 'stone', { tex: ['sandstone_top', 'sandstone', 'sandstone_top'], tool: 'pickaxe' }),
  RED_SAND: def(35, 'red_sand', 'Arena roja', 0.6, 'sand', { tool: 'shovel' }),
  NETHERRACK: def(36, 'netherrack', 'Piedra infernal', 0.8, 'stone', { tool: 'pickaxe' }),
  END_STONE: def(37, 'end_stone', 'Piedra del End', 3.4, 'stone', { tool: 'pickaxe' }),
  QUARTZ: def(38, 'quartz', 'Cuarzo', 1.8, 'stone', { tool: 'pickaxe' }),
  SPRUCE_PLANKS: def(39, 'spruce_planks', 'Tablones de abeto', 1.6, 'wood', { tool: 'axe' }),
  SPRUCE_LOG: def(40, 'spruce_log', 'Tronco de abeto', 1.8, 'wood', { tex: ['spruce_log_top', 'spruce_log', 'spruce_log_top'], tool: 'axe' }),
  SPRUCE_LEAVES: def(41, 'spruce_leaves', 'Hojas de abeto', 0.3, 'grass', { opaque: false, tool: 'shears' }),
  BIRCH_PLANKS: def(42, 'birch_planks', 'Tablones de abedul', 1.6, 'wood', { tool: 'axe' }),
  BIRCH_LOG: def(43, 'birch_log', 'Tronco de abedul', 1.8, 'wood', { tex: ['birch_log_top', 'birch_log', 'birch_log_top'], tool: 'axe' }),
  CHERRY_LEAVES: def(44, 'cherry_leaves', 'Hojas de cerezo', 0.3, 'grass', { opaque: false, tool: 'shears' }),
  TERRACOTTA: def(45, 'terracotta', 'Terracota', 1.8, 'stone', { tool: 'pickaxe' }),
  PRISMARINE: def(46, 'prismarine', 'Prismarina', 2.2, 'stone', { tool: 'pickaxe' }),
  SEA_LANTERN: def(47, 'sea_lantern', 'Linterna marina', 0.5, 'glass', { light: 15 }),
  HAY: def(48, 'hay', 'Fardo de heno', 0.6, 'grass', { tex: ['hay_top', 'hay', 'hay_top'] }),
  JACK: def(49, 'jack', 'Calabaza iluminada', 1, 'wood', { tex: ['pumpkin_top', 'pumpkin', 'pumpkin_top'], front: 'jack', light: 14, tool: 'axe' }),
  MELON: def(50, 'melon', 'Sandía', 0.9, 'wood', { tex: ['melon_top', 'melon', 'melon_top'], tool: 'axe' }),
  CACTUS: def(51, 'cactus', 'Cactus', 0.5, 'wool', { tex: ['cactus_top', 'cactus', 'cactus_top'], shape: 'box', box: px(1, 0, 1, 15, 16, 15), opaque: false }),
  PATH: def(52, 'path', 'Camino', 0.7, 'grass', { tex: ['path_top', 'path_side', 'dirt'], tool: 'shovel', drop: 2 }),
  SLIME: def(54, 'slime', 'Bloque de slime', 0.2, 'wool', { opaque: false, blend: true }),
  NOTE: def(55, 'note', 'Bloque musical', 1, 'wood', { tool: 'axe' }),
  BELL: def(56, 'bell', 'Campana', 3, 'stone', { tex: 'gold_block', shape: 'box', box: px(4, 2, 4, 12, 12, 12), opaque: false }),
  LANTERN: def(57, 'lantern', 'Farol', 0.6, 'glass', { shape: 'box', box: px(5, 0, 5, 11, 7, 11), parts: [{ box: px(6, 7, 6, 10, 9, 10), tex: 'lantern_cap' }, { box: px(7, 9, 7.5, 9, 11, 8.5), tex: 'lantern_cap' }], opaque: false, light: 15 }),
  TORCH: def(58, 'torch', 'Antorcha', 0.05, 'wood', { tex: ['torch_top', 'torch', 'torch'], shape: 'box', box: px(7, 0, 7, 9, 10, 9), solid: false, opaque: false, light: 14 }),
  TALL_GRASS: def(59, 'tall_grass', 'Hierba alta', 0.05, 'grass', { ...plant, drop: 0 }),
  POPPY: def(60, 'poppy', 'Amapola', 0.05, 'grass', plant),
  DANDELION: def(61, 'dandelion', 'Diente de león', 0.05, 'grass', plant),
  CORNFLOWER: def(62, 'cornflower', 'Aciano', 0.05, 'grass', plant),
  MUSHROOM: def(63, 'mushroom', 'Champiñón', 0.05, 'grass', plant),
  OAK_SLAB: def(64, 'oak_slab', 'Losa de roble', 1.2, 'wood', { tex: 'planks', shape: 'box', box: px(0, 0, 0, 16, 8, 16), opaque: false, tool: 'axe' }),
  STONE_SLAB: def(65, 'stone_slab', 'Losa de piedra', 1.8, 'stone', { tex: 'stone_bricks', shape: 'box', box: px(0, 0, 0, 16, 8, 16), opaque: false, tool: 'pickaxe' }),
  QUARTZ_SLAB: def(66, 'quartz_slab', 'Losa de cuarzo', 1.6, 'stone', { tex: 'quartz', shape: 'box', box: px(0, 0, 0, 16, 8, 16), opaque: false, tool: 'pickaxe' }),
  FENCE: def(67, 'fence', 'Valla', 1.4, 'wood', { tex: 'planks', shape: 'box', box: px(5, 0, 5, 11, 16, 11), opaque: false, tool: 'axe' }),
  CHECKPOINT: def(68, 'checkpoint', 'Placa de control', 1, 'stone', { tex: 'gold_block', shape: 'box', box: px(1, 0, 1, 15, 1, 15), solid: false, opaque: false, light: 6 }),
  START_PLATE: def(69, 'start_plate', 'Placa de salida', 1, 'stone', { tex: 'iron_block', shape: 'box', box: px(1, 0, 1, 15, 1, 15), solid: false, opaque: false }),
  PORTAL: def(70, 'portal', 'Portal', Infinity, 'glass', { solid: false, opaque: false, blend: true, light: 11 }),
  BARRIER: def(71, 'barrier', 'Barrera', Infinity, 'glass', { shape: 'none', opaque: false }),
  MAGMA: def(72, 'magma', 'Magma', 1.2, 'stone', { light: 8, tool: 'pickaxe' }),
  END_PORTAL: def(73, 'end_portal', 'Portería', Infinity, 'glass', { tex: 'end_portal', shape: 'box', box: px(0, 0, 0, 16, 12, 16), solid: false, opaque: false, light: 12 }),
  SAPLING: def(74, 'sapling', 'Brote de roble', 0.05, 'grass', plant),
  MOSSY_COBBLE: def(75, 'mossy_cobble', 'Roca musgosa', 2.6, 'stone', { tool: 'pickaxe' }),
  PUMPKIN: def(76, 'pumpkin', 'Calabaza', 1, 'wood', { tex: ['pumpkin_top', 'pumpkin', 'pumpkin_top'], tool: 'axe' }),
  SNOWY_GRASS: def(77, 'snowy_grass', 'Césped nevado', 0.7, 'snow', { tex: ['snow', 'snowy_side', 'dirt'], tool: 'shovel', drop: 2, hidden: true }),
  FARMLAND: def(78, 'farmland', 'Tierra de cultivo', 0.65, 'grass', { tex: ['farmland', 'dirt', 'dirt'], tool: 'shovel', drop: 2, hidden: true }),
  COAL_BLOCK: def(79, 'coal_block', 'Bloque de carbón', 3, 'stone', { tool: 'pickaxe' }),
  WHEAT_0: def(116, 'wheat_0', 'Trigo recién sembrado', 0.05, 'grass', { ...plant, drop: 0, hidden: true }),
  WHEAT_1: def(117, 'wheat_1', 'Trigo verde', 0.05, 'grass', { ...plant, drop: 0, hidden: true }),
  WHEAT_2: def(118, 'wheat_2', 'Trigo maduro', 0.05, 'grass', { ...plant, drop: 0, hidden: true }),
  LAVA: def(53, 'lava', 'Lava', Infinity, 'glass', { shape: 'box', box: px(0, 0, 0, 16, 14, 16), solid: false, opaque: false, light: 15 }),
  LAPIS_ORE: def(168, 'lapis_ore', 'Mena de lapislázuli', 2.8, 'stone', { tool: 'pickaxe', drop: 316 }),
  QUARTZ_ORE: def(169, 'quartz_ore', 'Mena de cuarzo', 1.8, 'stone', { tool: 'pickaxe', drop: 317 }),
  NETHER_GOLD: def(170, 'nether_gold', 'Oro del Nether', 1.8, 'stone', { tool: 'pickaxe', drop: 285 }),
  SOUL_SAND: def(171, 'soul_sand', 'Arena de almas', 0.7, 'sand', { tool: 'shovel' }),
  NETHER_BRICKS: def(172, 'nether_bricks', 'Ladrillos del Nether', 2.6, 'stone', { tool: 'pickaxe' }),
  NYLIUM: def(173, 'nylium', 'Necelio carmesí', 0.8, 'stone', { tex: ['nylium', 'nylium_side', 'netherrack'], tool: 'pickaxe', drop: 36 }),
  CRIMSON_STEM: def(174, 'crimson_stem', 'Tallo carmesí', 1.8, 'wood', { tex: ['crimson_stem_top', 'crimson_stem', 'crimson_stem_top'], tool: 'axe' }),
  WART_BLOCK: def(175, 'wart_block', 'Bloque de verruga', 0.9, 'wool', {}),
  CRIMSON_ROOTS: def(176, 'crimson_roots', 'Raíces carmesí', 0.05, 'grass', plant),
  PORTAL_X: def(177, 'portal_x', 'Portal del Nether', Infinity, 'glass', { tex: 'portal', shape: 'box', box: px(0, 0, 6, 16, 16, 10), solid: false, opaque: false, blend: true, light: 11, base: 70, hidden: true }),
  PORTAL_Z: def(178, 'portal_z', 'Portal del Nether', Infinity, 'glass', { tex: 'portal', shape: 'box', box: px(6, 0, 0, 10, 16, 16), solid: false, opaque: false, blend: true, light: 11, base: 70, hidden: true }),
  FIRE: def(179, 'fire', 'Fuego', 0.05, 'wool', { ...plant, light: 15, drop: 0, hidden: true }),
  ENCHANTING: def(180, 'enchanting', 'Mesa de encantamientos', 4, 'stone', { tex: ['enchant_top', 'enchant_side', 'obsidian'], shape: 'box', box: px(0, 0, 0, 16, 12, 16), parts: [{ box: px(4, 13, 5, 12, 15, 11), tex: 'enchant_book' }], opaque: false, tool: 'pickaxe', light: 7 }),
  ANVIL: def(181, 'anvil', 'Yunque', 4, 'stone', { tex: ['anvil_top', 'anvil', 'anvil'], shape: 'box', box: px(1, 9, 3, 15, 16, 13), hit: px(1, 0, 2, 15, 16, 14), parts: [{ box: px(2, 0, 2, 14, 4, 14), tex: 'anvil' }, { box: px(5, 4, 5, 11, 9, 11), tex: 'anvil' }], opaque: false, tool: 'pickaxe' }),
  CRIMSON_PLANKS: def(182, 'crimson_planks', 'Tablones carmesí', 1.6, 'wood', { tool: 'axe' }),
  FURNACE_LIT: def(142, 'furnace_lit', 'Horno encendido', 2.6, 'stone', { tex: ['furnace_top', 'furnace_side', 'furnace_top'], front: 'furnace_lit', tool: 'pickaxe', light: 13, drop: 32, hidden: true }),
  BED_RED: def(112, 'bed_red', 'Cama roja', 0.4, 'wool', { tex: ['bed_red', 'bed_red_side', 'planks'], faces: bed('red'), shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
  BED_BLUE: def(113, 'bed_blue', 'Cama azul', 0.4, 'wool', { tex: ['bed_blue', 'bed_blue_side', 'planks'], faces: bed('blue'), shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
  BED_GREEN: def(114, 'bed_green', 'Cama verde', 0.4, 'wool', { tex: ['bed_green', 'bed_green_side', 'planks'], faces: bed('green'), shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
  BED_YELLOW: def(115, 'bed_yellow', 'Cama amarilla', 0.4, 'wool', { tex: ['bed_yellow', 'bed_yellow_side', 'planks'], faces: bed('yellow'), shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
};

export const DYES: [key: string, name: string, hex: string][] = [
  ['white', 'blanca', '#e9ecec'], ['light_gray', 'gris claro', '#8e8e86'], ['gray', 'gris', '#3f4447'], ['black', 'negra', '#1b1c21'],
  ['red', 'roja', '#a12722'], ['orange', 'naranja', '#f07613'], ['yellow', 'amarilla', '#f8c627'], ['lime', 'lima', '#70b919'],
  ['green', 'verde', '#546d1b'], ['cyan', 'cian', '#158991'], ['light_blue', 'celeste', '#3aafd9'], ['blue', 'azul', '#35399d'],
  ['purple', 'morada', '#792aac'], ['magenta', 'magenta', '#bd44b3'], ['pink', 'rosa', '#ed8dac'], ['brown', 'marrón', '#724728'],
];
export const WOOL = 80, CONCRETE = 96, STAINED = 120;
DYES.forEach(([k, n], i) => {
  def(WOOL + i, 'wool_' + k, 'Lana ' + n, 0.8, 'wool', { tool: 'shears' });
  def(CONCRETE + i, 'concrete_' + k, 'Hormigón ' + n, 1.8, 'stone', { tool: 'pickaxe' });
  def(STAINED + i, 'stained_' + k, 'Cristal ' + n, 0.45, 'glass', { opaque: false, blend: true });
});
export const dye = (k: string) => DYES.findIndex((d) => d[0] === k);
export const wool = (k: string) => WOOL + dye(k);
export const concrete = (k: string) => CONCRETE + dye(k);
export const stained = (k: string) => STAINED + dye(k);

// Bloques con frente: el original mira a +Z y cada giro ocupa su propio id, así el mundo sigue siendo un byte por celda.
const SLOTS = [2, 4, 3, 5] as const, TURNED = new Map<number, number[]>();
function turns(base: number, first: number) {
  const d = BLOCKS[base]!, ids = [base];
  for (let f = 1; f < 4; f++) {
    const id = first + f - 1, faces: Faces = [...d.faces]; for (const s of SLOTS) faces[s] = d.tex[1]; faces[SLOTS[f]!] = d.faces[2];
    const spin = (b: Box): Box => { let [x0, y0, z0, x1, y1, z1] = b; for (let i = 0; i < f; i++) [x0, z0, x1, z1] = [z0, 1 - x1, z1, 1 - x0]; return [x0, y0, z0, x1, y1, z1]; };
    BLOCKS[id] = { ...d, id, faces, face: f, drop: d.drop ?? base, parts: d.parts?.map((p) => ({ ...p, box: spin(p.box) })) }; ids.push(id);
  }
  TURNED.set(base, ids);
}
turns(B.CHEST, 136); turns(B.FURNACE, 139); turns(B.FURNACE_LIT, 143); turns(B.JACK, 146);
/** Id girado de un bloque con frente; el resto se queda igual. */
export const turned = (id: number, face: number) => TURNED.get(BLOCKS[id]!.base)?.[face & 3] ?? id;
/** Al colocarlo, el frente mira a quien lo pone. */
export const toward = (id: number, yaw: number) => turned(id, Math.round(yaw / (Math.PI / 2)) & 3);
export const hasFront = (id: number) => TURNED.has(BLOCKS[id]!.base);

// Agua y lava en movimiento: un id por nivel. El 0 es la columna que cae; del 1 al 7, cada vez más lejos de la fuente.
const HIGH = [0.875, 0.77, 0.66, 0.55, 0.44, 0.33, 0.22, 0.12], RUN = { 1: 150, 2: 160 } as const;
for (const kind of [1, 2] as const) for (let d = 0; d < 8; d++) { const src = BLOCKS[kind === 1 ? B.WATER : B.LAVA]!; BLOCKS[RUN[kind] + d] = { ...src, id: RUN[kind] + d, hidden: true, box: [0, 0, 0, 1, HIGH[d]!, 1] }; }

for (let i = 0; i < 256; i++) BLOCKS[i] ??= { ...BLOCKS[0]!, id: i };
/** Id sin girar: cofre, horno y calabaza se comparan siempre con esto. */
export const BASE = Uint8Array.from(BLOCKS, (b) => (b.base === 0 ? 0 : b.base));
/** Líquido de cada id: 0 ninguno, 1 agua, 2 lava. */
export const LIQ = Uint8Array.from(BLOCKS, (b) => (b.id && b.base === B.WATER ? 1 : b.id && b.base === B.LAVA ? 2 : 0));
/** Distancia a la fuente: 0 es una fuente, 1 a 7 agua que corre y 8 una columna que cae. */
export const SPILL = Uint8Array.from(BLOCKS, (b) => (!LIQ[b.id] || b.id === B.WATER || b.id === B.LAVA ? 0 : (b.id % 10) || 8));
export const liquid = (kind: number, d: number) => (d === 0 ? (kind === 1 ? B.WATER : B.LAVA) : RUN[kind as 1 | 2] + (d & 7));
/** Altura de la superficie del líquido dentro de su bloque. */
export const brim = (id: number) => HIGH[SPILL[id]! & 7]!;
export const isPortal = (id: number) => id === B.PORTAL_X || id === B.PORTAL_Z;
/** Tablas planas para los bucles calientes (física, mallado). */
export const SOLID = Uint8Array.from(BLOCKS, (b) => (b.solid ? 1 : 0));
export const OPAQUE = Uint8Array.from(BLOCKS, (b) => (b.opaque ? 1 : 0));
export const isBed = (id: number) => id >= 112 && id <= 115;
