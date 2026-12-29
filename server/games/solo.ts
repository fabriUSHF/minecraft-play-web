import { inflateRawSync } from 'node:zlib';
import { B, BASE, BLOCKS, WOOL, isBed, turned } from '../../shared/blocks.ts';
import { FUEL, I, SMELT, maxStack, pickLevel, pickOf, type Slot } from '../../shared/items.ts';
import { SEA, WILD, WILD_H, wildMap } from '../../shared/maps/wild.ts';
import type { P3, P4 } from '../../shared/maps/types.ts';
import { MOBS } from '../../shared/mobs.ts';
import { EYE, bodyCollides } from '../../shared/physics.ts';
import { F, TICK, type C2S, type Sidebar } from '../../shared/protocol.ts';
import { World } from '../../shared/world.ts';
import { config } from '../config.ts';
import * as Inv from '../inventory.ts';
import type { Player } from '../player.ts';
import { Room, key, type Chest, type Hurt, type Mob, type Oven, type RoomHost, type RoomOpts, type SoloState } from '../room.ts';
import { col } from './common.ts';

/** Segundos reales que dura un día completo, y tramo de noche cerrada (0 amanece, 0,5 anochece). */
const DAY = 720, DUSK = 0.54, DAWN = 0.95, COOK = config.test ? 0.6 : 8, GROW = config.test ? 1 : 110;
type Goal = { id: string; name: string; hint: string; coins: number; ok: (s: Solo, p: Player) => boolean };
const has = (...ids: number[]) => (s: Solo, p: Player) => ids.some((id) => s.seen.has(id) || Inv.count(p.inv, id) > 0 || p.armor === id);
const GOALS: Goal[] = [
  { id: 'madera', name: 'Manos a la obra', hint: 'Rompe un tronco', coins: 10, ok: has(B.LOG, B.SPRUCE_LOG, B.BIRCH_LOG) },
  { id: 'mesa', name: 'Taller propio', hint: 'Fabrica una mesa de trabajo (E)', coins: 10, ok: has(B.CRAFTING) },
  { id: 'pico', name: 'A picar', hint: 'Fabrica un pico en la mesa', coins: 10, ok: has(I.WOOD_PICK, I.STONE_PICK, I.IRON_PICK) },
  { id: 'piedra', name: 'Edad de Piedra', hint: 'Fabrica un pico de piedra', coins: 15, ok: has(I.STONE_PICK, I.IRON_PICK) },
  { id: 'luz', name: 'Hágase la luz', hint: 'Fabrica antorchas con carbón', coins: 15, ok: has(B.TORCH) },
  { id: 'noche', name: 'Sigues vivo', hint: 'Llega al segundo día', coins: 30, ok: (s) => s.day > 1 },
  { id: 'carne', name: 'A la brasa', hint: 'Cocina carne en un horno', coins: 15, ok: has(I.STEAK) },
  { id: 'hierro', name: 'Metalurgia', hint: 'Funde hierro en un horno', coins: 25, ok: has(I.IRON) },
  { id: 'cama', name: 'Dulces sueños', hint: 'Duerme en una cama (lana y tablones)', coins: 25, ok: (s) => s.slept },
  { id: 'pan', name: 'Vida de campo', hint: 'Cultiva trigo y hornea pan', coins: 25, ok: (s) => s.baked },
  { id: 'armadura', name: 'Bien vestido', hint: 'Fabrica una armadura de hierro', coins: 40, ok: has(I.IRON_ARMOR, I.DIAMOND_ARMOR) },
  { id: 'diamante', name: '¡Diamantes!', hint: 'Baja a lo más hondo con un pico de hierro', coins: 60, ok: has(I.DIAMOND) },
  { id: 'veterano', name: 'Superviviente', hint: 'Llega al día 10', coins: 100, ok: (s) => s.day >= 10 },
];
const CHEST_LOOT: [number, number, number, number][][] = [
  [[I.BREAD, 1, 3, 9], [I.APPLE, 1, 4, 8], [I.SEEDS, 2, 6, 7], [B.TORCH, 2, 6, 7], [I.COAL, 1, 4, 6], [B.PLANKS, 4, 12, 6], [I.STRING, 1, 3, 5], [I.IRON, 1, 2, 3], [I.STONE_AXE, 1, 1, 2], [B.SAPLING, 1, 3, 5], [WOOL, 1, 3, 4]],
  [[I.IRON, 2, 6, 9], [I.GOLD, 1, 4, 6], [I.DIAMOND, 1, 2, 2], [I.BONE, 2, 5, 7], [I.POWDER, 1, 4, 6], [I.ARROW, 4, 12, 7], [I.BREAD, 1, 3, 6], [I.IRON_SWORD, 1, 1, 2], [I.CHAIN_ARMOR, 1, 1, 2], [I.GAPPLE, 1, 1, 2], [B.TNT, 1, 2, 2], [I.EMERALD, 1, 2, 3], [I.BOW, 1, 1, 2]],
];
const LEAVES = new Set<number>([B.LEAVES, B.SPRUCE_LEAVES, B.CHERRY_LEAVES]), LOGS = new Set<number>([B.LOG, B.SPRUCE_LOG, B.BIRCH_LOG]), LOOSE = new Set<number>([B.SAND, B.RED_SAND, B.GRAVEL]), SOIL = new Set<number>([B.GRASS, B.DIRT, B.SNOWY_GRASS, B.FARMLAND, B.PATH]), CROPS = new Set<number>([B.WHEAT_0, B.WHEAT_1, B.WHEAT_2]);
const roll = (n: number) => Math.floor(Math.random() * n);

