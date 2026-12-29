import type { Look } from '../../../shared/cosmetics.ts';
import { BLOCKS } from '../../../shared/blocks.ts';
import { MODES, modeInfo, PARKOUR_COURSES, type GameId } from '../../../shared/modes.ts';
import type { FriendRow, RoomRow, S2C } from '../../../shared/protocol.ts';
import type { App } from '../main.ts';
import { sfx } from '../audio/audio.ts';
import { faceUrl } from '../engine/skins.ts';
import type { Ent } from '../game/game.ts';
import { api, ApiError } from '../net.ts';
import { saveSettings, settings, type Settings } from '../settings.ts';
import { bag } from './bag.ts';
import { Doll } from './doll.ts';
import { btn, coin, copy, fill, fmtMs, h, img, itemIcon, levelOf, levelPct, mmss, pix, put } from './dom.ts';
import { wardrobe } from './wardrobe.ts';

export type PanelKind = 'pause' | 'modes' | 'wardrobe' | 'social' | 'profile' | 'ranks' | 'settings' | 'bag' | 'end' | 'player' | 'help';
export const thumb = (m: string) => `/thumbs/${m}.webp`;
export const modeBlock = (m: string) => { const k = modeInfo(m)?.block; return BLOCKS.find((b) => b?.key === k)?.id ?? 1; };
const NONE = { l: [] as FriendRow[], inc: [] as string[], out: [] as string[] };

/** Ventanas a pantalla completa. Solo hay una abierta y, mientras lo está, el ratón queda libre. */
export class Panels {
  readonly el = h('div#panel'); readonly app: App; current: PanelKind | null = null; private closers: (() => void)[] = []; private msgs: ((m: S2C) => boolean | void)[] = []; private keys: ((c: string, e: KeyboardEvent) => boolean)[] = []; friends = NONE; party: Extract<S2C, { t: 'party' }> = { t: 'party', leader: '', l: [] }; rooms: RoomRow[] = []; per: Record<string, number> = {}; private back: HTMLElement | null = null;
  constructor(app: App) { this.app = app; this.el.id = 'panel'; }
  onClose(f: () => void) { this.closers.push(f); } onMsg(f: (m: S2C) => boolean | void) { this.msgs.push(f); } onKey(f: (c: string, e: KeyboardEvent) => boolean) { this.keys.push(f); }
  fail(e: unknown) { this.app.hud.toast(e instanceof ApiError ? e.message : 'Algo ha fallado.', 'err'); if (!(e instanceof ApiError)) console.error(e); }
  head(t: string, ...extra: HTMLElement[]) { return h('header', null, h('h1', null, t), ...extra, btn('×', () => this.close(), 'x', { 'aria-label': 'Cerrar', title: 'Cerrar (Esc)' })); }
  private reset() { const c = this.closers; this.closers = []; this.msgs = []; this.keys = []; for (const f of c) f(); this.el.replaceChildren(); this.el.className = ''; }
  open(k: PanelKind, arg?: unknown) {
    this.reset(); this.current = k; this.app.game.ctl.unlock(); this.app.hud.closeChat(); this.app.hud.showTab(false); const v = h('div.view.' + k, { role: 'dialog', 'aria-modal': 'true' }); this.el.append(v); this.el.className = 'on ' + k; document.body.classList.add('paneled');
    ({ pause: () => this.pause(v), modes: () => this.modes(v, arg as string), wardrobe: () => wardrobe(this, v, arg as 'body'), social: () => this.social(v), profile: () => this.profile(v, arg as string), ranks: () => this.ranks(v), settings: () => this.config(v), bag: () => bag(this, v, (arg as never) ?? null), end: () => this.end(v, arg as never), player: () => this.player(v, arg as Ent), help: () => this.help(v) })[k](); sfx('open', undefined, 0, 0.4); (v.querySelector<HTMLElement>('[autofocus]') ?? v).focus?.();
  }
  close(lock = true) { if (!this.current) return; this.current = null; this.reset(); document.body.classList.remove('paneled'); if (lock && this.app.playing) this.app.game.ctl.lock(); }
  key(c: string, e: KeyboardEvent): boolean { if (!this.current) return false; if (c === 'Escape') { this.close(); return true; } for (const f of this.keys) if (f(c, e)) return true; return true && !['Tab', 'Enter', 'Space', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'F5', 'F12', 'F11'].includes(c) && !(e.target instanceof HTMLInputElement) && !e.ctrlKey && !e.metaKey; }
  msg(m: S2C): boolean {
    if (m.t === 'friends') this.friends = m; else if (m.t === 'party') this.party = m; else if (m.t === 'rooms') { this.rooms = m.l; this.per = m.per; }
    let used = false; for (const f of [...this.msgs]) if (f(m)) used = true; return used;
  }
  shareLink() { return `${location.origin}/?sala=${this.app.game.room?.code ?? ''}`; }
  async share() { const r = this.app.game.room; if (!r?.code) return; this.app.hud.toast((await copy(this.shareLink())) ? `Enlace de la sala ${r.code} copiado` : `Comparte este código: ${r.code}`, 'ok'); }

