import { randomInt } from 'node:crypto';
import { promisify } from 'node:util';
import { deflateRaw } from 'node:zlib';
import type { WebSocket } from 'ws';
import type { Look } from '../shared/cosmetics.ts';
import { isGame, modeInfo, type GameId } from '../shared/modes.ts';
import { decodeMove, type C2S, type Me, type RoomRow, type S2C } from '../shared/protocol.ts';
import { UserError, type Accounts, type MatchRow } from './accounts.ts';
import { config } from './config.ts';
import { GAMES, Lobby } from './games/index.ts';
import type { Room, RoomHost, SoloState } from './room.ts';
import { Solo } from './games/solo.ts';
import { Session } from './session.ts';

export interface Party { leader: Session; members: Session[] }
const MAX_PARTY = 8, MAX_SOLO = 40, pack = promisify(deflateRaw);

/** Presencia, salas, emparejamiento, chat, grupos y amigos. */
export class Hub implements RoomHost {
  readonly acc: Accounts;
  readonly sessions = new Map<number, Session>();
  readonly rooms = new Map<string, Room>();
  private readonly watchers = new Set<Session>();
  private dirty = false; private lastOnline = -1; private seq = 0;
  private loop: ReturnType<typeof setInterval>;
  constructor(acc: Accounts) { this.acc = acc; this.loop = setInterval(() => this.tick(), 50); }
  /** Cierra el juego: antes de soltar a nadie, cada mundo de Supervivencia queda guardado. */
  async stop() { clearInterval(this.loop); for (const r of this.rooms.values()) if (r instanceof Solo) void r.save(); await Promise.allSettled(this.saving.values()); this.bye(); }
  private bye() { for (const s of this.sessions.values()) s.ws?.close(1012, 'reinicio'); }

  // ------------------------------------------------------------ Supervivencia en solitario
  private readonly saving = new Map<number, Promise<void>>(); private readonly opening = new Set<number>();
  /** Los guardados de una misma cuenta van en fila: nunca se pisa uno nuevo con otro viejo. */
  saveWorld(uid: number, data: Uint8Array | null, state: SoloState, nether?: Uint8Array | null): Promise<void> {
    const json = JSON.stringify(state), day = state.day, s = this.sessions.get(uid); if (s) { s.me.solo = day; s.send({ t: 'me', me: { solo: day } }); }
    const job = (this.saving.get(uid) ?? Promise.resolve()).catch(() => {}).then(async () => this.acc.saveWorld(uid, data && await pack(data, { level: 3 }), json, day, nether && await pack(nether, { level: 3 })));
    this.saving.set(uid, job); void job.catch(() => {}).then(() => { if (this.saving.get(uid) === job) this.saving.delete(uid); }); return job;
  }
  goal(s: Session, id: string, coins: number) { this.acc.goal(s.uid, id, coins).then((n) => { if (n === null) return; s.me.coins = n; s.me.xp += coins; s.send({ t: 'me', me: { coins: n, xp: s.me.xp } }); s.send({ t: 'toast', m: `Logro: +${coins} monedas`, k: 'coin' }); }).catch((e) => console.error('[logro]', e)); }
  /** Abre el mundo de la cuenta o, si se pide o no hay ninguno, crea otro. */
  private async solo(s: Session, fresh: boolean) {
    if (this.roomOf(s)?.mode === 'solo' && !fresh) return; if (this.opening.has(s.uid)) return; this.opening.add(s.uid);
    try {
      if (this.roomOf(s)?.mode === 'solo') this.toLobby(s);
      if ([...this.rooms.values()].filter((r) => r.mode === 'solo' && !r.closed).length >= MAX_SOLO) throw new UserError('Ahora mismo hay demasiados mundos abiertos. Prueba en un rato.');
      await this.saving.get(s.uid)?.catch(() => {}); const saved = fresh ? null : await this.acc.world(s.uid); if (!s.online || this.sessions.get(s.uid) !== s) return;
      const id = (++this.seq).toString(36) + this.code(), r = new Solo(this, { id, code: id.slice(-5), priv: true, host: s.name, solo: { uid: s.uid, seed: saved?.state.seed ?? randomInt(1, 2 ** 31), saved: saved ?? undefined } });
      this.rooms.set(r.id, r); this.enter(r, [s]);
    } finally { this.opening.delete(s.uid); }
  }

