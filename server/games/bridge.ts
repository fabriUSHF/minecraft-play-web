import { concrete } from '../../shared/blocks.ts';
import { I } from '../../shared/items.ts';
import { bridgeMap, type BridgeMap } from '../../shared/maps/arenas.ts';
import { TEAMS } from '../../shared/modes.ts';
import type { Sidebar } from '../../shared/protocol.ts';
import * as Inv from '../inventory.ts';
import type { Player } from '../player.ts';
import { Room, inBox, key, type RoomHost, type RoomOpts } from '../room.ts';
import { balance, col, mmss, pickTeam, teamName } from './common.ts';

const Y = 26, CX = 45, GOAL = 5, LIMIT = 720;
export class Bridge extends Room {
  declare map: BridgeMap; private pts = [0, 0]; private hold = true; private placed = new Set<string>();
  constructor(hub: RoomHost, o: RoomOpts) { super('bridge', bridgeMap(Math.floor(Math.random() * 1e6)), hub, o); this.fallDamage = false; this.voidY = 8; this.keepInv = true; this.blockDrops = false; }
  private spot(p: Player) { const mates = this.active.filter((q) => q.team === p.team); return this.map.teamSpawns[p.team]![Math.max(0, mates.indexOf(p)) % 4]!; }
  override spawnFor(p: Player) { if (p.team < 0) p.team = pickTeam(this, p, 2, 4); return this.spot(p); }
  private kit(p: Player) { const c = concrete(TEAMS[p.team]!.dye); p.inv = Inv.emptyInv(); p.inv[0] = [I.IRON_SWORD, 1]; p.inv[1] = [I.BOW, 1]; p.inv[2] = [I.DIAMOND_PICK, 1]; p.inv[3] = [c, 64]; p.inv[4] = [c, 64]; p.inv[5] = [I.GAPPLE, 6]; p.inv[8] = [I.ARROW, 1]; p.armor = I.LEATHER_ARMOR; p.invDirty = true; }
  override onStart() { balance(this, 4); for (const p of this.active) { this.kit(p); this.cast({ t: 'ent', id: p.id, p: { armor: p.armor } }); } this.round(`Equipo Rojo contra Azul`); }
  private round(sub: string) {
    this.hold = true; for (const p of this.active) { this.kit(p); if (p.alive) { p.hp = 20; p.abs = 0; this.sendHp(p); this.place(p, ...this.spot(p)); } }
    for (let i = 4; i > 0; i--) this.after(4 - i, () => { if (this.hold) { this.title(String(i), sub, '#ffe27a', 1100); this.snd('tick'); } });
    this.after(4, () => { this.hold = false; this.title('¡Ya!', '', '#66d94c', 900); this.snd('horn'); });
  }
  override canBeAt(p: Player, x: number, y: number, z: number) { if (!this.hold || this.state !== 'playing') return true; const s = this.spot(p); return Math.abs(x - s[0]) < 2.6 && Math.abs(z - s[2]) < 4.6 && y > s[1] - 1; }
  override onTick() {
    if (this.elapsed() > LIMIT) { const w = this.pts[0] === this.pts[1] ? -1 : this.pts[0]! > this.pts[1]! ? 0 : 1; return this.over(w, w < 0 ? 'Empate' : `Gana el equipo ${teamName(w)}`); }
    if (this.hold) return;
    for (const p of this.living) {
      if (inBox(p, this.map.goals[p.team]!.min, this.map.goals[p.team]!.max)) { this.die(p, { cause: 'void' }); continue; }
      const g = this.map.goals[1 - p.team]!; if (!inBox(p, g.min, g.max)) continue;
      p.score++; this.pts[p.team]!++; const t = TEAMS[p.team]!; this.say(`${p.name} marca para el equipo ${t.name} (${this.pts[0]} - ${this.pts[1]})`, t.hex); this.fx('firework', p.x, p.y + 8, p.z, p.team); this.snd('goal');
      if (this.pts[p.team]! >= GOAL) return this.over(p.team, `Gana el equipo ${t.name}`);
      return this.round(`Punto de ${p.name}`);
    }
  }
  private over(t: number, title: string) { const all = [...this.roster.values()].sort((a, b) => Number(b.team === t) - Number(a.team === t) || b.score - a.score || b.kills - a.kills); this.finish(all, all.filter((p) => p.team === t), title); }
  override canHurt(v: Player, h: { by?: Player | null }) { return !this.hold && (!h.by || h.by.team !== v.team); }
  override canShoot() { return this.state === 'playing' && !this.hold; }
  override shoot(p: Player, k: string, v: number, g: number, d: number) { super.shoot(p, k, v, g, d); this.after(3.5, () => { if (p.alive && !Inv.count(p.inv, I.ARROW)) { p.inv[8] = [I.ARROW, 1]; p.invDirty = true; } }); }
  override canBreak(_p: Player, x: number, y: number, z: number) { return this.placed.has(key(x, y, z)) || (y === Y && z === 20 && Math.abs(x - CX) < 22); }
  override canPlace(_p: Player, x: number, y: number, z: number) { return !this.hold && Math.abs(x - CX) < 27 && y > 14 && y < Y + 9 && z > 3 && z < 37; }
  override onPlaced(_p: Player, x: number, y: number, z: number) { this.placed.add(key(x, y, z)); }
  override canDrop() { return false; }
  override onDeath(v: Player) { this.after(0.1, () => { if (this.state === 'playing' && this.players.has(v.id)) { this.kit(v); this.respawn(v, this.spot(v), 1.5); } }); }
  override checkWin() { if (this.state !== 'playing' || this.practice) return; const t = new Set(this.active.map((p) => p.team)); if (t.size < 2) this.over([...t][0] ?? -1, 'El rival ha abandonado'); }
  override scoreText(p: Player) { return `${p.score} ${p.score === 1 ? 'punto' : 'puntos'}, ${p.kills} bajas`; }
  override side(p: Player): Sidebar | null { return this.state === 'playing' ? { title: 'THE BRIDGE', lines: [`Tiempo ${col('#ffe27a', mmss(LIMIT - this.elapsed()))}`, '', ...[0, 1].map((t) => `${col(TEAMS[t]!.hex, '■'.repeat(this.pts[t]!))}${col('#555b66', '■'.repeat(GOAL - this.pts[t]!))} ${this.pts[t]}`), '', `Puntos ${col('#66d94c', p.score)}`, `Bajas ${col('#66d94c', p.kills)}`] } : null; }
}
