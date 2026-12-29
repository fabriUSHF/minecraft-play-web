import { BLOCKS, isBed, B } from '../../../shared/blocks.ts';
import { INV_SIZE, isPlaceable, itemDef, RECIPES, type Slot } from '../../../shared/items.ts';
import type { InvSpace, S2C } from '../../../shared/protocol.ts';
import { touch } from '../device.ts';
import { sfx } from '../audio/audio.ts';
import { btn, fill, h, itemIcon } from './dom.ts';
import type { Panels } from './panels.ts';

const PALETTE = BLOCKS.filter((b) => b && b.id && isPlaceable(b.id) && Number.isFinite(b.hard) && b.id !== B.CHEST && !isBed(b.id)).map((b) => b.id);
type Open = Extract<S2C, { t: 'open' }>;

/** Mochila, cofre, mesa de trabajo, tienda de Bed Wars y paleta creativa. */
export function bag(P: Panels, el: HTMLElement, o: Open | null) {
  const g = P.app.game; let sel: { sp: InvSpace; i: number } | null = null, hover: { sp: InvSpace; i: number } | null = null, chest: Slot[] | null = o?.k === 'chest' ? o.s! : null, shop = o?.k === 'shop' ? o.shop! : null, cat = shop?.[0]?.cat ?? '', find = '', half = false;
  const tip = h('div.tip'), top = h('div.top'), mine = h('div.mine'), ops = h('div.rowb.ops'), win = h('div.board.bag', null, P.head(o?.title || (g.caps.creative ? 'Bloques' : 'Mochila')), top, mine, ops, tip); el.append(win);
  const count = (id: number) => g.inv.reduce((a, s) => a + (s && s[0] === id ? s[1] : 0), 0), say = (id: number, x = '') => { const d = itemDef(id); fill(tip, d ? h('b', null, d.name) : '', d && d.damage > 1 ? ` ${d.damage} de daño` : '', d?.heal ? ` cura ${d.heal / 2} corazones` : '', x && ` ${x}`); };
  const cell = (s: Slot, sp: InvSpace, i: number) => h('button.slot' + (sel?.sp === sp && sel.i === i ? '.on' : '') + (sp === 'i' && i === g.slot ? '.cur' : ''), { type: 'button', 'aria-label': s ? `${itemDef(s[0])?.name} ×${s[1]}` : 'Casilla vacía', draggable: !!s && !touch.on, on: {
    pointerenter: () => { hover = { sp, i }; if (s) say(s[0]); else fill(tip, sel ? 'Clic derecho deja la mitad' : ''); }, pointerleave: () => { hover = null; }, contextmenu: (e: Event) => { e.preventDefault(); if (sel) put(sp, i, true); },
    click: (e: MouseEvent) => { if ((e.shiftKey || (touch.on && chest && !sel)) && s) { g.send({ t: 'inv', op: 'quick', from: sp, a: i }); sfx('click'); sel = null; return; } if (sel) { put(sp, i, half); half = false; } else if (s) { sel = { sp, i }; sfx('click'); draw(); } }, dragstart: (e: DragEvent) => { sel = { sp, i }; e.dataTransfer?.setData('text', ''); }, dragover: (e: Event) => e.preventDefault(), drop: (e: Event) => { e.preventDefault(); if (sel) put(sp, i, false); },
  } }, s && h('img.px', { src: itemIcon(s[0]), alt: '', draggable: false }), s && s[1] > 1 && h('b', null, s[1]));
  const put = (sp: InvSpace, i: number, half: boolean) => { const q = sel!; if (!half || (q.sp === sp && q.i === i)) sel = null; if (q.sp !== sp || q.i !== i) { g.send({ t: 'inv', op: half ? 'half' : 'move', from: q.sp, a: q.i, to: sp, b: i }); sfx('click'); } draw(); };
  const draw = () => {
    if (chest) fill(top, h('div.grid', null, chest.map((s, i) => cell(s, 'c', i))));
    else if (shop) { const cats = [...new Set(shop.map((s) => s.cat))]; fill(top, h('nav.tabs', null, cats.map((c) => btn(c, () => { cat = c; draw(); }, c === cat ? 'on' : ''))), h('ul.rack.shop', null, shop.map((s, i) => s.cat === cat && h('li', null, btn([h('img.px', { src: itemIcon(s.item), alt: '' }), h('span', null, s.name, s.n > 1 ? ` ×${s.n}` : '', s.desc && h('small', null, s.desc)), s.owned ? h('em', null, 'ya lo tienes') : h('span.cost' + (count(s.cost[0]) < s.cost[1] ? '.poor' : ''), null, h('img.px', { src: itemIcon(s.cost[0]), alt: itemDef(s.cost[0])?.name ?? '' }), s.cost[1])], () => g.send({ t: 'buy', i }), 'row', { disabled: !!s.owned }))))); }
    else if (g.caps.creative) { if (!top.childElementCount) { const grid = h('div.grid.pal'), paint = () => fill(grid, PALETTE.filter((id) => !find || itemDef(id)!.name.toLowerCase().includes(find)).map((id) => h('button.slot', { type: 'button', 'aria-label': itemDef(id)!.name, on: { pointerenter: () => say(id, `irá a la casilla ${g.slot + 1}`), click: () => { sfx('pop'); g.send({ t: 'inv', op: 'creative', item: id, b: g.slot }); g.setSlot(g.slot); draw(); } } }, h('img.px', { src: itemIcon(id), alt: '', draggable: false })))); top.append(h('input.search', { type: 'search', placeholder: 'Buscar bloque', 'aria-label': 'Buscar bloque', on: { input: (e: Event) => { find = (e.target as HTMLInputElement).value.toLowerCase(); paint(); }, keydown: (e: Event) => e.stopPropagation(), keyup: (e: KeyboardEvent) => { if (e.key === 'Escape') P.close(); } } }), grid); paint(); } }
    else if (g.room?.mode === 'oneblock') { const table = o?.k === 'craft'; fill(top, h('ul.rack.craft', null, RECIPES.map((r, i) => ({ r, i, can: r.in.every(([id, n]) => count(id) >= n) && (!r.table || table) })).sort((a, b) => Number(b.can) - Number(a.can)).map(({ r, i, can }) => h('li', null, btn([h('img.px', { src: itemIcon(r.out[0]), alt: '' }), h('span', null, itemDef(r.out[0])!.name, r.out[1] > 1 ? ` ×${r.out[1]}` : '', r.table && !table && h('small', null, 'en mesa de trabajo')), h('span.need', null, r.in.map(([id, n]) => h('i' + (count(id) < n ? '.poor' : ''), { title: itemDef(id)!.name }, h('img.px', { src: itemIcon(id), alt: itemDef(id)!.name }), n)))], () => g.send({ t: 'craft', i }), 'row', { disabled: !can }))))); }
    const c9 = (a: number, b: number) => g.inv.slice(a, b).map((s, i) => (g.caps.creative ? h('button.slot' + (i + a === g.slot ? '.on' : ''), { type: 'button', 'aria-label': `Casilla ${i + 1}`, on: { click: () => { g.setSlot(i + a); draw(); } } }, s && h('img.px', { src: itemIcon(s[0]), alt: '' })) : cell(s, 'i', i + a)));
    const q = sel; fill(ops, touch.on && q && [btn('Pasar la mitad', () => { half = !half; draw(); }, 'mini' + (half ? ' on' : '')), q.sp === 'i' && btn('Soltar', () => { g.send({ t: 'inv', op: 'drop', from: 'i', a: q.i, all: true }); sel = null; draw(); }, 'mini warn')]);
    fill(mine, !g.caps.creative && !shop && h('div.grid', null, c9(9, INV_SIZE)), h('div.grid.hot', null, c9(0, 9)));
  };
  draw();
  P.onMsg((m) => { if (m.t === 'inv' || m.t === 'slot') draw(); else if (m.t === 'chest') { chest = m.s; draw(); } else if (m.t === 'open' && m.k === 'shop' && shop) { shop = m.shop!; draw(); return true; } return false; });
  P.onKey((c, e) => { if (c === 'KeyE') { P.close(); return true; } if (c === 'KeyQ' && hover?.sp === 'i') { g.send({ t: 'inv', op: 'drop', from: 'i', a: hover.i, all: e.shiftKey }); return true; } const n = /^Digit([1-9])$/.exec(c); if (n && hover && !g.caps.creative) { g.send({ t: 'inv', op: 'move', from: hover.sp, a: hover.i, to: 'i', b: +n[1]! - 1 }); return true; } return false; });
  P.onClose(() => g.send({ t: 'close' }));
}
