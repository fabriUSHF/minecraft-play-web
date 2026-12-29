import { inflateRawSync } from 'node:zlib';
import { B, BASE, BLOCKS, LIQ, WOOL, isBed, isPortal, turned } from '../../shared/blocks.ts';
import { deals, enchName, enchantable, forge, levelOn, lootBook, xpNeed, type Extra } from '../../shared/enchants.ts';
import { FUEL, I, SMELT, WEAR, itemDef, maxStack, pickLevel, pickOf, type Slot } from '../../shared/items.ts';
import { LAVA_Y, NETHER, NETHER_ENV, NETHER_H, netherMap } from '../../shared/maps/nether.ts';
import { SEA, WILD, WILD_H, enrich, wildMap } from '../../shared/maps/wild.ts';
import type { GameMap, P3, P4 } from '../../shared/maps/types.ts';
import { MOBS } from '../../shared/mobs.ts';
import { EYE, bodyCollides, lookDir } from '../../shared/physics.ts';
import { F, TICK, type C2S, type Offer, type Sidebar } from '../../shared/protocol.ts';
import { rng, type Rng } from '../../shared/rng.ts';
import { World, raycast } from '../../shared/world.ts';
import { config } from '../config.ts';
import * as Inv from '../inventory.ts';
import { Liquids } from '../liquid.ts';
import type { Player } from '../player.ts';
import { Room, key, type Chest, type Drop, type Hurt, type Mob, type Oven, type RoomHost, type RoomOpts, type SoloState } from '../room.ts';
import { col } from './common.ts';

/** Segundos reales que dura un día completo, y tramo de noche cerrada (0 amanece, 0,5 anochece). */
const DAY = 720, DUSK = 0.54, DAWN = 0.95, COOK = config.test ? 0.6 : 8, GROW = config.test ? 1 : 110, GATE = config.test ? 600 : 2200;
/** Un bloque del Nether equivale a este número de bloques de la isla. */
const RATIO = WILD / NETHER;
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
  { id: 'cubo', name: 'Con el agua a cuestas', hint: 'Fabrica un cubo con 3 hierros y llénalo', coins: 15, ok: has(I.WATER_BUCKET, I.LAVA_BUCKET) },
  { id: 'magia', name: 'Toque mágico', hint: 'Encanta algo: mesa, lapislázuli y experiencia', coins: 40, ok: (s) => s.magic },
  { id: 'nether', name: 'Al otro lado', hint: 'Marco de obsidiana de 4×5 y un mechero', coins: 60, ok: (s) => s.where === 1 },
  { id: 'blaze', name: 'Jugar con fuego', hint: 'Vence a un blaze en la fortaleza del Nether', coins: 50, ok: has(I.BLAZE_ROD) },
  { id: 'veterano', name: 'Superviviente', hint: 'Llega al día 10', coins: 100, ok: (s) => s.day >= 10 },
];
const CHEST_LOOT: [number, number, number, number][][] = [
  [[I.BREAD, 1, 3, 9], [I.APPLE, 1, 4, 8], [I.SEEDS, 2, 6, 7], [B.TORCH, 2, 6, 7], [I.COAL, 1, 4, 6], [B.PLANKS, 4, 12, 6], [I.STRING, 1, 3, 5], [I.IRON, 1, 2, 3], [I.STONE_AXE, 1, 1, 2], [B.SAPLING, 1, 3, 5], [WOOL, 1, 3, 4]],
  [[I.IRON, 2, 6, 9], [I.GOLD, 1, 4, 6], [I.DIAMOND, 1, 2, 2], [I.BONE, 2, 5, 7], [I.POWDER, 1, 4, 6], [I.ARROW, 4, 12, 7], [I.BREAD, 1, 3, 6], [I.IRON_SWORD, 1, 1, 2], [I.CHAIN_ARMOR, 1, 1, 2], [I.GAPPLE, 1, 1, 2], [B.TNT, 1, 2, 2], [I.EMERALD, 1, 2, 3], [I.BOW, 1, 1, 2], [I.LAPIS, 3, 8, 5], [I.MAGIC_BOOK, 1, 1, 3], [I.BUCKET, 1, 1, 3]],
  [[I.GOLD, 2, 7, 9], [I.IRON, 2, 6, 7], [I.DIAMOND, 1, 3, 4], [B.OBSIDIAN, 2, 5, 6], [I.QUARTZ, 4, 12, 7], [I.LAPIS, 4, 10, 5], [I.MAGIC_BOOK, 1, 1, 6], [I.FLINT_STEEL, 1, 1, 4], [I.GAPPLE, 1, 2, 3], [I.FIREBALL, 1, 1, 3], [I.GOLD_PICK, 1, 1, 3], [I.IRON_ARMOR, 1, 1, 2], [I.ARROW, 6, 16, 5]],
];
/** Mineral que suelta experiencia y que la Fortuna multiplica: [mínimo, máximo de objetos, experiencia]. */
const ORES = new Map<number, [number, number, number]>([[B.COAL_ORE, [1, 2, 2]], [B.LAPIS_ORE, [3, 6, 4]], [B.DIAMOND_ORE, [1, 1, 6]], [B.EMERALD_ORE, [1, 1, 6]], [B.QUARTZ_ORE, [1, 1, 3]], [B.NETHER_GOLD, [1, 1, 1]]]);
const MEND = new Set<number>([B.PLANKS, B.COBBLE, I.GOLD, I.DIAMOND, I.HIDE, I.STRING, I.IRON]), PLANTS = new Set<number>([B.SAPLING, B.POPPY, B.DANDELION, B.CORNFLOWER, B.TALL_GRASS]);
const LEAVES = new Set<number>([B.LEAVES, B.SPRUCE_LEAVES, B.CHERRY_LEAVES]), LOGS = new Set<number>([B.LOG, B.SPRUCE_LOG, B.BIRCH_LOG]), LOOSE = new Set<number>([B.SAND, B.RED_SAND, B.GRAVEL]), SOIL = new Set<number>([B.GRASS, B.DIRT, B.SNOWY_GRASS, B.FARMLAND, B.PATH]), CROPS = new Set<number>([B.WHEAT_0, B.WHEAT_1, B.WHEAT_2]);
const roll = (n: number) => Math.floor(Math.random() * n);
const RND = Object.assign(() => Math.random(), { int: (a: number, b: number) => a + roll(b - a + 1), pick: <T>(a: readonly T[]) => a[roll(a.length)]!, chance: (c: number) => Math.random() < c, shuffle: <T>(a: T[]) => a }) as Rng;
/** Uno de los dos mundos de la partida: la isla o el Nether. Mientras no se está en él, espera congelado. */
interface Dim { map: GameMap; world: World; chests: Map<string, Chest>; mobs: Map<number, Mob>; drops: Map<number, Drop>; plants: Map<string, { p: P3; at: number }>; fires: Map<string, { p: P3; at: number }>; todo: { at: number; p: P3 }[]; liq: Liquids; dirty: boolean; left: number }

/** Supervivencia en solitario: un mundo por cuenta que se guarda solo y se detiene mientras no se juega. */
export class Solo extends Room {
  readonly uid: number; day = 1; slept = false; baked = false; magic = false;
  /** 0 en la isla, 1 en el Nether. */
  where = 0;
  /** Lo fabricado o talado desde que se abrió el mundo: cuenta para los logros aunque se gaste enseguida. */
  readonly seen = new Set<number>();
  private readonly seed: number; private time: number; private spawn: P4; private bed: P3 | null; private goals: Set<string>; private kills: number; private falls: number; private keep: SoloState['me'];
  private n = 0; private dirty = true; private saveAt = 0; private paused = false; private plants: Dim['plants'] = new Map(); private fires: Dim['fires'] = new Map(); private todo: Dim['todo'] = []; private liq: Liquids; private gone = false;
  private dims: [Dim, Dim | null]; private offer: number; private fresh: boolean;

