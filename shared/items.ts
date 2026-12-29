import { B, BLOCKS, SOLID, WOOL, wool, type Tool } from './blocks.ts';

import type { Extra } from './enchants.ts';

export type ItemKind = 'block' | 'gear' | 'tool' | 'food' | 'bow' | 'throw' | 'armor' | 'material' | 'special';
export interface ItemDef {
  id: number; key: string; name: string; kind: ItemKind; stack: number;
  damage: number;
  tool?: Tool; speed?: number;
  heal?: number; absorb?: number;
  /** Fracción de daño absorbido por la armadura completa. */
  armor?: number;
  /** Forma del icono y paleta [claro, base, oscuro]. */
  icon: string; pal: [string, string, string];
}
/** Una casilla de inventario: [id, cantidad, desgaste y encantamientos] o null. */
export type Slot = [id: number, n: number, x?: Extra] | null;
export const INV_SIZE = 36;

export const ITEMS = new Map<number, ItemDef>();
const TIER = {
  wood: ['#b58c55', '#8a6535', '#5b4120'], stone: ['#a5a5a5', '#7d7d7d', '#4d4d4d'],
  iron: ['#ffffff', '#d5d5d5', '#828282'], gold: ['#fff49a', '#f5cf38', '#a87214'],
  diamond: ['#b5fff5', '#4fe0cf', '#1d8f86'], leather: ['#c67a4b', '#a0592f', '#623318'],
  chain: ['#c9ced1', '#8f979b', '#4c5255'], emerald: ['#a7ffc4', '#2bd763', '#0c7a34'],
  coal: ['#55575c', '#2e2f33', '#141416'], red: ['#ff8a72', '#d6311f', '#7c1109'],
  bread: ['#e0a953', '#b77a2b', '#6f4513'], gapple: ['#fff7a8', '#f4d32c', '#b98314'],
  meat: ['#c77b4f', '#8f4a28', '#54270f'], snow: ['#ffffff', '#e4f2f7', '#a6c3cf'],
  pearl: ['#8ff0d8', '#2a8f7d', '#0b4a44'], fire: ['#ffe08a', '#f28a1c', '#a1330b'],
  rawmeat: ['#f0958a', '#d1564f', '#8f2f2e'], rot: ['#b98a5a', '#8a5a3a', '#5a6a35'], wheat: ['#f2dc7a', '#d6b23c', '#8f6d1e'],
  powder: ['#9a9a9a', '#6b6b6b', '#3d3d3d'], silk: ['#ffffff', '#dcdfe4', '#a4a9b2'],
  bone: ['#ffffff', '#e6e2cf', '#9a967f'], lapis: ['#6d93f0', '#2f55c4', '#17307d'], flint: ['#6b6d72', '#3b3d42', '#1c1d20'], blaze: ['#ffe36b', '#f0a01c', '#a85a0a'], purple: ['#e2a5ff', '#a04be0', '#5a1c8c'],
} satisfies Record<string, [string, string, string]>;
type Pal = keyof typeof TIER;

function item<T extends number>(id: T, key: string, name: string, kind: ItemKind, icon: string, pal: Pal, o: Partial<ItemDef> = {}): T {
  ITEMS.set(id, { stack: kind === 'material' || kind === 'throw' || kind === 'food' ? 64 : 1, damage: 1, ...o, id, key, name, kind, icon, pal: TIER[pal] as [string, string, string] });
  return id;
}
for (const b of BLOCKS) if (b.id && b.key !== 'air' && b.base === b.id && !b.hidden)
  ITEMS.set(b.id, { id: b.id, key: b.key, name: b.name, kind: 'block', stack: 64, damage: 1, icon: 'block', pal: TIER.stone as [string, string, string] });

