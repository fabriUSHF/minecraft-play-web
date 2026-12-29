import { CLOTH, COSMETICS, EYE_COLORS, HAIR_COLORS, HAIR_STYLES, LOOK_RANGE, SHIRT_STYLES, TONES, type CosmeticKind, type Look } from '../../../shared/cosmetics.ts';
import { sfx } from '../audio/audio.ts';
import { api } from '../net.ts';
import { Doll } from './doll.ts';
import { btn, coin, fill, h } from './dom.ts';
import type { Panels } from './panels.ts';

type Tab = 'body' | CosmeticKind;
const TABS: [Tab, string][] = [['body', 'Cuerpo y ropa'], ['skin', 'Skins'], ['hat', 'Sombreros'], ['cape', 'Capas'], ['trail', 'Estelas']];

/** Vestuario y tienda: todo se prueba en el maniquí antes de comprarlo. */
export function wardrobe(P: Panels, el: HTMLElement, start: Tab = 'body') {
  const g = P.app.game, me = g.me!; let look: Look = { ...me.look }, tab: Tab = start, sel = ''; const doll = new Doll(look), body = h('div.opts'), foot = h('footer'), tabs = h('nav.tabs', { role: 'tablist' }), purse = h('div.purse'); P.onClose(() => doll.dispose());
  const change = (p: Partial<Look>) => { look = { ...look, ...p }; doll.set(look); draw(); };
  const save = async (l: Look) => { try { const r = await api('look', { look: l }); me.look = r.look; look = { ...r.look }; doll.set(look); sfx('equip'); P.app.hud.toast('Personaje guardado', 'ok'); draw(); } catch (e) { P.fail(e); } };
  const dirty = () => JSON.stringify(look) !== JSON.stringify(me.look);
  const swatches = (label: string, key: keyof typeof LOOK_RANGE, cols: string[]) => h('fieldset', null, h('legend', null, label), h('div.sw', null, cols.map((c, i) => btn('', () => change({ [key]: i }), 'chip' + (look[key] === i ? ' on' : ''), { style: `background:${c}`, 'aria-label': `${label} ${i + 1}`, 'aria-pressed': String(look[key] === i) }))));
  const names = (label: string, key: keyof typeof LOOK_RANGE, l: string[]) => h('fieldset', null, h('legend', null, label), h('div.nm', null, l.map((n, i) => btn(n, () => change({ [key]: i }), 'mini' + (look[key] === i ? ' on' : ''), { 'aria-pressed': String(look[key] === i) }))));
  const draw = () => {
    fill(tabs, TABS.map(([k, n]) => btn(n, () => { tab = k; sel = ''; look = { ...me.look }; doll.set(look); draw(); }, tab === k ? 'on' : '', { role: 'tab', 'aria-selected': String(tab === k) }))); fill(purse, coin(me.coins));
    if (tab === 'body') {
      fill(body, look.skin !== 'custom' && h('p.note', null, 'Llevas una skin completa. ', btn('Volver a mi personaje', () => change({ skin: 'custom' }), 'link')), swatches('Piel', 'tone', TONES), names('Peinado', 'hair', HAIR_STYLES), swatches('Color de pelo', 'hairColor', HAIR_COLORS), swatches('Ojos', 'eyes', EYE_COLORS), names('Camiseta', 'shirtStyle', SHIRT_STYLES), swatches('Color de camiseta', 'shirt', CLOTH), swatches('Pantalón', 'pants', CLOTH), swatches('Zapatos', 'shoes', CLOTH));
      fill(foot, btn('Al azar', () => change({ skin: 'custom', ...Object.fromEntries(Object.entries(LOOK_RANGE).map(([k, n]) => [k, Math.floor(Math.random() * n)])) }), 'alt'), btn('Guardar', () => void save(look), 'go', { disabled: !dirty() })); return;
    }
    const kind = tab, none = kind === 'skin' ? 'custom' : '', l = [{ id: none, name: kind === 'skin' ? 'Mi personaje' : 'Nada', price: 0 }, ...COSMETICS.filter((c) => c.kind === kind)], own = (id: string) => id === none || me.owned.includes(`${kind}:${id}`), cur = look[kind];
    fill(body, h('ul.rack', null, l.map((c) => h('li', null, btn([h('span', null, c.name), own(c.id) ? h('em', null, me.look[kind] === c.id ? 'puesto' : 'tuyo') : coin(c.price)], () => { sel = c.id; doll.walk = kind === 'trail' || kind === 'cape'; change({ [kind]: c.id }); }, 'row' + (cur === c.id ? ' on' : ''), { 'aria-pressed': String(cur === c.id) })))));
    const c = l.find((q) => q.id === cur)!, has = own(c.id); void sel;
    fill(foot, has ? btn(me.look[kind] === c.id ? 'Ya lo llevas' : 'Ponérmelo', () => void save({ ...me.look, [kind]: c.id }), 'go', { disabled: me.look[kind] === c.id }) : btn(me.coins < c.price ? `Te faltan ${c.price - me.coins} monedas` : ['Comprar por ', coin(c.price)], async () => { try { const r = await api('buy', { kind, id: c.id }); me.coins = r.coins; if (!me.owned.includes(r.item)) me.owned.push(r.item); sfx('buy'); await save({ ...me.look, [kind]: c.id }); } catch (e) { P.fail(e); } }, 'go', { disabled: me.coins < c.price }));
  };
  draw(); el.classList.add('wardrobe'); el.append(h('div.stage', null, doll.el, h('p', null, 'Arrastra para girar')), h('div.board', null, P.head('Vestuario', purse), tabs, body, foot));
}
