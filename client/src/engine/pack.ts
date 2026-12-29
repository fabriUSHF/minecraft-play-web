import { I } from '../../../shared/items.ts';
import { LAYERS, T, usePack } from './textures.ts';

/**
 * Paquete de texturas del propio jugador (.zip con la estructura de Java 1.13 o posterior).
 * Se lee y se guarda en este navegador: ni se sube al servidor ni lo ven los demás.
 */
type Art = Uint8ClampedArray;
interface Stored { name: string; art: Record<string, Art> }

/** Nombre del archivo cuando no coincide con el nuestro. Las que faltan se quedan con el dibujo del juego. */
const BLOCK: Record<string, string> = {
  grass_top: 'grass_block_top', grass_side: 'grass_block_side', snowy_side: 'grass_block_snow', cobble: 'cobblestone', mossy_cobble: 'mossy_cobblestone', mossy_bricks: 'mossy_stone_bricks', planks: 'oak_planks', log: 'oak_log', log_top: 'oak_log_top', leaves: 'oak_leaves', sapling: 'oak_sapling', water: 'water_still',
  tnt: 'tnt_side', crafting: 'crafting_table_front', crafting_side: 'crafting_table_side', crafting_top: 'crafting_table_top', furnace: 'furnace_front', furnace_lit: 'furnace_front_on', hay: 'hay_block_side', hay_top: 'hay_block_top', pumpkin: 'pumpkin_side', jack: 'jack_o_lantern', melon: 'melon_side', cactus: 'cactus_side',
  path_top: 'dirt_path_top', path_side: 'dirt_path_side', slime: 'slime_block', note: 'note_block', quartz: 'quartz_block_top', tall_grass: 'short_grass', mushroom: 'red_mushroom', portal: 'nether_portal', lava: 'lava_still', quartz_ore: 'nether_quartz_ore', nether_gold: 'nether_gold_ore', nylium: 'crimson_nylium', nylium_side: 'crimson_nylium_side', wart_block: 'nether_wart_block', fire: 'fire_0', enchant_top: 'enchanting_table_top', enchant_side: 'enchanting_table_side', enchant_book: '', wheat_0: 'wheat_stage1', wheat_1: 'wheat_stage4', wheat_2: 'wheat_stage7', lantern: '', torch_top: '', end_portal: '',
};
const ITEM: Record<string, string> = {
  WOOD_SWORD: 'wooden_sword', STONE_SWORD: 'stone_sword', IRON_SWORD: 'iron_sword', DIAMOND_SWORD: 'diamond_sword', WOOD_PICK: 'wooden_pickaxe', STONE_PICK: 'stone_pickaxe', IRON_PICK: 'iron_pickaxe', DIAMOND_PICK: 'diamond_pickaxe', GOLD_PICK: 'golden_pickaxe', WOOD_AXE: 'wooden_axe', STONE_AXE: 'stone_axe', IRON_AXE: 'iron_axe', DIAMOND_AXE: 'diamond_axe', WOOD_SHOVEL: 'wooden_shovel', STONE_SHOVEL: 'stone_shovel', IRON_SHOVEL: 'iron_shovel', DIAMOND_SHOVEL: 'diamond_shovel', WOOD_HOE: 'wooden_hoe', IRON_HOE: 'iron_hoe',
  SHEARS: 'shears', BOW: 'bow', ARROW: 'arrow', SNOWBALL: 'snowball', PEARL: 'ender_pearl', FIREBALL: 'fire_charge', CHAIN_ARMOR: 'chainmail_chestplate', IRON_ARMOR: 'iron_chestplate', DIAMOND_ARMOR: 'diamond_chestplate', BREAD: 'bread', STEAK: 'cooked_beef', RAW_MEAT: 'beef', ROTTEN: 'rotten_flesh', APPLE: 'apple', GAPPLE: 'golden_apple', IRON: 'iron_ingot', GOLD: 'gold_ingot', DIAMOND: 'diamond', EMERALD: 'emerald', COAL: 'coal', STICK: 'stick', FIREWORK: 'firework_rocket', WHEAT: 'wheat', SEEDS: 'wheat_seeds', BONE: 'bone', STRING: 'string', POWDER: 'gunpowder', HIDE: 'leather', FEATHER: 'feather',
  BUCKET: 'bucket', WATER_BUCKET: 'water_bucket', LAVA_BUCKET: 'lava_bucket', FLINT: 'flint', FLINT_STEEL: 'flint_and_steel', LAPIS: 'lapis_lazuli', QUARTZ: 'quartz', BLAZE_ROD: 'blaze_rod', BOOK: 'book', MAGIC_BOOK: 'enchanted_book',
};
/** Texturas que vienen en gris y el juego tiñe. */
const TINT: Record<string, string> = { grass_top: '#91bd59', leaves: '#77ab2f', spruce_leaves: '#619961', tall_grass: '#91bd59', water: '#3f76e4', overlay: '#91bd59' };
const color = (k: string) => { let m = /^(wool|concrete|stained)_(.+)$/.exec(k); if (m) return `${m[2]}_${{ wool: 'wool', concrete: 'concrete', stained: 'stained_glass' }[m[1]!]}`; m = /^bed_/.exec(k); return m ? '' : k; };

