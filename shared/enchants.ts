import { B } from './blocks.ts';
import { I, WEAR, itemDef, type Slot } from './items.ts';
import type { Rng } from './rng.ts';

export type EnchId = 'sharp' | 'knock' | 'fire' | 'loot' | 'eff' | 'silk' | 'fort' | 'unb' | 'mend' | 'prot' | 'fprot' | 'feather' | 'resp' | 'power' | 'flame' | 'inf';
/** Lo que distingue a un objeto de otro igual: usos gastados y encantamientos. */
export interface Extra { w?: number; e?: Partial<Record<EnchId, number>> }
interface EnchDef { name: string; max: number; /** Cuánto sale en la mesa; 0 si solo está en cofres. */ weight: number; info: string; on: (id: number) => boolean; clash?: EnchId }

const kind = (...k: string[]) => (id: number) => k.includes(itemDef(id)?.kind === 'tool' ? itemDef(id)!.tool ?? 'hoe' : itemDef(id)?.kind ?? '');
const digs = kind('pickaxe', 'axe', 'shovel'), sword = kind('sword'), bow = kind('bow'), armor = kind('armor');
export const ENCH: Record<EnchId, EnchDef> = {
  sharp: { name: 'Filo', max: 5, weight: 10, info: 'más daño', on: kind('sword', 'axe') }, knock: { name: 'Empuje', max: 2, weight: 5, info: 'lanza más lejos', on: sword }, fire: { name: 'Aspecto ígneo', max: 2, weight: 3, info: 'prende al enemigo', on: sword }, loot: { name: 'Botín', max: 3, weight: 3, info: 'más objetos al vencer', on: sword },
  eff: { name: 'Eficiencia', max: 5, weight: 10, info: 'rompe más rápido', on: digs }, silk: { name: 'Toque de seda', max: 1, weight: 1, info: 'el bloque sale entero', on: digs, clash: 'fort' }, fort: { name: 'Fortuna', max: 3, weight: 3, info: 'más mineral por mena', on: digs, clash: 'silk' },
  unb: { name: 'Irrompibilidad', max: 3, weight: 6, info: 'se gasta menos', on: (id) => WEAR.has(id) }, mend: { name: 'Reparación', max: 1, weight: 0, info: 'se arregla con la experiencia', on: (id) => WEAR.has(id) },
  prot: { name: 'Protección', max: 4, weight: 10, info: 'menos daño', on: armor }, fprot: { name: 'Protección contra el fuego', max: 4, weight: 5, info: 'menos daño del fuego y la lava', on: armor }, feather: { name: 'Caída de pluma', max: 4, weight: 5, info: 'menos daño al caer', on: armor }, resp: { name: 'Respiración', max: 3, weight: 2, info: 'más aire bajo el agua', on: armor },
  power: { name: 'Poder', max: 5, weight: 10, info: 'flechas más fuertes', on: bow }, flame: { name: 'Llama', max: 1, weight: 2, info: 'flechas de fuego', on: bow }, inf: { name: 'Infinidad', max: 1, weight: 1, info: 'basta con una flecha', on: bow },
};
const IDS = Object.keys(ENCH) as EnchId[], ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const enchName = (id: EnchId, lv: number) => ENCH[id].name + (ENCH[id].max > 1 ? ' ' + ROMAN[lv] : '');
export const levelOn = (x: Extra | undefined, id: EnchId) => x?.e?.[id] ?? 0;
export const enchanted = (s: Slot | undefined) => !!s?.[2]?.e && Object.keys(s[2].e).length > 0;
export const enchList = (x: Extra | undefined) => Object.entries(x?.e ?? {}) as [EnchId, number][];
/** Experiencia que hace falta para pasar del nivel `lv` al siguiente. */
export const xpNeed = (lv: number) => (lv < 15 ? 7 + 2 * lv : lv < 30 ? 37 + (lv - 15) * 5 : 112 + (lv - 30) * 9);