export const I = {
  WOOD_SWORD: item(256, 'wood_sword', 'Espada de madera', 'tool', 'sword', 'wood', { damage: 4, tool: 'sword' }),
  STONE_SWORD: item(257, 'stone_sword', 'Espada de piedra', 'tool', 'sword', 'stone', { damage: 5, tool: 'sword' }),
  IRON_SWORD: item(258, 'iron_sword', 'Espada de hierro', 'tool', 'sword', 'iron', { damage: 6, tool: 'sword' }),
  DIAMOND_SWORD: item(259, 'diamond_sword', 'Espada de diamante', 'tool', 'sword', 'diamond', { damage: 7.5, tool: 'sword' }),
  WOOD_PICK: item(260, 'wood_pick', 'Pico de madera', 'tool', 'pickaxe', 'wood', { damage: 2, tool: 'pickaxe', speed: 2.2 }),
  STONE_PICK: item(261, 'stone_pick', 'Pico de piedra', 'tool', 'pickaxe', 'stone', { damage: 3, tool: 'pickaxe', speed: 3.6 }),
  IRON_PICK: item(262, 'iron_pick', 'Pico de hierro', 'tool', 'pickaxe', 'iron', { damage: 4, tool: 'pickaxe', speed: 5.5 }),
  DIAMOND_PICK: item(263, 'diamond_pick', 'Pico de diamante', 'tool', 'pickaxe', 'diamond', { damage: 5, tool: 'pickaxe', speed: 8 }),
  WOOD_AXE: item(264, 'wood_axe', 'Hacha de madera', 'tool', 'axe', 'wood', { damage: 3, tool: 'axe', speed: 2.2 }),
  STONE_AXE: item(265, 'stone_axe', 'Hacha de piedra', 'tool', 'axe', 'stone', { damage: 4, tool: 'axe', speed: 3.6 }),
  IRON_AXE: item(266, 'iron_axe', 'Hacha de hierro', 'tool', 'axe', 'iron', { damage: 5, tool: 'axe', speed: 5.5 }),
  WOOD_SHOVEL: item(267, 'wood_shovel', 'Pala de madera', 'tool', 'shovel', 'wood', { damage: 2, tool: 'shovel', speed: 2.5 }),
  IRON_SHOVEL: item(268, 'iron_shovel', 'Pala de hierro', 'tool', 'shovel', 'iron', { damage: 3, tool: 'shovel', speed: 6 }),
  DIAMOND_SHOVEL: item(269, 'diamond_shovel', 'Pala de diamante', 'tool', 'shovel', 'diamond', { damage: 3, tool: 'shovel', speed: 20 }),
  SHEARS: item(270, 'shears', 'Tijeras', 'tool', 'shears', 'iron', { tool: 'shears', speed: 5 }),
  BOW: item(271, 'bow', 'Arco', 'bow', 'bow', 'wood'),
  ARROW: item(272, 'arrow', 'Flecha', 'material', 'arrow', 'bone'),
  SNOWBALL: item(273, 'snowball', 'Bola de nieve', 'throw', 'ball', 'snow', { stack: 16 }),
  PEARL: item(274, 'pearl', 'Perla de ender', 'throw', 'ball', 'pearl', { stack: 16 }),
  FIREBALL: item(275, 'fireball', 'Bola de fuego', 'throw', 'ball', 'fire'),
  LEATHER_ARMOR: item(276, 'leather_armor', 'Armadura de cuero', 'armor', 'chestplate', 'leather', { armor: 0.2 }),
  CHAIN_ARMOR: item(277, 'chain_armor', 'Armadura de malla', 'armor', 'chestplate', 'chain', { armor: 0.35 }),
  IRON_ARMOR: item(278, 'iron_armor', 'Armadura de hierro', 'armor', 'chestplate', 'iron', { armor: 0.48 }),
  DIAMOND_ARMOR: item(279, 'diamond_armor', 'Armadura de diamante', 'armor', 'chestplate', 'diamond', { armor: 0.62 }),
  BREAD: item(280, 'bread', 'Pan', 'food', 'bread', 'bread', { heal: 5 }),
  STEAK: item(281, 'steak', 'Filete asado', 'food', 'steak', 'meat', { heal: 8 }),
  APPLE: item(282, 'apple', 'Manzana', 'food', 'apple', 'red', { heal: 4 }),
  GAPPLE: item(283, 'gapple', 'Manzana dorada', 'food', 'apple', 'gapple', { heal: 8, absorb: 4 }),
  IRON: item(284, 'iron', 'Lingote de hierro', 'material', 'ingot', 'iron'),
  GOLD: item(285, 'gold', 'Lingote de oro', 'material', 'ingot', 'gold'),
  DIAMOND: item(286, 'diamond', 'Diamante', 'material', 'gem', 'diamond'),
  EMERALD: item(287, 'emerald', 'Esmeralda', 'material', 'gem', 'emerald'),
  COAL: item(288, 'coal', 'Carbón', 'material', 'lump', 'coal'),
  STICK: item(289, 'stick', 'Palo', 'material', 'stick', 'wood'),
  KNIFE: item(290, 'knife', 'Cuchillo del asesino', 'special', 'knife', 'iron', { damage: 100 }),
  COMPASS: item(291, 'compass', 'Brújula', 'special', 'compass', 'iron'),
  MENU: item(292, 'menu', 'Selector de minijuegos', 'special', 'compass', 'purple'),
  FIREWORK: item(293, 'firework', 'Fuegos artificiales', 'special', 'rocket', 'red'),
  LEAVE: item(294, 'leave', 'Volver al lobby', 'special', 'door', 'red'),
  GOLD_PICK: item(295, 'gold_pick', 'Pico de oro', 'tool', 'pickaxe', 'gold', { damage: 3, tool: 'pickaxe', speed: 6.5 }),
  PROFILE: item(296, 'profile', 'Tu perfil', 'special', 'head', 'leather'),
  RESET: item(297, 'reset', 'Volver al control', 'special', 'flag', 'gold'),
  RAW_MEAT: item(298, 'raw_meat', 'Carne cruda', 'food', 'steak', 'rawmeat', { heal: 2 }),
  ROTTEN: item(299, 'rotten', 'Carne podrida', 'food', 'steak', 'rot', { heal: 1 }),
  WHEAT: item(300, 'wheat', 'Trigo', 'material', 'wheat', 'wheat'),
  SEEDS: item(301, 'seeds', 'Semillas de trigo', 'material', 'seeds', 'emerald'),
  BONE: item(302, 'bone', 'Hueso', 'material', 'bone', 'bone'),
  STRING: item(303, 'string', 'Hilo', 'material', 'string', 'silk'),
  POWDER: item(304, 'powder', 'Pólvora', 'material', 'powder', 'powder'),
  HIDE: item(305, 'hide', 'Cuero', 'material', 'hide', 'leather'),
  FEATHER: item(306, 'feather', 'Pluma', 'material', 'feather', 'snow'),
  WOOD_HOE: item(307, 'wood_hoe', 'Azada de madera', 'tool', 'hoe', 'wood'),
  IRON_HOE: item(308, 'iron_hoe', 'Azada de hierro', 'tool', 'hoe', 'iron'),
  DIAMOND_AXE: item(309, 'diamond_axe', 'Hacha de diamante', 'tool', 'axe', 'diamond', { damage: 6, tool: 'axe', speed: 8 }),
  BUCKET: item(311, 'bucket', 'Cubo', 'gear', 'bucket', 'iron', { stack: 16 }),
  WATER_BUCKET: item(312, 'water_bucket', 'Cubo de agua', 'gear', 'bucket_water', 'iron'),
  LAVA_BUCKET: item(313, 'lava_bucket', 'Cubo de lava', 'gear', 'bucket_lava', 'iron'),
  FLINT: item(314, 'flint', 'Pedernal', 'material', 'flint', 'flint'),
  FLINT_STEEL: item(315, 'flint_steel', 'Mechero', 'gear', 'flint_steel', 'iron'),
  LAPIS: item(316, 'lapis', 'Lapislázuli', 'material', 'lump', 'lapis'),
  QUARTZ: item(317, 'quartz_gem', 'Cuarzo del Nether', 'material', 'shard', 'snow'),
  BLAZE_ROD: item(318, 'blaze_rod', 'Vara de blaze', 'material', 'rod', 'blaze'),
  BOOK: item(319, 'book', 'Libro', 'material', 'book', 'leather'),
  MAGIC_BOOK: item(320, 'magic_book', 'Libro encantado', 'gear', 'book', 'purple'),
  STONE_SHOVEL: item(310, 'stone_shovel', 'Pala de piedra', 'tool', 'shovel', 'stone', { damage: 2, tool: 'shovel', speed: 4 }),
};

