import { B, BLOCKS, SOLID, WOOL, type Tool } from './blocks.ts';

export type ItemKind = 'block' | 'tool' | 'food' | 'bow' | 'throw' | 'armor' | 'material' | 'special';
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
/** Una casilla de inventario: [id, cantidad] o null. */
export type Slot = [id: number, n: number] | null;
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
  bone: ['#ffffff', '#e6e2cf', '#9a967f'], purple: ['#e2a5ff', '#a04be0', '#5a1c8c'],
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
};

export const itemDef = (id: number) => ITEMS.get(id);
export const maxStack = (id: number) => ITEMS.get(id)?.stack ?? 64;
export const isPlaceable = (id: number) => id > 0 && id < 256 && (SOLID[id] === 1 || BLOCKS[id]!.shape !== 'none') && ITEMS.has(id);

/** Segundos que cuesta romper un bloque con el objeto en mano. */
export function digTime(block: number, held: number): number {
  const b = BLOCKS[block]!;
  if (!Number.isFinite(b.hard)) return Infinity;
  const it = ITEMS.get(held);
  const speed = it?.speed && it.tool === b.tool ? it.speed : 1;
  const t = b.hard / speed;
  return t < 0.06 ? 0 : t;
}

export interface Recipe { out: [number, number]; in: [number, number][]; table: boolean }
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