/** Lee del .zip solo los archivos que interesan y los descomprime a la vez. */
async function unzip(f: Blob, want: (path: string) => string | null): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  if (f.size > 200e6) throw new Error('Ese .zip es demasiado grande: el máximo son 200 MB.'); const buf = await f.arrayBuffer(), d = new DataView(buf); let e = d.byteLength - 22; const low = Math.max(0, e - 65_535); while (e >= low && d.getUint32(e, true) !== 0x06054b50) e--; if (e < low) throw new Error('Ese archivo no es un .zip válido.');
  const out = new Map<string, Uint8Array<ArrayBuffer>>(), jobs: Promise<void>[] = [], seen = new Set<string>(), txt = new TextDecoder(), end = e;
  for (let p = d.getUint32(e + 16, true); p + 46 <= end && d.getUint32(p, true) === 0x02014b50;) {
    const how = d.getUint16(p + 10, true), zip = d.getUint32(p + 20, true), raw = d.getUint32(p + 24, true), n = d.getUint16(p + 28, true), x = d.getUint16(p + 30, true), c = d.getUint16(p + 32, true), off = d.getUint32(p + 42, true); if (p + 46 + n > end) break; const key = want(txt.decode(new Uint8Array(buf, p + 46, n))); p += 46 + n + x + c;
    if (!key || seen.has(key) || raw > 4e6 || (how !== 0 && how !== 8) || off + 30 > end || d.getUint32(off, true) !== 0x04034b50) continue; const s = off + 30 + d.getUint16(off + 26, true) + d.getUint16(off + 28, true); if (s + zip > end) continue; seen.add(key); const part = new Blob([new Uint8Array(buf, s, zip)]);
    jobs.push(new Response(how ? part.stream().pipeThrough(new DecompressionStream('deflate-raw')) : part).arrayBuffer().then((b) => { out.set(key, new Uint8Array(b)); }, () => {}));
  }
  await Promise.all(jobs); return out;
}
const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = T; return c.getContext('2d', { willReadFrequently: true })!; };
/** Primer fotograma a 16×16, teñido si hace falta. */
function frame(b: ImageBitmap, tint?: string): Art {
  const g = canvas(), w = b.width, n = Math.min(w, b.height); g.imageSmoothingEnabled = n > T; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, n, n, 0, 0, T, T); const d = g.getImageData(0, 0, T, T).data;
  if (tint) { const t = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16) / 255); for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i]! *= t[i % 4]!; } return d;
}
/** El cofre viene desplegado como figura y del revés: se recortan tapa y caja para montar cada cara. */
function chest(b: ImageBitmap, x: number): Art { const g = canvas(), k = b.width / 64; g.imageSmoothingEnabled = k > 1; g.setTransform(1, 0, 0, -1, 0, T); g.drawImage(b, x * k, 33 * k, 14 * k, 10 * k, 1, 0, 14, 10); g.drawImage(b, x * k, 14 * k, 14 * k, 5 * k, 1, 9, 14, 5); return g.getImageData(0, 0, T, T).data; }
function lid(b: ImageBitmap): Art { const g = canvas(), k = b.width / 64; g.imageSmoothingEnabled = k > 1; g.drawImage(b, 28 * k, 0, 14 * k, 14 * k, 1, 1, 14, 14); return g.getImageData(0, 0, T, T).data; }