export const itemDef = (id: number) => ITEMS.get(id);
export const maxStack = (id: number) => ITEMS.get(id)?.stack ?? 64;
export const isPlaceable = (id: number) => id > 0 && id < 256 && (SOLID[id] === 1 || BLOCKS[id]!.shape !== 'none') && ITEMS.has(id);

/** Usos que aguanta cada objeto (solo se gastan en Supervivencia). */
export const WEAR = new Map<number, number>([
  ...[I.WOOD_SWORD, I.WOOD_PICK, I.WOOD_AXE, I.WOOD_SHOVEL, I.WOOD_HOE].map((i) => [i, 60] as const), ...[I.STONE_SWORD, I.STONE_PICK, I.STONE_AXE, I.STONE_SHOVEL].map((i) => [i, 132] as const),
  ...[I.IRON_SWORD, I.IRON_PICK, I.IRON_AXE, I.IRON_SHOVEL, I.IRON_HOE].map((i) => [i, 251] as const), ...[I.DIAMOND_SWORD, I.DIAMOND_PICK, I.DIAMOND_AXE, I.DIAMOND_SHOVEL].map((i) => [i, 1562] as const),
  [I.GOLD_PICK, 90], [I.SHEARS, 238], [I.BOW, 385], [I.FLINT_STEEL, 65], [I.LEATHER_ARMOR, 80], [I.CHAIN_ARMOR, 240], [I.IRON_ARMOR, 260], [I.DIAMOND_ARMOR, 530],
]);