/** Supervivencia en solitario: un mundo por cuenta que se guarda solo y se detiene mientras no se juega. */
export class Solo extends Room {
  readonly uid: number; day = 1; slept = false; baked = false;
  /** Lo fabricado o talado desde que se abrió el mundo: cuenta para los logros aunque se gaste enseguida. */
  readonly seen = new Set<number>();
  private readonly seed: number; private time: number; private spawn: P4; private bed: P3 | null; private goals: Set<string>; private kills: number; private falls: number; private keep: SoloState['me'];
  private n = 0; private dirty = true; private saveAt = 0; private paused = false; private plants = new Map<string, { p: P3; at: number }>(); private todo: { at: number; p: P3 }[] = []; private gone = false;

  constructor(hub: RoomHost, o: RoomOpts) {
    const q = o.solo ?? { uid: 0, seed: roll(1e9) }, sv = q.saved, st = sv?.state;
    const w = sv && new World(WILD, WILD_H, WILD, new Uint8Array(inflateRawSync(sv.data, { maxOutputLength: WILD * WILD * WILD_H })));
    if (w && w.data.length !== WILD * WILD * WILD_H) throw new Error('Mundo guardado con tamaño inesperado');
    super('solo', w && st ? { world: w, env: { sky: 'day', fog: 170, music: 'calm', sea: SEA, cycle: true }, spawns: [st.spawn], labels: [], npcs: [], chests: [], view: [st.spawn[0], st.spawn[1] + 12, st.spawn[2], 0, -1], kept: true } : wildMap(q.seed), hub, { ...o, priv: true });
    this.uid = q.uid; this.seed = st?.seed ?? q.seed; this.time = st?.time ?? 0.04; this.day = st?.day ?? 1; this.spawn = st?.spawn ?? this.map.spawns[0]!; this.bed = st?.bed ?? null; this.goals = new Set(st?.goals); this.kills = st?.kills ?? 0; this.falls = st?.deaths ?? 0; this.keep = st?.me ?? null; this.slept = this.goals.has('cama'); this.baked = this.goals.has('pan'); this.dirty = !st;
    this.pvp = false; this.regen = false; this.keepInv = true; this.canCraft = true; this.lateJoin = true; this.voidY = -8; this.sight = 16; this.state = 'playing'; this.startedAt = Date.now(); this.saveAt = Date.now() + 60_000;
    if (st) for (const c of st.chests) this.chests.set(key(...c.p), { p: c.p, s: c.s, tier: -1, f: c.f });
    else for (const c of this.chests.values()) { const t = CHEST_LOOT[c.tier]!, sum = t.reduce((a, l) => a + l[3], 0); for (let k = 4 + roll(4); k > 0; k--) { let q2 = Math.random() * sum; const l = t.find((x) => (q2 -= x[3]) < 0) ?? t[0]!; c.s[roll(27)] = [l[0], l[1] + roll(l[2] - l[1] + 1)]; } c.tier = -1; }
    const d = this.world.data, L = WILD * WILD; for (let i = 0; i < d.length; i++) { const id = d[i]!; if (id === B.SAPLING || CROPS.has(id)) this.plant([i % WILD, Math.floor(i / L), Math.floor(i / WILD) % WILD]); else if (!st && BASE[id] === B.FURNACE) { const p: P3 = [i % WILD, Math.floor(i / L), Math.floor(i / WILD) % WILD]; this.chests.set(key(...p), oven(p)); } }
    for (const [k, x, y, z] of st?.mobs ?? []) if (MOBS[k]) this.spawnMob(k, x, y, z);
  }