  constructor(hub: RoomHost, o: RoomOpts) {
    const q = o.solo ?? { uid: 0, seed: roll(1e9) }, sv = q.saved, st = sv?.state;
    const w = sv && new World(WILD, WILD_H, WILD, new Uint8Array(inflateRawSync(sv.data, { maxOutputLength: WILD * WILD * WILD_H })));
    if (w && w.data.length !== WILD * WILD * WILD_H) throw new Error('Mundo guardado con tamaño inesperado');
    super('solo', w && st ? { world: w, env: { sky: 'day', fog: 170, music: 'calm', sea: SEA, cycle: true }, spawns: [st.spawn], labels: [], npcs: [], chests: [], view: [st.spawn[0], st.spawn[1] + 12, st.spawn[2], 0, -1], kept: true } : wildMap(q.seed), hub, { ...o, priv: true });
    this.uid = q.uid; this.seed = st?.seed ?? q.seed; this.time = st?.time ?? 0.04; this.day = st?.day ?? 1; this.spawn = st?.spawn ?? this.map.spawns[0]!; this.bed = st?.bed ?? null; this.goals = new Set(st?.goals); this.kills = st?.kills ?? 0; this.falls = st?.deaths ?? 0; this.keep = st?.me ?? null; this.slept = this.goals.has('cama'); this.baked = this.goals.has('pan'); this.magic = this.goals.has('magia'); this.dirty = this.fresh = !st; this.offer = st?.offer ?? roll(2 ** 31); this.wears = true;
    this.pvp = false; this.regen = false; this.keepInv = true; this.canCraft = true; this.lateJoin = true; this.voidY = -8; this.sight = 16; this.state = 'playing'; this.startedAt = Date.now(); this.saveAt = Date.now() + 60_000;
    if (st) for (const c of st.chests) this.chests.set(key(...c.p), { p: c.p, s: c.s, tier: -1, f: c.f, k: c.k });
    else for (const c of this.chests.values()) stock(c);
    if (st && !st.rich) this.modernize(st);
    this.liq = this.stream(this.world, false); this.survey(!st);
    for (const [k, x, y, z] of st?.mobs ?? []) if (MOBS[k]) this.spawnMob(k, x, y, z);
    this.dims = [this.stow(), null];
    if (sv?.nether && st?.nether) {
      const nw = new World(NETHER, NETHER_H, NETHER, new Uint8Array(inflateRawSync(sv.nether, { maxOutputLength: NETHER * NETHER * NETHER_H }))); if (nw.data.length !== NETHER * NETHER * NETHER_H) throw new Error('Nether guardado con tamaño inesperado');
      this.openNether({ world: nw, env: NETHER_ENV, spawns: [[NETHER / 2, 40, NETHER / 2, 0]], labels: [], npcs: [], chests: [], view: [NETHER / 2, 40, NETHER / 2, 0, -1], kept: true }, st.nether);
      if (st.me?.dim === 1 && st.me.hp > 0) this.swap(1);
    }
  }
  /** Mundos empezados antes de que hubiera lapislázuli y lava: se añaden donde el terreno sigue tal como se generó. */
  private modernize(st: SoloState) {
    const base = wildMap(this.seed, false).world.orient(), now = this.world, at = st.me?.at, L = WILD * WILD;
    enrich(now, this.seed, (x0, z0, x1, z1) => {
      for (const q of [at, st.bed, st.spawn]) if (q && q[0] > x0 - 10 && q[0] < x1 + 10 && q[2] > z0 - 10 && q[2] < z1 + 10) return false;
      for (const c of st.chests) if (c.p[0] >= x0 && c.p[0] <= x1 && c.p[2] >= z0 && c.p[2] <= z1) return false;
      for (let z = Math.max(0, z0); z <= Math.min(WILD - 1, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(WILD - 1, x1); x++) for (let i = z * WILD + x; i < now.data.length; i += L) if (now.data[i] !== base.data[i] && now.data[i] !== B.LAPIS_ORE) return false;
      return true;
    }); this.dirty = true;
  }

  // ------------------------------------------------------------ Dos mundos: la isla y el Nether
  private stream(w: World, hot: boolean) {
    return new Liquids(w, (x, y, z, id) => {
      const old = w.get(x, y, z); if (LIQ[id] && old) { this.plants.delete(key(x, y, z)); this.fires.delete(key(x, y, z)); if (old === B.TORCH || old === B.SAPLING) super.drop(x + 0.5, y + 0.3, z + 0.5, old, 1, 300); else if (CROPS.has(old)) super.drop(x + 0.5, y + 0.3, z + 0.5, I.SEEDS, 1, 300); } this.set(x, y, z, id);
    }, (x, y, z) => this.fx('fizz', x + 0.5, y + 0.9, z + 0.5), hot);
  }
  /** Plantas que crecen, fuegos encendidos y hornos que venían con el terreno. */
  private survey(ovens: boolean) { const { data: d, sx, sz } = this.world, L = sx * sz; for (let i = 0; i < d.length; i++) { const id = d[i]!; if (id === B.SAPLING || CROPS.has(id)) this.plant([i % sx, Math.floor(i / L), Math.floor(i / sx) % sz]); else if (id === B.FIRE) this.kindle([i % sx, Math.floor(i / L), Math.floor(i / sx) % sz]); else if (ovens && BASE[id] === B.FURNACE) { const p: P3 = [i % sx, Math.floor(i / L), Math.floor(i / sx) % sz]; this.chests.set(key(...p), oven(p)); } } }
  private stow(): Dim { return { map: this.map, world: this.world, chests: this.chests, mobs: this.mobs, drops: this.drops, plants: this.plants, fires: this.fires, todo: this.todo, liq: this.liq, dirty: this.dirty, left: Date.now() }; }
  private swap(to: 0 | 1) { const d = this.dims[to]!; this.dims[this.where] = this.stow(); this.where = to; const { left, ...rest } = d; Object.assign(this, rest); const gone = Date.now() - left; for (const q of this.drops.values()) q.until += gone; }
  private openNether(map: GameMap, saved?: SoloState['nether']) {
    const here = this.stow(), w = map.kept ? map.world : map.world.orient(); Object.assign(this, { map, world: w, chests: new Map(), mobs: new Map(), drops: new Map(), plants: new Map(), fires: new Map(), todo: [], dirty: !saved } satisfies Partial<Dim>); this.liq = this.stream(w, true);
    for (const c of map.chests) { const q: Chest = { s: Inv.emptyInv(27), tier: c.tier, p: c.p }; stock(q); this.chests.set(key(...c.p), q); } for (const c of saved?.chests ?? []) this.chests.set(key(...c.p), { p: c.p, s: c.s, tier: -1, f: c.f, k: c.k });
    this.survey(false); for (const [k, x, y, z] of saved?.mobs ?? []) if (MOBS[k]) this.spawnMob(k, x, y, z); this.dims[1] = this.stow(); const { left, ...rest } = here; void left; Object.assign(this, rest);
  }
  /** Cruza el portal: mismo punto a otra escala, por el portal más cercano o por uno nuevo. */
  private travel(p: Player) {
    const to = this.where ? 0 : 1, k = to ? 1 / RATIO : RATIO; if (to && !this.dims[1]) this.openNether(netherMap(this.seed));
    const tx = p.x * k, tz = p.z * k; this.shift(p, to); const w = this.world, at = this.gateNear(tx, tz, to ? 18 : 28) ?? this.buildGate(Math.max(8, Math.min(w.sx - 10, Math.floor(tx))), Math.max(8, Math.min(w.sz - 9, Math.floor(tz))));
    this.arrive(p, [...at, p.yaw]); p.d.gate = 0; p.d.lock = true; this.clear(p, 12); this.snd('portal', p); this.title(to ? 'El Nether' : 'De vuelta en la isla', to ? 'El agua se evapora y las camas no sirven' : '', to ? '#ff8a5a' : '#c8f0a0', 3200, p); void this.save();
  }
  private shift(p: Player, to: 0 | 1) { if (p.open || p.tableOpen) p.send({ t: 'shut' }); this.closeOpen(p); this.clearAir(); this.swap(to); p.fire = 0; p.d.at = undefined; p.d.safe = undefined; }
  private arrive(p: Player, at: P4) { [p.x, p.y, p.z, p.yaw] = at; p.safeUntil = this.now + 4000; this.sync(p); this.clock(p); this.place(p, ...at); }
  private clear(p: Player, r: number) { for (const m of [...this.mobs.values()]) if (MOBS[m.kind]!.foe && Math.hypot(m.b.x - p.x, m.b.y - p.y, m.b.z - p.z) < r) { this.mobs.delete(m.id); this.cast({ t: 'leave', id: m.id }); } }
  private gateNear(x: number, z: number, r: number): P3 | null { const { data: d, sx, sz } = this.world, L = sx * sz; let best = r, at: P3 | null = null; for (let i = L; i < d.length; i++) { if (!isPortal(d[i]!) || isPortal(d[i - L]!)) continue; const a = i % sx + 0.5, c = Math.floor(i / sx) % sz + 0.5, q = Math.hypot(a - x, c - z); if (q < best) { best = q; at = [a, Math.floor(i / L), c]; } } return at; }
  /** Levanta un portal en el hueco libre más cercano, o se lo abre si no hay ninguno. */
  private buildGate(tx: number, tz: number): P3 {
    const w = this.world, soft = (x: number, y: number, z: number) => { const id = w.get(x, y, z); return !id || (BLOCKS[id]!.shape === 'cross' && !CROPS.has(id)); }, firm = (x: number, y: number, z: number) => w.solid(x, y, z) && !LEAVES.has(w.get(x, y, z)) && !this.chests.has(key(x, y, z));
    const fits = (x: number, y: number, z: number) => { for (let c = -1; c <= 1; c++) for (let a = -1; a <= 2; a++) { if (!firm(x + a, y - 1, z + c)) return false; for (let b = 0; b < 4; b++) if (!soft(x + a, y + b, z + c)) return false; } return true; };
    let at: P3 | null = null; const lo = 6, hiX = w.sx - 8, hiZ = w.sz - 7;
    for (let r = 0; r <= 16 && !at; r++) for (let c = -r; c <= r && !at; c++) for (let a = -r; a <= r && !at; a++) { if (Math.max(Math.abs(a), Math.abs(c)) !== r) continue; const x = tx + a, z = tz + c; if (x < lo || z < lo || x > hiX || z > hiZ) continue; if (this.where) { for (let y = LAVA_Y + 3; y < NETHER_H - 8; y++) if (fits(x, y, z)) { at = [x, y, z]; break; } } else { const y = w.top(x, z, SEA + 42); if (y > SEA && fits(x, y, z)) at = [x, y, z]; } }
    const [x, y, z] = at ?? [tx, this.where ? 30 : Math.max(SEA + 2, w.top(tx, tz, SEA + 42)), tz];
    for (let c = -1; c <= 1; c++) for (let a = -1; a <= 2; a++) { if (!at || !c) this.set(x + a, y - 1, z + c, B.OBSIDIAN); for (let b = 0; b < 4; b++) this.set(x + a, y + b, z + c, c ? 0 : b === 3 || a < 0 || a > 1 ? B.OBSIDIAN : 0); }
    for (let b = 0; b < 3; b++) for (let a = 0; a < 2; a++) this.set(x + a, y + b, z, B.PORTAL_X); return [x + 1, y, z + 0.5];
  }
  /** ¿Es el interior de un marco de obsidiana? Si lo es, lo enciende. */
  private lightGate(x: number, y: number, z: number): boolean {
    const w = this.world, open = (a: number, b: number, c: number) => { const i = w.get(a, b, c); return w.inside(a, b, c) && (!i || i === B.FIRE); }, ob = (a: number, b: number, c: number) => w.get(a, b, c) === B.OBSIDIAN;
    for (const [dx, dz, id] of [[1, 0, B.PORTAL_X], [0, 1, B.PORTAL_Z]] as const) {
      let Y = y; while (y - Y < 10 && open(x, Y - 1, z)) Y--; let a = 0; while (a < 10 && open(x - dx * (a + 1), Y, z - dz * (a + 1))) a++; const X = x - dx * a, Z = z - dz * a; let n = 0; while (n < 11 && open(X + dx * n, Y, Z + dz * n)) n++; if (n < 2 || n > 10) continue;
      const row = (b: number, f: typeof ob) => { for (let i = 0; i < n; i++) if (!f(X + dx * i, b, Z + dz * i)) return false; return true; }; let h = 0; while (h < 11 && row(Y + h, open) && ob(X - dx, Y + h, Z - dz) && ob(X + dx * n, Y + h, Z + dz * n)) h++;
      if (h < 3 || h > 10 || !row(Y - 1, ob) || !row(Y + h, ob)) continue; for (let b = 0; b < h; b++) for (let i = 0; i < n; i++) this.set(X + dx * i, Y + b, Z + dz * i, id); this.fx('portal', x + 0.5, y + 1, z + 0.5); return true;
    } return false;
  }
  /** Un portal al que le falta un trozo de marco se apaga entero. */
  private checkGate(x: number, y: number, z: number) { for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) { const X = x + a, Y = y + b, Z = z + c, id = this.world.get(X, Y, Z); if (!isPortal(id)) continue; const dx = id === B.PORTAL_X ? 1 : 0, dz = 1 - dx, ok = (q: number) => q === id || q === B.OBSIDIAN; if (![[dx, 0, dz], [-dx, 0, -dz], [0, 1, 0], [0, -1, 0]].every(([i, j, k]) => ok(this.world.get(X + i!, Y + j!, Z + k!)))) this.set(X, Y, Z, 0); } }

