// Registro de bloques. Los ids caben en un byte: el mundo es un Uint8Array.
export type Tool = 'pickaxe' | 'axe' | 'shovel' | 'shears' | 'sword';
export type Box = [number, number, number, number, number, number];
export interface BlockDef {
  id: number; key: string; name: string;
  /** Textura [arriba, lados, abajo]. */
  tex: [string, string, string];
  /** Segundos para romperlo con la mano. Infinity = irrompible. */
  hard: number;
  tool?: Tool;
  solid: boolean;
  /** Tapa por completo la cara del vecino. */
  opaque: boolean;
  shape: 'cube' | 'cross' | 'box' | 'none';
  /** Caja en unidades de bloque para formas no cúbicas. */
  box: Box;
  light: number;
  /** Mezcla alfa (agua, cristal de color, portal). */
  blend: boolean;
  /** Item que suelta al romperse (0 = nada). Por defecto él mismo. */
  drop?: number;
  sound: 'stone' | 'wood' | 'grass' | 'sand' | 'wool' | 'glass' | 'snow';
}

export const BLOCKS: BlockDef[] = [];
const FULL: Box = [0, 0, 0, 1, 1, 1];
type Opt = Partial<Omit<BlockDef, 'tex'>> & { tex?: string | [string, string, string] };

function def<T extends number>(id: T, key: string, name: string, hard: number, sound: BlockDef['sound'], o: Opt = {}): T {
  const t = o.tex ?? key;
  const shape = o.shape ?? 'cube';
  BLOCKS[id] = {
    solid: true, opaque: shape === 'cube', box: FULL, light: 0, blend: false,
    ...o, id, key, name, hard, sound, shape,
    tex: typeof t === 'string' ? [t, t, t] : t,
  };
  return id;
}
const px = (a: number, b: number, c: number, d: number, e: number, f: number): Box => [a / 16, b / 16, c / 16, d / 16, e / 16, f / 16];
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
  CHEST: def(30, 'chest', 'Cofre', 2, 'wood', { tex: ['chest_top', 'chest', 'chest_top'], shape: 'box', box: px(1, 0, 1, 15, 14, 15), opaque: false, tool: 'axe' }),
  CRAFTING: def(31, 'crafting', 'Mesa de trabajo', 1.8, 'wood', { tex: ['crafting_top', 'crafting', 'planks'], tool: 'axe' }),
  FURNACE: def(32, 'furnace', 'Horno', 2.6, 'stone', { tex: ['furnace_top', 'furnace', 'furnace_top'], tool: 'pickaxe' }),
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
  JACK: def(49, 'jack', 'Calabaza iluminada', 1, 'wood', { tex: ['pumpkin_top', 'jack', 'pumpkin_top'], light: 14, tool: 'axe' }),
  MELON: def(50, 'melon', 'Sandía', 0.9, 'wood', { tex: ['melon_top', 'melon', 'melon_top'], tool: 'axe' }),
  CACTUS: def(51, 'cactus', 'Cactus', 0.5, 'wool', { tex: ['cactus_top', 'cactus', 'cactus_top'], shape: 'box', box: px(1, 0, 1, 15, 16, 15), opaque: false }),
  PATH: def(52, 'path', 'Camino', 0.7, 'grass', { tex: ['path_top', 'path_side', 'dirt'], tool: 'shovel', drop: 2 }),
  SLIME: def(54, 'slime', 'Bloque de slime', 0.2, 'wool', { opaque: false, blend: true }),
  NOTE: def(55, 'note', 'Bloque musical', 1, 'wood', { tool: 'axe' }),
  BELL: def(56, 'bell', 'Campana', 3, 'stone', { tex: 'gold_block', shape: 'box', box: px(4, 2, 4, 12, 12, 12), opaque: false }),
  LANTERN: def(57, 'lantern', 'Farol', 0.6, 'glass', { shape: 'box', box: px(5, 0, 5, 11, 9, 11), opaque: false, light: 15 }),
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
  BED_RED: def(112, 'bed_red', 'Cama roja', 0.4, 'wool', { tex: ['bed_red', 'bed_red_side', 'planks'], shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
  BED_BLUE: def(113, 'bed_blue', 'Cama azul', 0.4, 'wool', { tex: ['bed_blue', 'bed_blue_side', 'planks'], shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
  BED_GREEN: def(114, 'bed_green', 'Cama verde', 0.4, 'wool', { tex: ['bed_green', 'bed_green_side', 'planks'], shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
  BED_YELLOW: def(115, 'bed_yellow', 'Cama amarilla', 0.4, 'wool', { tex: ['bed_yellow', 'bed_yellow_side', 'planks'], shape: 'box', box: px(0, 0, 0, 16, 9, 16), opaque: false, drop: 0 }),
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

for (let i = 0; i < 256; i++) BLOCKS[i] ??= { ...BLOCKS[0]!, id: i };
/** Tablas planas para los bucles calientes (física, mallado). */
export const SOLID = Uint8Array.from(BLOCKS, (b) => (b.solid ? 1 : 0));
export const OPAQUE = Uint8Array.from(BLOCKS, (b) => (b.opaque ? 1 : 0));
export const isBed = (id: number) => id >= 112 && id <= 115;