const canTable = (id: number) => id === I.BOOK || IDS.some((e) => ENCH[e].weight && ENCH[e].on(id));
/** ¿Se puede encantar en la mesa? Solo libros y objetos sin encantar. */
export const enchantable = (s: Slot) => !!s && s[1] === 1 && !enchanted(s) && canTable(s[0]);

export interface Deal { need: number; cost: number; list: [EnchId, number][] }
/** Las tres ofertas de la mesa. Cuantas más librerías (hasta 15), mejores y más caras. */
export function deals(id: number, shelves: number, r: Rng): Deal[] {
  const b = Math.min(15, shelves), n = r.int(1, 8) + (b >> 1) + r.int(0, b), all = IDS.filter((e) => ENCH[e].weight && (id === I.BOOK || ENCH[e].on(id)));
  return [Math.max(1, Math.floor(n / 3)), Math.floor((n * 2) / 3) + 1, Math.max(n, b * 2)].map((need, i) => {
    const list: [EnchId, number][] = []; let power = need * (0.85 + r() * 0.3), pool = [...all];
    do {
      let q = r() * pool.reduce((a, e) => a + ENCH[e].weight, 0); const e = pool.find((x) => (q -= ENCH[x].weight) < 0) ?? pool[0]!, d = ENCH[e];
      list.push([e, Math.max(1, Math.min(d.max, Math.round((power / 30) * d.max + r() * 0.6)))]); pool = pool.filter((x) => x !== e && x !== d.clash); power *= 0.6;
    } while (pool.length && id !== I.BOOK && r() < power / 28);
    return { need: Math.min(30, need), cost: i + 1, list };
  });
}
/** Libro de cofre: puede traer lo que la mesa no da. */
export function lootBook(r: Rng): Extra { const e = r.pick(IDS); return { e: { [e]: r.int(Math.min(2, ENCH[e].max), ENCH[e].max) } }; }

/** Con qué se arregla cada objeto en el yunque. */
export function repairItem(id: number): number { const k = itemDef(id)?.key ?? ''; return /^wood/.test(k) ? B.PLANKS : /^stone/.test(k) ? B.COBBLE : /^gold/.test(k) ? I.GOLD : /^diamond/.test(k) ? I.DIAMOND : /^leather/.test(k) ? I.HIDE : k === 'bow' ? I.STRING : I.IRON; }
/** Resultado del yunque: arreglar con material, unir dos objetos iguales o aplicar un libro. */
export function forge(a: Slot, b: Slot): { out: NonNullable<Slot>; cost: number; use: number } | null {
  if (!a || !b || a[1] !== 1) return null; const max = WEAR.get(a[0]), w = a[2]?.w ?? 0;
  if (max && b[0] === repairItem(a[0])) { if (!w) return null; const each = Math.ceil(max / 4), use = Math.min(b[1], Math.ceil(w / each)), left = Math.max(0, w - each * use); return { out: pack(a[0], left, a[2]?.e), cost: use, use }; }
  const book = b[0] === I.MAGIC_BOOK, same = b[0] === a[0] && (!!max || book); if ((!book && !same) || b[1] !== 1) return null;
  const e = { ...a[2]?.e }; let cost = 0, gain = false;
  for (const [id, lv] of enchList(b[2])) { const d = ENCH[id], had = e[id] ?? 0; if ((a[0] !== I.MAGIC_BOOK && !d.on(a[0])) || (d.clash && e[d.clash])) continue; const to = Math.min(d.max, had === lv ? lv + 1 : Math.max(had, lv)); if (to > had) { e[id] = to; cost += to; gain = true; } }
  let left = w; if (same && max && (w || !gain)) { left = Math.max(0, w - Math.floor(max - (b[2]?.w ?? 0) + max * 0.12)); if (left < w) { cost += 2; gain = true; } }
  return gain ? { out: pack(a[0], left, e), cost: Math.min(30, cost), use: 1 } : null;
}
function pack(id: number, w: number, e?: Extra['e']): NonNullable<Slot> { const x: Extra = {}; if (w > 0) x.w = w; if (e && Object.keys(e).length) x.e = e; return Object.keys(x).length ? [id, 1, x] : [id, 1]; }