  // ------------------------------------------------------------ Entrada, salida y guardado
  override canJoin(spec: boolean) { return spec || this.active.length ? 'Es un mundo para un solo jugador.' : super.canJoin(false); }
  override spawnFor(): P4 { return this.keep && this.keep.hp > 0 && (this.keep.dim ?? 0) === this.where ? this.keep.at : this.home(); }
  override setup(p: Player) { const k = this.keep; p.food = 20; p.sat = 5; p.lv = k?.lv ?? 0; p.xp = k?.xp ?? 0; if (k && k.hp > 0) { p.hp = k.hp; p.abs = k.abs; p.food = k.food; p.sat = k.sat; p.inv = Inv.emptyInv().map((_, i) => k.inv[i] ?? null); p.armor = k.armor; p.armorX = k.ax; if (isPortal(this.world.get(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z)))) p.d.lock = true; } p.safeUntil = this.now + 4000; }
  override onJoin(p: Player) { this.clock(p); if (!this.keep) { this.herd(p, 9, 14, 46); this.title('Supervivencia', 'Consigue madera antes de que anochezca', '#c8f0a0', 4500, p); } else this.title(`Día ${this.day}`, this.night ? 'Es de noche: ten cuidado' : 'Bienvenido de vuelta', '#c8f0a0', 3000, p); }
  override onRejoin(p: Player) { this.paused = false; this.clock(p); }
  override detach(p: Player) { super.detach(p); this.paused = true; void this.save(); }
  override leave(p: Player, silent = false) { if (this.players.has(p.id)) void this.save(); this.gone = true; this.closed = true; super.leave(p, silent); }
  override set(x: number, y: number, z: number, id: number) {
    const old = this.world.get(x, y, z); if (old === id) return; this.dirty = true; super.set(x, y, z, id); this.liq.wake(x, y, z);
    if (id === B.FIRE) this.kindle([x, y, z]); else if (old === B.FIRE) this.fires.delete(key(x, y, z)); if (old === B.OBSIDIAN || isPortal(old)) this.checkGate(x, y, z);
  }
  snapshotState(): SoloState {
    const p = this.active[0], r = (n: number) => Math.round(n * 1000) / 1000;
    if (p) this.keep = p.alive ? { at: [r(p.x), r(p.y), r(p.z), r(p.yaw)], hp: r(p.hp), abs: p.abs, food: r(p.food), sat: r(p.sat), inv: p.inv, armor: p.armor, ax: p.armorX, lv: p.lv, xp: p.xp, dim: this.where } : { at: this.spawn, hp: 0, abs: 0, food: 20, sat: 5, inv: [], armor: 0, lv: p.lv, xp: p.xp };
    this.dims[this.where] = this.stow(); const [a, b] = this.dims, box = (d: Dim) => ({ chests: [...d.chests.values()].map((c) => ({ p: c.p, s: c.s, tier: -1, f: c.f, k: c.k })), mobs: [...d.mobs.values()].filter((m) => !MOBS[m.kind]!.foe).map((m): [string, number, number, number] => [m.kind, r(m.b.x), r(m.b.y), r(m.b.z)]) });
    return { v: 1, seed: this.seed, time: r(this.time), day: this.day, spawn: this.spawn, bed: this.bed, goals: [...this.goals], kills: this.kills, deaths: this.falls, me: this.keep, ...box(a), ...(b && { nether: box(b) }), offer: this.offer, rich: true };
  }
  /** Solo viajan los bloques si alguno ha cambiado desde el último guardado. */
  save(): Promise<void> {
    if (this.gone || !this.uid) return Promise.resolve(); this.saveAt = Date.now() + 60_000; const st = this.snapshotState(), [a, b] = this.dims, da = a.dirty, db = !!b?.dirty, first = this.fresh; this.fresh = false; a.dirty = false; if (b) b.dirty = false; this.dirty = false;
    return this.hub.saveWorld(this.uid, da ? a.world.data.slice() : null, st, db ? b!.world.data.slice() : first ? null : undefined).catch((e) => { this.fresh ||= first; for (const [i, bad] of [[0, da], [1, db]] as const) if (bad) { this.dims[i]!.dirty = true; if (this.where === i) this.dirty = true; } console.error('[mundo]', e); });
  }

  // ------------------------------------------------------------ Bucle
  get night() { return this.time > DUSK && this.time < DAWN; }
  private clock(to?: Player) { const m = { t: 'time', v: this.time, len: DAY, day: this.day } as const; to ? to.send(m) : this.cast(m); }
  override tick(now: number) {
    const p = this.active[0]; if (!this.paused || !p) { super.tick(now); return; }
    // En pausa no pasa el tiempo; solo se vigila que quien se desconectó vuelva.
    this.now = now; if (p.away && now - p.s.lostAt > this.grace * 1000) this.leave(p, true); else if (p.invDirty) { p.invDirty = false; p.send({ t: 'inv', s: p.inv, armor: p.armor, ax: p.armorX }); }
  }
  override handle(p: Player, m: C2S) { if (m.t === 'pause') { this.paused = m.on === true && p.alive; if (!this.paused) this.clock(p); return; } if (m.t === 'enchant') { if (p.alive && Number.isInteger(m.i) && p.acts.take()) this.enchant(p, m.i); return; } super.handle(p, m); }
  override onTick() {
    const p = this.active[0]; if (!p) return; this.liq.tick(); const n = ++this.n, was = this.time; this.time += 1 / (TICK * DAY);
    if (was < DUSK && this.time >= DUSK) this.title('Anochece', 'Los monstruos salen en la oscuridad', '#9db0ea', 3500);
    if (this.time >= 1) this.dawn();
    if (n % 200 === 0) this.clock();
    if (n % 10 === 0) this.ovens(p);
    if (this.todo.length) { const due = this.todo.filter((t) => t.at <= this.now); if (due.length) { this.todo = this.todo.filter((t) => t.at > this.now); for (const t of due) this.decay(t.p); } }
    if (n % 20 === 0) { this.body(p); this.grow(); this.sun(p); this.reward(p); }
    if (n % 10 === 0) this.heat(p); if (n % 4 === 0 && this.gate(p)) return;
    if (n % 30 === 0 && p.alive) { if (this.where) this.spawnFiend(p); else this.spawnFoe(p); }
    if (n % 400 === 0 && !this.where && [...this.mobs.values()].filter((m) => !MOBS[m.kind]!.foe).length < 7) this.herd(p, 2, 32, 60);
    if (this.now > this.saveAt) void this.save();
  }
  private dawn() { this.time = 0; this.day++; this.clock(); this.title(`Día ${this.day}`, 'Has sobrevivido otra noche', '#ffe27a', 3500); void this.save(); }

  /** Cada segundo: cansancio, hambre, curación y aire. */
  private body(p: Player) {
    if (!p.alive) return; const last = p.d.at as P3 | undefined; p.d.at = [p.x, p.y, p.z] satisfies P3; if (last) p.tired += Math.min(8, Math.hypot(p.x - last[0], p.z - last[2])) * (p.flags & F.SPRINT ? 0.024 : 0.008); const food = Math.ceil(p.food), air = p.air, hp = p.hp;
    if (p.hp < 20 && p.food >= 16 && this.now - p.lastHitAt > 3000 && this.n % 60 === 0) { p.hp = Math.min(20, p.hp + 1); p.tired += 1.5; }
    while (p.tired >= 4) { p.tired -= 4; if (p.sat > 0) p.sat = Math.max(0, p.sat - 1); else p.food = Math.max(0, p.food - 1); }
    if (p.food <= 0 && p.hp > 1 && this.n % 80 === 0) this.hurt(p, 1, { cause: 'hunger' });
    if (LIQ[this.world.get(Math.floor(p.x), Math.floor(p.y + EYE - 0.1), Math.floor(p.z))] === 1) { p.air = Math.max(0, p.air - 0.8 / (levelOn(p.armorX, 'resp') + 1)); if (!p.air) this.hurt(p, 2, { cause: 'drown' }); } else p.air = Math.min(10, p.air + 4);
    if (food !== Math.ceil(p.food) || air !== p.air || hp !== p.hp) this.sendHp(p);
  }
  /** Cada medio segundo: quién se quema, quién se apaga y qué se deshace en la lava. */
  private heat(p: Player) {
    const w = this.world, now = this.now, at = (b: { x: number; y: number; z: number }, up: number) => w.get(Math.floor(b.x), Math.floor(b.y + up), Math.floor(b.z));
    if (p.alive) {
      const a = at(p, 0.2), b = at(p, 1.2), was = p.fire > now, lava = LIQ[a] === 2 || LIQ[b] === 2; if (lava) { this.ignite(p, 8); this.hurt(p, 4, { cause: 'lava' }); } else if (a === B.FIRE || b === B.FIRE) this.ignite(p, 5); else if (LIQ[a] === 1 || LIQ[b] === 1) p.fire = 0;
      if (p.alive && p.fire > now && !lava && this.n % 20 === 0) this.hurt(p, 1, { cause: 'fire' }); if (was !== p.fire > now) { if (was) this.fx('fizz', p.x, p.y + 1, p.z); this.sendHp(p); }
      if (p.grounded && !lava && p.fire <= now && !LIQ[a] && w.solid(Math.floor(p.x), Math.floor(p.y - 0.1), Math.floor(p.z))) p.d.safe = [p.x, p.y, p.z];
    }
    for (const m of [...this.mobs.values()]) { const info = MOBS[m.kind]!, id = at(m.b, 0.3); if (info.fire) { if (m.kind === 'blaze' && LIQ[id] === 1) this.hurtMob(m, 2, null); continue; } if (LIQ[id] === 2) { m.fire = now + 8000; this.hurtMob(m, 4, null); } else if (id === B.FIRE) m.fire = now + 5000; else if (LIQ[id] === 1) m.fire = 0; if (m.fire) { if (m.fire < now) m.fire = 0; else if (this.n % 20 === 0) this.hurtMob(m, 1, null); } }
    if (this.n % 20 === 0) for (const d of this.drops.values()) { const id = at(d, 0.1); if (LIQ[id] === 2 || id === B.FIRE) { this.drops.delete(d.id); this.cast({ t: 'undrop', id: d.id }); this.fx('burn', d.x, d.y + 0.3, d.z); } }
  }
  override ignite(p: Player, sec: number) { p.fire = Math.max(p.fire, this.now + sec * 1000 * (1 - levelOn(p.armorX, 'fprot') * 0.15)); this.sendHp(p); }
  private kindle(p: P3) { const under = this.world.get(p[0], p[1] - 1, p[2]); if (under !== B.NETHERRACK && under !== B.MAGMA && under !== B.SOUL_SAND) this.fires.set(key(...p), { p, at: this.now + 5000 + roll(6000) }); }
  /** Un rato quieto dentro del portal lleva al otro mundo. Al llegar hay que salir de él para volver a usarlo. */
  private gate(p: Player): boolean { if (!p.alive || p.away) return false; const x = Math.floor(p.x), z = Math.floor(p.z), y = Math.floor(p.y + 0.2), inside = isPortal(this.world.get(x, y, z)) || isPortal(this.world.get(x, y + 1, z)); if (!inside) { p.d.gate = 0; p.d.lock = false; return false; } if (p.d.lock) return false; if (!p.d.gate) { p.d.gate = this.now; this.snd('hum', p); p.send({ t: 'bar', text: 'Quédate dentro para cruzar' }); } if (this.now - p.d.gate < GATE) return false; this.travel(p); return true; }
  override hungry(p: Player) { return p.food < 20; }
  override fed(p: Player, n: number) { p.food = Math.min(20, p.food + n); p.sat = Math.min(p.food, p.sat + n * 0.7); return true; }
  override onHit(p: Player) { p.tired += 0.1; }
  private reward(p: Player) { for (const g of GOALS) if (!this.goals.has(g.id) && g.ok(this, p)) { this.goals.add(g.id); this.snd('phase', p); this.title(g.name, 'Logro conseguido', '#ffd83d', 2600, p); this.hub.goal(p.s, g.id, g.coins); break; } }

  // ------------------------------------------------------------ Criaturas
  private lit(x: number, y: number, z: number, r = 7) { for (let b = -4; b <= 4; b++) for (let c = -r; c <= r; c++) for (let a = -r; a <= r; a++) if (Math.abs(a) + Math.abs(b) + Math.abs(c) <= r + 1 && BLOCKS[this.world.get(x + a, y + b, z + c)]!.light > 7) return true; return false; }
  private room(x: number, y: number, z: number) { return this.world.solid(x, y - 1, z) && !LEAVES.has(this.world.get(x, y - 1, z)) && !this.world.solid(x, y, z) && !this.world.solid(x, y + 1, z) && !LIQ[this.world.get(x, y, z)]; }
  private around(p: Player, a: number, b: number): [number, number] | null { const t = Math.random() * 6.28, r = a + Math.random() * (b - a), x = Math.floor(p.x + Math.cos(t) * r), z = Math.floor(p.z + Math.sin(t) * r); return x > 3 && z > 3 && x < this.world.sx - 4 && z < this.world.sz - 4 ? [x, z] : null; }
  private spawnFoe(p: Player) {
    const foes = [...this.mobs.values()].filter((m) => MOBS[m.kind]!.foe).length, w = this.world, night = this.night; if (foes >= (night ? Math.min(12, 3 + this.day * 2) : 4)) return;
    for (let k = 0; k < 6; k++) {
      const q = this.around(p, 15, 32); if (!q) continue; const [x, z] = q, sky = w.top(x, z, SEA + 42); let y = sky;
      if (!night || Math.random() < 0.5) { y = Math.floor(p.y) + roll(17) - 8; for (let i = 0; i < 10 && y > 2 && !this.room(x, y, z); i++) y--; if (y > sky - 4) { if (!night) continue; y = sky; } }
      if (y < 2 || !this.room(x, y, z) || this.lit(x, y, z)) continue; const v = Math.random(), kind = v < 0.45 ? 'zombie' : v < 0.68 ? 'skeleton' : v < 0.87 ? 'spider' : this.day > 1 || y < sky - 4 ? 'boomer' : 'zombie'; this.spawnMob(kind, x + 0.5, y, z + 0.5); return;
    }
  }
  /** Criaturas del Nether: porcinos por todas partes, blazes en la fortaleza, ghasts donde hay sitio para volar. */
  private spawnFiend(p: Player) {
    const w = this.world, foes = [...this.mobs.values()]; if (foes.length >= 9) return;
    for (let k = 0; k < 8; k++) {
      const q = this.around(p, 13, 34); if (!q) continue; const [x, z] = q; let y = Math.floor(p.y) + roll(21) - 9; for (let i = 0; i < 12 && y > 3 && !this.room(x, y, z); i++) y--; if (y < 4 || y > NETHER_H - 6 || !this.room(x, y, z)) continue; const under = w.get(x, y - 1, z), v = Math.random();
      if (under === B.NETHER_BRICKS && v < 0.75) { this.spawnMob(v < 0.5 ? 'blaze' : 'skeleton', x + 0.5, y + (v < 0.5 ? 0.5 : 0), z + 0.5); return; }
      if (v < 0.22 && foes.filter((m) => m.kind === 'ghast').length < 2) { let air = true; for (let b = 3; b < 8 && air; b++) for (let c = -2; c <= 2 && air; c++) for (let a = -2; a <= 2; a++) if (w.get(x + a, y + b, z + c)) { air = false; break; } if (air) { this.spawnMob('ghast', x + 0.5, y + 4, z + 0.5); return; } }
      this.spawnMob(under === B.SOUL_SAND && v < 0.6 ? 'skeleton' : v < 0.72 ? 'pigman' : 'magma', x + 0.5, y, z + 0.5); return;
    }
  }
  /** El sol quema a zombis y esqueletos, y lo que queda muy lejos desaparece. */
  private sun(p: Player) {
    for (const m of [...this.mobs.values()]) { const foe = MOBS[m.kind]!.foe, d = Math.hypot(m.b.x - p.x, m.b.z - p.z), open = !this.where && this.world.top(Math.floor(m.b.x), Math.floor(m.b.z), SEA + 42) <= m.b.y + 0.5;
      if (d > (foe ? 62 : 90) || (foe && !this.night && open && d > 22 && Math.random() < 0.15)) { this.mobs.delete(m.id); this.cast({ t: 'leave', id: m.id }); } else if (!this.night && open && (m.kind === 'zombie' || m.kind === 'skeleton') && this.time > 0.03 && this.time < 0.48) { m.fire = this.now + 1500; this.hurtMob(m, 2, null); } }
  }
  private herd(p: Player, n: number, a: number, b: number) { for (let k = 0; k < n * 8 && n > 0; k++) { const q = this.around(p, a, b); if (!q) continue; const y = this.world.top(q[0], q[1], SEA + 42), g = this.world.get(q[0], y - 1, q[1]); if ((g !== B.GRASS && g !== B.SNOWY_GRASS) || !this.room(q[0], y, q[1])) continue; if (!this.spawnMob(['pig', 'cow', 'sheep', 'chicken'][roll(4)]!, q[0] + 0.5, y, q[1] + 0.5)) return; n--; } }
  override hunts(m: Mob) { return super.hunts(m) && (m.kind !== 'pigman' || !!m.angry) && (m.kind !== 'spider' || this.night || !!m.angry || m.b.y < SEA - 4); }
  /** Pegar a un zombi porcino enfada a todos los que lo ven. */
  override hurtMob(m: Mob, n: number, by: Player | null) { if (by && m.kind === 'pigman') for (const q of this.mobs.values()) if (q.kind === 'pigman' && Math.hypot(q.b.x - m.b.x, q.b.z - m.b.z) < 18) q.angry = true; super.hurtMob(m, n, by); }
  override onMobDeath(m: Mob, by: Player | null) {
    const more = by ? this.ench(by, 'loot') : 0, meat = m.fire ? I.STEAK : I.RAW_MEAT; if (by) { by.kills++; if (MOBS[m.kind]!.foe) this.kills++; this.giveXp(by, MOBS[m.kind]!.xp); } else if (MOBS[m.kind]!.foe) return; const d = (id: number, a: number, b: number) => { const n = a + roll(b + more - a + 1); if (n) this.drop(m.b.x, m.b.y + 0.3, m.b.z, id, n); };
    switch (m.kind) { case 'zombie': d(I.ROTTEN, 0, 2); if (Math.random() < 0.06 + more * 0.03) d(I.IRON, 1, 1); break; case 'skeleton': d(I.BONE, 0, 2); d(I.ARROW, 0, 3); break; case 'spider': d(I.STRING, 1, 2); break; case 'boomer': d(I.POWDER, 1, 2); break; case 'pigman': d(I.ROTTEN, 0, 1); if (Math.random() < 0.3 + more * 0.1) d(I.GOLD, 1, 1); break; case 'blaze': d(I.BLAZE_ROD, 0, 1); break; case 'ghast': d(I.POWDER, 1, 2); if (Math.random() < 0.5) d(I.FIREBALL, 1, 1); break; case 'magma': d(I.COAL, 0, 1); if (Math.random() < 0.15) d(B.MAGMA, 1, 1); break; case 'pig': d(meat, 1, 3); break; case 'cow': d(meat, 1, 2); d(I.HIDE, 0, 2); break; case 'sheep': d(WOOL, 1, 2); d(meat, 1, 1); break; case 'chicken': d(I.FEATHER, 1, 2); d(meat, 1, 1); break; }
  }

  // ------------------------------------------------------------ Bloques
  override onBroken(p: Player, x: number, y: number, z: number, id: number) {
    const b = BASE[id]!, at = (i: number, n = 1) => { if (n > 0) this.drop(x + 0.5, y + 0.3, z + 0.5, i, n, 300); }; p.tired += 0.012; this.plants.delete(key(x, y, z)); const silk = this.ench(p, 'silk') > 0, luck = this.ench(p, 'fort'), ore = ORES.get(b);
    if (id === B.FIRE) return;
    if (silk && b !== B.WHEAT_0 && !CROPS.has(b) && !isBed(id) && BASE[id] !== B.FURNACE_LIT && itemDef(b) && pickOf(p.held) >= pickLevel(b)) at(b);
    else if (LEAVES.has(id)) { if (p.held === I.SHEARS) at(id); else this.leaf(x, y, z, id); }
    else if (id === B.TALL_GRASS) { if (Math.random() < 0.18) at(I.SEEDS); }
    else if (CROPS.has(id)) { at(I.SEEDS, id === B.WHEAT_2 ? 1 + roll(3) : 1); if (id === B.WHEAT_2) at(I.WHEAT, 1 + roll(2)); }
    else if (isBed(id)) { at(id); if (this.bed && key(...this.bed) === key(x, y, z)) this.bed = null; }
    else if (id === B.GLASS || id === B.ICE) { if (id === B.ICE && !this.where && this.world.get(x, y - 1, z)) this.set(x, y, z, B.WATER); }
    else if (id === B.GRAVEL) at(Math.random() < 0.12 + luck * 0.14 ? I.FLINT : id);
    else if (ore && pickOf(p.held) >= pickLevel(b)) { at(BLOCKS[b]!.drop ?? b, (ore[0] + roll(ore[1] - ore[0] + 1)) * (1 + Math.max(0, roll(luck + 2) - 1))); this.giveXp(p, ore[2]); }
    else if (id === B.GLOWSTONE || pickOf(p.held) >= pickLevel(b)) at(BLOCKS[id]!.drop ?? b);
    else p.send({ t: 'bar', text: ['', 'Necesitas un pico', 'Necesitas un pico de piedra', 'Necesitas un pico de hierro', 'Necesitas un pico de diamante'][pickLevel(b)]! });
    if (LOGS.has(id)) this.seen.add(id), this.todo.push({ at: this.now + 1200, p: [x, y, z] });
    this.fall(x, y, z);
  }
  private leaf(x: number, y: number, z: number, id: number) { const r = Math.random(); if (r < 0.07) this.drop(x + 0.5, y + 0.3, z + 0.5, B.SAPLING, 1, 300); else if (r < 0.13 && id === B.LEAVES) this.drop(x + 0.5, y + 0.3, z + 0.5, I.APPLE, 1, 300); else if (r < 0.18) this.drop(x + 0.5, y + 0.3, z + 0.5, I.STICK, 1, 300); }
  /** Las hojas que se quedan sin tronco cerca se caen solas, unas cuantas cada vez. */
  private decay([x, y, z]: P3) {
    const w = this.world, loose: P3[] = []; for (let b = -3; b <= 5; b++) for (let c = -4; c <= 4; c++) for (let a = -4; a <= 4; a++) { const X = x + a, Y = y + b, Z = z + c; if (!LEAVES.has(w.get(X, Y, Z))) continue; let held = false; for (let j = -4; j <= 4 && !held; j++) for (let k = -4; k <= 4 && !held; k++) for (let i = -4; i <= 4; i++) if (Math.abs(i) + Math.abs(j) + Math.abs(k) <= 5 && LOGS.has(w.get(X + i, Y + j, Z + k))) { held = true; break; } if (!held) loose.push([X, Y, Z]); }
    if (!loose.length) return; for (let k = 0; k < 9 && loose.length; k++) { const [q] = loose.splice(roll(loose.length), 1), id = w.get(...q!); this.set(...q!, 0); this.leaf(...q!, id); } if (loose.length) this.todo.push({ at: this.now + 350, p: [x, y, z] });
  }
  /** Arena y grava sin apoyo caen de golpe hasta el suelo. */
  private fall(x: number, y: number, z: number) { const w = this.world; for (let k = y + 1; LOOSE.has(w.get(x, k, z)); k++) { const id = w.get(x, k, z); let t = k; while (t > 1 && !w.solid(x, t - 1, z)) t--; if (t === k) return; this.set(x, k, z, 0); this.set(x, t, z, id); } }
  override canPlace(_p: Player, x: number, y: number, z: number, id: number) { const under = this.world.get(x, y - 1, z); if (PLANTS.has(id)) return SOIL.has(under); if (id === B.CRIMSON_ROOTS) return SOIL.has(under) || under === B.NYLIUM || under === B.SOUL_SAND || under === B.NETHERRACK; if (id === B.CACTUS) return under === B.SAND || under === B.CACTUS; if (id === B.TORCH || isBed(id)) return this.world.solid(x, y - 1, z); return x > 0 && z > 0 && x < this.world.sx - 1 && z < this.world.sz - 1; }
  override onPlaced(_p: Player, x: number, y: number, z: number, id: number) { if (id === B.FURNACE) this.chests.set(key(x, y, z), oven([x, y, z])); else if (id === B.ENCHANTING || id === B.ANVIL) this.chests.set(key(x, y, z), station([x, y, z], id === B.ANVIL ? 'anvil' : 'enchant')); else if (id === B.SAPLING) this.plant([x, y, z]); if (LOOSE.has(id) && !this.world.solid(x, y - 1, z)) { this.set(x, y, z, 0); let t = y; while (t > 1 && !this.world.solid(x, t - 1, z)) t--; this.set(x, t, z, id); } }
  override canExplode(_x: number, y: number, _z: number, id: number) { return y > 1 && BASE[id] !== B.FURNACE && BASE[id] !== B.FURNACE_LIT && !LIQ[id] && id !== B.ENCHANTING && id !== B.ANVIL; }

  // ------------------------------------------------------------ Huerto
  private plant(p: P3) { this.plants.set(key(...p), { p, at: this.now + GROW * 1000 * (0.6 + Math.random() * 0.8) }); }
  private moist(x: number, y: number, z: number) { for (let c = -4; c <= 4; c++) for (let a = -4; a <= 4; a++) if (LIQ[this.world.get(x + a, y - 1, z + c)] === 1) return true; return false; }
  private grow() { for (const q of [...this.fires.values()]) if (this.now >= q.at) this.set(...q.p, 0); for (const [k, q] of this.plants) { if (this.now < q.at) continue; this.plants.delete(k); this.ripen(q.p); } }
  private ripen([x, y, z]: P3): boolean {
    const w = this.world, id = w.get(x, y, z);
    if (id === B.WHEAT_0 || id === B.WHEAT_1) { this.set(x, y, z, id + 1); if (id === B.WHEAT_0) { this.plant([x, y, z]); if (this.moist(x, y, z)) { const q = this.plants.get(key(x, y, z))!; q.at -= GROW * 450; } } return true; }
    if (id !== B.SAPLING) return false; for (let k = 1; k < 7; k++) if (w.solid(x, y + k, z)) { this.plant([x, y, z]); return false; }
    // El árbol se dibuja en una copia pequeña y se vuelca bloque a bloque para que viaje al cliente.
    const t = new World(9, 12, 9); t.tree(4, 0, 4, RND, B.LOG, B.LEAVES); this.set(x, y, z, 0);
    for (let b = 0; b < 12; b++) for (let c = 0; c < 9; c++) for (let a = 0; a < 9; a++) { const v = t.get(a, b, c), o = w.get(x + a - 4, y + b, z + c - 4); if (v && (!o || (v === B.LOG && LEAVES.has(o)))) this.set(x + a - 4, y + b, z + c - 4, v); } return true;
  }

  // ------------------------------------------------------------ Usar bloques: horno, cama, azada, semillas y abono
  override onUseBlock(p: Player, x: number, y: number, z: number, id: number): boolean {
    const b = BASE[id]!, held = p.held, above = this.world.get(x, y + 1, z), k = key(x, y, z);
    if (b === B.FURNACE || b === B.FURNACE_LIT) { let c = this.chests.get(k); if (!c) this.chests.set(k, (c = oven([x, y, z]))); p.open = k; p.tableOpen = false; p.send({ t: 'open', k: 'furnace', title: 'Horno', s: c.s }); this.gauge(p, c); return true; }
    if (b === B.ENCHANTING || b === B.ANVIL) { const st = b === B.ANVIL ? 'anvil' : 'enchant'; let c = this.chests.get(k); if (!c) this.chests.set(k, (c = station([x, y, z], st))); p.open = k; p.tableOpen = false; p.send({ t: 'open', k: st, title: BLOCKS[b]!.name, s: c.s }); this.offers(p, c); return true; }
    if (isBed(id)) { this.sleep(p, [x, y, z]); return true; }
    if ((held === I.WOOD_HOE || held === I.IRON_HOE) && SOIL.has(id) && id !== B.FARMLAND && (!above || BLOCKS[above]!.shape === 'cross')) { if (above) this.set(x, y + 1, z, 0); this.set(x, y, z, B.FARMLAND); this.wear(p); this.fx('place', x + 0.5, y + 1, z + 0.5, B.DIRT); return true; }
    if (held === I.SEEDS && id === B.FARMLAND && !above) { this.spend(p); this.set(x, y + 1, z, B.WHEAT_0); this.plant([x, y + 1, z]); this.fx('place', x + 0.5, y + 1, z + 0.5, B.WHEAT_0); return true; }
    if (held === I.BONE && (id === B.WHEAT_0 || id === B.WHEAT_1 || id === B.SAPLING)) { this.plants.delete(k); if (this.ripen([x, y, z])) { this.spend(p); this.fx('grow', x + 0.5, y + 0.4, z + 0.5); } return true; }
    return false;
  }
  /** Adonde apunta: con `wet` también cuentan las fuentes de agua y lava. */
  private aim(p: Player, wet: boolean) { return raycast(this.world, ...this.eye(p), ...lookDir(p.yaw, p.pitch), 5.2, false, wet); }
  private swapHeld(p: Player, id: number) { const s = p.inv[p.slot]!; if (s[1] <= 1) p.inv[p.slot] = [id, 1]; else { s[1]--; this.give(p, id); } p.invDirty = true; this.seen.add(id); }
  override onUseItem(p: Player, id: number): boolean {
    const pour = id === I.WATER_BUCKET ? B.WATER : id === I.LAVA_BUCKET ? B.LAVA : 0, bad = () => p.send({ t: 'bar', text: 'Ahí no se puede' });
    if (id === I.BUCKET) { const h = this.aim(p, true), k = h ? LIQ[h.id] : 0; if (h && k) { this.set(h.x, h.y, h.z, 0); this.swapHeld(p, k === 1 ? I.WATER_BUCKET : I.LAVA_BUCKET); this.fx(k === 1 ? 'splash' : 'lava', h.x + 0.5, h.y + 0.8, h.z + 0.5); } return true; }
    if (!pour && id !== I.FLINT_STEEL) return false; const h = this.aim(p, false); if (!h) return true; const w = this.world, soft = BLOCKS[h.id]!.shape === 'cross', x = h.x + (soft ? 0 : h.nx), y = h.y + (soft ? 0 : h.ny), z = h.z + (soft ? 0 : h.nz), old = w.get(x, y, z), free = w.inside(x, y, z) && x > 0 && z > 0 && x < w.sx - 1 && z < w.sz - 1 && (!old || BLOCKS[old]!.shape === 'cross');
    if (pour) {
      if (!free && !LIQ[old]) { bad(); return true; } if (old && !LIQ[old]) this.plants.delete(key(x, y, z));
      if (pour === B.WATER && this.where) this.fx('fizz', x + 0.5, y + 0.5, z + 0.5); else { this.set(x, y, z, pour); this.fx(pour === B.WATER ? 'splash' : 'lava', x + 0.5, y + 0.6, z + 0.5); } this.swapHeld(p, I.BUCKET); return true;
    }
    if (h.id === B.TNT) { this.set(h.x, h.y, h.z, 0); this.addTnt(h.x, h.y, h.z, p); } else if (!free) { bad(); return true; } else if (!this.lightGate(x, y, z)) { if (!w.solid(x, y - 1, z)) { bad(); return true; } this.set(x, y, z, B.FIRE); }
    this.fx('ignite', x + 0.5, y + 0.4, z + 0.5); this.wear(p); return true;
  }

  // ------------------------------------------------------------ Mesa de encantamientos y yunque
  private shelves([x, y, z]: P3) { let n = 0; for (let b = 0; b <= 1; b++) for (let c = -3; c <= 3; c++) for (let a = -3; a <= 3; a++) if (this.world.get(x + a, y + b, z + c) === B.BOOKSHELF) n++; return n; }
  private deal(c: Chest) { const s = c.s[0]!; return s && enchantable(s) ? deals(s[0], this.shelves(c.p), rng(this.offer ^ (s[0] * 7919))) : []; }
  private offers(p: Player, c: Chest) {
    const lapis = c.s[1]?.[1] ?? 0, f = c.k === 'anvil' ? forge(c.s[0]!, c.s[1]!) : null;
    const l: Offer[] = c.k === 'enchant' ? this.deal(c).map((d, i) => ({ text: enchName(...d.list[0]!) + (d.list.length > 1 ? ' y algo más' : ''), need: d.need, cost: d.cost, lapis: i + 1, ok: p.lv >= d.need && lapis > i })) : f ? [{ text: itemDef(f.out[0])!.name, need: f.cost, cost: f.cost, lapis: 0, ok: p.lv >= f.cost, out: f.out }] : [];
    p.send({ t: 'offers', l });
  }
  /** Cobra niveles y material y entrega el resultado. Todo se comprueba aquí: el cliente solo dice qué oferta ha pulsado. */
  private enchant(p: Player, i: number) {
    const c = p.open ? this.chests.get(p.open) : undefined; if (!c?.k || !this.near(p, ...c.p, 8)) return; const s = c.s[0] ?? null;
    if (c.k === 'enchant') {
      const d = this.deal(c)[i], lap = c.s[1]; if (!d || !s || p.lv < d.need || !lap || lap[0] !== I.LAPIS || lap[1] <= i) { this.snd('no', p); return; }
      p.lv -= d.cost; lap[1] -= i + 1; if (!lap[1]) c.s[1] = null; c.s[0] = [s[0] === I.BOOK ? I.MAGIC_BOOK : s[0], 1, { ...s[2], e: Object.fromEntries(d.list) }]; this.offer = roll(2 ** 31); this.magic = true; this.fx('enchant', c.p[0] + 0.5, c.p[1] + 1.2, c.p[2] + 0.5);
    } else {
      const f = i === 0 ? forge(s, c.s[1] ?? null) : null; if (!f || p.lv < f.cost) { this.snd('no', p); return; }
      const m = c.s[1]!; p.lv -= f.cost; m[1] -= f.use; if (m[1] <= 0) c.s[1] = null; c.s[0] = null; this.give(p, f.out[0], 1, f.out[2]); this.fx('anvil', c.p[0] + 0.5, c.p[1] + 1, c.p[2] + 0.5);
    }
    p.xp = Math.min(p.xp, xpNeed(p.lv) - 1); p.invDirty = true; this.sendHp(p); p.send({ t: 'chest', s: c.s }); this.offers(p, c);
  }
  private onStation(p: Player, m: Extract<C2S, { t: 'inv' }>, c: Chest): boolean {
    const fit = (i: number, id: number) => (c.k === 'enchant' ? (i === 0 ? enchantable([id, 1]) : id === I.LAPIS) : i === 0 ? WEAR.has(id) || id === I.MAGIC_BOOK : WEAR.has(id) || id === I.MAGIC_BOOK || MEND.has(id)), a = m.a ?? -1, b = m.b ?? -1;
    const put = (i: number, k: number): boolean => { const s = p.inv[k]; if (!s || !fit(i, s[0])) return false; if (i === 0 && s[1] > 1) { if (c.s[0]) return false; c.s[0] = [s[0], 1]; s[1]--; return true; } return Inv.move(p.inv, k, c.s, i); };
    let ok = false;
    if (m.op === 'quick') { if (m.from === 'c') ok = Inv.quick(c.s, a, p.inv); else if (Number.isInteger(a)) ok = [0, 1].some((i) => !c.s[i] && put(i, a)) || (c.s[1]?.[0] === p.inv[a]?.[0] && put(1, a)); }
    else if (m.op === 'move' || m.op === 'half') {
      if (m.to === 'c' && m.from !== 'c') { ok = Number.isInteger(a) && (b === 0 || b === 1) && (m.op === 'half' && b === 1 && !!p.inv[a] && fit(1, p.inv[a]![0]) ? Inv.move(p.inv, a, c.s, 1, true) : put(b, a)); if (!ok && p.inv[a]) p.send({ t: 'bar', text: c.k === 'enchant' ? (b ? 'Aquí va el lapislázuli' : 'Eso no se puede encantar') : 'Eso no sirve en el yunque' }); }
      else if (m.from === 'c' && m.to !== 'c') { const d = p.inv[b]; if (d && d[0] !== c.s[a]?.[0] && (!fit(a, d[0]) || (a === 0 && d[1] > 1))) return false; ok = Inv.move(c.s, a, p.inv, b, m.op === 'half'); }
    }
    if (ok) this.offers(p, c); return ok;
  }
  private sleep(p: Player, at: P3) {
    if (this.where) { p.send({ t: 'bar', text: 'En el Nether no se puede dormir' }); return; }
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
    const at = (this.world.get(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z)) && p.d.safe as P3 | undefined) || [p.x, p.y, p.z] as P3, hell = this.where === 1; p.fire = 0; p.lv >>= 1; p.xp = 0;
    this.falls++; this.keepInv = false; this.dropAll(p, { x: at[0], y: at[1], z: at[2] }); this.keepInv = true; p.inv = Inv.emptyInv(); p.invDirty = true; p.food = 20; p.sat = 5; p.tired = 0; p.air = 10; this.map.view = [p.x, Math.min(this.world.sy - (hell ? 3 : -4), p.y + (hell ? 2 : 7)), p.z, p.yaw, -1.2];
    this.cast({ t: 'ent', id: p.id, p: { armor: 0 } }); p.send({ t: 'chat', ch: 'sys', m: `Tus cosas te esperan 5 minutos en ${at.map(Math.round).join(', ')}${hell ? ' del Nether' : ''}`, c: '#ffd98a' });
    this.respawnIn(p, 3, () => { if (this.where) { this.shift(p, 0); const h = this.home(); this.arrive(p, h); return h; } return this.home(); }, () => this.clear(p, 14));
  }
  override drop(x: number, y: number, z: number, item: number, n: number, _life = 300, x2?: Extra) { super.drop(x, y, z, item, n, 300, x2); }
  override deathText() { return ''; }
  override onCraft(_p: Player, id: number) { this.seen.add(id); if (id === I.BREAD) this.baked = true; }

  // ------------------------------------------------------------ Horno
  private ovens(p: Player) {
    for (const c of this.chests.values()) {
      const f = c.f; if (!f) continue; const [a, u, o] = c.s, out = a ? SMELT.get(a[0]) : undefined, fits = out !== undefined && (!o || (o[0] === out && o[1] < maxStack(out))); let moved = false; const lit = f.burn > 0;
      if (fits && f.burn <= 0 && u && FUEL.has(u[0])) { f.burn = f.max = FUEL.get(u[0])! * COOK; if (u[0] === I.LAVA_BUCKET) c.s[1] = [I.BUCKET, 1]; else if (--u[1] <= 0) c.s[1] = null; moved = true; }
      if (f.burn > 0) { f.burn = Math.max(0, f.burn - 10 / TICK); if (fits) { f.cook += 10 / TICK; if (f.cook >= COOK) { f.cook = 0; f.xp = (f.xp ?? 0) + (a![0] === B.IRON_ORE || a![0] === B.GOLD_ORE ? 1.5 : 0.5); if (--a![1] <= 0) c.s[0] = null; if (o) o[1]++; else c.s[2] = [out!, 1]; moved = true; } } else f.cook = 0; } else f.cook = Math.max(0, f.cook - 1);
      if (lit !== f.burn > 0) { const id = this.world.get(...c.p); this.set(...c.p, turned(f.burn > 0 ? B.FURNACE_LIT : B.FURNACE, BLOCKS[id]!.face)); }
      if (p.open === key(...c.p)) { if (moved) p.send({ t: 'chest', s: c.s }); if (lit || f.burn > 0 || moved) this.gauge(p, c); }
    }
  }
  private gauge(p: Player, c: Chest) { const f = c.f!; p.send({ t: 'furnace', burn: f.max ? Math.round(f.burn / f.max * 100) / 100 : 0, cook: Math.round(f.cook / COOK * 100) / 100 }); }
  override onOven(p: Player, m: Extract<C2S, { t: 'inv' }>, c: Chest): boolean {
    if (c.k) return this.onStation(p, m, c); const f = c.f!, ok = this.stoke(p, m, c); if (ok && m.from === 'c' && m.a === 2 && (f.xp ?? 0) >= 1) { const n = Math.floor(f.xp!); f.xp = f.xp! - n; this.giveXp(p, n); } return ok;
  }
  private stoke(p: Player, m: Extract<C2S, { t: 'inv' }>, c: Chest): boolean {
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
    return { title: this.where ? 'NETHER' : `DÍA ${this.day}`, lines: [`${col(this.night ? '#9db0ea' : '#ffe27a', `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 6) * 10).padStart(2, '0')}`)} ${this.night ? 'noche' : 'día'}`, `Logros ${col('#ffd83d', `${this.goals.size}/${GOALS.length}`)}`, ...(next ? ['', col('#c8f0a0', next.name), next.hint] : [])] };
  }
  override scoreText() { return `${this.day} días`; }
}
/** Llena un cofre según su nivel. */
function stock(c: Chest) { const t = CHEST_LOOT[c.tier]!, sum = t.reduce((a, l) => a + l[3], 0); for (let k = 4 + roll(4); k > 0; k--) { let q = Math.random() * sum; const l = t.find((x) => (q -= x[3]) < 0) ?? t[0]!; c.s[roll(27)] = l[0] === I.MAGIC_BOOK ? [l[0], 1, lootBook(RND)] : [l[0], l[1] + roll(l[2] - l[1] + 1)]; } c.tier = -1; }
const station = (p: P3, k: 'enchant' | 'anvil'): Chest => ({ p, s: Inv.emptyInv(2), tier: -1, k });
const oven = (p: P3): Chest => ({ p, s: Inv.emptyInv(3), tier: -1, f: { burn: 0, max: 0, cook: 0 } satisfies Oven });
