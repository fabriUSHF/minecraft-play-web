import { B, BASE } from '../../shared/blocks.ts';
import { I } from '../../shared/items.ts';
import { oneblockMap, type OneBlockMap } from '../../shared/maps/arenas.ts';
import type { Sidebar } from '../../shared/protocol.ts';
import { config } from '../config.ts';
import * as Inv from '../inventory.ts';
import type { Player } from '../player.ts';
import { Room, key, type Mob, type RoomHost, type RoomOpts } from '../room.ts';
import { col, mmss } from './common.ts';

interface Phase { name: string; n: number; blocks: [number, number][]; mobs: string[]; loot: [number, number][]; color: string }
export const PHASES: Phase[] = [
  { name: 'Pradera', n: 35, color: '#66d94c', mobs: ['pig'], blocks: [[B.GRASS, 6], [B.DIRT, 5], [B.LOG, 9], [B.HAY, 2], [B.COAL_ORE, 1], [B.COBBLE, 3]], loot: [[B.LOG, 8], [I.APPLE, 4], [I.WOOD_PICK, 1], [B.TORCH, 6], [B.POPPY, 2]] },
  { name: 'Cuevas', n: 45, color: '#b9bec4', mobs: ['zombie'], blocks: [[B.STONE, 9], [B.COBBLE, 5], [B.COAL_ORE, 4], [B.IRON_ORE, 4], [B.GRAVEL, 2], [B.LOG, 2]], loot: [[I.IRON, 4], [I.COAL, 6], [I.BREAD, 4], [I.STONE_SWORD, 1], [B.TORCH, 8]] },
  { name: 'Tundra', n: 45, color: '#bdefff', mobs: ['zombie', 'pig'], blocks: [[B.SNOW, 7], [B.ICE, 4], [B.SPRUCE_LOG, 6], [B.STONE, 4], [B.IRON_ORE, 4], [B.GOLD_ORE, 2]], loot: [[I.STEAK, 4], [I.IRON, 6], [I.BOW, 1], [I.ARROW, 12], [B.LANTERN, 2]] },
  { name: 'Océano', n: 50, color: '#3aa0dc', mobs: ['slime'], blocks: [[B.SAND, 6], [B.PRISMARINE, 6], [B.SEA_LANTERN, 2], [B.GLASS, 3], [B.DIAMOND_ORE, 2], [B.GOLD_ORE, 3], [B.SLIME, 1]], loot: [[I.GOLD, 5], [I.DIAMOND, 2], [I.GAPPLE, 1], [B.SEA_LANTERN, 3]] },
  { name: 'Infierno', n: 55, color: '#ff6b4a', mobs: ['zombie', 'slime'], blocks: [[B.NETHERRACK, 9], [B.QUARTZ, 5], [B.GLOWSTONE, 3], [B.GOLD_ORE, 4], [B.MAGMA, 1], [B.DIAMOND_ORE, 2]], loot: [[I.DIAMOND, 3], [I.GAPPLE, 2], [I.IRON_SWORD, 1], [B.TNT, 2]] },
  { name: 'El Fin', n: 60, color: '#e2a5ff', mobs: ['zombie'], blocks: [[B.END_STONE, 9], [B.OBSIDIAN, 1], [B.DIAMOND_ORE, 4], [B.EMERALD_ORE, 3], [B.GOLD_BLOCK, 1]], loot: [[I.EMERALD, 4], [I.DIAMOND, 4], [I.GAPPLE, 3], [I.PEARL, 3]] },
];
if (config.test) for (const p of PHASES) p.n = 3;
interface Core { x: number; y: number; z: number; phase: number; done: number; total: number; owner: Player | null }
const GOAL = PHASES.reduce((a, p) => a + p.n, 0);

