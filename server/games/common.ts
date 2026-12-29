import { B, wool } from '../../shared/blocks.ts';
import { I, itemDef, type Slot } from '../../shared/items.ts';
import { TEAMS } from '../../shared/modes.ts';
import * as Inv from '../inventory.ts';
import type { Player } from '../player.ts';
import type { Room } from '../room.ts';

export const col = (hex: string, text: string | number) => `{${hex}|${text}}`;
export const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
export const teamName = (t: number) => TEAMS[t]?.name ?? '';

/** Equipo con menos gente; los miembros de un grupo procuran ir juntos si cabe. */
export function pickTeam(room: Room, p: Player, teams: number, cap: number): number {
  const n = Array(teams).fill(0) as number[];
  for (const q of room.active) if (q !== p && q.team >= 0) n[q.team]!++;
  const mate = p.s.party && room.active.find((q) => q !== p && q.s.party === p.s.party && q.team >= 0 && n[q.team]! < cap);
  if (mate) return mate.team;
  return n.indexOf(Math.min(...n));
}
/** Al empezar, evita que todos queden en el mismo equipo (un grupo de dos, por ejemplo). */
export function balance(room: Room, cap: number) {
  const a = room.active; if (a.length < 2 || new Set(a.map((p) => p.team)).size > 1) return;
  a.forEach((p, i) => { p.team = i % Math.max(2, Math.ceil(a.length / cap)); room.cast({ t: 'ent', id: p.id, p: { team: p.team } }); });
}

type Loot = [item: number, min: number, max: number, weight: number];
const TIERS: Loot[][] = [
  [[I.WOOD_SWORD, 1, 1, 5], [I.STONE_SWORD, 1, 1, 7], [I.LEATHER_ARMOR, 1, 1, 7], [I.CHAIN_ARMOR, 1, 1, 3], [B.PLANKS, 16, 32, 10], [B.COBBLE, 16, 32, 9], [I.BREAD, 2, 4, 8], [I.APPLE, 2, 4, 6], [I.STONE_PICK, 1, 1, 4], [I.BOW, 1, 1, 3], [I.ARROW, 4, 10, 6], [I.SNOWBALL, 4, 8, 5], [I.STONE_AXE, 1, 1, 3]],
  [[I.IRON_SWORD, 1, 1, 4], [I.STONE_SWORD, 1, 1, 6], [I.CHAIN_ARMOR, 1, 1, 6], [I.IRON_ARMOR, 1, 1, 3], [B.PLANKS, 24, 48, 7], [I.STEAK, 2, 5, 8], [I.BOW, 1, 1, 5], [I.ARROW, 6, 14, 8], [I.GAPPLE, 1, 1, 3], [I.IRON_PICK, 1, 1, 3], [I.PEARL, 1, 1, 2], [B.TNT, 1, 3, 3]],
  [[I.DIAMOND_SWORD, 1, 1, 3], [I.IRON_SWORD, 1, 1, 6], [I.IRON_ARMOR, 1, 1, 6], [I.DIAMOND_ARMOR, 1, 1, 2], [I.GAPPLE, 1, 3, 6], [I.BOW, 1, 1, 5], [I.ARROW, 10, 20, 8], [I.PEARL, 1, 2, 5], [I.STEAK, 3, 6, 6], [B.TNT, 2, 4, 4], [I.FIREBALL, 1, 2, 3]],
];
export function loot(tier: number, blocks = true): Slot[] {
  const s = Inv.emptyInv(27), t = TIERS[Math.min(tier, 2)]!.filter((l) => blocks || l[0] === B.TNT || (l[0] > 255 && itemDef(l[0])!.tool !== 'pickaxe'));
  const total = t.reduce((a, l) => a + l[3], 0), seen = new Set<number>();
  for (let i = 0, n = 4 + Math.floor(Math.random() * 3) + (tier > 1 ? 1 : 0); i < n; i++) {
    let r = Math.random() * total; const l = t.find((q) => (r -= q[3]) < 0) ?? t[0]!;
    if (seen.has(l[0])) continue; seen.add(l[0]);
    let at = Math.floor(Math.random() * 27); while (s[at]) at = (at + 1) % 27;
    s[at] = [l[0], l[1] + Math.floor(Math.random() * (l[2] - l[1] + 1))];
  }
  return s;
}
export function fillChests(room: Room, blocks = true) { for (const c of room.chests.values()) if (c.tier >= 0) { c.s = loot(c.tier, blocks); for (const p of room.players.values()) if (p.open && room.chests.get(p.open) === c) p.send({ t: 'chest', s: c.s }); } }

/** Borde circular que se cierra. Fuera de él se pierde vida. */
export class Zone {
  r: number; readonly room: Room; readonly x: number; readonly z: number; readonly r0: number; readonly r1: number; readonly from: number; readonly secs: number; private n = 0;
  constructor(room: Room, x: number, z: number, r0: number, r1: number, from: number, secs: number) { this.room = room; this.x = x; this.z = z; this.r = this.r0 = r0; this.r1 = r1; this.from = from; this.secs = secs; }
  tick() {
    const t = this.room.elapsed(); if (t < this.from) return;
    this.r = this.r0 + (this.r1 - this.r0) * Math.min(1, (t - this.from) / this.secs);
    if (this.n++ % 20) return;
    this.room.cast({ t: 'zone', x: this.x, z: this.z, r: this.r });
    for (const p of this.room.living) { const d = Math.hypot(p.x - this.x, p.z - this.z) - this.r; if (d > 0) this.room.hurt(p, 1 + Math.min(4, d / 6) + (this.r <= this.r1 ? 1 : 0), { cause: 'zone' }); }
  }
}
export const teamWool = (t: number) => wool(TEAMS[t]!.dye);
