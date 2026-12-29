import { isPortal } from '../../../shared/blocks.ts';
import { itemDef } from '../../../shared/items.ts';
import { enchanted } from '../../../shared/enchants.ts';
import { modeInfo, TEAMS } from '../../../shared/modes.ts';
import { F, type C2S, type EntInfo, type S2C } from '../../../shared/protocol.ts';
import { sfx } from '../audio/audio.ts';
import { faceUrl } from '../engine/skins.ts';
import type { Game } from '../game/game.ts';
import { touch } from '../device.ts';
import { settings } from '../settings.ts';
import { btn, fill, h, img, face, levelOf, mmss, pix, rich } from './dom.ts';

export const EMOTES = ['Saludar', 'Celebrar', 'Bailar', 'Aplaudir', 'Sentarse', 'Señalar'];
type Ch = 'global' | 'room' | 'party' | 'pm';
const CH: Record<Ch | 'sys', [string, string]> = { global: ['Global', '#fff1d0'], room: ['Sala', '#a6e88a'], party: ['Grupo', '#8fc7ff'], pm: ['Privado', '#ffa6dc'], sys: ['', '#ffd98a'] };

/** Todo lo que se ve encima del mundo mientras se juega. */
export class Hud {
  readonly el = h('div#hud'); private g: Game; private bar = h('div.hotbar'); private hearts = h('div.hearts'); private foodEl = h('div.hearts.food'); private airEl = h('div.hearts.air'); private dream = h('div.dream'); private xpFill = h('i'); private xpNum = h('b'); private xpEl = h('div.xpbar', null, this.xpFill, this.xpNum); private flames = h('div.flames'); private warp = h('div.warp'); private lastFood = -1; private nameEl = h('div.itemname'); private act = h('div.actionbar', { role: 'status' }); private titleEl = h('div.title'); private timerEl = h('div.timer'); private side = h('aside.side'); private toasts = h('div.toasts', { role: 'status', 'aria-live': 'polite' }); private roomEl = h('div.roomtag'); private tab = h('div.tablist'); private hurt = h('div.hurt'); private hint = h('div.clickhint', null, h('b', null, 'Haz clic para jugar'), h('span', null, 'Esc abre el menú')); private vote = h('div.vote'); private emo = h('div.emobar'); private stat = h('div.netstat'); private keys = h('div.keys'); private cross = h('div.cross');
  readonly chat = h('section.chat'); private log = h('div.log', { role: 'log' }); private input = h('input', { type: 'text', maxLength: 200, autocomplete: 'off', spellcheck: false, 'aria-label': 'Mensaje' }) as HTMLInputElement; private chLabel = btn('Global', () => this.cycle(), 'ch') as HTMLElement; private form = h('form.say'); chatOpen = false; private ch: Ch = 'global'; private pm = ''; private hist: string[] = []; private histAt = -1;
  players = new Map<number, EntInfo>(); online = 0; private timers: { nm?: number; act?: number; ti?: number } = {}; private tEnd = 0; private tLabel = ''; private tUp = 0; private voting = false; emoting = false; private fps = 60; private shown = ''; private count = 0; inParty = false; onChat: (open: boolean) => void = () => {}; onOpen: (k: 'modes' | 'share') => void = () => {}; private lastTick = 0; private inGate = false; /** Recién llegado por un portal: no vuelve a cargarse hasta salir de él. */ private landed = false;
  constructor(g: Game) {
    this.g = g; this.el.id = 'hud'; this.form.append(this.chLabel, this.input, h('button.send', { type: 'submit' }, 'Enviar')); this.chat.append(this.log, this.form);
    this.el.append(this.warp, this.flames, this.hurt, this.cross, this.roomEl, this.timerEl, this.side, this.titleEl, this.act, this.chat, h('div.dock', null, this.nameEl, this.airEl, h('div.vitals', null, this.hearts, this.foodEl), this.xpEl, this.bar), this.emo, this.vote, this.toasts, this.tab, this.keys, this.stat, this.hint, this.dream);
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.submit(); }); this.input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.closeChat(); else if (e.key === 'Tab') { e.preventDefault(); this.cycle(); } else if (e.key === 'ArrowUp' && this.hist.length) { e.preventDefault(); this.histAt = Math.min(this.hist.length - 1, this.histAt + 1); this.input.value = this.hist[this.histAt]!; } });
    fill(this.emo, EMOTES.map((n, i) => h('div', null, h('kbd', null, i + 1), n)));
  }
  /** Al cambiar entre dedo y ratón se redibuja lo que nombra teclas. */
  retouch() { this.roomTag(); this.drawKeys(); this.drawBar(); }
  get mode() { return this.g.room?.mode; }

  // ------------------------------------------------------------ Mensajes del servidor
  msg(m: S2C) {
    switch (m.t) {
      case 'hello': this.online = m.online; break;
      case 'online': this.online = m.n; this.roomTag(); break;
      case 'room': this.players = new Map(m.r.ents.map((e) => [e.id, { ...e }])); this.side.classList.remove('on'); this.timerEl.classList.remove('on'); this.tEnd = this.tUp = 0; this.titleEl.classList.remove('on'); this.voting = false; this.vote.classList.remove('on'); this.act.classList.remove('on'); this.count = 0; this.lastFood = -1; this.landed = true; this.inGate = false; this.warp.classList.remove('on'); this.el.classList.remove('hunger'); if (m.r.mode !== 'solo') this.xpEl.classList.remove('on'); if (this.ch !== 'party' && this.ch !== 'pm') this.setCh(m.r.mode === 'lobby' || m.r.mode === 'solo' ? 'global' : 'room'); this.roomTag(); this.drawKeys(); this.drawBar(); break;
      case 'join': this.players.set(m.e.id, { ...m.e }); this.roomTag(); break;
      case 'leave': this.players.delete(m.id); this.roomTag(); break;
      case 'ent': { const e = this.players.get(m.id); if (e) { Object.assign(e, m.p); this.roomTag(); } break; }
      case 'state': this.count = m.state === 'countdown' ? performance.now() + (m.left ?? 0) * 1000 : 0; this.roomTag(); this.drawKeys(); break;
      case 'dream': this.dream.classList.remove('go'); void this.dream.offsetWidth; this.dream.classList.add('go'); break;
      case 'hp': this.drawHearts(m.hp, m.abs); this.drawFood(m.food ?? -1, m.air ?? 10); this.flames.classList.toggle('on', !!m.fire && m.hp > 0); this.xpEl.classList.toggle('on', m.lv !== undefined); if (m.lv !== undefined) { this.xpFill.style.setProperty('--v', String(m.xp ?? 0)); this.xpNum.textContent = m.lv ? String(m.lv) : ''; } if (m.hurt) { this.hurt.classList.remove('go'); void this.hurt.offsetWidth; this.hurt.classList.add('go'); } break;
      case 'inv': this.drawBar(); break;
      case 'slot': this.drawBar(); this.showName(); break;
      case 'caps': this.drawKeys(); this.el.classList.toggle('pvp', m.pvp); break;
      case 'spectate': this.el.classList.toggle('spec', m.on); this.drawBar(); this.drawKeys(); break;
      case 'title': this.title(m.a, m.b, m.c, m.ms); break;
      case 'bar': this.action(m.text); break;
      case 'side': this.side.classList.toggle('on', !!m.s); if (m.s) fill(this.side, h('h2', null, m.s.title), m.s.lines.map((l) => h('p', null, l ? rich(l) : '\u00a0'))); break;
      case 'timer': this.tLabel = m.label; if (m.left < 0) { this.tEnd = this.tUp = 0; this.timerEl.classList.remove('on'); } else if (m.up) { this.tUp = performance.now() - m.left * 1000; this.tEnd = 0; } else { this.tEnd = performance.now() + m.left * 1000; this.tUp = 0; } break;
      case 'vote': this.voting = m.on; this.vote.classList.toggle('on', m.on); if (m.on) fill(this.vote, h('p', null, 'Puntúa la obra de ', h('b', null, m.who ?? '')), h('div.stars', null, [1, 2, 3, 4, 5].map((n) => h('div.star', null, img(pix('star')), h('kbd', null, n))))); break;
      case 'chat': this.line(m); break;
      case 'toast': this.toast(m.m, m.k, m.act); break;
      case 'party': this.inParty = m.l.length > 0; if (!this.inParty && this.ch === 'party') this.setCh('global'); break;
      case 'die': if (m.id === this.g.room?.you) this.drawHearts(0, 0); break;
    }
  }
  castVote(n: number): boolean { if (!this.voting || n < 1 || n > 5) return false; this.g.send({ t: 'vote', n }); [...this.vote.querySelectorAll('.star')].forEach((s, i) => s.classList.toggle('lit', i < n)); return true; }

  // ------------------------------------------------------------ Piezas
  private drawHearts(hp: number, abs: number) { const l: HTMLElement[] = [], add = (k: string, half: boolean) => { const e = h('span.heart' + (half ? '.half' : ''), null, img(pix('empty')), k !== 'empty' && img(pix(k), 'px top')); l.push(e); }; for (let i = 0; i < 10; i++) add(hp > i * 2 ? 'heart' : 'empty', hp > i * 2 && hp < i * 2 + 1.5); for (let i = 0; i < abs / 2; i++) add('gold', abs < i * 2 + 1.5); fill(this.hearts, l); this.hearts.classList.toggle('low', hp > 0 && hp <= 6); }
  /** Muslos y burbujas: solo en los modos con hambre. */
  private drawFood(food: number, air: number) {
    this.el.classList.toggle('hunger', food >= 0); if (food < 0) return; const row = (el: HTMLElement, n: number, full: string, none: string | null) => { const l: HTMLElement[] = []; for (let i = 9; i >= 0; i--) { const v = n - i * 2, e = h('span.heart' + (v === 1 ? '.half' : ''), null, none && img(pix(none)), v > 0 && img(pix(full), 'px top')); l.push(e); } fill(el, l); };
    if (food !== this.lastFood) { row(this.foodEl, food, 'meat', 'nomeat'); this.foodEl.classList.toggle('low', food <= 4); this.lastFood = food; } this.airEl.classList.toggle('on', air < 10); if (air < 10) row(this.airEl, Math.ceil(air * 2), 'bubble', null);
  }
  drawBar() {
    const s = this.g.inv.slice(0, 9); fill(this.bar, s.map((q, i) => h('div.slot' + (i === this.g.slot ? '.on' : ''), null, h('i', null, i + 1), face(q))), touch.on && this.mode !== 'lobby' && this.mode !== 'parkour' && h('div.slot.bagb', { role: 'button', 'aria-label': 'Mochila' }, img(pix('bag'))));
    const a = itemDef(this.g.armor); this.hearts.dataset.armor = a ? a.name : ''; this.el.classList.toggle('noinv', this.g.spec || (!this.g.inv.some(Boolean) && this.g.food < 0)); this.el.classList.toggle('peace', !this.g.caps.pvp && this.g.hp >= 20 && this.g.food < 0);
  }
  private showName() { const d = itemDef(this.g.held); if (!d) { this.nameEl.classList.remove('on'); return; } this.nameEl.textContent = d.name; this.nameEl.style.color = enchanted(this.g.inv[this.g.slot]) ? '#d9b8ff' : ''; this.nameEl.classList.add('on'); clearTimeout(this.timers.nm); this.timers.nm = window.setTimeout(() => this.nameEl.classList.remove('on'), 1500); }
  action(t: string) { this.act.textContent = t; this.act.classList.add('on'); clearTimeout(this.timers.act); this.timers.act = window.setTimeout(() => this.act.classList.remove('on'), 2600); }
  title(a: string, b = '', c = '#ffffff', ms = 2500) { fill(this.titleEl, h('strong', { style: `color:${/^#[0-9a-f]+$/i.test(c) ? c : '#fff'}` }, a), b && h('span', null, b)); this.titleEl.classList.remove('on'); void this.titleEl.offsetWidth; this.titleEl.classList.add('on'); clearTimeout(this.timers.ti); this.timers.ti = window.setTimeout(() => this.titleEl.classList.remove('on'), ms); }
  toast(t: string, k: string = 'info', act?: { label: string; send: C2S }) {
    const e = h('div.toast.' + k, null, k === 'coin' && img(pix('coin')), h('span', null, t)); if (act) e.append(h('div.acts', null, btn(act.label, () => { this.g.send(act.send); e.remove(); }), !touch.on && h('small', null, 'tecla ', h('kbd', null, 'Y')))); if (act) { e.dataset.act = '1'; (e as unknown as { go: () => void }).go = () => { this.g.send(act.send); e.remove(); }; }
    this.toasts.append(e); while (this.toasts.children.length > 5) this.toasts.firstChild!.remove(); sfx(k === 'err' ? 'no' : k === 'coin' ? 'coin' : 'toast', undefined, 0, 0.4); setTimeout(() => { e.classList.add('bye'); setTimeout(() => e.remove(), 300); }, act ? 14000 : 4200);
  }
  /** Tecla Y: acepta la invitación más reciente sin soltar el ratón. */
  accept(): boolean { const l = [...this.toasts.querySelectorAll<HTMLElement>('[data-act]')], e = l[l.length - 1]; if (!e) return false; (e as unknown as { go: () => void }).go(); sfx('click'); return true; }
  private roomTag() {
    const r = this.g.room; if (!r) return; if (r.mode === 'solo') { fill(this.roomEl); return; } const act = [...this.players.values()].filter((e) => e.kind === 'player' && !e.spec).length, m = modeInfo(r.mode), st = this.g.state;
    if (!m) { fill(this.roomEl, h('p.where', null, 'Plaza central'), h('p', null, `${act} aquí, ${this.online} en línea`), touch.on && btn('Minijuegos', () => this.onOpen('modes'), 'mini go')); return; }
    const wait = st === 'waiting' || st === 'countdown', host = r.host === this.g.me?.name;
    if (!wait) { fill(this.roomEl); return; }
    fill(this.roomEl, h('p.where', { style: `color:${m.accent}` }, m.name, r.variant && m.variants ? ` ${m.variants.find((v) => v.id === r.variant)?.name.toLowerCase() ?? ''}` : ''), h('p', null, h('b', null, `${act}/${r.max}`), ' jugadores', act < r.min ? ` (hacen falta ${r.min})` : ''), h('p.code', null, 'Código ', h('b', null, r.code), !touch.on && [h('kbd', null, 'I'), ' copiar enlace']), touch.on && h('div.rowb', null, btn('Invitar', () => this.onOpen('share'), 'mini'), host && btn(act < r.min ? 'Practicar' : 'Empezar', () => this.g.send({ t: 'start' }), 'mini go')), !touch.on && host && h('p', null, h('kbd', null, 'L'), act < r.min ? ' practicar sin premio' : ' empezar ya'), h('ol', null, m.how.map((q) => h('li', null, q))));
  }
  private drawKeys() {
    const g = this.g, lobby = this.mode === 'lobby', k: [string, string][] = []; if (g.spec) k.push(['Espacio / Mayús', 'subir y bajar']); if (lobby) k.push(['M', 'minijuegos'], ['P', 'personaje'], ['N', 'amigos']); if (g.caps.build || this.mode === 'survival' || this.mode === 'skywars') k.push(['E', g.caps.creative ? 'bloques' : 'mochila']); if (this.mode === 'solo') k.push(['Clic der.', 'usar'], ['Ctrl', 'correr']); if (g.caps.fly && !g.spec) k.push(['Espacio ×2', 'volar']); if (g.caps.djump > 0) k.push(['Espacio en el aire', `salto extra (${g.caps.djump})`]); k.push(['T', 'chat'], ['G', 'gestos']); if (this.mode !== 'solo') k.push(['Tab', 'jugadores']); else k.push(['Esc', 'pausa']); fill(this.keys, k.map(([a, b]) => h('span', null, h('kbd', null, a), b)));
  }
  showTab(on: boolean) {
    this.tab.classList.toggle('on', on); if (!on) return; const l = [...this.players.values()].filter((e) => e.kind === 'player').sort((a, b) => Number(!!a.spec) - Number(!!b.spec) || (a.team ?? -1) - (b.team ?? -1) || a.name.localeCompare(b.name));
    fill(this.tab, h('h2', null, this.mode === 'lobby' ? 'En la plaza' : modeInfo(this.mode ?? '')?.name ?? '', h('small', null, `${l.length} ${l.length === 1 ? "jugador" : "jugadores"}, ${this.online} en línea`)), h('div.cols', null, l.map((e) => h('div' + (e.spec ? '.ghost' : ''), null, e.look && img(faceUrl(e.look)), h('span', { style: e.team !== undefined && e.team >= 0 ? `color:${TEAMS[e.team]?.hex}` : '' }, e.name), h('small', null, e.away ? 'sin conexión' : e.spec ? 'mira' : `nv ${e.level ?? levelOf(0)}`)))));
  }
  showEmotes(on: boolean) { this.emoting = on; this.emo.classList.toggle('on', on); }
  get tabOn() { return this.tab.classList.contains('on'); }

  // ------------------------------------------------------------ Chat
  private line(m: Extract<S2C, { t: 'chat' }>) {
    const me = this.g.me?.name, [n, col] = CH[m.ch], mine = m.from === me, who = m.ch === 'pm' ? (mine ? `a ${m.to}` : m.from!) : m.from;
    const e = h('p', { style: `color:${m.c && /^#[0-9a-f]+$/i.test(m.c) ? m.c : m.ch === 'sys' ? CH.sys[1] : '#fff'}` }, n && h('i', { style: `color:${col}` }, n), who && h('button.from', { type: 'button', style: `color:${col}`, title: 'Escribir en privado', on: { click: () => { const o = m.ch === 'pm' && mine ? m.to! : m.from!; if (o !== me) { this.pm = o; this.setCh('pm'); this.input.focus(); } } } }, who), who ? ' ' : '', m.m);
    this.log.append(e); while (this.log.children.length > 90) this.log.firstChild!.remove(); this.log.scrollTop = 1e6; setTimeout(() => e.classList.add('old'), 9000); if (m.ch === 'pm' && !mine) { sfx('msg'); if (!this.pm) this.pm = m.from!; } else if (m.ch !== 'sys' && !mine) sfx('msg', undefined, 0, 0.2);
  }
  private setCh(c: Ch) { this.ch = c; this.chLabel.textContent = c === 'pm' ? `A ${this.pm}` : CH[c][0]; (this.chLabel as HTMLElement).style.color = CH[c][1]; }
  private cycle() { const l: Ch[] = this.mode === 'lobby' || this.mode === 'solo' ? ['global'] : ['room', 'global']; if (this.inParty) l.push('party'); if (this.pm) l.push('pm'); this.setCh(l[(l.indexOf(this.ch) + 1) % l.length]!); this.input.focus(); }
  openChat(text = '', to?: string) { if (to) { this.pm = to; this.setCh('pm'); } this.chatOpen = true; this.el.classList.add('chatting'); this.input.value = text; this.histAt = -1; this.onChat(true); this.input.focus(); this.input.placeholder = touch.on ? 'Escribe un mensaje' : 'Tab cambia de canal, /w nombre mensaje'; this.log.scrollTop = 1e6; }
  closeChat() { if (!this.chatOpen) return; this.chatOpen = false; this.el.classList.remove('chatting'); this.input.blur(); this.onChat(false); }
  private submit() {
    const t = this.input.value.trim(); if (!t) { this.closeChat(); return; } this.hist.unshift(t); this.hist.length = Math.min(20, this.hist.length); let ch = this.ch, to = this.pm, m = t; const c = /^\/(\w+)\s*(.*)$/.exec(t);
    if (c) { const [, k, r] = c, w = /^(\S+)\s+(.+)$/.exec(r!); if ((k === 'w' || k === 'msg' || k === 'tell') && w) { ch = 'pm'; to = this.pm = w[1]!; m = w[2]!; } else if (k === 'g') { ch = 'global'; m = r!; } else if (k === 'p') { ch = 'party'; m = r!; } else if (k === 'lobby') { this.g.send({ t: 'lobby' }); this.closeChat(); return; } else { this.toast('Órdenes: /w nombre mensaje, /g global, /p grupo, /lobby', 'info'); return; } }
    if (m) this.g.send({ t: 'chat', ch, to, m }); this.closeChat();
  }

  // ------------------------------------------------------------ Cada fotograma
  frame(dt: number, playing: boolean) {
    const g = this.g, n = performance.now(); this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.05; const free = playing && g.ctl.enabled; this.hint.classList.toggle('on', playing && !touch.on && !this.chatOpen && !(free && (g.ctl.locked || g.ctl.virtual)));
    let t = ''; if (this.count > n && (g.state === 'countdown')) t = `Empieza en|${Math.ceil((this.count - n) / 1000)}`; else if (this.tEnd > n) t = `${this.tLabel}|${mmss((this.tEnd - n) / 1000)}`; else if (this.tUp) { const s = (n - this.tUp) / 1000; t = `${this.tLabel}|${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}.${Math.floor(s * 10) % 10}`; }
    if (t !== this.shown) { this.shown = t; this.timerEl.classList.toggle('on', !!t); if (t) { const [a, b] = t.split('|'); fill(this.timerEl, h('small', null, a!), h('b', null, b!)); } }
    if (n - this.lastTick > 1000) { this.lastTick = n; this.stat.textContent = `${Math.round(this.fps)} fps  ${Math.round(g.net.rtt)} ms`; if (this.tabOn) this.showTab(true); }
    const b = g.b, w = g.world, gate = !!w && playing && (isPortal(w.get(Math.floor(b.x), Math.floor(b.y + 0.2), Math.floor(b.z))) || isPortal(w.get(Math.floor(b.x), Math.floor(b.y + 1.2), Math.floor(b.z)))); if (!gate) this.landed = false; if (gate !== this.inGate) { this.inGate = gate; this.warp.classList.toggle('on', gate && !this.landed); }
    const e = g.target.ent; this.cross.classList.toggle('aim', !!e && !(e.flags & F.HIDDEN)); this.cross.style.display = g.persp && !g.spec ? 'none' : ''; void settings;
  }
}