  // ------------------------------------------------------------ Entrada, salida y guardado
  override canJoin(spec: boolean) { return spec || this.active.length ? 'Es un mundo para un solo jugador.' : super.canJoin(false); }
  override spawnFor(): P4 { return this.keep && this.keep.hp > 0 ? this.keep.at : this.home(); }
  override setup(p: Player) { const k = this.keep; p.food = 20; p.sat = 5; if (k && k.hp > 0) { p.hp = k.hp; p.abs = k.abs; p.food = k.food; p.sat = k.sat; p.inv = Inv.emptyInv().map((_, i) => k.inv[i] ?? null); p.armor = k.armor; } p.safeUntil = this.now + 4000; }
  override onJoin(p: Player) { this.clock(p); if (!this.keep) { this.herd(p, 9, 14, 46); this.title('Supervivencia', 'Consigue madera antes de que anochezca', '#c8f0a0', 4500, p); } else this.title(`Día ${this.day}`, this.night ? 'Es de noche: ten cuidado' : 'Bienvenido de vuelta', '#c8f0a0', 3000, p); }
  override onRejoin(p: Player) { this.paused = false; this.clock(p); }
  override detach(p: Player) { super.detach(p); this.paused = true; void this.save(); }
  override leave(p: Player, silent = false) { if (this.players.has(p.id)) void this.save(); this.gone = true; this.closed = true; super.leave(p, silent); }
  override set(x: number, y: number, z: number, id: number) { this.dirty = true; super.set(x, y, z, id); }
  snapshotState(): SoloState {
    const p = this.active[0], r = (n: number) => Math.round(n * 1000) / 1000;
    if (p) this.keep = p.alive ? { at: [r(p.x), r(p.y), r(p.z), r(p.yaw)], hp: r(p.hp), abs: p.abs, food: r(p.food), sat: r(p.sat), inv: p.inv, armor: p.armor } : { at: this.home(), hp: 0, abs: 0, food: 20, sat: 5, inv: [], armor: 0 };
    return { v: 1, seed: this.seed, time: r(this.time), day: this.day, spawn: this.spawn, bed: this.bed, goals: [...this.goals], kills: this.kills, deaths: this.falls, me: this.keep, chests: [...this.chests.values()].map((c) => ({ p: c.p, s: c.s, tier: -1, f: c.f })), mobs: [...this.mobs.values()].filter((m) => !MOBS[m.kind]!.foe).map((m) => [m.kind, r(m.b.x), r(m.b.y), r(m.b.z)]) };
  }
  /** Solo viajan los bloques si alguno ha cambiado desde el último guardado. */
  save(): Promise<void> { if (this.gone || !this.uid) return Promise.resolve(); const d = this.dirty; this.dirty = false; this.saveAt = Date.now() + 60_000; return this.hub.saveWorld(this.uid, d ? this.world.data.slice() : null, this.snapshotState()).catch((e) => { this.dirty ||= d; console.error('[mundo]', e); }); }

  // ------------------------------------------------------------ Bucle
  get night() { return this.time > DUSK && this.time < DAWN; }
  private clock(to?: Player) { const m = { t: 'time', v: this.time, len: DAY, day: this.day } as const; to ? to.send(m) : this.cast(m); }
  override tick(now: number) {
    const p = this.active[0]; if (!this.paused || !p) { super.tick(now); return; }
    // En pausa no pasa el tiempo; solo se vigila que quien se desconectó vuelva.
    this.now = now; if (p.away && now - p.s.lostAt > this.grace * 1000) this.leave(p, true); else if (p.invDirty) { p.invDirty = false; p.send({ t: 'inv', s: p.inv, armor: p.armor }); }
  }
  override handle(p: Player, m: C2S) { if (m.t === 'pause') { this.paused = m.on === true && p.alive; if (!this.paused) this.clock(p); return; } super.handle(p, m); }
  override onTick() {
    const p = this.active[0]; if (!p) return; const n = ++this.n, was = this.time; this.time += 1 / (TICK * DAY);
    if (was < DUSK && this.time >= DUSK) this.title('Anochece', 'Los monstruos salen en la oscuridad', '#9db0ea', 3500);
    if (this.time >= 1) this.dawn();
    if (n % 200 === 0) this.clock();
    if (n % 10 === 0) this.ovens(p);
    if (this.todo.length) { const due = this.todo.filter((t) => t.at <= this.now); if (due.length) { this.todo = this.todo.filter((t) => t.at > this.now); for (const t of due) this.decay(t.p); } }
    if (n % 20 === 0) { this.body(p); this.grow(); this.sun(p); this.reward(p); }
    if (n % 30 === 0 && p.alive) this.spawnFoe(p);
    if (n % 400 === 0 && [...this.mobs.values()].filter((m) => !MOBS[m.kind]!.foe).length < 7) this.herd(p, 2, 32, 60);
    if (this.now > this.saveAt) void this.save();
  }
  private dawn() { this.time = 0; this.day++; this.clock(); this.title(`Día ${this.day}`, 'Has sobrevivido otra noche', '#ffe27a', 3500); void this.save(); }