/** Segundos que cuesta romper un bloque con el objeto en mano y su nivel de Eficiencia. */
export function digTime(block: number, held: number, eff = 0): number {
  const b = BLOCKS[block]!;
  if (!Number.isFinite(b.hard)) return Infinity;
  const it = ITEMS.get(held);
  const speed = it?.speed && it.tool === b.tool ? it.speed + (eff ? eff * eff + 1 : 0) : 1;
  const t = b.hard / speed;
  return t < 0.06 ? 0 : t;
}

const PICKS = new Map<number, number>([[I.WOOD_PICK, 1], [I.GOLD_PICK, 1], [I.STONE_PICK, 2], [I.IRON_PICK, 3], [I.DIAMOND_PICK, 4]]);
/** Nivel de pico que hace falta para que un bloque suelte algo (solo en Supervivencia). */
export const pickLevel = (block: number) => (block === B.OBSIDIAN ? 4 : block === B.DIAMOND_ORE || block === B.EMERALD_ORE || block === B.GOLD_ORE ? 3 : block === B.IRON_ORE || block === B.LAPIS_ORE ? 2 : BLOCKS[block]!.tool === 'pickaxe' ? 1 : 0);
export const pickOf = (held: number) => PICKS.get(held) ?? 0;
/** Lo que cuece un horno y los objetos que aguanta cada combustible. */
export const SMELT = new Map<number, number>([[B.IRON_ORE, I.IRON], [B.GOLD_ORE, I.GOLD], [B.SAND, B.GLASS], [B.RED_SAND, B.GLASS], [B.COBBLE, B.STONE], [B.LOG, I.COAL], [B.SPRUCE_LOG, I.COAL], [B.BIRCH_LOG, I.COAL], [I.RAW_MEAT, I.STEAK], [B.STONE_BRICKS, B.MOSSY_BRICKS], [B.NETHERRACK, B.NETHER_BRICKS], [B.CRIMSON_STEM, I.COAL]]);
export const FUEL = new Map<number, number>([[I.COAL, 8], [B.COAL_BLOCK, 80], [I.LAVA_BUCKET, 100], [I.BLAZE_ROD, 12], [B.LOG, 1.5], [B.SPRUCE_LOG, 1.5], [B.BIRCH_LOG, 1.5], [B.PLANKS, 1.5], [B.SPRUCE_PLANKS, 1.5], [B.BIRCH_PLANKS, 1.5], [I.STICK, 0.5], [B.SAPLING, 0.5]]);

