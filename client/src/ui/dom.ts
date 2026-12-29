import { enchanted } from '../../../shared/enchants.ts';
import { WEAR, itemDef, type Slot } from '../../../shared/items.ts';
import { icon } from '../engine/icons.ts';
import { tile } from '../engine/textures.ts';
import { touch } from '../device.ts';
import { sfx } from '../audio/audio.ts';

type Kid = Node | string | number | null | undefined | false | Kid[];
type Props = Record<string, unknown> & { on?: Partial<Record<string, (e: any) => void>> };
/** Crea un elemento. `h('div.a.b', {…}, hijos)`. El texto siempre se inserta como texto, nunca como HTML. */
export function h<K extends string>(sel: K, props?: Props | null, ...kids: Kid[]): HTMLElement {
  const [tag, ...cls] = sel.split('.'), e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) { if (v === undefined || v === null || v === false) continue; if (k === 'on') for (const [n, f] of Object.entries(v as object)) e.addEventListener(n, f as EventListener); else if (k === 'style') e.setAttribute('style', String(v)); else if (k in e && k !== 'list' && k !== 'role' && !k.startsWith('aria')) (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, v === true ? '' : String(v)); }
  put(e, kids); return e;
}
export function put(e: Node, l: Kid[]) { for (const k of l) { if (Array.isArray(k)) put(e, k); else if (k !== null && k !== undefined && k !== false) e.appendChild(k instanceof Node ? k : document.createTextNode(String(k))); } }
export function fill(e: Element, ...kids: Kid[]) { e.replaceChildren(); put(e, kids); }
export function btn(label: Kid, fn: (e: MouseEvent) => void, cls = '', props: Props = {}): HTMLButtonElement { return h('button' + (cls ? '.' + cls.split(' ').join('.') : ''), { type: 'button', ...props, on: { click: (e: MouseEvent) => { sfx('click'); fn(e); }, pointerenter: () => { if (!touch.on) sfx('hover', undefined, 0, 0.25); } } }, label) as HTMLButtonElement; }