  // ------------------------------------------------------------ Conexiones
  get online() { let n = 0; for (const s of this.sessions.values()) if (s.online) n++; return n; }
  connect(ws: WebSocket, me: Me) {
    let s = this.sessions.get(me.id);
    if (s) {
      if (s.ws) { const old = s.ws; s.ws = null; try { old.send(JSON.stringify({ t: 'kicked', why: 'Has entrado desde otra ventana.' } satisfies S2C)); old.close(4001, 'otra ventana'); } catch { /* ya cerrada */ } }
      s.me = me;
    } else this.sessions.set(me.id, (s = new Session(me)));
    const ses = s, back = !!ses.player && this.rooms.has(this.roomOf(ses)?.id ?? '');
    ses.ws = ws; ses.lostAt = 0;
    ses.send({ t: 'hello', me: ses.me, online: this.online });
    if (back) this.roomOf(ses)!.reattach(ses.player!); else this.toLobby(ses);
    this.pushFriends(ses); this.notifyFriends(ses); this.pushParty(ses.party);
    ws.on('message', (data, bin) => {
      if (ses.ws !== ws) return;
      if (!ses.msgs.take()) { if (++ses.dropped > 400) ws.close(4008, 'demasiados mensajes'); return; }
      const buf = data as Buffer;
      try {
        if (bin) { const m = decodeMove(buf); if (m && ses.player) this.roomOf(ses)?.onMove(ses.player, m); return; }
        if (buf.length > 2000) return;
        const m = JSON.parse(buf.toString()) as C2S;
        if (m && typeof m === 'object' && typeof m.t === 'string') this.handle(ses, m);
      } catch (e) { if (!(e instanceof SyntaxError)) console.error('[ws]', e); }
    });
    ws.on('close', () => { if (ses.ws === ws) this.lost(ses); });
    ws.on('error', () => ws.terminate());
  }
  private lost(s: Session) {
    s.ws = null; s.lostAt = Date.now(); this.watchers.delete(s);
    if (s.player) this.roomOf(s)?.detach(s.player);
    this.notifyFriends(s); this.pushParty(s.party);
  }
  private roomOf(s: Session): Room | null { for (const r of this.rooms.values()) if (s.player && r.players.get(s.player.id) === s.player) return r; return null; }

  private tick() {
    const now = Date.now();
    for (const r of [...this.rooms.values()]) {
      try { r.tick(now); } catch (e) { // Un fallo en una sala no tumba al resto.
        console.error(`[sala ${r.id} ${r.mode}]`, e); for (const p of r.list) this.toLobby(p.s); this.destroy(r); continue;
      }
      if (!r.players.size) { r.emptyAt ||= now; if (now - r.emptyAt > 3000) this.destroy(r); } else r.emptyAt = 0;
    }
    for (const s of this.sessions.values()) if (!s.ws && !s.player && now - s.lostAt > 60_000) { this.leaveParty(s); this.sessions.delete(s.uid); }
    if (++this.seq % 20 === 0) {
      const n = this.online; if (n !== this.lastOnline) { this.lastOnline = n; this.all({ t: 'online', n }); }
      if (this.dirty) { this.dirty = false; const m = this.list(); for (const s of this.watchers) s.send(m); }
    }
  }
  private all(m: S2C) { const d = JSON.stringify(m); for (const s of this.sessions.values()) s.raw(d); }