  /** Cada segundo: cansancio, hambre, curación y aire. */
  private body(p: Player) {
    if (!p.alive) return; const last = p.d.at as P3 | undefined; p.d.at = [p.x, p.y, p.z] satisfies P3; if (last) p.tired += Math.min(8, Math.hypot(p.x - last[0], p.z - last[2])) * (p.flags & F.SPRINT ? 0.024 : 0.008); const food = Math.ceil(p.food), air = p.air, hp = p.hp;
    if (p.hp < 20 && p.food >= 16 && this.now - p.lastHitAt > 3000 && this.n % 60 === 0) { p.hp = Math.min(20, p.hp + 1); p.tired += 1.5; }
    while (p.tired >= 4) { p.tired -= 4; if (p.sat > 0) p.sat = Math.max(0, p.sat - 1); else p.food = Math.max(0, p.food - 1); }
    if (p.food <= 0 && p.hp > 1 && this.n % 80 === 0) this.hurt(p, 1, { cause: 'hunger' });
    if (this.world.get(Math.floor(p.x), Math.floor(p.y + EYE - 0.1), Math.floor(p.z)) === B.WATER) { p.air = Math.max(0, p.air - 0.8); if (!p.air) this.hurt(p, 2, { cause: 'drown' }); } else p.air = Math.min(10, p.air + 4);
    if (food !== Math.ceil(p.food) || air !== p.air || hp !== p.hp) this.sendHp(p);
  }
  override hungry(p: Player) { return p.food < 20; }
  override fed(p: Player, n: number) { p.food = Math.min(20, p.food + n); p.sat = Math.min(p.food, p.sat + n * 0.7); return true; }
  override onHit(p: Player) { p.tired += 0.1; }
  private reward(p: Player) { for (const g of GOALS) if (!this.goals.has(g.id) && g.ok(this, p)) { this.goals.add(g.id); this.snd('phase', p); this.title(g.name, 'Logro conseguido', '#ffd83d', 2600, p); this.hub.goal(p.s, g.id, g.coins); break; } }