/** Iconos pequeños dibujados píxel a píxel; cada letra es un color. */
const PIX: Record<string, [string, Record<string, string>]> = {
  heart: ['.kk.kk.|krrkrrk|krwrrrk|krrrrrk|.krrrk.|..krk..|...k...', { k: '#1b0f12', r: '#e8402f', w: '#ffc2b5' }],
  gold: ['.kk.kk.|kyykyyk|kywyyyk|kyyyyyk|.kyyyk.|..kyk..|...k...', { k: '#2a1a05', y: '#ffc83d', w: '#fff3b8' }],
  empty: ['.kk.kk.|kggkggk|kgggggk|kgggggk|.kgggk.|..kgk..|...k...', { k: '#1b0f12', g: '#4a3640' }],
  meat: ['...kkkk.|..kbbbbk|..kbwbbk|..kbbbbk|.kkbbbk.|kwkkkk..|kwwk....|.kk.....', { k: '#1b0f12', b: '#b4652f', w: '#ffe6c4' }],
  nomeat: ['...kkkk.|..kggggk|..kggggk|..kggggk|.kkgggk.|kgkkkk..|kggk....|.kk.....', { k: '#1b0f12', g: '#4a3640' }],
  bubble: ['..kkk..|.kbbbk.|kbwwbbk|kbwbbbk|kbbbbbk|.kbbbk.|..kkk..', { k: '#123a63', b: '#5bb8f0', w: '#ffffff' }],
  coin: ['..kkkk..|.kyyyok.|kywyyyok|kywyyook|kyyyyook|kyyyooDk|.kyooDk.|..kkkk..', { k: '#3a2204', y: '#ffd84a', w: '#fff6c4', o: '#eda51e', D: '#b8720f' }],
  star: ['...kk...|..kyyk..|kkkyykkk|kyyyyyyk|.kyyyyk.|.kyyyyk.|kyykkyyk|kkk..kkk', { k: '#3a2204', y: '#ffd84a' }],
  crown: ['k..kk..k|kkkyykkk|kykyykyk|kyyyyyyk|kyryybyk|kyyyyyyk|kooooook|kkkkkkkk', { k: '#3a2204', y: '#ffd84a', o: '#d98a1e', r: '#e8402f', b: '#4fc3ff' }],
};
for (const [k, d] of Object.entries({
  menu: '.........|wwwwwwwww|.........|.........|wwwwwwwww|.........|.........|wwwwwwwww|.........',
  chat: '.wwwwwww.|wwwwwwwww|w.w.w.w.w|wwwwwwwww|wwwwwwwww|.wwwwwww.|..www....|..ww.....|..w......',
  people: '..ww..ww.|..ww..ww.|.........|.wwwwwww.|.wwwwwww.|.wwwwwww.|..ww..ww.|..ww..ww.|..ww..ww.',
  smile: '.wwwwwww.|wwwwwwwww|ww.www.ww|ww.www.ww|wwwwwwwww|w.wwwww.w|ww.....ww|wwwwwwwww|.wwwwwww.',
  eye: '.........|..wwwww..|.w.....w.|w..www..w|w..w.w..w|w..www..w|.w.....w.|..wwwww..|.........',
  full: 'www...www|w.......w|w.......w|.........|.........|.........|w.......w|w.......w|www...www',
  bag: '...www...|..w...w..|.wwwwwww.|wwwwwwwww|wwwwwwwww|ww.....ww|ww.www.ww|wwwwwwwww|.wwwwwww.',
  sword: '......www|.....wwww|....wwww.|...wwww..|w.wwww...|.www.....|..ww.....|.w.ww....|w...w....',
  hand: '...w.w...|.w.w.w.w.|.w.w.w.w.|.w.w.w.w.|.wwwwwwww|.wwwwwwww|.wwwwwww.|..wwwww..|..wwwww..',
  up: '....w....|...www...|..wwwww..|.wwwwwww.|wwwwwwwww|...www...|...www...|...www...|...www...',
  down: '...www...|...www...|...www...|...www...|wwwwwwwww|.wwwwwww.|..wwwww..|...www...|....w....',
})) PIX[k] = [d, { w: '#fff1d0' }];
const cache = new Map<string, string>();
export function pix(k: string): string { let u = cache.get(k); if (!u) { const [d, p] = PIX[k]!, r = d.split('|'), c = document.createElement('canvas'); c.width = Math.max(...r.map((x) => x.length)); c.height = r.length; const g = c.getContext('2d')!; r.forEach((l, y) => [...l].forEach((ch, x) => { if (p[ch]) { g.fillStyle = p[ch]!; g.fillRect(x, y, 1, 1); } })); cache.set(k, (u = c.toDataURL())); } return u; }
export const img = (src: string, cls = 'px', alt = '') => h('img.' + cls.split(' ').join('.'), { src, alt, draggable: false });
export const coin = (n: number) => h('span.coins', null, img(pix('coin')), n.toLocaleString('es'));
const icons = new Map<number, string>();
/** Icono de un objeto para el inventario (los bloques se dibujan en isométrico). */
export function itemIcon(id: number) { let u = icons.get(id); if (!u) icons.set(id, (u = icon(id).toDataURL())); return u; }
/** Lo que se ve en una casilla: icono, brillo si está encantado, cantidad y desgaste. */
export function face(s: Slot | undefined): Kid {
  if (!s) return null; const src = itemIcon(s[0]), max = WEAR.get(s[0]), w = s[2]?.w ?? 0, k = max ? Math.max(0, 1 - w / max) : 1;
  return [h('img.px', { src, alt: itemDef(s[0])?.name ?? '', draggable: false }), enchanted(s) && h('span.glint', { style: `--ico:url(${src})` }), s[1] > 1 && h('b', null, s[1]), w > 0 && h('span.dur', { style: `--k:${Math.max(0.04, k)};--c:hsl(${Math.round(k * 115)} 85% 52%)` })];
}
/** Texturas del propio juego para los marcos de la interfaz. */
export function paintVars() { const r = document.documentElement.style; for (const k of ['spruce_planks', 'stone_bricks', 'dirt', 'planks', 'deepslate', 'fire', 'portal']) { try { r.setProperty('--tx-' + k, `url(${tile(k).toDataURL()})`); } catch { /* textura no disponible */ } } }

/** Texto con marcas `{#hex|texto}` de los paneles del servidor. */
export function rich(s: string): Kid[] { return s.split(/(\{#[0-9a-fA-F]{3,8}\|[^}]*\})/).map((q) => { const m = /^\{(#[0-9a-fA-F]+)\|([^}]*)\}$/.exec(q); return m ? h('span', { style: `color:${m[1]}` }, m[2]!) : q; }); }
export const mmss = (s: number) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const fmtMs = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(Math.floor(ms % 1000)).padStart(3, '0')}`;
export const levelOf = (xp: number) => 1 + Math.floor(Math.sqrt(xp / 60));
export const levelPct = (xp: number) => { const l = levelOf(xp), a = (l - 1) ** 2 * 60, b = l ** 2 * 60; return (xp - a) / (b - a); };
export async function copy(t: string): Promise<boolean> { try { await navigator.clipboard.writeText(t); return true; } catch { const a = h('textarea', { value: t }) as HTMLTextAreaElement; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } }
