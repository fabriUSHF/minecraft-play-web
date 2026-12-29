import { randomUUID } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { B, BASE, BLOCKS, LIQ, SOLID, isBed, toward } from '../shared/blocks.ts';
import { levelOn, xpNeed, type EnchId, type Extra } from '../shared/enchants.ts';
import { I, RECIPES, WEAR, digTime, isPlaceable, itemDef, recipeIn, type Slot } from '../shared/items.ts';
import type { GameMap, P3, P4 } from '../shared/maps/types.ts';
import { MOBS } from '../shared/mobs.ts';
import { modeInfo, type ModeId } from '../shared/modes.ts';
import { EYE, EYE_SNEAK, GRAVITY, HEIGHT, JUMP, WIDTH, bodyCollides, lookDir, newBody, onGround, step, supports, type Body, type Input } from '../shared/physics.ts';
import { F, TICK, encodeSnap, type C2S, type DropInfo, type EntInfo, type Label, type MoveMsg, type ResultRow, type RoomInfo, type RoomState, type S2C, type Sidebar, type Snap } from '../shared/protocol.ts';
import { raycast, rayBox, type World } from '../shared/world.ts';
import type { MatchRow } from './accounts.ts';
import { config } from './config.ts';
import * as Inv from './inventory.ts';
import { Player } from './player.ts';
import type { Session } from './session.ts';

export interface Chest { s: Slot[]; tier: number; p: P3; f?: Oven; /** Mesa de encantamientos o yunque, que guardan lo que tienen puesto. */ k?: 'enchant' | 'anvil' }
export interface Drop extends DropInfo { t: number; until: number; x2?: Extra }
interface Shot { id: number; k: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; by: Player | null; from?: Mob; t: number; dmg: number; g: number; /** Prende a quien le da. */ hot?: boolean }
export interface Mob { id: number; kind: string; b: Body; hp: number; yaw: number; think: number; inp: Input; nextHit: number; hurtUntil: number; sent?: string; fuse?: number; flee?: number; angry?: boolean; /** Hasta cuándo arde, y quién le pegó por última vez. */ fire?: number; by?: Player | null }
export interface Hurt { by?: Player | null; cause: 'melee' | 'arrow' | 'fall' | 'void' | 'boom' | 'zone' | 'mob' | 'knife' | 'magma' | 'hunger' | 'drown' | 'fire' | 'lava'; kx?: number; kz?: number }

export interface RoomHost {
  /** Devuelve al jugador al lobby. */
  toLobby(s: Session): void;
  saveMatch(id: string, mode: string, secs: number, rows: MatchRow[]): Promise<Map<number, { coins: number; xp: number }>>;
  destroy(r: Room): void;
  saveParkour(s: Session, course: string, ms: number): Promise<{ best: number; record: boolean; first: boolean } | null>;
  daily(s: Session): void;
  /** Guarda el mundo de Supervivencia; sin `data` solo cambia el estado (posición, mochila, hora). Con `nether` en null se borra el que hubiera. */
  saveWorld(uid: number, data: Uint8Array | null, state: SoloState, nether?: Uint8Array | null): Promise<void>;
  /** Logro de Supervivencia: paga una sola vez por cuenta. */
  goal(s: Session, id: string, coins: number): void;
  /** Jugadores por minijuego, para los carteles del lobby. */
  counts(): Record<string, number>;
  /** Vuelve a crear una sala privada con el mismo código y su gente. */
  rematch(r: Room): void;
  changed(): void;
}
export interface RoomOpts { id: string; code: string; priv: boolean; variant?: string; host: string; solo?: { uid: number; seed: number; saved?: { data: Uint8Array; state: SoloState; nether?: Uint8Array | null } } }
/** Todo lo que se guarda de un mundo de Supervivencia además de sus bloques. */
export interface SoloState {
  v: 1; seed: number; time: number; day: number; spawn: P4; bed: P3 | null; goals: string[]; kills: number; deaths: number;
  me: { at: P4; hp: number; abs: number; food: number; sat: number; inv: Slot[]; armor: number; ax?: Extra; lv?: number; xp?: number; /** En qué mundo está: 1 es el Nether. */ dim?: number } | null;
  chests: SavedChest[]; mobs: SavedMob[];
  /** Lo del Nether, si ya se ha visitado. */
  nether?: { chests: SavedChest[]; mobs: SavedMob[] };
  /** Semilla de las próximas ofertas de la mesa de encantamientos. */
  offer?: number;
  /** El terreno ya lleva lapislázuli y lava (los mundos anteriores a ellos los reciben al abrirse). */
  rich?: boolean;
}
type SavedChest = { p: P3; s: Slot[]; tier: number; f?: Oven; k?: Chest['k'] }; type SavedMob = [kind: string, x: number, y: number, z: number];
export interface Oven { burn: number; max: number; cook: number; /** Experiencia pendiente de cobrar. */ xp?: number }

const REACH = 5.6, HIT = 3.4;
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
export const inBox = (p: { x: number; y: number; z: number }, min: P3, max: P3) => p.x >= min[0] && p.x <= max[0] && p.y >= min[1] && p.y <= max[1] && p.z >= min[2] && p.z <= max[2];

/**
 * Sala autoritativa. Mantiene mundo, jugadores, proyectiles, objetos y combate.
 * Cada minijuego hereda y redefine los ganchos del final de la clase.
 */
export abstract class Room {
  readonly id: string; readonly code: string; readonly priv: boolean; readonly variant?: string; host: string;
  readonly mode: ModeId; map: GameMap; world: World; readonly hub: RoomHost;
  state: RoomState = 'waiting';
  players = new Map<number, Player>();
  mobs = new Map<number, Mob>();
  chests = new Map<string, Chest>();
  now = Date.now(); startedAt = 0; practice = false;
  readonly matchId = randomUUID();
  min = 2; max = 16; closed = false;
  // Reglas por defecto que cada modo ajusta.
  voidY = 3; pvp = true; fallDamage = true; regen = true; keepInv = false; lateJoin = false; blockDrops = true; speed = 1;
  /** Segundos de margen para reconectar en plena partida. */
  grace = 60;
  emptyAt = 0;
  private nextId = 1; protected drops = new Map<number, Drop>(); private shots = new Map<number, Shot>(); private tnt: { id: number; x: number; y: number; z: number; t: number; by: Player | null }[] = [];
  private changes: number[] = []; private timers: { at: number; fn: () => void }[] = [];
  private countAt = 0; private tickN = 0; private full = 0; private saved = false;
  /** Quienes participaron, incluidos los que se fueron: cuentan para el resultado. */
  roster = new Map<number, Player>();

  constructor(mode: ModeId, map: GameMap, hub: RoomHost, o: RoomOpts) {
    this.mode = mode; this.map = map; this.world = map.kept ? map.world : map.world.orient(); this.hub = hub;
    this.id = o.id; this.code = o.code; this.priv = o.priv; this.variant = o.variant; this.host = o.host;
    const info = modeInfo(mode); if (info) { this.min = info.min; this.max = info.max; }
    for (const c of map.chests) this.chests.set(key(...c.p), { s: Inv.emptyInv(27), tier: c.tier, p: c.p });
  }

  // ------------------------------------------------------------ Utilidades
  get list() { return [...this.players.values()]; }
  get active() { return this.list.filter((p) => !p.spec); }
  get living() { return this.list.filter((p) => !p.spec && p.alive); }
  cast(m: S2C, skip?: Player) { const d = JSON.stringify(m); for (const p of this.players.values()) if (p !== skip) p.s.raw(d); }
  after(sec: number, fn: () => void) { this.timers.push({ at: this.now + sec * 1000, fn }); }
  title(a: string, b = '', c = '#ffffff', ms = 2500, to?: Player) { const m: S2C = { t: 'title', a, b, c, ms }; to ? to.send(m) : this.cast(m); }
  say(m: string, c = '#ffe27a', to?: Player) { const x: S2C = { t: 'chat', ch: 'sys', m, c }; to ? to.send(x) : this.cast(x); }
  snd(k: string, to?: Player) { to ? to.send({ t: 'snd', k }) : this.cast({ t: 'snd', k }); }
  fx(k: string, x: number, y: number, z: number, d?: number) { this.cast({ t: 'fx', k, x, y, z, d }); }
  timer(label: string, left: number) { this.cast({ t: 'timer', label, left }); }
  elapsed() { return (this.now - this.startedAt) / 1000; }
  alloc() { do { this.nextId = this.nextId >= 65000 ? 1 : this.nextId + 1; } while (this.players.has(this.nextId) || this.mobs.has(this.nextId)); return this.nextId; }

  // ------------------------------------------------------------ Entrada y salida
  canJoin(spec: boolean): string | null {
    if (this.closed) return 'La sala se está cerrando.';
    if (spec) return this.mode === 'lobby' ? 'No se puede observar el lobby.' : null;
    if (this.active.length >= this.max) return 'La sala está llena.';
    if ((this.state === 'playing' && !this.lateJoin) || this.state === 'ended') return 'La partida ya ha empezado: puedes entrar como espectador.';
    return null;
  }
  join(s: Session, spec = false) {
    const p = new Player(this.alloc(), s);
    s.player = p; p.spec = spec; p.alive = !spec;
    this.players.set(p.id, p);
    const at = spec ? this.map.view : this.spawnFor(p);
    this.place(p, at[0], at[1], at[2], at[3]);
    if (!spec) { this.setup(p); if (this.state === 'playing') this.roster.set(s.uid, p); }
    this.sync(p);
    this.cast({ t: 'join', e: this.info(p) }, p);
    if (!spec && this.mode !== 'lobby' && this.max > 1) this.say(`${p.name} ha entrado (${this.active.length}/${this.max})`, '#9fe8a0');
    this.onJoin(p);
    this.checkCountdown();
    this.hub.changed();
  }
  /** Envía todo el estado: al entrar y al reconectar. */
  sync(p: Player) {
    const w = this.world;
    const r: RoomInfo = {
      id: this.id, code: this.code, mode: this.mode, priv: this.priv, variant: this.variant, host: this.host, state: this.state, size: [w.sx, w.sy, w.sz], env: this.map.env,
      you: p.id, spawn: [p.x, p.y, p.z, p.yaw], ents: [...this.list.filter((q) => !q.spec || q === p).map((q) => this.info(q)), ...[...this.mobs.values()].map(mobInfo)],
      labels: this.labels(), npcs: this.map.npcs, items: [...this.drops.values()].map(dropInfo), min: this.min, max: this.max, practice: this.practice,
    };
    p.send({ t: 'room', r });
    // Tipo 3: mundo comprimido (deflate) con el estado actual, no el original.
    const z = deflateRawSync(w.data, { level: 4 }), out = new Uint8Array(z.length + 1);
    out[0] = 3; out.set(z, 1); p.s.raw(out);
    p.send({ t: 'state', state: this.state, practice: this.practice, left: this.countAt ? Math.max(0, (this.countAt - this.now) / 1000) : undefined });
    this.sendCaps(p); this.sendHp(p); p.invDirty = true; p.sideCache = '';
    if (p.spec) p.send({ t: 'spectate', on: true });
    this.full = 0;
  }
  info(p: Player): EntInfo {
    return { id: p.id, name: p.name, kind: 'player', look: p.s.me.look, team: p.team, spec: p.spec, armor: p.armor, level: levelOf(p.s.me.xp), x: p.x, y: p.y, z: p.z, yaw: p.yaw, away: p.away };
  }
  leave(p: Player, silent = false) {
    if (!this.players.delete(p.id)) return;
    if (p.s.player === p) p.s.player = null;
    this.cast({ t: 'leave', id: p.id });
    if (!p.spec && this.mode !== 'lobby' && !silent) this.say(`${p.name} ha salido`, '#ff9d8a');
    const was = p.alive && !p.spec;
    if (was && this.state === 'playing') { p.alive = false; this.dropAll(p); this.onLeave(p); }
    if (this.host === p.name) { const n = this.active[0]; if (n) { this.host = n.name; if (this.priv) this.say(`${n.name} dirige ahora la sala`); } }
    this.checkCountdown();
    if (this.state === 'playing') this.checkWin();
    this.hub.changed();
  }
  detach(p: Player) { p.away = true; p.dig = null; p.useAt = 0; this.cast({ t: 'ent', id: p.id, p: { away: true } }, p); }
  reattach(p: Player) { p.away = false; p.tpSeq = (p.tpSeq + 1) & 255; p.lastMove = this.now; this.sync(p); p.send({ t: 'tp', seq: p.tpSeq, x: p.x, y: p.y, z: p.z, yaw: p.yaw }); this.onRejoin(p); this.cast({ t: 'ent', id: p.id, p: { away: false } }, p); }

  // ------------------------------------------------------------ Ciclo de partida
  private checkCountdown() {
    if (this.state !== 'waiting' && this.state !== 'countdown') return;
    const n = this.active.length;
    if (n >= this.min && !this.priv && this.state === 'waiting') this.beginCountdown(config.test ? 2 : 20);
    else if (n < this.min && this.state === 'countdown' && !this.practice) { this.state = 'waiting'; this.countAt = 0; this.cast({ t: 'state', state: 'waiting' }); this.say('Faltan jugadores: cuenta atrás cancelada', '#ff9d8a'); }
    if (this.state === 'countdown' && n >= this.max && this.countAt - this.now > 5000) this.setCount(5);
  }
  private beginCountdown(sec: number) { this.state = 'countdown'; this.setCount(sec); this.hub.changed(); }
  private setCount(sec: number) { this.countAt = this.now + sec * 1000; this.cast({ t: 'state', state: 'countdown', left: sec }); }
  /** El anfitrión arranca ya. Con menos del mínimo es una práctica sin recompensas. */
  forceStart(p: Player) {
    if (p.name !== this.host || p.spec || this.state === 'playing' || this.state === 'ended' || this.state === 'open') return;
    this.practice = this.active.length < this.min;
    this.beginCountdown(config.test ? 1 : 5);
  }
  private start() {
    this.state = 'playing'; this.startedAt = this.now; this.countAt = 0;
    this.practice = this.active.length < this.min;
    for (const p of this.active) this.roster.set(p.s.uid, p);
    this.cast({ t: 'state', state: 'playing', practice: this.practice });
    if (this.practice) this.say('Partida de práctica: sin rivales suficientes no hay monedas ni estadísticas', '#ffb3a7');
    this.onStart();
    this.hub.changed();
  }
  /** Cierra la partida. `order` va del mejor al peor; `winners` reparte la victoria. */
  finish(order: Player[], winners: Player[], title: string) {
    if (this.state !== 'playing') return;
    this.state = 'ended'; this.timers = [];
    const secs = Math.round(this.elapsed()), win = new Set(winners), rows: MatchRow[] = [], view: ResultRow[] = [];
    const all = [...order, ...[...this.roster.values()].filter((p) => !order.includes(p))];
    all.forEach((p, i) => {
      const won = win.has(p), place = won ? 1 : Math.max(i + 1, winners.length ? 2 : 1), left = !this.players.has(p.id);
      const coins = this.practice || left ? 0 : Math.min(200, 10 + (won ? 50 : place === 2 ? 25 : place === 3 ? 15 : 0) + Math.min(12, p.kills) * 5);
      rows.push({ uid: p.s.uid, place, won, kills: p.kills, deaths: p.deaths, score: this.scoreText(p), coins });
      view.push({ name: p.name, place, won, coins, score: this.scoreText(p) });
    });
    const linger = config.test ? 4 : 14;
    this.cast({ t: 'state', state: 'ended' });
    for (const p of this.list) {
      const won = win.has(p);
      p.send({ t: 'end', title, won, mode: this.mode, practice: this.practice, left: linger, rows: view.map((r) => ({ ...r, you: r.name === p.name })) });
      p.send({ t: 'snd', k: p.spec && !this.roster.has(p.s.uid) ? 'win' : won ? 'win' : 'lose' });
    }
    for (const p of winners) if (this.players.has(p.id)) for (let i = 0; i < 4; i++) this.after(i * 0.7, () => this.fx('firework', p.x + Math.random() * 4 - 2, p.y + 4 + Math.random() * 3, p.z + Math.random() * 4 - 2, Math.floor(Math.random() * 8)));
    if (!this.practice && !this.saved) {
      this.saved = true;
      this.hub.saveMatch(this.matchId, this.mode, secs, rows).then((m) => {
        for (const p of this.roster.values()) { const u = m.get(p.s.uid); if (u) { Object.assign(p.s.me, u); p.s.send({ t: 'me', me: u }); } }
      }).catch((e) => console.error('[match]', e));
    }
    this.after(linger, () => { if (this.priv) this.hub.rematch(this); else for (const p of this.list) this.hub.toLobby(p.s); });
    this.hub.changed();
  }
  /** Último jugador en pie. En práctica solo termina al caer. */
  lastStanding(title: (p: Player) => string) {
    if (this.state !== 'playing') return;
    const l = this.living;
    if (l.length > (this.practice ? 0 : 1)) return;
    const order = [...this.roster.values()].sort((a, b) => Number(l.includes(b)) - Number(l.includes(a)) || (b.d.outAt ?? 0) - (a.d.outAt ?? 0));
    const w = l[0] ?? (this.practice ? undefined : order[0]);
    this.finish(order, w ? [w] : [], w ? title(w) : 'Fin de la práctica');
  }

  // ------------------------------------------------------------ Bucle
  tick(now: number) {
    this.now = now; this.tickN++;
    if (this.state === 'countdown') {
      const left = Math.ceil((this.countAt - now) / 1000);
      if (left <= 0) this.start();
      else if (left <= 5 && this.tickN % TICK === 0) { this.title(String(left), '', left <= 3 ? '#ff6b5a' : '#ffe27a', 900); this.snd('tick'); }
    }
    if (this.timers.length) { const due = this.timers.filter((t) => t.at <= now); if (due.length) { this.timers = this.timers.filter((t) => t.at > now); for (const t of due) t.fn(); } }
    for (const p of this.players.values()) this.tickPlayer(p);
    this.tickShots(); this.tickTnt(); this.tickMobs(); this.tickDrops();
    if (this.state === 'playing' || this.state === 'open') this.onTick();
    if (this.tickN % 10 === 0) this.sendSides();
    if (this.changes.length) { this.cast({ t: 'set', b: this.changes }); this.changes = []; }
    for (const p of this.players.values()) if (p.invDirty) { p.invDirty = false; p.send({ t: 'inv', s: p.inv, armor: p.armor, ax: p.armorX }); }
    if (this.mode !== 'lobby' || this.tickN % 2 === 0) this.snapshot();
  }
  private snapshot() {
    // Solo viaja quien ha cambiado; cada 2 s se refresca todo por si algo se perdió.
    const all = this.now - this.full > 2000; if (all) this.full = this.now;
    const out: Snap[] = [];
    for (const p of this.players.values()) if (!p.spec && (all || p.moved)) { p.moved = false; out.push({ id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, flags: (p.flags & ~(F.USING | F.HIDDEN)) | (p.useAt ? F.USING : 0) | (p.fire > this.now ? F.FIRE : 0) | (p.alive ? 0 : F.HIDDEN), held: this.shownItem(p) }); }
    for (const m of this.mobs.values()) { const k = `${m.b.x.toFixed(2)},${m.b.y.toFixed(2)},${m.b.z.toFixed(2)},${m.yaw.toFixed(1)},${m.fuse ? 1 : 0}${m.fire ? 1 : 0}`; if (!all && k === m.sent) continue; m.sent = k; out.push({ id: m.id, x: m.b.x, y: m.b.y, z: m.b.z, yaw: m.yaw, pitch: 0, flags: (m.b.ground ? F.GROUND : 0) | (m.fuse ? F.USING : 0) | (m.fire ? F.FIRE : 0), held: m.kind === 'skeleton' ? I.BOW : 0 }); }
    for (let i = 0; i < out.length || i === 0; i += 255) { if (!out.length) break; const d = encodeSnap(this.now & 0xffffffff, out.slice(i, i + 255)); for (const p of this.players.values()) p.s.snap(d); }
  }
  private sendSides() { for (const p of this.players.values()) { const s = this.side(p), j = JSON.stringify(s); if (j !== p.sideCache) { p.sideCache = j; p.send({ t: 'side', s }); } } }
  private tickPlayer(p: Player) {
    if (p.away) {
      const wait = this.state === 'playing' ? this.grace : 15;
      if (this.now - p.s.lostAt > wait * 1000) { if (this.mode !== 'lobby') this.say(`${p.name} no ha vuelto a tiempo`, '#ff9d8a'); this.leave(p, true); return; }
    }
    if (p.spec || !p.alive) return;
    if (p.useAt && itemDef(p.held)?.kind === 'food' && this.now - p.useAt >= 1300) this.eat(p);
    if (this.regen && p.food < 0 && p.hp < 20 && this.now > p.nextRegen) { p.nextRegen = this.now + 2600; if (this.now - p.lastHitAt > 4500) { p.hp = Math.min(20, p.hp + 1); this.sendHp(p); } }
    if (this.fallDamage && this.state === 'playing' && this.tickN % 12 === 0 && p.grounded && this.world.get(Math.floor(p.x), Math.floor(p.y - 0.1), Math.floor(p.z)) === B.MAGMA && !(p.flags & F.SNEAK)) this.hurt(p, 1, { cause: 'magma' });
    if (this.tickN % 4 === 0 && p.y < this.voidY) this.onVoid(p);
  }

  // ------------------------------------------------------------ Movimiento
  onMove(p: Player, m: MoveMsg) {
    if (m.seq !== p.tpSeq) return; // Enviado antes de asumir el último teletransporte.
    const now = Date.now(), dt = Math.min(1.5, (now - p.lastMove) / 1000); p.lastMove = now;
    if (m.slot < 9 && m.slot !== p.slot) { p.slot = m.slot; p.useAt = 0; }
    p.yaw = m.yaw; p.pitch = Math.max(-1.571, Math.min(1.571, m.pitch)); p.flags = m.flags & (F.SNEAK | F.SPRINT | F.GROUND | F.FLY); p.moved = true;
    if (p.spec) { p.x = clamp(m.x, -40, this.world.sx + 40); p.y = clamp(m.y, -20, this.world.sy + 60); p.z = clamp(m.z, -40, this.world.sz + 40); return; }
    if (!p.alive) return;
    const dx = m.x - p.x, dy = m.y - p.y, dz = m.z - p.z, h = Math.hypot(dx, dz);
    if (p.fly) {
      p.hBudget = Math.min(30, p.hBudget + dt * 26);
      if (h > p.hBudget || Math.abs(dy) > 20 || !inBox(m, [-2, -2, -2], [this.world.sx + 2, this.world.sy + 12, this.world.sz + 2]) || !this.canBeAt(p, m.x, m.y, m.z)) return this.correct(p);
      p.hBudget -= h; p.x = m.x; p.y = m.y; p.z = m.z; p.grounded = true; p.groundY = p.peak = p.y; return;
    }
    // 1) Velocidad horizontal: presupuesto que se recarga con el tiempo real.
    const max = 7.9 * this.speed;
    p.hBudget = Math.min(max * 1.2, p.hBudget + dt * max);
    if (h > p.hBudget + p.boost) return this.correct(p);
    const over = Math.max(0, h - p.hBudget); p.hBudget = Math.max(0, p.hBudget - h); p.boost = Math.max(0, p.boost - over);
    // 2) Altura: no se puede subir más que un salto ni quedarse flotando.
    const ground = onGround(this.world, m.x, m.y, m.z, 0.1), wet = LIQ[this.world.get(Math.floor(m.x), Math.floor(m.y + 0.3), Math.floor(m.z))]! > 0 || LIQ[this.world.get(Math.floor(p.x), Math.floor(p.y + 0.3), Math.floor(p.z))]! > 0;
    if (!ground && !wet) {
      // Saltando sin parar, el contacto con el suelo cae entre dos mensajes: se deduce del rebote.
      if (!p.grounded && p.lastDy < 0 && dy > p.lastDy + 0.05) { const top = this.surface(p, m); if (top !== null) { this.fell(p, p.peak - top); if (!p.alive) return; p.groundY = p.peak = top; p.lift = 0; p.airMsgs = 0; p.airFrom = now; p.touched = [m.x, top, m.z]; this.onStep(p); if (p.tpSeq !== m.seq) return; } }
      if (p.grounded) { p.airMsgs = 0; p.airFrom = now; }
      p.airMsgs++;
      const t = Math.max(0, Math.min(p.airMsgs * 0.05, (now - p.airFrom) / 1000) - 0.15);
      const arc = p.lift ? Infinity : p.groundY + (t < JUMP / GRAVITY ? 1.5 : JUMP * t - GRAVITY * t * t / 2 + 1.5);
      if (m.y > p.groundY + 1.45 + p.lift || m.y > arc) return this.correct(p);
      if (p.lift && p.airMsgs * 0.05 > 1.2 + Math.sqrt(p.lift) * 0.8 && dy >= -0.01) return this.correct(p);
    } else if (dy > 1.45 + p.lift + (wet ? 1 : 0)) return this.correct(p);
    // 3) Paredes: ni terminar dentro de un bloque ni atravesarlo.
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.4));
    if (!bodyCollides(this.world, p.x, p.y, p.z, HEIGHT, 0.12)) for (let i = 1; i <= n; i++) {
      const f = i / n;
      if (bodyCollides(this.world, p.x + dx * f, p.y + dy * f + (i < n ? 0.3 : 0), p.z + dz * f, i < n ? 1.4 : 1.7, 0.14)) {
        // La esquina de un salto puede cortar en línea recta: se acepta si la L también está libre.
        if (i < n && !bodyCollides(this.world, p.x, Math.max(p.y, m.y), p.z, 1.7, 0.14) && !bodyCollides(this.world, m.x, Math.max(p.y, m.y), m.z, 1.7, 0.14) && Math.hypot(dx, dz) < 1.2) continue;
        return this.correct(p);
      }
    }
    if (!this.canBeAt(p, m.x, m.y, m.z)) return this.correct(p);
    p.x = m.x; p.y = m.y; p.z = m.z; p.lastDy = dy;
    p.hist.push({ t: now, x: p.x, y: p.y, z: p.z }); if (p.hist.length > 10) p.hist.shift();
    if (ground || wet) {
      const fall = p.peak - p.y, slime = this.world.get(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z)) === B.SLIME;
      if (!p.grounded && !wet && !slime) this.fell(p, fall);
      p.lift = slime && fall > 1 ? Math.max(0, fall - 0.5) : 0; p.grounded = true; p.groundY = p.peak = p.y; if (ground) p.boost = Math.max(0, p.boost - dt * 6);
      this.onStep(p);
    } else { p.grounded = false; p.peak = Math.max(p.peak, p.y); }
  }
  private fell(p: Player, d: number) { if (d > 3.5 && this.fallDamage && this.state === 'playing') this.hurt(p, Math.floor(d - 3), { cause: 'fall' }); }
  /** Superficie más alta a menos de un bloque bajo los pies, en la posición anterior o en la nueva. */
  private surface(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number | null {
    const low = Math.min(a.y, b.y); let best: number | null = null;
    for (const q of [a, b]) for (const [x, , z] of supports(q.x, low, q.z)) for (const y of [Math.floor(low), Math.floor(low) - 1]) { const id = this.world.get(x, y, z); if (!SOLID[id]) continue; const t = y + BLOCKS[id]!.box[4]; if (t <= low + 0.05 && t >= low - 1 && (best === null || t > best)) best = t; }
    return best;
  }
  private correct(p: Player) { p.tpSeq = (p.tpSeq + 1) & 255; p.send({ t: 'tp', seq: p.tpSeq, x: p.x, y: p.y, z: p.z }); }
  place(p: Player, x: number, y: number, z: number, yaw = p.yaw) {
    p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.pitch = 0; p.grounded = true; p.groundY = p.peak = y; p.lift = 0; p.boost = 0; p.hBudget = 6; p.airMsgs = 0; p.hist = []; p.moved = true; p.lastMove = Date.now();
    p.tpSeq = (p.tpSeq + 1) & 255; p.dig = null;
    p.send({ t: 'tp', seq: p.tpSeq, x, y, z, yaw, pitch: 0 });
  }
  /** Empuja al jugador y amplía su margen para que la validación no lo frene. */
  push(p: Player, vx: number, vy: number, vz: number) {
    p.boost += Math.hypot(vx, vz) * 1.1 + 0.5; p.lift = Math.max(p.lift, vy > 0 ? vy * vy / (2 * GRAVITY) + 1.2 : 0.6);
    if (!p.grounded) p.groundY = Math.max(p.groundY, p.y); p.airFrom = this.now; p.airMsgs = 0;
    p.send({ t: 'vel', x: vx, y: vy, z: vz });
  }

  // ------------------------------------------------------------ Bloques
  set(x: number, y: number, z: number, id: number) { if (!this.world.inside(x, y, z) || this.world.get(x, y, z) === id) return; this.world.set(x, y, z, id); this.changes.push(x, y, z, id); if (id === 0) this.unsupported(x, y, z); }
  private unsupported(x: number, y: number, z: number) { // Plantas y antorchas sin suelo.
    const up = this.world.get(x, y + 1, z); if (up && (BLOCKS[up]!.shape === 'cross' || up === B.TORCH || up === B.CACTUS)) this.set(x, y + 1, z, 0);
    for (const d of this.drops.values()) if (Math.abs(d.x - x) < 1 && Math.abs(d.z - z) < 1 && d.y > y && d.y < y + 2.2) { const ny = this.settle(d.x, d.y, d.z); if (ny < 1) { this.drops.delete(d.id); this.cast({ t: 'undrop', id: d.id }); } else { d.y = ny; this.cast({ t: 'drop', d: dropInfo(d) }); } }
  }
  protected eye(p: Player): P3 { return [p.x, p.y + (p.flags & F.SNEAK ? EYE_SNEAK : EYE), p.z]; }
  protected near(p: Player, x: number, y: number, z: number, r = REACH) { const e = this.eye(p); return Math.hypot(clamp(e[0], x, x + 1) - e[0], clamp(e[1], y, y + 1) - e[1], clamp(e[2], z, z + 1) - e[2]) <= r; }
  private onDig(p: Player, s: number, x: number, y: number, z: number) {
    if (s === 2) { p.dig = null; return; }
    const id = this.world.get(x, y, z), t = digTime(id, p.held, this.ench(p, 'eff'));
    if (s === 0) { p.dig = { x, y, z, t: this.now }; this.cast({ t: 'swing', id: p.id }, p); return; }
    const d = p.dig; p.dig = null;
    const done = p.creative || t === 0 || (d && d.x === x && d.y === y && d.z === z && Date.now() - d.t >= t * 850 - 120);
    if (!id || !done || !Number.isFinite(p.creative ? 0 : t) || !this.near(p, x, y, z) || !p.acts.take() || !this.mayEdit(p) || !this.canBreak(p, x, y, z, id)) { if (done && id && this.mayEdit(p)) p.send({ t: 'bar', text: 'Ese bloque no se puede romper' }); p.send({ t: 'set', b: [x, y, z, id] }); return; }
    const chest = this.chests.get(key(x, y, z));
    if (chest) { for (const c of chest.s) if (c) this.drop(x + 0.5, y + 0.5, z + 0.5, c[0], c[1], undefined, c[2]); this.chests.delete(key(x, y, z)); for (const q of this.players.values()) if (q.open === key(x, y, z)) { q.open = null; q.send({ t: 'shut' }); } }
    this.set(x, y, z, 0);
    this.cast({ t: 'fx', k: 'break', x: x + 0.5, y: y + 0.5, z: z + 0.5, d: id }, p);
    this.onBroken(p, x, y, z, id); if (t > 0) this.wear(p, itemDef(p.held)?.tool === 'sword' ? 2 : 1);
  }
  private onPlace(p: Player, x: number, y: number, z: number) {
    const id = p.held, w = this.world, old = w.get(x, y, z);
    const touch = w.get(x + 1, y, z) || w.get(x - 1, y, z) || w.get(x, y + 1, z) || w.get(x, y - 1, z) || w.get(x, y, z + 1) || w.get(x, y, z - 1);
    const free = old === 0 || LIQ[old]! > 0 || BLOCKS[old]!.shape === 'cross';
    if (!isPlaceable(id) || !w.inside(x, y, z) || !free || !touch || !this.near(p, x, y, z) || !p.acts.take() || !this.mayEdit(p) || this.bodyIn(x, y, z, id) || !this.canPlace(p, x, y, z, id)) { if (this.mayEdit(p) && isPlaceable(id)) p.send({ t: 'bar', text: 'Ahí no se puede construir' }); p.send({ t: 'set', b: [x, y, z, old] }); p.invDirty = true; return; }
    if (!p.creative) this.spend(p);
    if (id === B.TNT && !p.creative && this.primeTnt) { p.send({ t: 'set', b: [x, y, z, 0] }); this.addTnt(x, y, z, p); return; }
    this.set(x, y, z, toward(id, p.yaw));
    if (id === B.CHEST) this.chests.set(key(x, y, z), { s: Inv.emptyInv(27), tier: -1, p: [x, y, z] });
    this.cast({ t: 'swing', id: p.id }, p); this.cast({ t: 'fx', k: 'place', x: x + 0.5, y: y + 0.5, z: z + 0.5, d: id }, p);
    this.onPlaced(p, x, y, z, id);
  }
  primeTnt = true;
  // ------------------------------------------------------------ Desgaste y encantamientos
  /** ¿Se gastan las herramientas en este modo? */
  wears = false;
  ench(p: Player, id: EnchId) { return levelOn(p.inv[p.slot]?.[2], id); }
  /** Gasta lo que lleva en la mano. Irrompibilidad perdona parte de los golpes. */
  wear(p: Player, n = 1) { const s = p.inv[p.slot]; if (!this.wears || !s || !WEAR.has(s[0])) return; const x = this.worn(s[0], s[2], n); if (x) s[2] = x; else { p.inv[p.slot] = null; p.useAt = 0; this.broke(p, s[0]); } p.invDirty = true; }
  private wearArmor(p: Player, n: number) { if (!this.wears || !p.armor || !WEAR.has(p.armor)) return; const x = this.worn(p.armor, p.armorX, n); if (x) p.armorX = x; else { const id = p.armor; p.armor = 0; p.armorX = undefined; this.cast({ t: 'ent', id: p.id, p: { armor: 0 } }); this.broke(p, id); } p.invDirty = true; }
  private worn(id: number, x: Extra | undefined, n: number): Extra | null { const u = levelOn(x, 'unb'); let w = x?.w ?? 0; for (let i = 0; i < n; i++) if (!u || Math.random() < 1 / (u + 1)) w++; return w >= WEAR.get(id)! ? null : w ? { ...x, w } : x ?? {}; }
  private broke(p: Player, id: number) { this.snd('snap', p); p.send({ t: 'bar', text: `Se ha roto: ${itemDef(id)!.name.toLowerCase()}` }); }
  /** Reparte experiencia: lo encantado con Reparación se arregla antes de subir de nivel. */
  giveXp(p: Player, n: number) {
    if (p.lv < 0 || n <= 0) return; const s = p.inv[p.slot], fix = (x: Extra | undefined): Extra | undefined => { if (!x?.w || !levelOn(x, 'mend') || n <= 0) return x; const k = Math.min(x.w, n * 2); n -= Math.ceil(k / 2); p.invDirty = true; const { w, ...rest } = x; return w > k ? { ...rest, w: w - k } : rest; };
    if (s?.[2]) s[2] = fix(s[2]); p.armorX = fix(p.armorX); p.xp += n; let up = false; while (p.xp >= xpNeed(p.lv)) { p.xp -= xpNeed(p.lv); p.lv++; up = true; } this.snd(up ? 'levelup' : 'orb', p); this.sendHp(p);
  }
  private bodyIn(x: number, y: number, z: number, id: number) {
    if (!SOLID[id]) return false;
    const b = BLOCKS[id]!.box, e = 0.02;
    const hit = (q: { x: number; y: number; z: number }) => q.x + WIDTH / 2 - e > x + b[0] && q.x - WIDTH / 2 + e < x + b[3] && q.z + WIDTH / 2 - e > z + b[2] && q.z - WIDTH / 2 + e < z + b[5] && q.y + HEIGHT - e > y + b[1] && q.y + e < y + b[4];
    for (const q of this.players.values()) if (!q.spec && q.alive && hit(q)) return true;
    for (const m of this.mobs.values()) if (hit(m.b)) return true;
    return false;
  }
  mayEdit(p: Player) { return p.alive && !p.spec && p.build && (this.state === 'playing' || this.state === 'open'); }
  spend(p: Player, n = 1) { const s = p.inv[p.slot]; if (s) { s[1] -= n; if (s[1] <= 0) p.inv[p.slot] = null; p.invDirty = true; } }

  // ------------------------------------------------------------ TNT y explosiones
  addTnt(x: number, y: number, z: number, by: Player | null, fuse = 2.6) { const id = this.alloc(); this.tnt.push({ id, x: x + 0.5, y: y + 0.5, z: z + 0.5, t: this.now + fuse * 1000, by }); this.cast({ t: 'shot', id, k: 'tnt', x: x + 0.5, y: y + 0.5, z: z + 0.5, vx: 0, vy: 0, vz: 0, by: by?.id ?? 0 }); }
  private tickTnt() { if (!this.tnt.length) return; const due = this.tnt.filter((t) => t.t <= this.now); if (!due.length) return; this.tnt = this.tnt.filter((t) => t.t > this.now); for (const t of due) { this.cast({ t: 'unshot', id: t.id }); this.explode(t.x, t.y, t.z, 3.6, 13, t.by); } }
  explode(x: number, y: number, z: number, r: number, dmg: number, by: Player | null) {
    this.fx('boom', x, y, z, r);
    const c = Math.ceil(r);
    for (let a = -c; a <= c; a++) for (let b = -c; b <= c; b++) for (let d = -c; d <= c; d++) {
      const q = Math.hypot(a, b, d) + Math.random() * 0.8; if (q > r) continue;
      const bx = Math.floor(x) + a, by_ = Math.floor(y) + b, bz = Math.floor(z) + d, id = this.world.get(bx, by_, bz);
      if (id && BLOCKS[id]!.hard < 20 && !isBed(id) && BASE[id] !== B.CHEST && this.canExplode(bx, by_, bz, id)) this.set(bx, by_, bz, 0);
    }
    for (const p of this.living) {
      const dx = p.x - x, dy = p.y + 0.9 - y, dz = p.z - z, d = Math.hypot(dx, dy, dz); if (d > r + 2.2) continue;
      const f = 1 - d / (r + 2.4), self = p === by; const n = Math.max(d, 0.4);
      this.push(p, dx / n * 15 * f, 5 + 7 * f, dz / n * 15 * f);
      this.hurt(p, dmg * f * (self ? 0.35 : 1), { by: self ? null : by, cause: 'boom' });
    }
    for (const m of [...this.mobs.values()]) if (Math.hypot(m.b.x - x, m.b.y - y, m.b.z - z) < r + 1) this.hurtMob(m, dmg, by);
  }

  // ------------------------------------------------------------ Combate
  sendHp(p: Player, hurt = false) { p.send({ t: 'hp', hp: Math.ceil(p.hp * 10) / 10, abs: p.abs, hurt, ...(p.food >= 0 && { food: Math.ceil(p.food), air: p.air }), ...(p.fire > this.now && { fire: true }), ...(p.lv >= 0 && { lv: p.lv, xp: Math.round(p.xp / xpNeed(p.lv) * 100) / 100 }) }); }
  sendCaps(p: Player) { p.send({ t: 'caps', fly: p.fly || p.spec, build: p.build && !p.spec, pvp: this.pvp, creative: p.creative, djump: p.djump }); }
  private onAttack(p: Player, id: number) {
    if (!p.alive || p.spec || Date.now() < p.nextAttack || !p.acts.take()) return;
    p.nextAttack = Date.now() + 120; this.cast({ t: 'swing', id: p.id }, p);
    const e = this.eye(p), dir = lookDir(p.yaw, p.pitch), mob = this.mobs.get(id), v = this.players.get(id);
    if (mob) {
      const box = MOBS[mob.kind]!; if (distBox(e, mob.b, box.w, Math.max(HEIGHT, box.h)) > HIT + 0.4) return; const sharp = this.ench(p, 'sharp'), hot = this.ench(p, 'fire'), k = 7 + this.ench(p, 'knock') * 5; if (hot && !box.fire) mob.fire = this.now + hot * 4000;
      this.hurtMob(mob, (itemDef(p.held)?.damage ?? 1) + (sharp ? 0.5 + sharp * 0.6 : 0), p); mob.b.vx += dir[0] * k; mob.b.vz += dir[2] * k; if (!box.fly) mob.b.vy = 5; this.onHit(p, mob); this.wear(p, itemDef(p.held)?.tool === 'sword' ? 1 : 2); return;
    }
    if (!v || v === p || v.spec || !v.alive || !this.pvp) return;
    // Compensación de latencia: vale la posición de la víctima en los últimos 300 ms.
    const past = [v, ...v.hist.filter((q) => Date.now() - q.t < 300)];
    if (!past.some((q) => distBox(e, q) <= HIT)) return;
    const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz);
    if (d > 1 && (dx * dir[0] + dz * dir[2]) / d / (Math.hypot(dir[0], dir[2]) || 1) < 0.35) return;
    const ty = v.y + 1.2 - e[1], len = Math.hypot(v.x - e[0], ty, v.z - e[2]);
    if (len > 0.5 && raycast(this.world, ...e, (v.x - e[0]) / len, ty / len, (v.z - e[2]) / len, len - 0.4, true)) return;
    const knife = p.held === I.KNIFE, crit = !p.grounded && p.peak - p.y > 0.15 && !knife;
    let dmg = itemDef(p.held)?.damage ?? 1; if (crit) dmg *= 1.35; dmg += p.d.sharp ?? 0;
    const k = 6.5 + (p.flags & F.SPRINT ? 3.5 : 0);
    if (this.hurt(v, dmg, { by: p, cause: knife ? 'knife' : 'melee', kx: d ? dx / d * k : 0, kz: d ? dz / d * k : 0 }) && crit) this.cast({ t: 'hurt', id: v.id, crit: true });
  }
  /** Aplica daño ya validado. Devuelve si tuvo efecto. */
  hurt(v: Player, n: number, h: Hurt): boolean {
    if (!v.alive || v.spec || n <= 0 || (this.state !== 'playing' && this.state !== 'open') || !this.canHurt(v, h)) return false;
    const now = this.now; if (h.cause !== 'void' && h.cause !== 'zone') { if (now < v.safeUntil) return false; if (now < v.hurtUntil && h.cause !== 'boom') return false; v.hurtUntil = now + 420; }
    if (h.by) { v.lastHitBy = h.by; v.safeUntil = 0; h.by.safeUntil = 0; }
    v.lastHitAt = now;
    const fell = h.cause === 'fall', heat = h.cause === 'fire' || h.cause === 'lava' || h.cause === 'magma', bare = h.cause === 'void' || h.cause === 'zone' || h.cause === 'knife' || h.cause === 'hunger' || h.cause === 'drown';
    if (v.armorX && !bare) n *= 1 - Math.min(0.8, levelOn(v.armorX, 'prot') * 0.07 + (heat ? levelOn(v.armorX, 'fprot') * 0.15 : 0) + (fell ? levelOn(v.armorX, 'feather') * 0.15 : 0));
    if (!fell && !bare && h.cause !== 'fire') this.wearArmor(v, Math.max(1, Math.floor(n / 3)));
    if (!fell && !bare && h.cause !== 'fire') n *= 1 - Math.min(0.8, (itemDef(v.armor)?.armor ?? 0) + (v.d.prot ?? 0));
    if (v.useAt && h.by) v.useAt = 0;
    const a = Math.min(v.abs, n); v.abs -= a; v.hp -= n - a;
    this.cast({ t: 'hurt', id: v.id });
    if (h.kx || h.kz) this.push(v, h.kx ?? 0, 6.2, h.kz ?? 0);
    if (v.hp <= 0.001) { v.hp = 0; this.sendHp(v, true); this.die(v, h); } else this.sendHp(v, true);
    return true;
  }
  die(v: Player, h: Hurt) {
    if (!v.alive) return;
    const by = h.by ?? (v.lastHitBy && this.now - v.lastHitAt < 9000 ? v.lastHitBy : null), killer = by && by !== v && this.players.has(by.id) ? by : null;
    v.alive = false; v.hp = 0; v.deaths++; v.lastHitBy = null; v.useAt = 0; v.dig = null; v.moved = true; this.closeOpen(v);
    if (killer) { killer.kills++; this.snd('kill', killer); }
    this.cast({ t: 'die', id: v.id });
    const text = this.deathText(v, killer, h.cause); if (text) this.say(text, '#e8e8e8');
    this.onDeath(v, killer, h);
    if (this.state === 'playing') this.checkWin();
  }
  deathText(v: Player, by: Player | null, cause: Hurt['cause']): string {
    if (by) return cause === 'void' ? `${v.name} cayó al vacío empujado por ${by.name}` : cause === 'arrow' ? `${v.name} recibió un flechazo de ${by.name}` : cause === 'boom' ? `${by.name} hizo volar a ${v.name}` : `${by.name} eliminó a ${v.name}`;
    return { void: `${v.name} cayó al vacío`, fall: `${v.name} cayó desde muy alto`, zone: `${v.name} no escapó del borde`, mob: `${v.name} cayó ante una criatura`, boom: `${v.name} explotó`, magma: `${v.name} se quemó los pies`, hunger: `${v.name} murió de hambre`, drown: `${v.name} se ahogó`, fire: `${v.name} se quemó`, lava: `${v.name} cayó en la lava`, melee: `${v.name} murió`, arrow: `${v.name} murió`, knife: `${v.name} murió` }[cause];
  }
  /** Pasa a espectador hasta el final de la partida. */
  eliminate(v: Player) {
    v.d.outAt = this.now; this.dropAll(v); v.inv = Inv.emptyInv(); v.invDirty = true; v.spec = true;
    v.send({ t: 'spectate', on: true }); this.cast({ t: 'ent', id: v.id, p: { spec: true } }); this.sendCaps(v);
    if (v.y < this.voidY + 4) { const [x, y, z, yaw] = this.map.view; this.place(v, x, y, z, yaw); }
  }
  respawn(v: Player, at: P4, safe = 3) {
    if (!this.players.has(v.id)) return;
    v.alive = true; v.hp = 20; v.abs = 0; v.fire = 0; v.safeUntil = this.now + safe * 1000; v.lastHitBy = null; v.hurtUntil = 0;
    this.place(v, ...at); this.sendHp(v); this.sendCaps(v); v.invDirty = true; v.send({ t: 'spectate', on: false });
  }
  /** Muerto pero a la espera de reaparecer: mira la partida desde arriba. */
  respawnIn(v: Player, sec: number, at: () => P4, then: () => void) {
    const [x, y, z, yaw] = this.map.view; this.place(v, x, y, z, yaw); v.send({ t: 'spectate', on: true });
    for (let i = 0; i < sec; i++) this.after(i, () => { if (!v.alive && !v.spec) this.title('Has caído', `Reapareces en ${sec - i}`, '#ff6b5a', 1100, v); });
    this.after(sec, () => { if (this.players.has(v.id) && !v.spec && !v.alive) { this.respawn(v, at()); then(); } });
  }

  // ------------------------------------------------------------ Uso de objetos
  private onUse(p: Player) {
    if (!p.alive || p.spec || !p.acts.take()) return;
    const it = itemDef(p.held); if (!it) return;
    if (this.onUseItem(p, p.held)) return;
    if (it.kind === 'bow') { if (Inv.count(p.inv, I.ARROW) > 0 && this.canShoot(p)) p.useAt = this.now; }
    else if (it.kind === 'food') { if (this.hungry(p) || it.absorb) p.useAt = this.now; }
    else if (it.kind === 'armor') { const old = p.armor, ox = p.armorX; p.armor = p.held; p.armorX = p.inv[p.slot]![2]; p.inv[p.slot] = old ? Inv.slot(old, 1, ox) : null; p.invDirty = true; this.cast({ t: 'ent', id: p.id, p: { armor: p.armor } }); this.snd('equip', p); }
    else if (it.kind === 'throw' && this.canShoot(p)) {
      if (this.now < (p.cool.get('throw') ?? 0)) return;
      p.cool.set('throw', this.now + (it.id === I.SNOWBALL ? 180 : 700));
      const k = it.id === I.SNOWBALL ? 'snowball' : it.id === I.PEARL ? 'pearl' : 'fireball'; this.spend(p); this.shoot(p, k, k === 'fireball' ? 24 : 30, k === 'fireball' ? 0 : 20, 0.5);
    }
  }
  private onRelease(p: Player) {
    if (p.useAt && p.held === I.BOW && p.alive) {
      const c = Math.min(1, (this.now - p.useAt) / 900);
      if (c > 0.18 && (this.ench(p, 'inf') ? Inv.count(p.inv, I.ARROW) > 0 : Inv.take(p.inv, I.ARROW, 1))) { const k = this.ench(p, 'power'); p.invDirty = true; this.shoot(p, 'arrow', 12 + 34 * c, 20, (1.5 + 7.5 * c) * (k ? 1.25 + k * 0.2 : 1), this.ench(p, 'flame') > 0); this.wear(p); }
    }
    p.useAt = 0;
  }
  private eat(p: Player) { const it = itemDef(p.held)!; p.useAt = 0; this.spend(p); if (!this.fed(p, it.heal ?? 0)) p.hp = Math.min(20, p.hp + (it.heal ?? 0)); p.abs = Math.max(p.abs, it.absorb ?? 0); this.sendHp(p); this.snd('eat', p); }
  shoot(p: Player, k: string, v: number, g: number, dmg: number, hot = false) {
    const e = this.eye(p), d = lookDir(p.yaw, p.pitch), id = this.alloc();
    const s: Shot = { id, k, x: e[0] + d[0] * 0.3, y: e[1] - 0.1, z: e[2] + d[2] * 0.3, vx: d[0] * v, vy: d[1] * v, vz: d[2] * v, by: p, t: this.now, dmg, g, hot };
    this.shots.set(id, s); this.cast({ t: 'shot', id, k, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, by: p.id }); this.cast({ t: 'swing', id: p.id }, p);
  }
  /** Flecha de una criatura: apunta al pecho con algo de desvío y compensa la caída. */
  mobShoot(m: Mob, to: Player, v = 24, dmg = 3) {
    const x = m.b.x, y = m.b.y + 1.5, z = m.b.z, dx = to.x - x, dz = to.z - z, h = Math.hypot(dx, dz) || 1, t = h / v, j = () => (Math.random() - 0.5) * 1.6, id = this.alloc();
    const s: Shot = { id, k: 'arrow', x: x + dx / h * 0.5, y, z: z + dz / h * 0.5, vx: dx / h * v + j(), vy: (to.y + 1 - y) / t + 10 * t + j() * 0.6, vz: dz / h * v + j(), by: null, from: m, t: this.now, dmg, g: 20 };
    this.shots.set(id, s); this.cast({ t: 'shot', id, k: 'arrow', x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, by: m.id });
  }
  /** Bola de fuego de un blaze («ember», pequeña) o de un ghast («fireball», que explota): va recta. */
  mobFire(m: Mob, to: Player, k: 'ember' | 'fireball', v: number, dmg: number, spread = 1) {
    const x = m.b.x, y = m.b.y + 1.1, z = m.b.z, j = () => (Math.random() - 0.5) * spread, dx = to.x + j() - x, dy = to.y + 1 + j() * 0.6 - y, dz = to.z + j() - z, l = Math.hypot(dx, dy, dz) || 1, off = (MOBS[m.kind]!.w ?? 0.3) + 0.3, id = this.alloc();
    const s: Shot = { id, k, x: x + dx / l * off, y: y + dy / l * off, z: z + dz / l * off, vx: dx / l * v, vy: dy / l * v, vz: dz / l * v, by: null, from: m, t: this.now, dmg, g: 0, hot: true };
    this.shots.set(id, s); this.cast({ t: 'shot', id, k, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, by: m.id });
  }
  /** Al cambiar de mundo no queda nada en el aire ni cambios pendientes del anterior. */
  protected clearAir() { this.shots.clear(); this.tnt = []; this.changes = []; }
  private tickShots() {
    const dt = 1 / TICK;
    for (const s of [...this.shots.values()]) {
      const len = Math.hypot(s.vx, s.vy, s.vz) * dt, dx = s.vx * dt / len, dy = s.vy * dt / len, dz = s.vz * dt / len;
      const hit = raycast(this.world, s.x, s.y, s.z, dx, dy, dz, len, true); let best = hit?.dist ?? len, who: Player | Mob | null = null;
      const test = (q: Player | Mob, b: { x: number; y: number; z: number }, w = 0.42, t = 1.95) => { const r = rayBox(s.x, s.y, s.z, dx, dy, dz, b.x - w, b.y - 0.1, b.z - w, b.x + w, b.y + t, b.z + w); if (r && r.t < best) { best = r.t; who = q; } };
      for (const q of this.players.values()) if (q.alive && !q.spec && (q !== s.by || this.now - s.t > 600)) test(q, q);
      if (!s.from) for (const m of this.mobs.values()) test(m, m.b, Math.max(0.42, MOBS[m.kind]!.w ?? 0), Math.max(1.95, MOBS[m.kind]!.h));
      const ox = s.x, oy = s.y, oz = s.z;
      s.x += dx * best; s.y += dy * best; s.z += dz * best; s.vy -= s.g * dt;
      const target = who as Player | Mob | null;
      if (target || hit) {
        this.shots.delete(s.id); this.cast({ t: 'unshot', id: s.id });
        if (s.k === 'pearl') { if (s.by?.alive && this.players.has(s.by.id)) { this.pearl(s.by, s.x - dx * 0.5, s.y - dy * 0.5, s.z - dz * 0.5); } }
        else if (s.k === 'fireball') this.explode(s.x - dx * 0.2, s.y - dy * 0.2, s.z - dz * 0.2, s.from ? 2.1 : 2.6, 9, s.by);
        else if (target instanceof Player) { const h = Math.hypot(s.vx, s.vz) || 1; if (s.hot) this.ignite(target, 4); const k = s.k === 'arrow' ? 6 : 5.5; if (this.hurt(target, s.dmg, { by: s.by, cause: 'arrow', kx: s.vx / h * k, kz: s.vz / h * k }) && s.by) this.snd('ding', s.by); }
        else if (target) { if (s.hot && !MOBS[target.kind]!.fire) target.fire = this.now + 5000; this.hurtMob(target, s.dmg, s.by); }
        else if (hit && s.by) this.onShotBlock(s.k, hit.x, hit.y, hit.z, s.by);
        void ox; void oy; void oz;
      } else if (s.y < -10 || this.now - s.t > 8000) { this.shots.delete(s.id); this.cast({ t: 'unshot', id: s.id }); }
    }
  }
  private pearl(p: Player, x: number, y: number, z: number) {
    for (const [a, b, c] of [[0, 0, 0], [0, 1, 0], [0.5, 0, 0], [-0.5, 0, 0], [0, 0, 0.5], [0, 0, -0.5], [0, -1.8, 0]] as const) if (!bodyCollides(this.world, x + a, y + b, z + c, HEIGHT, 0.02) && this.canBeAt(p, x + a, y + b, z + c)) { this.fx('pearl', p.x, p.y + 1, p.z); this.place(p, x + a, y + b, z + c); this.hurt(p, 3, { cause: 'fall' }); return; }
  }

  // ------------------------------------------------------------ Objetos en el suelo
  private settle(x: number, y: number, z: number) { let yy = Math.floor(y); const bx = Math.floor(x), bz = Math.floor(z); while (yy > 0 && !this.world.solid(bx, yy - 1, bz)) yy--; return yy <= 0 ? -1 : yy - 1 + BLOCKS[this.world.get(bx, yy - 1, bz)]!.box[4] + 0.02; }
  drop(x: number, y: number, z: number, item: number, n: number, life = 90, x2?: Extra) {
    const sy = this.settle(x, y, z); if (sy < 0 || n <= 0) return;
    if (!x2) for (const d of this.drops.values()) if (d.item === item && !d.x2 && Math.abs(d.x - x) < 0.9 && Math.abs(d.z - z) < 0.9 && Math.abs(d.y - sy) < 1) { d.n += n; d.until = this.now + life * 1000; this.cast({ t: 'drop', d: dropInfo(d) }); return; }
    if (this.drops.size > 220) { const f = this.drops.keys().next().value!; this.drops.delete(f); this.cast({ t: 'undrop', id: f }); }
    const d: Drop = { id: this.alloc(), item, n, x, y: sy, z, t: this.now + 500, until: this.now + life * 1000, x2 }; this.drops.set(d.id, d); this.cast({ t: 'drop', d: dropInfo(d) });
  }
  dropsAt(x: number, y: number, z: number, item: number) { let n = 0; for (const d of this.drops.values()) if (d.item === item && Math.hypot(d.x - x, d.y - y, d.z - z) < 2.5) n += d.n; return n; }
  dropAll(p: Player, at: { x: number; y: number; z: number } = p) { if (this.keepInv) return; for (const s of p.inv) if (s) this.drop(at.x + Math.random() - 0.5, at.y + 0.5, at.z + Math.random() - 0.5, s[0], s[1], undefined, s[2]); if (p.armor) this.drop(at.x, at.y + 0.5, at.z, p.armor, 1, undefined, p.armorX); p.armor = 0; p.armorX = undefined; }
  private tickDrops() {
    if (this.tickN % 2) return;
    for (const d of this.drops.values()) {
      if (this.now > d.until) { this.drops.delete(d.id); this.cast({ t: 'undrop', id: d.id }); continue; }
      if (this.now < d.t) continue;
      for (const p of this.players.values()) {
        if (p.spec || !p.alive || p.away || Math.abs(p.x - d.x) > 1.3 || Math.abs(p.z - d.z) > 1.3 || d.y - p.y > 1.8 || p.y - d.y > 1 || !this.canPick(p, d.item)) continue;
        const left = this.pickup(p, d.item, d.n, d.x2); if (left === d.n) continue;
        p.invDirty = true; this.snd('pop', p);
        if (left) { d.n = left; this.cast({ t: 'drop', d: dropInfo(d) }); } else { this.drops.delete(d.id); this.cast({ t: 'undrop', id: d.id, by: p.id }); }
        break;
      }
    }
  }
  give(p: Player, id: number, n = 1, x?: Extra) { const left = Inv.add(p.inv, id, n, x); if (left) this.drop(p.x, p.y + 0.3, p.z, id, left, undefined, x); p.invDirty = true; }

  // ------------------------------------------------------------ Criaturas
  spawnMob(kind: string, x: number, y: number, z: number) { if (this.mobs.size >= 24) return null; const m: Mob = { id: this.alloc(), kind, b: newBody(x, y, z), hp: MOBS[kind]?.hp ?? 6, yaw: Math.random() * 6.28, think: 0, nextHit: 0, hurtUntil: 0, inp: { fwd: 0, side: 0, jump: false, sneak: false, sprint: false, yaw: 0 } }; this.mobs.set(m.id, m); this.cast({ t: 'join', e: mobInfo(m) }); return m; }
  hurtMob(m: Mob, n: number, by: Player | null) { if (this.now < m.hurtUntil) return; m.hurtUntil = this.now + 350; m.hp -= n; m.angry = true; if (by) m.by = by; else by = m.by ?? null; if (!MOBS[m.kind]?.foe) { m.flee = this.now + 5000; m.think = 0; } this.cast({ t: 'hurt', id: m.id }); if (m.hp <= 0) { this.mobs.delete(m.id); this.fx('poof', m.b.x, m.b.y + 0.8, m.b.z); this.cast({ t: 'leave', id: m.id }); this.onMobDeath(m, by); } }
  sight = 14;
  private tickMobs() {
    const w = this.world;
    for (const m of [...this.mobs.values()]) {
      const info = MOBS[m.kind]!, b = m.b; if (info.fly) { this.flyMob(m); continue; }
      if (this.now > m.think) {
        m.think = this.now + 250 + Math.random() * 200; m.inp.fwd = Math.min(1, m.inp.fwd);
        let near: Player | null = null, best = this.sight; if (this.hunts(m)) for (const p of this.living) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < best && Math.abs(p.y - b.y) < 7) { best = d; near = p; } }
        if (near) {
          const dy = near.y - b.y; m.inp.yaw = Math.atan2(-(near.x - b.x), -(near.z - b.z)); m.inp.fwd = best > 0.9 ? 1 : 0;
          if (m.kind === 'skeleton') { const see = this.sees(m, near); m.inp.fwd = !see || best > 9 ? 1 : best < 4 ? -1 : 0; if (see && this.now > m.nextHit) { if (m.nextHit) this.mobShoot(m, near); m.nextHit = this.now + 1500 + Math.random() * 900; } }
          else if (m.kind === 'boomer') { if (best < 2.8 && Math.abs(dy) < 3 && this.sees(m, near)) { if (!m.fuse) { m.fuse = this.now; this.cast({ t: 'fx', k: 'fuse', x: b.x, y: b.y + 1, z: b.z }); } } else if (best > 5) m.fuse = 0; if (m.fuse) m.inp.fwd = 0; }
          else if (best < 1.5 && Math.abs(dy) < 1.6 && this.now > m.nextHit) { m.nextHit = this.now + 1100; this.hurt(near, info.dmg, { cause: 'mob', kx: -Math.sin(m.inp.yaw) * 6, kz: -Math.cos(m.inp.yaw) * 6 }); this.cast({ t: 'swing', id: m.id }); }
        }
        else if (m.flee && this.now < m.flee) { if (Math.random() < 0.4) m.inp.yaw += (Math.random() - 0.5) * 2.4; m.inp.fwd = 1; }
        else { m.fuse = 0; if (Math.random() < 0.3) { m.inp.yaw = Math.random() * 6.28; m.inp.fwd = Math.random() < (info.foe ? 0.6 : 0.4) ? 1 : 0; } }
        // Se para ante el vacío, salta los escalones y nada si cae al agua.
        const s = Math.sign(m.inp.fwd) || 1, ax = b.x - Math.sin(m.inp.yaw) * 0.9 * s, az = b.z - Math.cos(m.inp.yaw) * 0.9 * s, wet = w.get(Math.floor(b.x), Math.floor(b.y + 0.5), Math.floor(b.z)), swim = LIQ[wet]! > 0;
        if (m.inp.fwd && b.ground && !swim && (this.settle(ax, b.y + 0.5, az) < b.y - 3 || ((!near || !info.fire) && LIQ[w.get(Math.floor(ax), Math.floor(b.y - 0.5), Math.floor(az))]! > (near ? 1 : 0)))) { m.inp.fwd = 0; if (!near) m.inp.yaw += 2 + Math.random() * 2; }
        m.inp.jump = swim || (m.kind === 'slime' || m.kind === 'magma' ? !!m.inp.fwd : !!m.inp.fwd && w.solid(Math.floor(ax), Math.floor(b.y + 0.2), Math.floor(az)));
        m.yaw = m.inp.yaw;
      }
      if (m.fuse && this.now - m.fuse > 1500) { this.mobs.delete(m.id); this.cast({ t: 'leave', id: m.id }); this.explode(b.x, b.y + 0.5, b.z, 2.8, info.dmg, null); continue; }
      step(w, b, m.inp, 1 / TICK, m.flee && this.now < m.flee ? 0.62 : info.speed);
      if (b.y < -5) { this.mobs.delete(m.id); this.cast({ t: 'leave', id: m.id }); }
    }
  }
  /** Los que vuelan van directos por el aire, guardan las distancias y disparan. */
  private flyMob(m: Mob) {
    const w = this.world, b = m.b, info = MOBS[m.kind]!, big = m.kind === 'ghast', r = info.w!, dt = 1 / TICK, inp = m.inp as Input & { up?: number };
    if (this.now > m.think) {
      m.think = this.now + 300 + Math.random() * 300; let near: Player | null = null, best = big ? 34 : 20; for (const p of this.living) { const d = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z); if (d < best) { best = d; near = p; } }
      const see = near && this.sees(m, near);
      if (near && (see || m.angry)) {
        const to = Math.atan2(-(near.x - b.x), -(near.z - b.z)), keep = big ? 14 : 5; m.yaw = to; m.inp.yaw = to + (best < keep ? Math.PI : best < keep + 5 ? 1.5 : 0) + (Math.random() - 0.5) * 0.8; m.inp.fwd = 1; inp.up = Math.sign(near.y + (big ? 5 : 1.5) - b.y + (Math.random() - 0.5) * 2);
        if (see && this.now > m.nextHit) { if (m.nextHit) { if (big) { this.fx('ghast', b.x, b.y + 1, b.z); this.mobFire(m, near, 'fireball', 14, 9); } else for (let i = 0; i < 3; i++) this.after(i * 0.28, () => { if (this.mobs.get(m.id) === m && near.alive) this.mobFire(m, near, 'ember', 17, info.dmg, 1.4); }); } m.nextHit = this.now + (big ? 3400 : 3800) + Math.random() * 1200; }
      } else if (Math.random() < 0.4) { m.yaw = m.inp.yaw = Math.random() * 6.28; m.inp.fwd = 1; inp.up = (Math.random() - 0.5) * 1.4; }
    }
    const v = info.speed, k = Math.min(1, dt * 2.5), free = (x: number, y: number, z: number) => { for (let q = Math.floor(y); q <= Math.floor(y + info.h - 0.05); q++) for (let c = Math.floor(z - r); c <= Math.floor(z + r); c++) for (let a = Math.floor(x - r); a <= Math.floor(x + r); a++) { const id = w.get(a, q, c); if (SOLID[id] || LIQ[id] || !w.inside(a, q, c)) return false; } return true; };
    b.vx += (-Math.sin(m.inp.yaw) * v * m.inp.fwd - b.vx) * k; b.vz += (-Math.cos(m.inp.yaw) * v * m.inp.fwd - b.vz) * k; b.vy += ((inp.up ?? 0) * v * 0.6 - b.vy) * k;
    if (free(b.x + b.vx * dt, b.y, b.z)) b.x += b.vx * dt; else b.vx *= -0.3; if (free(b.x, b.y, b.z + b.vz * dt)) b.z += b.vz * dt; else b.vz *= -0.3; if (free(b.x, b.y + b.vy * dt, b.z)) b.y += b.vy * dt; else { b.vy *= -0.3; inp.up = -(inp.up ?? 0); } b.ground = false;
  }
  /** Prende a alguien durante unos segundos (en los modos con fuego). */
  ignite(_p: Player, _sec: number): void {}
  protected sees(m: Mob, p: Player) { const x = m.b.x, y = m.b.y + 1.4, z = m.b.z, dx = p.x - x, dy = p.y + 1.4 - y, dz = p.z - z, d = Math.hypot(dx, dy, dz) || 1; return !raycast(this.world, x, y, z, dx / d, dy / d, dz / d, d - 0.3, true); }

  // ------------------------------------------------------------ Mensajes del cliente
  handle(p: Player, m: C2S) {
    const int = (...v: unknown[]) => v.every((n) => Number.isInteger(n) && Math.abs(n as number) < 1024);
    switch (m.t) {
      case 'swing': if (p.acts.take()) this.cast({ t: 'swing', id: p.id }, p); break;
      case 'attack': if (int(m.id) || Number.isInteger(m.id)) this.onAttack(p, m.id); break;
      case 'dig': if (int(m.s, m.x, m.y, m.z)) this.onDig(p, m.s, m.x, m.y, m.z); break;
      case 'place': if (int(m.x, m.y, m.z)) this.onPlace(p, m.x, m.y, m.z); break;
      case 'use': this.onUse(p); break;
      case 'release': this.onRelease(p); break;
      case 'djump': if (p.djump > 0 && p.alive && !p.spec && this.state === 'playing' && this.now - (p.cool.get('dj') ?? 0) > 400) { p.cool.set('dj', this.now); p.djump--; const d = lookDir(p.yaw, 0); this.push(p, d[0] * 9, 10.5, d[2] * 9); this.sendCaps(p); this.fx('poof', p.x, p.y, p.z); } break;
      case 'block': if (int(m.x, m.y, m.z) && !p.spec && p.alive && this.near(p, m.x, m.y, m.z) && p.acts.take()) this.useBlock(p, m.x, m.y, m.z); break;
      case 'npc': { const n = this.map.npcs.find((q) => q.id === m.id); if (n && !p.spec && p.alive && Math.hypot(n.x - p.x, n.y - p.y, n.z - p.z) < 7) this.onNpc(p, n.id); break; }
      case 'inv': this.onInv(p, m); break;
      case 'close': this.closeOpen(p); break;
      case 'craft': if (p.alive && !p.spec && Number.isInteger(m.i) && this.canCraft && p.acts.take()) { const out = RECIPES[m.i] && recipeIn(RECIPES[m.i]!, this.mode) ? Inv.craft(p.inv, m.i, p.tableOpen || this.nearTable(p)) : null; if (out) { p.invDirty = true; this.snd('craft', p); this.onCraft(p, out); } else this.snd('no', p); } break;
      case 'buy': if (p.alive && !p.spec && Number.isInteger(m.i) && p.acts.take()) this.onBuy(p, m.i); break;
      case 'vote': if (Number.isInteger(m.n)) this.onVote(p, m.n); break;
      case 'emote': if (Number.isInteger(m.k) && m.k >= 0 && m.k < 6 && p.alive && !p.spec && p.acts.take(4)) this.cast({ t: 'emote', id: p.id, k: m.k }); break;
    }
  }
  canCraft = false;
  private nearTable(p: Player) { for (let a = -3; a <= 3; a++) for (let b = -2; b <= 2; b++) for (let c = -3; c <= 3; c++) if (this.world.get(Math.floor(p.x) + a, Math.floor(p.y) + b, Math.floor(p.z) + c) === B.CRAFTING) return true; return false; }
  private useBlock(p: Player, x: number, y: number, z: number) {
    const id = this.world.get(x, y, z), k = key(x, y, z);
    if (this.onUseBlock(p, x, y, z, id)) return;
    if (BASE[id] === B.CHEST && this.state === 'playing') { const c = this.chests.get(k); if (c && this.canOpen(p, c)) { this.closeOpen(p); p.open = k; p.send({ t: 'open', k: 'chest', title: this.chestTitle(p, c), s: c.s }); this.fx('chest', x + 0.5, y + 0.5, z + 0.5); } }
    else if (id === B.CRAFTING && this.canCraft) { p.tableOpen = true; p.send({ t: 'open', k: 'craft', title: 'Mesa de trabajo' }); }
    else if (id === B.NOTE) this.fx('note', x + 0.5, y + 1.2, z + 0.5, Math.abs(x * 3 + z * 2 + y) % 8);
    else if (id === B.BELL) this.fx('bell', x + 0.5, y + 0.5, z + 0.5);
  }
  protected closeOpen(p: Player) { p.open = null; p.tableOpen = false; }
  private onInv(p: Player, m: Extract<C2S, { t: 'inv' }>) {
    if (p.spec || !p.alive || !p.acts.take()) return;
    if (m.op === 'creative') { if (p.creative && Number.isInteger(m.item) && Number.isInteger(m.b) && m.b! >= 0 && m.b! < 9 && isPlaceable(m.item!) && Number.isFinite(BLOCKS[m.item!]!.hard) && m.item !== B.CHEST && !isBed(m.item!)) { p.inv[m.b!] = [m.item!, 64]; p.invDirty = true; } return; }
    // Quitarse la armadura para arreglarla o encantarla: solo donde se gasta y si queda sitio.
    if (m.op === 'strip') { const i = p.inv.indexOf(null); if (this.wears && p.armor && i >= 0) { p.inv[i] = Inv.slot(p.armor, 1, p.armorX); p.armor = 0; p.armorX = undefined; p.invDirty = true; this.cast({ t: 'ent', id: p.id, p: { armor: 0 } }); this.snd('equip', p); } return; }
    const chest = p.open ? this.chests.get(p.open) ?? null : null;
    if (chest && !this.near(p, ...chest.p, 8)) { this.closeOpen(p); p.send({ t: 'shut' }); return; }
    const sp = (s: unknown) => (s === 'c' ? chest?.s ?? null : p.inv), from = sp(m.from), to = sp(m.to), a = m.a ?? -1, b = m.b ?? -1;
    if (!from || this.lockInv) return;
    if (chest?.f || chest?.k) { if (this.onOven(p, m, chest)) { p.useAt = 0; p.invDirty = true; p.send({ t: 'chest', s: chest.s }); } return; }
    let ok = false;
    if (m.op === 'move' || m.op === 'half') ok = !!to && Inv.move(from, a, to, b, m.op === 'half');
    else if (m.op === 'quick') ok = Inv.quick(from, a, chest ? (from === p.inv ? chest.s : p.inv) : null);
    else if (m.op === 'drop' && from === p.inv && this.state === 'playing') { const s = p.inv[a]; if (s && this.canDrop(p, s[0])) { const n = m.all ? s[1] : 1; s[1] -= n; if (!s[1]) p.inv[a] = null; const d = lookDir(p.yaw, 0); this.drop(p.x + d[0] * 1.9, p.y + 1, p.z + d[2] * 1.9, s[0], n, undefined, s[2]); ok = true; } }
    if (!ok) return;
    p.useAt = 0; p.invDirty = true;
    if (chest) for (const q of this.players.values()) if (q.open === p.open) q.send({ t: 'chest', s: chest.s });
  }
  lockInv = false;
  /** Movimientos con un horno abierto: qué cabe en cada hueco lo decide el modo. */
  onOven(_p: Player, _m: Extract<C2S, { t: 'inv' }>, _c: Chest): boolean { return false; }
  hungry(p: Player) { return p.hp < 20; }
  /** Devuelve true si la comida alimenta en vez de curar. */
  fed(_p: Player, _n: number) { return false; }
  onHit(_p: Player, _m: Mob): void {}
  /** ¿Persigue esta criatura al jugador ahora mismo? */
  hunts(m: Mob) { return MOBS[m.kind]?.foe ?? false; }

  // ------------------------------------------------------------ Ganchos de los modos
  spawnFor(p: Player): P4 { const s = this.map.spawns, used = new Set(this.active.filter((q) => q !== p).map((q) => q.d.spawn)); let i = 0; while (i < s.length - 1 && used.has(i)) i++; p.d.spawn = i; return s[i]!; }
  /** Inventario y permisos iniciales, antes de empezar. */
  setup(p: Player): void { void p; }
  labels(): Label[] { return this.map.labels; }
  side(p: Player): Sidebar | null { void p; return null; }
  shownItem(p: Player) { return p.held; }
  scoreText(p: Player) { return p.kills === 1 ? '1 baja' : `${p.kills} bajas`; }
  chestTitle(_p: Player, _c: Chest) { return 'Cofre'; }
  onJoin(_p: Player): void {}
  onRejoin(_p: Player): void {}
  onLeave(_p: Player): void {}
  onStart(): void {}
  onTick(): void {}
  onStep(_p: Player): void {}
  onVoid(p: Player) { if (this.state === 'playing') this.hurt(p, 1000, { cause: 'void' }); else { const s = this.spawnFor(p); this.place(p, ...s); } }
  onDeath(v: Player, _by: Player | null, _h: Hurt): void { this.eliminate(v); }
  onMobDeath(_m: Mob, _by: Player | null): void {}
  onBroken(p: Player, x: number, y: number, z: number, id: number): void { void p; if (this.blockDrops) { const d = BLOCKS[id]!.drop ?? id; if (d) this.drop(x + 0.5, y + 0.3, z + 0.5, d, 1); } }
  onPlaced(_p: Player, _x: number, _y: number, _z: number, _id: number): void {}
  onShotBlock(_k: string, _x: number, _y: number, _z: number, _by: Player): void {}
  onNpc(_p: Player, _id: string): void {}
  onBuy(_p: Player, _i: number): void {}
  onVote(_p: Player, _n: number): void {}
  onCraft(_p: Player, _id: number): void {}
  onUseBlock(_p: Player, _x: number, _y: number, _z: number, _id: number): boolean { return false; }
  onUseItem(_p: Player, _id: number): boolean { return false; }
  canBreak(_p: Player, _x: number, _y: number, _z: number, _id: number): boolean { return true; }
  canPlace(_p: Player, _x: number, _y: number, _z: number, _id: number): boolean { return true; }
  canExplode(_x: number, _y: number, _z: number, _id: number): boolean { return true; }
  canHurt(_v: Player, _h: Hurt): boolean { return true; }
  canShoot(_p: Player): boolean { return this.state === 'playing'; }
  canOpen(_p: Player, _c: Chest): boolean { return true; }
  canPick(_p: Player, _item: number): boolean { return true; }
  canDrop(_p: Player, _item: number): boolean { return true; }
  canBeAt(_p: Player, _x: number, _y: number, _z: number): boolean { return true; }
  pickup(p: Player, item: number, n: number, x?: Extra): number { return Inv.add(p.inv, item, n, x); }
  checkWin(): void {}
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const distBox = (e: P3, b: { x: number; y: number; z: number }, w = 0.3, h = HEIGHT) => Math.hypot(clamp(e[0], b.x - w, b.x + w) - e[0], clamp(e[1], b.y, b.y + h) - e[1], clamp(e[2], b.z - w, b.z + w) - e[2]);
const dropInfo = (d: Drop): DropInfo => ({ id: d.id, item: d.item, n: d.n, x: d.x, y: d.y, z: d.z });
const mobInfo = (m: Mob): EntInfo => ({ id: m.id, kind: 'mob', mob: m.kind, name: MOBS[m.kind]?.name ?? m.kind, x: m.b.x, y: m.b.y, z: m.b.z, yaw: m.yaw });
export const levelOf = (xp: number) => 1 + Math.floor(Math.sqrt(xp / 60));
export { key };