export async function readPack(f: File): Promise<Stored> {
  const by = new Map<string, string[]>(), add = (p: string, k: string) => { const l = by.get(p); if (l) l.push(k); else by.set(p, [k]); };
  for (const k of LAYERS) { const n = k in BLOCK ? BLOCK[k]! : color(k); if (n) add(`block/${n}.png`, k); } for (const [k, n] of Object.entries(ITEM)) add(`item/${n}.png`, `item:${I[k as keyof typeof I]}`); add('block/grass_block_side_overlay.png', 'overlay'); add('entity/chest/normal.png', 'chest');
  by.delete('block/chest.png'); const files = await unzip(f, (p) => { const m = /(?:^|\/)((?:block|item|entity\/chest)\/[^/]+\.png)$/.exec(p); return m && by.has(m[1]!) ? m[1]! : null; }), art: Record<string, Art> = {};
  await Promise.all([...files].map(async ([p, bytes]) => {
    let b: ImageBitmap; try { b = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); } catch { return; }
    if (!p.startsWith('entity/')) for (const k of by.get(p)!) art[k] = frame(b, TINT[k]); else if (b.width === b.height && b.width >= 64) { art.chest = chest(b, 42); art.chest_side = chest(b, 14); art.chest_top = lid(b); } b.close();
  }));
  if (Object.keys(art).length < 5) throw new Error('No encuentro texturas en ese .zip. Tiene que llevar las carpetas «block» e «item», como los paquetes de Java 1.13 o posterior.');
  const o = art.overlay, s = art.grass_side; if (o && s) for (let i = 0; i < o.length; i += 4) if (o[i + 3]! > 127) for (let c = 0; c < 3; c++) s[i + c] = o[i + c]!; delete art.overlay; if (art.water) for (let i = 3; i < art.water.length; i += 4) art.water[i] = 175;
  return { name: f.name.replace(/\.zip$/i, '').slice(0, 60), art };
}

// ------------------------------------------------------------ Guardado en el navegador
function store<R>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> {
  return new Promise((ok, no) => { const o = indexedDB.open('mpw', 1); o.onupgradeneeded = () => o.result.createObjectStore('pack'); o.onerror = () => no(o.error); o.onsuccess = () => { const t = o.result.transaction('pack', mode), q = f(t.objectStore('pack')); t.oncomplete = () => { o.result.close(); ok(q.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; }; });
}
let current = '';
/** Nombre del paquete en uso, o vacío. */
export const packName = () => current;
/** Al arrancar, antes de pintar la primera textura. Si algo falla se juega con el arte propio. */
export async function loadPack() { try { const p = await Promise.race([store<Stored | undefined>('readonly', (s) => s.get('on')), new Promise<undefined>((r) => setTimeout(r, 1500))]); if (p?.art) { usePack(p.art); current = p.name; } } catch { /* navegación privada o sin permiso */ } }
export const savePack = (p: Stored) => store('readwrite', (s) => s.put(p, 'on'));
export const dropPack = () => store('readwrite', (s) => s.delete('on'));