  // ------------------------------------------------------------ Criaturas
  private lit(x: number, y: number, z: number, r = 7) { for (let b = -4; b <= 4; b++) for (let c = -r; c <= r; c++) for (let a = -r; a <= r; a++) if (Math.abs(a) + Math.abs(b) + Math.abs(c) <= r + 1 && BLOCKS[this.world.get(x + a, y + b, z + c)]!.light > 7) return true; return false; }
  private room(x: number, y: number, z: number) { return this.world.solid(x, y - 1, z) && !LEAVES.has(this.world.get(x, y - 1, z)) && !this.world.solid(x, y, z) && !this.world.solid(x, y + 1, z) && this.world.get(x, y, z) !== B.WATER; }
  private around(p: Player, a: number, b: number): [number, number] | null { const t = Math.random() * 6.28, r = a + Math.random() * (b - a), x = Math.floor(p.x + Math.cos(t) * r), z = Math.floor(p.z + Math.sin(t) * r); return x > 3 && z > 3 && x < WILD - 4 && z < WILD - 4 ? [x, z] : null; }
  private spawnFoe(p: Player) {
    const foes = [...this.mobs.values()].filter((m) => MOBS[m.kind]!.foe).length, w = this.world, night = this.night; if (foes >= (night ? Math.min(12, 3 + this.day * 2) : 4)) return;
    for (let k = 0; k < 6; k++) {
      const q = this.around(p, 15, 32); if (!q) continue; const [x, z] = q, sky = w.top(x, z, SEA + 42); let y = sky;
      if (!night || Math.random() < 0.5) { y = Math.floor(p.y) + roll(17) - 8; for (let i = 0; i < 10 && y > 2 && !this.room(x, y, z); i++) y--; if (y > sky - 4) { if (!night) continue; y = sky; } }
      if (y < 2 || !this.room(x, y, z) || this.lit(x, y, z)) continue; const v = Math.random(), kind = v < 0.45 ? 'zombie' : v < 0.68 ? 'skeleton' : v < 0.87 ? 'spider' : this.day > 1 || y < sky - 4 ? 'boomer' : 'zombie'; this.spawnMob(kind, x + 0.5, y, z + 0.5); return;
    }
  }
  /** El sol quema a zombis y esqueletos, y lo que queda muy lejos desaparece. */
  private sun(p: Player) {
    for (const m of [...this.mobs.values()]) { const foe = MOBS[m.kind]!.foe, d = Math.hypot(m.b.x - p.x, m.b.z - p.z), open = this.world.top(Math.floor(m.b.x), Math.floor(m.b.z), SEA + 42) <= m.b.y + 0.5;
      if (d > (foe ? 62 : 90) || (foe && !this.night && open && d > 22 && Math.random() < 0.15)) { this.mobs.delete(m.id); this.cast({ t: 'leave', id: m.id }); } else if (!this.night && open && (m.kind === 'zombie' || m.kind === 'skeleton') && this.time > 0.03 && this.time < 0.48) { this.fx('burn', m.b.x, m.b.y + 1, m.b.z); this.hurtMob(m, 2, null); } }
  }
  private herd(p: Player, n: number, a: number, b: number) { for (let k = 0; k < n * 8 && n > 0; k++) { const q = this.around(p, a, b); if (!q) continue; const y = this.world.top(q[0], q[1], SEA + 42), g = this.world.get(q[0], y - 1, q[1]); if ((g !== B.GRASS && g !== B.SNOWY_GRASS) || !this.room(q[0], y, q[1])) continue; if (!this.spawnMob(['pig', 'cow', 'sheep', 'chicken'][roll(4)]!, q[0] + 0.5, y, q[1] + 0.5)) return; n--; } }
  override hunts(m: Mob) { return super.hunts(m) && (m.kind !== 'spider' || this.night || !!m.angry || m.b.y < SEA - 4); }
  override onMobDeath(m: Mob, by: Player | null) {
    if (by) { by.kills++; if (MOBS[m.kind]!.foe) this.kills++; } else if (MOBS[m.kind]!.foe) return; const d = (id: number, a: number, b: number) => { const n = a + roll(b - a + 1); if (n) this.drop(m.b.x, m.b.y + 0.3, m.b.z, id, n); };
    switch (m.kind) { case 'zombie': d(I.ROTTEN, 0, 2); if (Math.random() < 0.06) d(I.IRON, 1, 1); break; case 'skeleton': d(I.BONE, 0, 2); d(I.ARROW, 0, 3); break; case 'spider': d(I.STRING, 1, 2); break; case 'boomer': d(I.POWDER, 1, 2); break; case 'pig': d(I.RAW_MEAT, 1, 3); break; case 'cow': d(I.RAW_MEAT, 1, 2); d(I.HIDE, 0, 2); break; case 'sheep': d(WOOL, 1, 2); d(I.RAW_MEAT, 1, 1); break; case 'chicken': d(I.FEATHER, 1, 2); d(I.RAW_MEAT, 1, 1); break; }
  }