  // ------------------------------------------------------------ Pausa
  private pause(el: HTMLElement) {
    const g = this.app.game, r = g.room!, lobby = r.mode === 'lobby', m = modeInfo(r.mode), me = g.me!, go = (k: PanelKind, a?: unknown) => () => this.open(k, a), st = g.state;
    const items: [string, () => void, string?][] = [['Continuar', () => this.close()], ['Minijuegos', go('modes')], ['Personaje y tienda', go('wardrobe')], ['Amigos y grupo', go('social')], ['Mi perfil', go('profile', me.name)], ['Clasificaciones', go('ranks')], ['Ajustes', go('settings')], ['Controles', go('help')]];
    if (!lobby) items.push(['Volver a la plaza', () => { g.send({ t: 'lobby' }); this.close(); }, 'warn']); else items.push(['Cerrar sesión', () => void this.app.logout(), 'warn']);
    el.append(h('nav.sign', null, h('p.logo', null, 'Minecraft', h('b', null, 'Play Web')), items.map(([t, f, c], i) => btn(t, f, 'entry ' + (c ?? ''), { autofocus: i === 0 }))), h('div.pausecard', null, h('div.who', null, img(faceUrl(me.look), 'px face'), h('div', null, h('b', null, me.name), h('span', null, `Nivel ${levelOf(me.xp)}`), h('div.xp', null, h('i', { style: `width:${levelPct(me.xp) * 100}%` })))), coin(me.coins),
      m ? h('div.invite', null, h('h2', { style: `color:${m.accent}` }, m.name), h('p', null, r.priv ? 'Sala privada' : 'Sala pública', ', código ', h('b.big', null, r.code)), h('div.rowb', null, btn('Copiar enlace de invitación', () => void this.share(), 'go'), r.host === me.name && (st === 'waiting' || st === 'countdown') && btn('Empezar ya', () => { g.send({ t: 'start' }); this.close(); }, 'alt'))) : h('div.invite', null, h('h2', null, 'Trae a tus amigos'), h('p', null, 'Quien abra este enlace y se registre aparece aquí, en la plaza.'), btn('Copiar enlace', async () => { if (await copy(location.origin)) this.app.hud.toast('Enlace copiado', 'ok'); }, 'go'))));
  }