export class OneBlock extends Room {
  declare map: OneBlockMap; private cores: Core[]; private readonly race: boolean;
  constructor(hub: RoomHost, o: RoomOpts) {
    const race = o.variant === 'race'; super('oneblock', oneblockMap(race ? 4 : 1), hub, { ...o, variant: race ? 'race' : 'coop' });
    this.race = race; this.min = race ? 2 : 1; this.lateJoin = !race; this.pvp = race; this.keepInv = true; this.canCraft = true; this.voidY = 6; this.grace = 180;
    this.cores = this.map.cores.map(([x, y, z]) => ({ x, y, z, phase: 0, done: 0, total: 0, owner: null }));
  }
  private core(p: Player) { return this.race ? this.cores[p.d.spawn]! : this.cores[0]!; }
  override spawnFor(p: Player) { if (!this.race) { p.d.spawn = 0; return this.map.spawns[0]!; } return super.spawnFor(p); }
  override onStart() { for (const p of this.active) { this.core(p).owner = p; p.inv[0] = [I.WOOD_AXE, 1]; p.invDirty = true; this.place(p, ...this.map.spawns[p.d.spawn]!); } this.title(PHASES[0]!.name, this.race ? 'Termina las seis fases antes que nadie' : 'Rompe el bloque: siempre vuelve', PHASES[0]!.color, 4000); }
  override onJoin(p: Player) { if (this.state === 'playing' && !p.spec) { p.inv[0] = [I.WOOD_AXE, 1]; p.invDirty = true; } }
  override canBreak(p: Player, x: number, y: number, z: number) { const c = this.cores.find((q) => q.x === x && q.y === y && q.z === z); return !c || !this.race || c === this.core(p); }
  override onBroken(p: Player, x: number, y: number, z: number, id: number) {
    const c = this.cores.find((q) => q.x === x && q.y === y && q.z === z); if (!c) return super.onBroken(p, x, y, z, id);
    p.score++; c.total++; c.done++;
    let ph = PHASES[c.phase]!; const who = this.race ? [c.owner].filter((q) => !!q) : this.active;
    if (c.done >= ph.n) {
      c.phase++; c.done = 0;
      if (c.phase >= PHASES.length) { this.set(x, y, z, B.BEDROCK); const order = this.race ? [...this.roster.values()].sort((a, b) => this.core(b).total - this.core(a).total) : [...this.roster.values()].sort((a, b) => b.score - a.score); this.finish(order, this.race ? [p] : order.filter((q) => this.players.has(q.id)), this.race ? `${p.name} completa OneBlock` : '¡Isla completada!'); return; }
      ph = PHASES[c.phase]!; for (const q of who) this.title(ph.name, `Fase ${c.phase + 1} de ${PHASES.length}`, ph.color, 3500, q!); this.snd('phase'); this.fx('firework', x + 0.5, y + 6, z + 0.5, c.phase);
    }
    if (c.total % 14 === 0) { const s = Inv.emptyInv(27); for (const [i, n] of ph.loot) if (Math.random() < 0.75) s[Math.floor(Math.random() * 27)] = [i, n]; this.set(x, y, z, B.CHEST); this.chests.set(key(x, y, z), { s, tier: -1, p: [x, y, z] }); }
    else { const t = ph.blocks.reduce((a, b) => a + b[1], 0); let r = Math.random() * t; this.set(x, y, z, (ph.blocks.find((b) => (r -= b[1]) < 0) ?? ph.blocks[0]!)[0]); }
    if (BASE[id] !== B.CHEST) super.onBroken(p, x, y + 1, z, id); // Después de reponer el bloque: el objeto cae encima.
    if (c.total > 12 && c.total % 9 === 0) { const kind = ph.mobs[Math.floor(Math.random() * ph.mobs.length)]!; for (let i = 0; i < 20; i++) { const mx = x + Math.floor(Math.random() * 9) - 4, mz = z + Math.floor(Math.random() * 9) - 4; if ((mx !== x || mz !== z) && this.world.solid(mx, y, mz) && !this.world.get(mx, y + 1, mz) && !this.world.get(mx, y + 2, mz)) { this.spawnMob(kind, mx + 0.5, y + 1, mz + 0.5); break; } } }
  }
  override canExplode(x: number, y: number, z: number) { return !this.cores.some((c) => c.x === x && c.y === y && c.z === z); }
  override canPlace(_p: Player, x: number, y: number, z: number) { return !this.cores.some((c) => c.x === x && c.z === z && y > c.y && y < c.y + 3); }
  override onMobDeath(m: Mob, by: Player | null) { if (by) by.d.mobs = (by.d.mobs ?? 0) + 1; if (m.kind === 'pig') this.drop(m.b.x, m.b.y + 0.3, m.b.z, I.STEAK, 2); else if (m.kind === 'zombie') this.drop(m.b.x, m.b.y + 0.3, m.b.z, Math.random() < 0.5 ? I.IRON : I.BREAD, 1); else this.drop(m.b.x, m.b.y + 0.3, m.b.z, I.EMERALD, 1); }
  override onDeath(v: Player) { this.respawnIn(v, 3, () => this.map.spawns[v.d.spawn]!, () => {}); }
  override checkWin() { if (this.state !== 'playing') return; if (!this.active.length) this.finish([...this.roster.values()], [], 'Isla abandonada'); else if (this.race && !this.practice && this.active.length < 2) { const w = this.active[0]!; this.finish([w, ...[...this.roster.values()].filter((p) => p !== w)], [w], 'El rival ha abandonado'); } }
  override scoreText(p: Player) { return `${p.score} bloques`; }
  override side(p: Player): Sidebar | null {
    if (this.state !== 'playing') return null; const c = this.core(p.spec ? this.active[0] ?? p : p) ?? this.cores[0]!, ph = PHASES[Math.min(c.phase, PHASES.length - 1)]!, k = Math.floor(c.done / ph.n * 10);
    return { title: 'ONEBLOCK', lines: [`Fase ${c.phase + 1}/${PHASES.length} ${col(ph.color, ph.name)}`, `${col(ph.color, '■'.repeat(k))}${col('#555b66', '■'.repeat(10 - k))}`, `Bloques ${col('#ffe27a', `${c.total}/${GOAL}`)}`, `Tiempo ${mmss(this.elapsed())}`, ...(this.race ? ['', ...this.active.slice().sort((a, b) => this.core(b).total - this.core(a).total).map((q) => `${q.name} ${col('#66d94c', this.core(q).total)}`)] : [])] };
  }
}