  // ------------------------------------------------------------ Bloques
  override onBroken(p: Player, x: number, y: number, z: number, id: number) {
    const b = BASE[id]!, at = (i: number, n = 1) => { if (n > 0) this.drop(x + 0.5, y + 0.3, z + 0.5, i, n, 300); }; p.tired += 0.012; this.plants.delete(key(x, y, z));
    if (LEAVES.has(id)) { if (p.held === I.SHEARS) at(id); else this.leaf(x, y, z, id); }
    else if (id === B.TALL_GRASS) { if (Math.random() < 0.18) at(I.SEEDS); }
    else if (CROPS.has(id)) { at(I.SEEDS, id === B.WHEAT_2 ? 1 + roll(3) : 1); if (id === B.WHEAT_2) at(I.WHEAT, 1 + roll(2)); }
    else if (isBed(id)) { at(id); if (this.bed && key(...this.bed) === key(x, y, z)) this.bed = null; }
    else if (id === B.GLASS || id === B.ICE) { if (id === B.ICE && this.world.get(x, y - 1, z)) this.set(x, y, z, B.WATER); }
    else if (id === B.GLOWSTONE || pickOf(p.held) >= pickLevel(b)) at(BLOCKS[id]!.drop ?? b, id === B.COAL_ORE ? 1 + roll(2) : 1);
    else p.send({ t: 'bar', text: ['', 'Necesitas un pico', 'Necesitas un pico de piedra', 'Necesitas un pico de hierro', 'Necesitas un pico de diamante'][pickLevel(b)]! });
    if (LOGS.has(id)) this.seen.add(id), this.todo.push({ at: this.now + 1200, p: [x, y, z] });
    this.flow(x, y, z); this.fall(x, y, z);
  }
  private leaf(x: number, y: number, z: number, id: number) { const r = Math.random(); if (r < 0.07) this.drop(x + 0.5, y + 0.3, z + 0.5, B.SAPLING, 1, 300); else if (r < 0.13 && id === B.LEAVES) this.drop(x + 0.5, y + 0.3, z + 0.5, I.APPLE, 1, 300); else if (r < 0.18) this.drop(x + 0.5, y + 0.3, z + 0.5, I.STICK, 1, 300); }
  /** Las hojas que se quedan sin tronco cerca se caen solas, unas cuantas cada vez. */
  private decay([x, y, z]: P3) {
    const w = this.world, loose: P3[] = []; for (let b = -3; b <= 5; b++) for (let c = -4; c <= 4; c++) for (let a = -4; a <= 4; a++) { const X = x + a, Y = y + b, Z = z + c; if (!LEAVES.has(w.get(X, Y, Z))) continue; let held = false; for (let j = -4; j <= 4 && !held; j++) for (let k = -4; k <= 4 && !held; k++) for (let i = -4; i <= 4; i++) if (Math.abs(i) + Math.abs(j) + Math.abs(k) <= 5 && LOGS.has(w.get(X + i, Y + j, Z + k))) { held = true; break; } if (!held) loose.push([X, Y, Z]); }
    if (!loose.length) return; for (let k = 0; k < 9 && loose.length; k++) { const [q] = loose.splice(roll(loose.length), 1), id = w.get(...q!); this.set(...q!, 0); this.leaf(...q!, id); } if (loose.length) this.todo.push({ at: this.now + 350, p: [x, y, z] });
  }
  /** Arena y grava sin apoyo caen de golpe hasta el suelo. */
  private fall(x: number, y: number, z: number) { const w = this.world; for (let k = y + 1; LOOSE.has(w.get(x, k, z)); k++) { const id = w.get(x, k, z); let t = k; while (t > 1 && !w.solid(x, t - 1, z)) t--; if (t === k) return; this.set(x, k, z, 0); this.set(x, t, z, id); } }
  /** El agua entra en el hueco abierto a su lado y cae por él, sin inundar la cueva entera. */
  private flow(x: number, y: number, z: number) { const w = this.world, wet = (a: number, b: number, c: number) => w.get(a, b, c) === B.WATER; if (w.get(x, y, z) || !(wet(x, y + 1, z) || wet(x + 1, y, z) || wet(x - 1, y, z) || wet(x, y, z + 1) || wet(x, y, z - 1))) return; for (let k = y; k > 0 && !w.solid(x, k, z) && !wet(x, k, z); k--) this.set(x, k, z, B.WATER); }
  override canPlace(_p: Player, x: number, y: number, z: number, id: number) { const under = this.world.get(x, y - 1, z); if (id === B.SAPLING || id === B.POPPY || id === B.DANDELION || id === B.CORNFLOWER || id === B.TALL_GRASS) return SOIL.has(under); if (id === B.CACTUS) return under === B.SAND || under === B.CACTUS; if (id === B.TORCH || isBed(id)) return this.world.solid(x, y - 1, z); return x > 0 && z > 0 && x < WILD - 1 && z < WILD - 1; }
  override onPlaced(_p: Player, x: number, y: number, z: number, id: number) { if (id === B.FURNACE) this.chests.set(key(x, y, z), oven([x, y, z])); else if (id === B.SAPLING) this.plant([x, y, z]); if (LOOSE.has(id) && !this.world.solid(x, y - 1, z)) { this.set(x, y, z, 0); let t = y; while (t > 1 && !this.world.solid(x, t - 1, z)) t--; this.set(x, t, z, id); } }
  override canExplode(_x: number, y: number, _z: number, id: number) { return y > 1 && BASE[id] !== B.FURNACE && BASE[id] !== B.FURNACE_LIT && id !== B.WATER; }

  // ------------------------------------------------------------ Huerto
  private plant(p: P3) { this.plants.set(key(...p), { p, at: this.now + GROW * 1000 * (0.6 + Math.random() * 0.8) }); }
  private moist(x: number, y: number, z: number) { for (let c = -4; c <= 4; c++) for (let a = -4; a <= 4; a++) if (this.world.get(x + a, y - 1, z + c) === B.WATER) return true; return false; }
  private grow() { for (const [k, q] of this.plants) { if (this.now < q.at) continue; this.plants.delete(k); this.ripen(q.p); } }
  private ripen([x, y, z]: P3): boolean {
    const w = this.world, id = w.get(x, y, z);
    if (id === B.WHEAT_0 || id === B.WHEAT_1) { this.set(x, y, z, id + 1); if (id === B.WHEAT_0) { this.plant([x, y, z]); if (this.moist(x, y, z)) { const q = this.plants.get(key(x, y, z))!; q.at -= GROW * 450; } } return true; }
    if (id !== B.SAPLING) return false; for (let k = 1; k < 7; k++) if (w.solid(x, y + k, z)) { this.plant([x, y, z]); return false; }
    // El árbol se dibuja en una copia pequeña y se vuelca bloque a bloque para que viaje al cliente.
    const t = new World(9, 12, 9), rnd = Object.assign(() => Math.random(), { int: (a: number, b: number) => a + roll(b - a + 1), pick: <T>(a: readonly T[]) => a[roll(a.length)]!, chance: (c: number) => Math.random() < c, shuffle: <T>(a: T[]) => a }); t.tree(4, 0, 4, rnd, B.LOG, B.LEAVES); this.set(x, y, z, 0);
    for (let b = 0; b < 12; b++) for (let c = 0; c < 9; c++) for (let a = 0; a < 9; a++) { const v = t.get(a, b, c), o = w.get(x + a - 4, y + b, z + c - 4); if (v && (!o || (v === B.LOG && LEAVES.has(o)))) this.set(x + a - 4, y + b, z + c - 4, v); } return true;
  }