  // ------------------------------------------------------------ Selector de minijuegos y salas
  private modes(el: HTMLElement, start?: string) {
    const g = this.app.game; let i = Math.max(0, MODES.findIndex((m) => m.id === (start || this.app.lastMode))), variant = '', code = ''; const bg = h('div.vista'), info = h('div.info'), list = h('div.open'), bar = h('div.bigbar', { role: 'tablist', 'aria-label': 'Minijuegos' }); el.append(bg, h('div.veil'), btn('×', () => this.close(), 'x', { 'aria-label': 'Cerrar' }), info, list, bar); g.send({ t: 'rooms' });
    const send = (m: Parameters<typeof g.send>[0]) => { this.app.lastMode = MODES[i]!.id; g.send(m); };
    const draw = (sound = false) => {
      const m = MODES[i]!; if (sound) sfx('click'); el.style.setProperty('--mc', m.color); el.style.setProperty('--ma', m.accent); const old = bg.lastElementChild as HTMLElement | null; if (old?.dataset.m !== m.id) { const n = h('img', { src: thumb(m.id), alt: '', 'data-m': m.id }); bg.append(n); setTimeout(() => { while (bg.children.length > 1) bg.firstChild!.remove(); }, 450); } if (!m.variants?.some((v) => v.id === variant)) variant = m.variants?.[0]!.id ?? '';
      const v = variant || undefined, id = m.id as GameId;
      fill(info, h('p.tag', null, m.tag, h('span', null, m.min === m.max ? `${m.max} jugadores` : `${m.min} a ${m.max} jugadores`)), h('h1', null, m.name), h('p.desc', null, m.desc), h('ol', null, m.how.map((q) => h('li', null, q))), m.variants && h('div.nm', null, m.variants.map((q) => btn(q.name, () => { variant = q.id; draw(); }, 'mini' + (q.id === variant ? ' on' : '')))), h('div.rowb', null, btn('Jugar', () => send({ t: 'quick', mode: id, variant: v }), 'go huge', { autofocus: true }), btn('Crear sala privada', () => send({ t: 'create', mode: id, priv: true, variant: v }), 'alt')), m.min > 1 && h('p.fine', null, `Empieza con ${m.min} jugadores. Mientras esperas puedes practicar sin premio.`));
      fill(bar, MODES.map((q, k) => h('button.slot' + (k === i ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(k === i), 'aria-label': q.name, title: q.name, on: { click: () => { i = k; draw(true); }, dblclick: () => send({ t: 'quick', mode: q.id }) } }, h('i', null, (k + 1) % 10), h('img.px', { src: itemIcon(modeBlock(q.id)), alt: '', draggable: false }), !!this.per[q.id] && h('b', null, this.per[q.id]!), h('span.lbl', null, q.name)))); drawRooms();
    };
    const field = h('input', { type: 'text', maxLength: 5, placeholder: 'ABCDE', 'aria-label': 'Código de sala', autocomplete: 'off', on: { input: (e: Event) => { code = (e.target as HTMLInputElement).value.toUpperCase(); (e.target as HTMLInputElement).value = code; } } }) as HTMLInputElement, form = h('form.codeform', { on: { submit: (e: Event) => { e.preventDefault(); if (code.trim()) g.send({ t: 'enter', code: code.trim() }); } } }, h('label', null, 'Entrar con código'), h('div', null, field, h('button.alt', { type: 'submit' }, 'Entrar'))), rows = h('div.rooms'); list.append(form, h('h2', null, 'Salas abiertas'), rows);
    const STATE = { open: 'abierta', waiting: 'esperando', countdown: 'a punto de empezar', playing: 'en partida', ended: 'terminando' };
    const drawRooms = () => { const id = MODES[i]!.id, l = [...this.rooms].sort((a, b) => Number(b.mode === id) - Number(a.mode === id) || Number(a.state === 'playing') - Number(b.state === 'playing')).slice(0, 30); fill(rows, l.length ? l.map((r) => { const m = modeInfo(r.mode)!, live = (r.state === 'playing' && r.mode !== 'parkour' && r.mode !== 'oneblock') || r.state === 'ended', full = r.n >= r.max; return h('div.room', null, h('img.px', { src: itemIcon(modeBlock(r.mode)), alt: '' }), h('div', null, h('b', null, m.name), h('span', null, `${r.n}/${r.max} · ${STATE[r.state]} · de ${r.host}`)), btn(live || full ? 'Mirar' : 'Entrar', () => g.send({ t: 'enter', id: r.id, spec: live || full }), live || full ? 'mini' : 'mini go')); }) : h('p.empty', null, 'Ahora mismo no hay ninguna sala pública. Pulsa Jugar y se abrirá una para que entren los demás.')); };
    draw(); const wheel = (e: WheelEvent) => { if ((e.target as HTMLElement).closest('.open,.info')) return; i = (i + Math.sign(e.deltaY) + MODES.length) % MODES.length; draw(true); }; el.addEventListener('wheel', wheel, { passive: true });
    this.onMsg((m) => { if (m.t === 'rooms') draw(); }); this.onKey((c, e) => { if (e.target instanceof HTMLInputElement) return false; const n = /^Digit(\d)$/.exec(c); if (n) { i = (+n[1]! + 9) % 10; draw(true); return true; } if (c === 'ArrowRight' || c === 'ArrowLeft') { i = (i + (c === 'ArrowRight' ? 1 : -1) + MODES.length) % MODES.length; draw(true); return true; } if (c === 'KeyM') { this.close(); return true; } if (c === 'Enter' && !(e.target instanceof HTMLButtonElement)) { send({ t: 'quick', mode: MODES[i]!.id, variant: variant || undefined }); return true; } return false; });
  }