export interface Recipe { out: [number, number]; in: [number, number][]; table: boolean; only?: 'solo' | 'oneblock' }
const r = (out: number, n: number, table: boolean, ...i: [number, number][]): Recipe => ({ out: [out, n], in: i, table });
export const RECIPES: Recipe[] = [
  r(B.PLANKS, 4, false, [B.LOG, 1]), r(B.SPRUCE_PLANKS, 4, false, [B.SPRUCE_LOG, 1]), r(B.BIRCH_PLANKS, 4, false, [B.BIRCH_LOG, 1]),
  r(I.STICK, 4, false, [B.PLANKS, 2]), r(B.CRAFTING, 1, false, [B.PLANKS, 4]), r(B.TORCH, 4, false, [I.STICK, 1], [I.COAL, 1]),
  r(I.WOOD_SWORD, 1, true, [B.PLANKS, 2], [I.STICK, 1]), r(I.WOOD_PICK, 1, true, [B.PLANKS, 3], [I.STICK, 2]),
  r(I.WOOD_AXE, 1, true, [B.PLANKS, 3], [I.STICK, 2]), r(I.WOOD_SHOVEL, 1, true, [B.PLANKS, 1], [I.STICK, 2]),
  r(I.STONE_SWORD, 1, true, [B.COBBLE, 2], [I.STICK, 1]), r(I.STONE_PICK, 1, true, [B.COBBLE, 3], [I.STICK, 2]),
  r(I.STONE_AXE, 1, true, [B.COBBLE, 3], [I.STICK, 2]), r(B.CHEST, 1, true, [B.PLANKS, 8]), r(B.FURNACE, 1, true, [B.COBBLE, 8]),
  r(I.IRON, 1, true, [B.IRON_ORE, 1], [I.COAL, 1]), r(I.GOLD, 1, true, [B.GOLD_ORE, 1], [I.COAL, 1]),
  r(I.IRON_SWORD, 1, true, [I.IRON, 2], [I.STICK, 1]), r(I.IRON_PICK, 1, true, [I.IRON, 3], [I.STICK, 2]),
  r(I.IRON_AXE, 1, true, [I.IRON, 3], [I.STICK, 2]), r(I.IRON_ARMOR, 1, true, [I.IRON, 12]), r(I.SHEARS, 1, true, [I.IRON, 2]),
  r(I.DIAMOND_SWORD, 1, true, [I.DIAMOND, 2], [I.STICK, 1]), r(I.DIAMOND_PICK, 1, true, [I.DIAMOND, 3], [I.STICK, 2]),
  r(I.DIAMOND_ARMOR, 1, true, [I.DIAMOND, 12]), r(I.GAPPLE, 1, true, [I.APPLE, 1], [I.GOLD, 4]),
  r(B.OAK_SLAB, 6, true, [B.PLANKS, 3]), r(B.FENCE, 3, true, [B.PLANKS, 4], [I.STICK, 2]), r(B.LANTERN, 1, true, [I.IRON, 1], [B.TORCH, 1]),
  r(B.STONE_BRICKS, 4, true, [B.COBBLE, 4]), r(B.GLASS, 1, true, [B.SAND, 1]), r(I.BREAD, 1, false, [B.HAY, 1]),
  r(I.BOW, 1, true, [I.STICK, 3], [WOOL, 3]), r(I.ARROW, 4, true, [I.STICK, 1], [B.COBBLE, 1]),
];
// En Supervivencia el metal y el cristal salen del horno, no de la mesa.
for (const q of RECIPES) if (q.out[0] === I.IRON || q.out[0] === I.GOLD || q.out[0] === B.GLASS || q.out[0] === I.ARROW || q.out[0] === I.BOW) q.only = 'oneblock';
const solo = (...a: Parameters<typeof r>) => RECIPES.push({ ...r(...a), only: 'solo' });
solo(I.STICK, 4, false, [B.SPRUCE_PLANKS, 2]); solo(I.STICK, 4, false, [B.BIRCH_PLANKS, 2]); solo(B.CRAFTING, 1, false, [B.SPRUCE_PLANKS, 4]); solo(B.CRAFTING, 1, false, [B.BIRCH_PLANKS, 4]);
solo(B.PLANKS, 1, false, [B.SPRUCE_PLANKS, 1]); solo(B.PLANKS, 1, false, [B.BIRCH_PLANKS, 1]);
solo(I.WOOD_HOE, 1, true, [B.PLANKS, 2], [I.STICK, 2]); solo(I.IRON_HOE, 1, true, [I.IRON, 2], [I.STICK, 2]); solo(I.STONE_SHOVEL, 1, true, [B.COBBLE, 1], [I.STICK, 2]); solo(I.IRON_SHOVEL, 1, true, [I.IRON, 1], [I.STICK, 2]);
solo(I.DIAMOND_AXE, 1, true, [I.DIAMOND, 3], [I.STICK, 2]); solo(I.DIAMOND_SHOVEL, 1, true, [I.DIAMOND, 1], [I.STICK, 2]); solo(I.GOLD_PICK, 1, true, [I.GOLD, 3], [I.STICK, 2]);
solo(I.BREAD, 1, true, [I.WHEAT, 3]); solo(B.HAY, 1, false, [I.WHEAT, 9]); solo(I.LEATHER_ARMOR, 1, true, [I.HIDE, 8]);
solo(B.BED_RED, 1, true, [WOOL, 3], [B.PLANKS, 3]); solo(B.BED_BLUE, 1, true, [WOOL, 3], [B.PLANKS, 3], [B.CORNFLOWER, 1]); solo(B.BED_YELLOW, 1, true, [WOOL, 3], [B.PLANKS, 3], [B.DANDELION, 1]);
solo(I.BOW, 1, true, [I.STICK, 3], [I.STRING, 3]); solo(I.ARROW, 4, true, [I.STICK, 1], [B.COBBLE, 1], [I.FEATHER, 1]); solo(WOOL, 1, false, [I.STRING, 4]);
solo(B.TNT, 1, true, [I.POWDER, 5], [B.SAND, 4]); solo(B.JACK, 1, true, [B.PUMPKIN, 1], [B.TORCH, 1]); solo(B.COAL_BLOCK, 1, false, [I.COAL, 9]); solo(B.IRON_BLOCK, 1, true, [I.IRON, 9]); solo(B.GOLD_BLOCK, 1, true, [I.GOLD, 9]); solo(B.DIAMOND_BLOCK, 1, true, [I.DIAMOND, 9]);
solo(B.STONE_SLAB, 6, true, [B.STONE, 3]); solo(B.SANDSTONE, 1, false, [B.SAND, 4]); solo(B.BOOKSHELF, 1, true, [B.PLANKS, 6], [I.HIDE, 3]); solo(wool('red'), 1, false, [WOOL, 1], [B.POPPY, 1]); solo(wool('yellow'), 1, false, [WOOL, 1], [B.DANDELION, 1]); solo(wool('blue'), 1, false, [WOOL, 1], [B.CORNFLOWER, 1]);
solo(I.BUCKET, 1, true, [I.IRON, 3]); solo(I.FLINT_STEEL, 1, false, [I.IRON, 1], [I.FLINT, 1]); solo(I.BOOK, 1, false, [I.HIDE, 1], [I.FEATHER, 1]);
solo(B.ENCHANTING, 1, true, [I.BOOK, 1], [I.DIAMOND, 2], [B.OBSIDIAN, 4]); solo(B.ANVIL, 1, true, [B.IRON_BLOCK, 1], [I.IRON, 4]);
solo(B.CRIMSON_PLANKS, 4, false, [B.CRIMSON_STEM, 1]); solo(B.PLANKS, 1, false, [B.CRIMSON_PLANKS, 1]); solo(I.STICK, 4, false, [B.CRIMSON_PLANKS, 2]); solo(B.CRAFTING, 1, false, [B.CRIMSON_PLANKS, 4]);
solo(B.QUARTZ, 1, false, [I.QUARTZ, 4]); solo(B.QUARTZ_SLAB, 6, true, [B.QUARTZ, 3]); solo(I.FIREBALL, 3, false, [I.BLAZE_ROD, 1], [I.COAL, 1], [I.POWDER, 1]); solo(I.ARROW, 4, true, [I.STICK, 1], [I.FLINT, 1], [I.FEATHER, 1]);
/** ¿Se ofrece esta receta en el minijuego? */
export const recipeIn = (q: Recipe, mode: string) => !q.only || q.only === mode;