  // ------------------------------------------------------------ Salas
  changed() { this.dirty = true; }
  counts() { const c: Record<string, number> = {}; for (const r of this.rooms.values()) if (r.mode !== 'lobby') c[r.mode] = (c[r.mode] ?? 0) + r.active.length; return c; }
  private list(): S2C {
    const l: RoomRow[] = []; for (const r of this.rooms.values()) if (r.mode !== 'lobby' && !r.priv && !r.closed && r.players.size) l.push({ id: r.id, mode: r.mode, state: r.state, n: r.active.length, max: r.max, host: r.host, variant: r.variant, specs: r.players.size - r.active.length });
    return { t: 'rooms', l, online: this.online, per: this.counts() };
  }
  destroy(r: Room) { r.closed = true; this.rooms.delete(r.id); this.changed(); }
  private code() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; for (;;) { let c = ''; for (let i = 0; i < 5; i++) c += A[Math.floor(Math.random() * A.length)]; if (![...this.rooms.values()].some((r) => r.code === c)) return c; } }
  private make(mode: GameId, host: string, priv: boolean, variant?: string, code = this.code()): Room {
    if (this.rooms.size > 120) throw new UserError('El servidor está al límite de salas. Prueba en un momento.');
    const info = modeInfo(mode)!, v = info.variants?.some((q) => q.id === variant) ? variant : info.variants?.[0]?.id;
    const r = new GAMES[mode](this, { id: (++this.seq).toString(36) + code, code, priv, host, variant: v }); this.rooms.set(r.id, r); return r;
  }
  toLobby(s: Session) {
    this.exit(s);
    let r = [...this.rooms.values()].find((q) => q.mode === 'lobby' && !q.canJoin(false));
    if (!r) { r = new Lobby(this, { id: 'lobby' + ++this.seq, code: '', priv: false, host: '' }); this.rooms.set(r.id, r); }
    r.join(s); if (!s.ws) { s.player!.away = true; }
  }
  private exit(s: Session) { const r = this.roomOf(s); if (r) r.leave(s.player!); s.player = null; }
  /** El grupo viaja con quien lo dirige. */
  private crew(s: Session): Session[] { return s.party && s.party.leader === s ? s.party.members.filter((m) => m.online) : [s]; }
  private enter(r: Room, who: Session[], spec = false) {
    const err = r.canJoin(spec); if (err) throw new UserError(err);
    if (!spec && r.active.length + who.length > r.max) throw new UserError('No hay sitio para todo tu grupo en esa sala.');
    for (const s of who) { this.exit(s); r.join(s, spec); }
    for (const s of who) this.notifyFriends(s);
  }
  private quick(s: Session, mode: GameId, variant?: string) {
    const who = this.crew(s), info = modeInfo(mode)!; if (who.length > info.max) throw new UserError(`Tu grupo es demasiado grande para ${info.name} (máx. ${info.max}).`);
    const here = this.roomOf(s), v = info.variants ? info.variants.some((q) => q.id === variant) ? variant : info.variants[0]!.id : undefined;
    const r = [...this.rooms.values()].filter((q) => q.mode === mode && !q.priv && q !== here && !q.canJoin(false) && q.variant === v && q.active.length + who.length <= q.max).sort((a, b) => b.active.length - a.active.length)[0];
    this.enter(r ?? this.make(mode, s.name, false, v), who);
  }
  rematch(old: Room) {
    old.closed = true; const n = this.make(old.mode as GameId, old.host, true, old.variant, old.code);
    for (const p of [...old.players.values()]) { const was = old.roster.has(p.s.uid) || !p.spec; this.exit(p.s); if (p.s.online) n.join(p.s, !was || !!n.canJoin(false)); }
    this.destroy(old);
  }
  async saveMatch(id: string, mode: string, secs: number, rows: MatchRow[]) { return this.acc.saveMatch(id, mode, secs, rows); }
  async saveParkour(s: Session, course: string, ms: number) {
    try {
      const r = await this.acc.parkour(s.uid, course, ms);
      if (r.coins !== undefined) { const gain = r.coins - s.me.coins; s.me.coins = r.coins; s.send({ t: 'me', me: { coins: r.coins } }); s.send({ t: 'toast', m: `Primera vez que lo completas: +${gain} monedas`, k: 'coin' }); }
      return r;
    } catch (e) { console.error('[parkour]', e); return null; }
  }
  daily(s: Session) {
    this.acc.daily(s.uid).then((r) => {
      if ('got' in r) { s.me.coins = r.coins; s.send({ t: 'me', me: { coins: r.coins } }); s.send({ t: 'toast', m: `Cofre diario: +${r.got} monedas`, k: 'coin' }); s.send({ t: 'snd', k: 'coin' }); }
      else s.send({ t: 'toast', m: `Vuelve en ${Math.floor(r.wait / 3600)} h ${Math.ceil(r.wait % 3600 / 60)} min`, k: 'info' });
    }).catch((e) => console.error('[daily]', e));
  }
  /** Cambios hechos por la API REST que la gente de la sala debe ver. */
  lookChanged(uid: number, look: Look) { const s = this.sessions.get(uid); if (!s) return; s.me.look = look; if (s.player) this.roomOf(s)?.cast({ t: 'ent', id: s.player.id, p: { look } }); }
  bought(uid: number, coins: number, item: string) { const s = this.sessions.get(uid); if (s) { s.me.coins = coins; s.me.owned.push(item); } }
  kick(uid: number) { this.sessions.get(uid)?.ws?.close(4003, 'sesión cerrada'); }

  // ------------------------------------------------------------ Mensajes
  private handle(s: Session, m: C2S) {
    const social = m.t === 'quick' || m.t === 'create' || m.t === 'enter' || m.t === 'lobby' || m.t === 'again';
    if (social && !s.heavy.take()) { s.send({ t: 'toast', m: 'Más despacio, por favor.', k: 'err' }); return; }
    try {
      switch (m.t) {
        case 'quick': case 'create': if (m.mode === 'solo') { void this.solo(s, m.t === 'quick' && m.variant === 'new').catch((e) => this.fail(s, e)); return; }
          if (m.t === 'quick') { if (isGame(m.mode)) this.quick(s, m.mode, m.variant); return; }
          if (isGame(m.mode)) { const who = this.crew(s), i = modeInfo(m.mode)!; if (who.length > i.max) throw new UserError('Tu grupo no cabe en este minijuego.'); this.enter(this.make(m.mode, s.name, m.priv === true, m.variant), who); } return;
        case 'enter': {
          const code = typeof m.code === 'string' ? m.code.trim().toUpperCase() : '';
          const r = code ? [...this.rooms.values()].find((q) => q.code === code && !q.closed) : typeof m.id === 'string' ? this.rooms.get(m.id) : undefined;
          if (!r || r.mode === 'lobby' || (!code && r.priv)) throw new UserError(code ? `No hay ninguna sala con el código ${code.slice(0, 8)}.` : 'Esa sala ya no existe.');
          if (this.roomOf(s) === r) return; this.enter(r, m.spec ? [s] : this.crew(s), m.spec === true); return;
        }
        case 'lobby': { const r = this.roomOf(s); if (r?.mode !== 'lobby') { this.toLobby(s); this.notifyFriends(s); } return; }
        case 'again': { const r = this.roomOf(s); if (r && isGame(r.mode)) { if (r.priv) return; this.quick(s, r.mode, r.variant); } return; }
        case 'start': if (s.player) this.roomOf(s)?.forceStart(s.player); return;
        case 'rooms': this.watchers.add(s); s.send(this.list()); return;
        case 'chat': this.chat(s, m); return;
        case 'friend': case 'party': case 'invite': if (!s.social.take()) throw new UserError('Más despacio, por favor.'); if (m.t === 'friend') void this.friend(s, m).catch((e) => this.fail(s, e)); else if (m.t === 'party') this.partyOp(s, m); else this.invite(s, m.name); return;
        case 'ping': s.send({ t: 'pong', n: Number(m.n) || 0 }); return;
        case 'spec': return;
        default: if (s.player) this.roomOf(s)?.handle(s.player, m);
      }
    } catch (e) { this.fail(s, e); }
  }
  private fail(s: Session, e: unknown) { if (e instanceof UserError) s.send({ t: 'toast', m: e.message, k: 'err' }); else { console.error('[hub]', e); s.send({ t: 'toast', m: 'Algo ha fallado en el servidor.', k: 'err' }); } }
  private find(name: unknown): Session | null { if (typeof name !== 'string') return null; const k = name.toLowerCase(); for (const s of this.sessions.values()) if (s.online && s.name.toLowerCase() === k) return s; return null; }

  private chat(s: Session, m: Extract<C2S, { t: 'chat' }>) {
    if (typeof m.m !== 'string') return;
    // eslint-disable-next-line no-control-regex
    const text = m.m.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200); if (!text) return;
    if (!s.chat.take()) throw new UserError('Estás escribiendo demasiado rápido.');
    if (text === s.lastChat && text.length > 3) throw new UserError('No repitas el mismo mensaje.'); s.lastChat = text;
    const out = { t: 'chat', from: s.name, m: text } as const, r = this.roomOf(s);
    if (m.ch === 'pm') { const to = this.find(m.to); if (!to) throw new UserError('Ese jugador no está conectado.'); if (to === s) return; const d: S2C = { ...out, ch: 'pm', to: to.name }; to.send(d); s.send(d); }
    else if (m.ch === 'party') { if (!s.party) throw new UserError('No estás en ningún grupo.'); for (const q of s.party.members) q.send({ ...out, ch: 'party' }); }
    else if (m.ch === 'room' && r && r.mode !== 'lobby') { const ghost = s.player!.spec && r.state === 'playing', c = ghost ? '#9aa3b2' : undefined; for (const p of r.players.values()) if (!ghost || p.spec) p.send({ ...out, ch: 'room', c }); }
    else this.all({ ...out, ch: 'global' });
  }

  // ------------------------------------------------------------ Grupos e invitaciones
  private pushParty(p: Party | null) { if (p) { const m: S2C = { t: 'party', leader: p.leader.name, l: p.members.map((s) => ({ name: s.name, online: s.online })) }; for (const s of p.members) s.send(m); } }
  private leaveParty(s: Session) {
    const p = s.party; if (!p) return; p.members = p.members.filter((q) => q !== s); s.party = null; s.send({ t: 'party', leader: '', l: [] });
    if (p.members.length < 2) { for (const q of p.members) { q.party = null; q.send({ t: 'party', leader: '', l: [] }); q.send({ t: 'toast', m: 'El grupo se ha disuelto.', k: 'info' }); } return; }
    if (p.leader === s) p.leader = p.members[0]!; this.pushParty(p);
  }
  private partyOp(s: Session, m: Extract<C2S, { t: 'party' }>) {
    if (m.op === 'leave') return this.leaveParty(s);
    const o = this.find(m.name); if (!o || o === s) throw new UserError('Ese jugador no está conectado.');
    if (m.op === 'invite') {
      s.party ??= { leader: s, members: [s] }; if (s.party.leader !== s) throw new UserError('Solo puede invitar quien dirige el grupo.'); if (o.party && o.party === s.party) throw new UserError('Ya está en tu grupo.'); if (s.party.members.length >= MAX_PARTY) throw new UserError('El grupo está lleno.');
      o.partyInvites.add(s.party); o.send({ t: 'toast', m: `${s.name} te invita a su grupo`, k: 'info', act: { label: 'Unirme', send: { t: 'party', op: 'accept', name: s.name } } }); s.send({ t: 'toast', m: `Invitación enviada a ${o.name}`, k: 'ok' });
    } else if (m.op === 'accept') {
      const p = o.party; if (!p || !s.partyInvites.has(p)) throw new UserError('Esa invitación ya no es válida.'); s.partyInvites.delete(p); if (p.members.length >= MAX_PARTY) throw new UserError('El grupo está lleno.');
      this.leaveParty(s); s.party = p; p.members.push(s); this.pushParty(p); for (const q of p.members) q.send({ t: 'toast', m: `${s.name} se une al grupo`, k: 'ok' });
    } else if (m.op === 'kick') { if (!s.party || s.party.leader !== s || o.party !== s.party) throw new UserError('No puedes expulsar a ese jugador.'); this.leaveParty(o); o.send({ t: 'toast', m: 'Te han expulsado del grupo.', k: 'info' }); }
  }
  private invite(s: Session, name: string) {
    const o = this.find(name), r = this.roomOf(s); if (!o || o === s) throw new UserError('Ese jugador no está conectado.'); if (!r || r.mode === 'lobby') throw new UserError('Entra primero en una sala.'); if (r.mode === 'solo') throw new UserError('Supervivencia es para un solo jugador.');
    o.send({ t: 'toast', m: `${s.name} te invita a ${modeInfo(r.mode)!.name}`, k: 'info', act: { label: 'Entrar', send: { t: 'enter', code: r.code } } }); s.send({ t: 'toast', m: `Invitación enviada a ${o.name}`, k: 'ok' });
  }

  // ------------------------------------------------------------ Amigos
  private where(s: Session) { const r = this.roomOf(s); return !r || r.mode === 'lobby' ? 'En el lobby' : `Jugando a ${modeInfo(r.mode)!.name}`; }
  pushFriends(s: Session) {
    if (s.online) this.acc.friends(s.uid).then((f) => { s.friendNames = new Set(f.l.map((x) => x.name.toLowerCase())); s.send({ t: 'friends', inc: f.inc, out: f.out, l: f.l.map((x) => { const o = this.find(x.name); return { ...x, online: !!o, where: o ? this.where(o) : undefined }; }) }); }).catch((e) => console.error('[friends]', e));
  }
  private notifyFriends(s: Session) { const k = s.name.toLowerCase(); for (const o of this.sessions.values()) if (o.online && o !== s && o.friendNames?.has(k)) this.pushFriends(o); }
  private async friend(s: Session, m: Extract<C2S, { t: 'friend' }>) {
    if (typeof m.name !== 'string') return; let o: { id: number; name: string };
    if (m.op === 'add') { const r = await this.acc.addFriend(s.uid, m.name); o = r; s.send({ t: 'toast', m: r.accepted ? `${r.name} y tú ya sois amigos` : `Solicitud enviada a ${r.name}`, k: 'ok' }); const t = this.sessions.get(r.id); t?.send({ t: 'toast', m: r.accepted ? `${s.name} ha aceptado tu solicitud` : `${s.name} quiere ser tu amigo`, k: 'info', act: r.accepted ? undefined : { label: 'Aceptar', send: { t: 'friend', op: 'accept', name: s.name } } }); }
    else if (m.op === 'accept') { o = await this.acc.acceptFriend(s.uid, m.name); s.send({ t: 'toast', m: `${o.name} y tú ya sois amigos`, k: 'ok' }); this.sessions.get(o.id)?.send({ t: 'toast', m: `${s.name} ha aceptado tu solicitud`, k: 'ok' }); }
    else o = await this.acc.removeFriend(s.uid, m.name);
    this.pushFriends(s); const t = this.sessions.get(o.id); if (t) this.pushFriends(t);
  }
}