  // ------------------------------------------------------------ Amigos y grupo
  private social(el: HTMLElement) {
    const g = this.app.game; let name = ''; const inp = h('input', { type: 'text', maxLength: 16, placeholder: 'Nombre de jugador', 'aria-label': 'Nombre de jugador', autocomplete: 'off', spellcheck: false, on: { input: (e: Event) => { name = (e.target as HTMLInputElement).value.trim(); } } }) as HTMLInputElement, body = h('div.cols3');
    const add = h('form.codeform', { on: { submit: (e: Event) => { e.preventDefault(); if (name) { g.send({ t: 'friend', op: 'add', name }); inp.value = name = ''; } } } }, h('label', null, 'Añadir amigo'), h('div', null, inp, h('button.go', { type: 'submit' }, 'Enviar solicitud')));
    const face = (l?: Look) => (l ? img(faceUrl(l), 'px face') : null), inGame = () => g.room?.mode !== 'lobby';
    const draw = () => {
      const f = this.friends, p = this.party, me = g.me!, lead = p.leader === me.name, here = [...this.app.hud.players.values()].filter((e) => e.kind === 'player' && e.name !== me.name), fr = new Set(f.l.map((x) => x.name)), inP = new Set(p.l.map((x) => x.name));
      const acts = (n: string) => [btn('Mensaje', () => { this.close(false); this.app.hud.openChat('', n); }, 'mini'), !inP.has(n) && btn('Al grupo', () => g.send({ t: 'party', op: 'invite', name: n }), 'mini'), inGame() && btn('A mi sala', () => g.send({ t: 'invite', name: n }), 'mini go')];
      fill(body, h('section', null, h('h2', null, `Amigos (${f.l.filter((x) => x.online).length} en línea)`), f.inc.map((n) => h('div.pal.req', null, h('div', null, h('b', null, n), h('span', null, 'quiere ser tu amigo')), btn('Aceptar', () => g.send({ t: 'friend', op: 'accept', name: n }), 'mini go'), btn('Rechazar', () => g.send({ t: 'friend', op: 'decline', name: n }), 'mini'))), [...f.l].sort((a, b) => Number(b.online) - Number(a.online)).map((x) => h('div.pal' + (x.online ? '' : '.off'), null, face(x.look), h('div', null, btn(x.name, () => this.open('profile', x.name), 'link'), h('span', null, x.online ? x.where ?? 'En línea' : 'Desconectado')), x.online ? acts(x.name) : btn('Quitar', () => g.send({ t: 'friend', op: 'remove', name: x.name }), 'mini'))), f.out.map((n) => h('div.pal.off', null, h('div', null, h('b', null, n), h('span', null, 'solicitud enviada')), btn('Cancelar', () => g.send({ t: 'friend', op: 'remove', name: n }), 'mini'))), !f.l.length && !f.inc.length && !f.out.length && h('p.empty', null, 'Escribe el nombre de alguien arriba, o haz clic derecho sobre su personaje en la plaza.')),
        h('section', null, h('h2', null, p.l.length ? `Grupo (${p.l.length}/8)` : 'Grupo'), p.l.map((x) => h('div.pal' + (x.online ? '' : '.off'), null, x.name === p.leader ? img(pix('crown'), 'px crown', 'Dirige el grupo') : null, h('div', null, h('b', null, x.name), h('span', null, x.online ? 'En línea' : 'Reconectando')), lead && x.name !== me.name && btn('Expulsar', () => g.send({ t: 'party', op: 'kick', name: x.name }), 'mini'))), p.l.length ? [h('p.fine', null, lead ? 'Cuando entres en un minijuego, tu grupo irá contigo.' : `${p.leader} elige dónde jugáis.`), btn('Salir del grupo', () => g.send({ t: 'party', op: 'leave' }), 'mini warn')] : h('p.empty', null, 'Invita a alguien al grupo para entrar juntos en las partidas.')),
        h('section', null, h('h2', null, 'En esta sala'), here.length ? here.map((e) => h('div.pal', null, face(e.look), h('div', null, btn(e.name, () => this.open('profile', e.name), 'link'), h('span', null, `Nivel ${e.level ?? 1}`)), btn('Mensaje', () => { this.close(false); this.app.hud.openChat('', e.name); }, 'mini'), !inP.has(e.name) && btn('Al grupo', () => g.send({ t: 'party', op: 'invite', name: e.name }), 'mini'), !fr.has(e.name) && !f.out.includes(e.name) && btn('Añadir', () => g.send({ t: 'friend', op: 'add', name: e.name }), 'mini'))) : h('p.empty', null, 'No hay nadie más por aquí.')));
    };
    draw(); this.onMsg((m) => { if (['friends', 'party', 'join', 'leave'].includes(m.t)) draw(); }); el.append(h('div.board.wide', null, this.head('Amigos y grupo'), add, body));
  }