  // ------------------------------------------------------------ Usar bloques: horno, cama, azada, semillas y abono
  override onUseBlock(p: Player, x: number, y: number, z: number, id: number): boolean {
    const b = BASE[id]!, held = p.held, above = this.world.get(x, y + 1, z), k = key(x, y, z);
    if (b === B.FURNACE || b === B.FURNACE_LIT) { let c = this.chests.get(k); if (!c) this.chests.set(k, (c = oven([x, y, z]))); p.open = k; p.tableOpen = false; p.send({ t: 'open', k: 'furnace', title: 'Horno', s: c.s }); this.gauge(p, c); return true; }
    if (isBed(id)) { this.sleep(p, [x, y, z]); return true; }
    if ((held === I.WOOD_HOE || held === I.IRON_HOE) && SOIL.has(id) && id !== B.FARMLAND && (!above || BLOCKS[above]!.shape === 'cross')) { if (above) this.set(x, y + 1, z, 0); this.set(x, y, z, B.FARMLAND); this.fx('place', x + 0.5, y + 1, z + 0.5, B.DIRT); return true; }
    if (held === I.SEEDS && id === B.FARMLAND && !above) { this.spend(p); this.set(x, y + 1, z, B.WHEAT_0); this.plant([x, y + 1, z]); this.fx('place', x + 0.5, y + 1, z + 0.5, B.WHEAT_0); return true; }
    if (held === I.BONE && (id === B.WHEAT_0 || id === B.WHEAT_1 || id === B.SAPLING)) { this.plants.delete(k); if (this.ripen([x, y, z])) { this.spend(p); this.fx('grow', x + 0.5, y + 0.4, z + 0.5); } return true; }
    return false;
  }
  private sleep(p: Player, at: P3) {
    this.bed = at; if (!this.night) { p.send({ t: 'bar', text: 'Aquí reaparecerás. Solo se duerme de noche' }); return; }
    if ([...this.mobs.values()].some((m) => MOBS[m.kind]!.foe && Math.hypot(m.b.x - p.x, m.b.y - p.y, m.b.z - p.z) < 9)) { p.send({ t: 'bar', text: 'No puedes dormir: hay monstruos cerca' }); return; }
    this.slept = true; p.send({ t: 'dream' }); this.time = 0.999; for (const m of [...this.mobs.values()]) if (MOBS[m.kind]!.foe) { this.mobs.delete(m.id); this.cast({ t: 'leave', id: m.id }); }
  }
  /** Junto a la cama si sigue en pie; si no, el punto de partida. */
  private home(): P4 {
    if (this.bed && isBed(this.world.get(...this.bed))) { const [x, y, z] = this.bed; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) for (const k of [0, -1, 1]) if (this.room(x + a, y + k, z + b)) return [x + a + 0.5, y + k, z + b + 0.5, 0]; }
    const [x, y, z, yaw] = this.spawn; let k = y; while (k < WILD_H - 3 && bodyCollides(this.world, x, k, z)) k++; while (k > 1 && !this.world.solid(Math.floor(x), k - 1, Math.floor(z))) k--; return [x, k, z, yaw];
  }
  override onDeath(p: Player, _by: Player | null, _h: Hurt) {
    this.falls++; this.keepInv = false; this.dropAll(p); this.keepInv = true; p.inv = Inv.emptyInv(); p.invDirty = true; p.food = 20; p.sat = 5; p.tired = 0; p.air = 10; this.map.view = [p.x, Math.min(WILD_H + 4, p.y + 7), p.z, p.yaw, -1.2];
    this.cast({ t: 'ent', id: p.id, p: { armor: 0 } }); p.send({ t: 'chat', ch: 'sys', m: `Tus cosas te esperan 5 minutos en ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}`, c: '#ffd98a' });
    this.respawnIn(p, 3, () => this.home(), () => { for (const m of [...this.mobs.values()]) if (MOBS[m.kind]!.foe && Math.hypot(m.b.x - p.x, m.b.z - p.z) < 14) { this.mobs.delete(m.id); this.cast({ t: 'leave', id: m.id }); } });
  }
  override drop(x: number, y: number, z: number, item: number, n: number, _life = 300) { super.drop(x, y, z, item, n, 300); }
  override deathText() { return ''; }
  override onCraft(_p: Player, id: number) { this.seen.add(id); if (id === I.BREAD) this.baked = true; }

  // ------------------------------------------------------------ Horno
  private ovens(p: Player) {
    for (const c of this.chests.values()) {
      const f = c.f; if (!f) continue; const [a, u, o] = c.s, out = a ? SMELT.get(a[0]) : undefined, fits = out !== undefined && (!o || (o[0] === out && o[1] < maxStack(out))); let moved = false; const lit = f.burn > 0;
      if (fits && f.burn <= 0 && u && FUEL.has(u[0])) { f.burn = f.max = FUEL.get(u[0])! * COOK; if (--u[1] <= 0) c.s[1] = null; moved = true; }
      if (f.burn > 0) { f.burn = Math.max(0, f.burn - 10 / TICK); if (fits) { f.cook += 10 / TICK; if (f.cook >= COOK) { f.cook = 0; if (--a![1] <= 0) c.s[0] = null; if (o) o[1]++; else c.s[2] = [out!, 1]; moved = true; } } else f.cook = 0; } else f.cook = Math.max(0, f.cook - 1);
      if (lit !== f.burn > 0) { const id = this.world.get(...c.p); this.set(...c.p, turned(f.burn > 0 ? B.FURNACE_LIT : B.FURNACE, BLOCKS[id]!.face)); }
      if (p.open === key(...c.p)) { if (moved) p.send({ t: 'chest', s: c.s }); if (lit || f.burn > 0 || moved) this.gauge(p, c); }
    }
  }
  private gauge(p: Player, c: Chest) { const f = c.f!; p.send({ t: 'furnace', burn: f.max ? Math.round(f.burn / f.max * 100) / 100 : 0, cook: Math.round(f.cook / COOK * 100) / 100 }); }
  override onOven(p: Player, m: Extract<C2S, { t: 'inv' }>, c: Chest): boolean {
    const a = m.a ?? -1, b = m.b ?? -1, fit = (i: number, id: number) => (i === 0 ? SMELT.has(id) : i === 1 && FUEL.has(id));
    if (m.op === 'quick') {
      if (m.from === 'c') return Inv.quick(c.s, a, p.inv); const s = Number.isInteger(a) ? p.inv[a] : null; if (!s) return false;
      for (const i of [0, 1]) if (fit(i, s[0]) && (!c.s[i] || (c.s[i]![0] === s[0] && c.s[i]![1] < maxStack(s[0])))) { const one: Slot[] = [c.s[i]!], left = Inv.add(one, s[0], s[1]); c.s[i] = one[0]!; p.inv[a] = left ? [s[0], left] : null; return true; } return false;
    }
    if (m.op !== 'move' && m.op !== 'half') return false; const from = m.from === 'c' ? c.s : p.inv, to = m.to === 'c' ? c.s : p.inv, s = from[a], d = to[b]; if (!s) return false;
    if (m.to === 'c' && !fit(b, s[0])) { p.send({ t: 'bar', text: b === 2 ? 'Aquí sale lo cocinado' : b ? 'Eso no arde' : 'Eso no se puede cocinar' }); return false; } if (m.from === 'c' && d && d[0] !== s[0] && !fit(a, d[0])) return false;
    return Inv.move(from, a, to, b, m.op === 'half');
  }

  override side(p: Player): Sidebar | null {
    const h = (6 + this.time * 24) % 24, next = GOALS.find((g) => !this.goals.has(g.id)); void p;
    return { title: `DÍA ${this.day}`, lines: [`${col(this.night ? '#9db0ea' : '#ffe27a', `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 6) * 10).padStart(2, '0')}`)} ${this.night ? 'noche' : 'día'}`, `Logros ${col('#ffd83d', `${this.goals.size}/${GOALS.length}`)}`, ...(next ? ['', col('#c8f0a0', next.name), next.hint] : [])] };
  }
  override scoreText() { return `${this.day} días`; }
}
const oven = (p: P3): Chest => ({ p, s: Inv.emptyInv(3), tier: -1, f: { burn: 0, max: 0, cook: 0 } satisfies Oven });