  // ------------------------------------------------------------ Perfil
  private async profile(el: HTMLElement, name: string) {
    const b = h('div.board.wide', null, this.head('Perfil'), h('p.empty', null, 'Cargando…')); el.append(b); let d: any; try { d = await api('profile/' + encodeURIComponent(name)); } catch (e) { b.lastChild!.replaceWith(h('p.empty', null, e instanceof Error ? e.message : 'No se ha podido cargar.')); return; } if (this.current !== 'profile' || !b.isConnected) return;
    const doll = new Doll(d.look), me = this.app.game.me!, mine = d.name === me.name; this.onClose(() => doll.dispose()); const S = d.stats as { mode: string; played: number; wins: number; kills: number; deaths: number }[], sum = (k: 'played' | 'wins' | 'kills') => S.reduce((a, s) => a + s[k], 0), pl = sum('played'), wi = sum('wins');
    const ago = (t: string) => { const m = (Date.now() - +new Date(t)) / 60000; return m < 60 ? `hace ${Math.max(1, Math.round(m))} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
    b.lastChild!.replaceWith(h('div.prof', null, h('div.pstage', null, doll.el, h('h2', null, d.name), h('p', null, `Nivel ${levelOf(d.xp)}, desde ${new Date(d.created).toLocaleDateString('es', { month: 'long', year: 'numeric' })}`), h('div.xp', null, h('i', { style: `width:${levelPct(d.xp) * 100}%` })), mine ? btn('Cambiar aspecto', () => this.open('wardrobe'), 'alt') : !this.friends.l.some((f) => f.name === d.name) && btn('Añadir amigo', () => this.app.game.send({ t: 'friend', op: 'add', name: d.name }), 'go')),
      h('div.pdata', null, h('dl.sums', null, ([['Partidas', pl], ['Victorias', wi], ['Derrotas', pl - wi], ['Bajas', sum('kills')], ['Acierto', pl ? Math.round(wi / pl * 100) + ' %' : '–']] as [string, unknown][]).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, String(v))))),
        S.length ? h('table', null, h('thead', null, h('tr', null, ['Minijuego', 'Jugadas', 'Ganadas', 'Perdidas', 'Bajas'].map((t) => h('th', null, t)))), h('tbody', null, [...S].sort((x, y) => y.played - x.played).map((s) => h('tr', null, h('td', null, h('img.px', { src: itemIcon(modeBlock(s.mode)), alt: '' }), modeInfo(s.mode)?.name ?? s.mode), h('td', null, s.played), h('td', null, s.wins), h('td', null, s.played - s.wins), h('td', null, s.kills))))) : null,
        d.parkour.length ? [h('h3', null, 'Récords de parkour'), h('ul.recs', null, d.parkour.map((q: any) => h('li', null, PARKOUR_COURSES.find((c) => c.id === q.course)?.name ?? q.course, h('b', null, fmtMs(q.ms)))))] : null,
        h('h3', null, 'Últimas partidas'), d.history.length ? h('ul.hist', null, d.history.map((q: any) => h('li' + (q.won ? '.won' : ''), null, h('img.px', { src: itemIcon(modeBlock(q.mode)), alt: '' }), h('b', null, modeInfo(q.mode)?.name ?? q.mode), h('span', null, q.won ? `Victoria entre ${q.players}` : `Puesto ${q.place} de ${q.players}`), h('span', null, mmss(q.seconds)), h('span', null, ago(q.at)), coin(q.coins)))) : h('p.empty', null, mine ? 'Todavía no has terminado ninguna partida.' : 'Todavía no ha terminado ninguna partida.'))));
  }

  // ------------------------------------------------------------ Clasificaciones
  private ranks(el: HTMLElement) {
    const KIND: [string, string][] = [['xp', 'Experiencia'], ['wins', 'Victorias'], ...MODES.filter((m) => m.id !== 'parkour').map((m) => [m.id, m.name] as [string, string]), ...PARKOUR_COURSES.map((c) => [c.id, 'Parkour: ' + c.name] as [string, string])]; let k = 'xp'; const side = h('nav.vtabs'), out = h('div.ranklist');
    const load = async () => {
      fill(side, KIND.map(([a, n]) => btn(n, () => { k = a; void load(); }, a === k ? 'on' : ''))); fill(out, h('p.empty', null, 'Cargando…')); const q = k; try { const { rows } = await api<{ rows: any[] }>('top/' + k); if (q !== k) return; const me = this.app.game.me!.name, val = (r: any) => (PARKOUR_COURSES.some((c) => c.id === k) ? fmtMs(r.value) : k === 'xp' ? `nivel ${levelOf(r.value)}` : `${r.value} ${r.value === 1 ? 'victoria' : 'victorias'}`);
        fill(out, rows.length ? h('ol', null, rows.map((r, i) => h('li' + (r.name === me ? '.me' : '') + (i < 3 ? '.p' + (i + 1) : ''), null, h('i', null, i + 1), img(faceUrl(r.look), 'px face'), btn(r.name, () => this.open('profile', r.name), 'link'), h('span', null, val(r))))) : h('p.empty', null, 'Nadie ha puntuado todavía. El primer puesto está libre.')); } catch (e) { fill(out, h('p.empty', null, e instanceof Error ? e.message : '')); }
    }; void load(); el.append(h('div.board.wide', null, this.head('Clasificaciones'), h('div.split', null, side, out)));
  }

  // ------------------------------------------------------------ Ajustes
  private config(el: HTMLElement) {
    const range = (t: string, k: keyof Settings, a: number, b: number, s: number, f: (n: number) => string) => { const o = h('output', null, f(settings[k] as number)); return h('label.opt', null, h('span', null, t), o, h('input', { type: 'range', min: a, max: b, step: s, value: settings[k], on: { input: (e: Event) => { const v = +(e.target as HTMLInputElement).value; o.textContent = f(v); saveSettings({ [k]: v }); } } })); };
    const check = (t: string, k: keyof Settings) => h('label.opt.chk', null, h('span', null, t), h('input', { type: 'checkbox', checked: !!settings[k], on: { change: (e: Event) => { saveSettings({ [k]: (e.target as HTMLInputElement).checked }); sfx('click'); } } })), pc = (n: number) => Math.round(n * 100) + ' %';
    el.append(h('div.board.wide', null, this.head('Ajustes'), h('div.cols3', null, h('section', null, h('h2', null, 'Imagen'), range('Distancia de visión', 'dist', 3, 12, 1, (n) => `${n * 16} bloques`), range('Campo de visión', 'fov', 60, 105, 1, (n) => n + '°'), range('Resolución', 'scale', 0.5, 1, 0.05, pc), range('Sombras', 'shadows', 0, 2, 1, (n) => ['sin', 'normales', 'altas'][n]!), check('Balanceo al andar', 'bob'), check('Nombres sobre los jugadores', 'names')), h('section', null, h('h2', null, 'Sonido'), range('General', 'master', 0, 1, 0.05, pc), range('Efectos', 'sfx', 0, 1, 0.05, pc), range('Música', 'music', 0, 1, 0.05, pc)), h('section', null, h('h2', null, 'Control'), range('Sensibilidad del ratón', 'sens', 0.2, 3, 0.05, (n) => n.toFixed(2)), check('Invertir eje vertical', 'invertY'), check('Correr siempre', 'autorun'), btn('Ver todos los controles', () => this.open('help'), 'alt')))));
  }
  private help(el: HTMLElement) {
    const K: [string, string][] = [['W A S D', 'moverse'], ['Ratón', 'mirar'], ['Espacio', 'saltar'], ['Mayús', 'agacharse (no caes de los bordes)'], ['R', 'alternar andar y correr'], ['Clic izquierdo', 'golpear, romper'], ['Clic derecho', 'usar, colocar, hablar, abrir'], ['1 a 9 o rueda', 'elegir objeto'], ['E', 'mochila, bloques y fabricación'], ['Q', 'soltar objeto'], ['V', 'cambiar de cámara'], ['T o Intro', 'chat'], ['G', 'gestos'], ['Tab', 'lista de jugadores'], ['M', 'minijuegos'], ['P', 'personaje y tienda'], ['N', 'amigos y grupo'], ['I', 'copiar invitación a la sala'], ['L', 'empezar partida (quien creó la sala)'], ['Y', 'aceptar una invitación'], ['Esc', 'menú']];
    el.append(h('div.board.wide', null, this.head('Controles'), h('dl.keymap', null, K.map(([a, b]) => h('div', null, h('dt', null, h('kbd', null, a)), h('dd', null, b)))), h('footer', null, btn('Entendido', () => this.close(), 'go', { autofocus: true }))));
  }

  // ------------------------------------------------------------ Otro jugador
  private player(el: HTMLElement, e: Ent) {
    const g = this.app.game, n = e.info.name, fr = this.friends.l.some((f) => f.name === n), act = (f: () => void) => () => { f(); this.close(); };
    el.append(h('div.board.small', null, this.head(n), h('p.fine', null, `Nivel ${e.info.level ?? 1}`), h('div.stack', null, btn('Ver perfil', () => this.open('profile', n), 'alt'), btn('Mensaje privado', () => { this.close(false); this.app.hud.openChat('', n); }, 'alt'), btn('Invitar a mi grupo', act(() => g.send({ t: 'party', op: 'invite', name: n })), 'alt'), !fr && btn('Añadir amigo', act(() => g.send({ t: 'friend', op: 'add', name: n })), 'go'), btn('Saludar', act(() => g.send({ t: 'emote', k: 0 })), 'alt'))));
  }

  // ------------------------------------------------------------ Resultado
  private end(el: HTMLElement, m: Extract<S2C, { t: 'end' }>) {
    const g = this.app.game, info = modeInfo(m.mode)!, priv = !!g.room?.priv, me = m.rows.find((r) => r.you), t0 = performance.now(), left = h('small'); el.classList.add(m.won ? 'won' : 'lost'); const look = (n: string) => [...this.app.hud.players.values()].find((e) => e.name === n)?.look;
    const top = m.rows.filter((r) => r.place <= 3).slice(0, 3), ord = [top[1], top[0], top[2]].filter(Boolean) as typeof top;
    put(el, [h('h1', null, me ? (m.won ? 'Victoria' : 'Derrota') : 'Fin de la partida'), h('p.sub', null, `${info.name}: ${m.title}`), h('div.podium', null, ord.map((r) => h('div.step.s' + r.place, null, look(r.name) && img(faceUrl(look(r.name)!), 'px face'), h('b', null, r.name), h('span', null, r.score), h('div.block', null, r.place)))), m.rows.length > 3 && h('ol.rest', null, m.rows.slice(3, 16).map((r) => h('li' + (r.you ? '.me' : ''), null, `${r.place}`, h('b', null, r.name), h('span', null, r.score)))), me && !m.practice ? h('p.gain', null, 'Ganas ', coin(me.coins)) : m.practice ? h('p.gain', null, 'Partida de práctica: no cuenta para tus estadísticas.') : null,
      h('div.rowb', null, priv ? btn('Seguir en la sala', () => this.close(), 'go huge', { autofocus: true }) : btn('Otra partida', () => g.send({ t: 'again' }), 'go huge', { autofocus: true }), btn('Volver a la plaza', () => g.send({ t: 'lobby' }), 'alt')), left]);
    const tick = () => { const s = Math.max(0, Math.ceil(m.left - (performance.now() - t0) / 1000)); left.textContent = priv ? `La revancha empieza a prepararse en ${s} s` : `Vuelves a la plaza en ${s} s`; }; tick(); const it = setInterval(tick, 500); this.onClose(() => clearInterval(it));
  }
}
