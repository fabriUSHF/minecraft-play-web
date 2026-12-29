import { B, isBed } from '../../shared/blocks.ts';
import { I, ITEMS } from '../../shared/items.ts';
import { bedwarsMap, type BedwarsMap } from '../../shared/maps/arenas.ts';
import { TEAMS } from '../../shared/modes.ts';
import type { ShopRow, Sidebar } from '../../shared/protocol.ts';
import { defaultLook } from '../../shared/cosmetics.ts';
import * as Inv from '../inventory.ts';
import type { Player } from '../player.ts';
import { Room, key, type Chest, type RoomHost, type RoomOpts } from '../room.ts';
import { balance, col, mmss, pickTeam, teamName, teamWool } from './common.ts';

type Sale = [cat: string, item: number, n: number, cur: number, price: number, name?: string, desc?: string];
const SHOP: Sale[] = [
  ['Bloques', -1, 16, I.IRON, 4, 'Lana de equipo'], ['Bloques', B.PLANKS, 16, I.GOLD, 4], ['Bloques', B.END_STONE, 12, I.IRON, 24], ['Bloques', B.GLASS, 4, I.IRON, 12], ['Bloques', B.OBSIDIAN, 4, I.EMERALD, 4],
  ['Combate', I.STONE_SWORD, 1, I.IRON, 10], ['Combate', I.IRON_SWORD, 1, I.GOLD, 7], ['Combate', I.DIAMOND_SWORD, 1, I.EMERALD, 4], ['Combate', I.BOW, 1, I.GOLD, 10], ['Combate', I.ARROW, 8, I.GOLD, 2],
  ['Armadura', I.CHAIN_ARMOR, 1, I.IRON, 30], ['Armadura', I.IRON_ARMOR, 1, I.GOLD, 12], ['Armadura', I.DIAMOND_ARMOR, 1, I.EMERALD, 6],
  ['Útiles', I.WOOD_PICK, 1, I.IRON, 10], ['Útiles', I.IRON_PICK, 1, I.GOLD, 6], ['Útiles', I.IRON_AXE, 1, I.GOLD, 5], ['Útiles', I.SHEARS, 1, I.IRON, 20],
  ['Útiles', I.GAPPLE, 1, I.GOLD, 3], ['Útiles', B.TNT, 1, I.GOLD, 5], ['Útiles', I.FIREBALL, 1, I.IRON, 40], ['Útiles', I.PEARL, 1, I.EMERALD, 3],
  ['Mejoras', -2, 1, I.DIAMOND, 4, 'Filo', '+1,25 de daño para todo el equipo'], ['Mejoras', -3, 1, I.DIAMOND, 3, 'Protección', '-8 % de daño por nivel (máx. 3)'], ['Mejoras', -4, 1, I.DIAMOND, 3, 'Forja', 'El generador produce un 50 % más por nivel (máx. 3)'],
];
const KEEP = [I.WOOD_PICK, I.IRON_PICK, I.IRON_AXE, I.SHEARS] as number[];
const SWORDS = [I.WOOD_SWORD, I.STONE_SWORD, I.IRON_SWORD, I.DIAMOND_SWORD] as number[];

export class Bedwars extends Room {
  declare map: BedwarsMap;
  private placed = new Set<string>(); private bed = [true, true, true, true]; private sharp = [0, 0, 0, 0]; private prot = [0, 0, 0, 0]; private forge = [0, 0, 0, 0];
  private next = { iron: [0, 0, 0, 0], gold: [0, 0, 0, 0], dia: 25, em: 40 }; private collapse = false;
  constructor(hub: RoomHost, o: RoomOpts) {
    super('bedwars', bedwarsMap(Date.now() & 0xffff), hub, o); this.voidY = 5; this.keepInv = true;
    this.map.shops.forEach((s, i) => this.map.npcs.push({ id: 'shop' + i, name: 'Tendero', sub: 'Clic derecho', x: s[0], y: s[1], z: s[2], yaw: s[3], look: { ...defaultLook(i * 3 + 2), shirtStyle: 3, hat: 'tophat' } }));
    this.map.teamChests.forEach((p) => this.chests.set(key(...p), { s: Inv.emptyInv(27), tier: -1, p }));
  }
  override spawnFor(p: Player) { if (p.team < 0) p.team = pickTeam(this, p, 4, 2); return this.map.spawns[p.team]!; }
  private kit(p: Player) {
    const keep = p.inv.filter((s) => s && KEEP.includes(s[0])); p.inv = Inv.emptyInv(); p.inv[0] = [I.WOOD_SWORD, 1]; for (const s of keep) Inv.add(p.inv, s![0], 1); p.invDirty = true;
    if (!p.armor) p.armor = I.LEATHER_ARMOR; p.d.sharp = this.sharp[p.team]; p.d.prot = this.prot[p.team]! * 0.08;
  }
  override onStart() {
    balance(this, 2);
    for (let t = 0; t < 4; t++) if (!this.active.some((p) => p.team === t)) { this.bed[t] = false; for (const c of this.map.beds[t]!) this.set(...c, 0); }
    for (const p of this.active) { this.kit(p); this.place(p, ...this.map.spawns[p.team]!); this.cast({ t: 'ent', id: p.id, p: { armor: p.armor } }); this.title(`Equipo ${teamName(p.team)}`, 'Protege tu cama', TEAMS[p.team]!.hex, 3000, p); }
  }
  override onTick() {
    const t = this.elapsed(), n = this.next;
    for (let i = 0; i < 4; i++) {
      if (!this.active.some((p) => p.team === i)) continue;
      const g = this.map.gens[i]!, f = 1 + this.forge[i]! * 0.5;
      if (t > n.iron[i]!) { n.iron[i] = t + 1.1 / f; if (this.dropsAt(...g, I.IRON) < 48) this.drop(...g, I.IRON, 1, 600); }
      if (t > n.gold[i]!) { n.gold[i] = t + 5.5 / f; if (this.dropsAt(...g, I.GOLD) < 14) this.drop(...g, I.GOLD, 1, 600); }
    }
    if (t > n.dia) { n.dia = t + 24; for (const g of this.map.diamonds) if (this.dropsAt(...g, I.DIAMOND) < 4) this.drop(...g, I.DIAMOND, 1, 600); }
    if (t > n.em) { n.em = t + 42; for (const g of this.map.emeralds) if (this.dropsAt(...g, I.EMERALD) < 3) this.drop(...g, I.EMERALD, 1, 600); }
    if (!this.collapse && t > 900) { this.collapse = true; for (let i = 0; i < 4; i++) if (this.bed[i]) { this.bed[i] = false; for (const c of this.map.beds[i]!) this.set(...c, 0); } this.title('Camas destruidas', 'Ya nadie reaparece', '#ff6b5a', 3500); this.snd('bed'); }
    if (t > 1260) { const l = this.active.sort((a, b) => b.kills - a.kills), w = l[0]; this.finish(l, w ? l.filter((p) => p.team === w.team) : [], w ? `Gana el equipo ${teamName(w.team)}` : 'Tiempo agotado'); }
  }
  override canHurt(v: Player, h: { by?: Player | null }) { return !h.by || h.by === v || h.by.team !== v.team; }
  override canBreak(p: Player, x: number, y: number, z: number, id: number) {
    if (!isBed(id)) return this.placed.has(key(x, y, z));
    if (id - 112 === p.team) { this.say('No puedes romper tu propia cama', '#ff9d8a', p); return false; }
    return true;
  }
  override onBroken(p: Player, x: number, y: number, z: number, id: number) {
    if (!isBed(id)) { this.placed.delete(key(x, y, z)); this.drop(x + 0.5, y + 0.3, z + 0.5, id, 1); return; }
    const t = id - 112; this.bed[t] = false; p.score++; p.d.beds = (p.d.beds ?? 0) + 1;
    for (const c of this.map.beds[t]!) this.set(...c, 0);
    this.fx('boom', x + 0.5, y + 0.5, z + 0.5, 1); this.snd('bed'); this.say(`${p.name} ha destruido la cama del equipo ${teamName(t)}`, TEAMS[t]!.hex);
    for (const q of this.active) if (q.team === t) this.title('Cama destruida', 'Ya no reapareces', '#ff6b5a', 3500, q);
    this.checkWin();
  }
  override canPlace(_p: Player, x: number, y: number, z: number) {
    if (y > 56) return false;
    for (const g of this.map.gens) if (Math.abs(x + 0.5 - g[0]) < 2.6 && Math.abs(z + 0.5 - g[2]) < 2.6) return false;
    for (const g of [...this.map.diamonds, ...this.map.emeralds, ...this.map.spawns]) if (Math.abs(x + 0.5 - g[0]) < 1.1 && Math.abs(z + 0.5 - g[2]) < 1.1 && Math.abs(y - g[1]) < 3) return false;
    for (const s of this.map.shops) if (Math.abs(x + 0.5 - s[0]) < 1.2 && Math.abs(z + 0.5 - s[2]) < 1.2 && Math.abs(y - s[1]) < 3) return false;
    return true;
  }
  override onPlaced(_p: Player, x: number, y: number, z: number) { this.placed.add(key(x, y, z)); }
  override canExplode(x: number, y: number, z: number, id: number) { return id !== B.GLASS && this.placed.delete(key(x, y, z)); }
  override onDeath(v: Player, by: Player | null) {
    if (by) for (const id of [I.IRON, I.GOLD, I.DIAMOND, I.EMERALD]) { const n = Inv.count(v.inv, id); if (n) this.give(by, id, n); }
    if (!this.bed[v.team]) { v.armor = 0; this.say(`${v.name} queda fuera de la partida`, '#ff9d8a'); this.eliminate(v); return; }
    this.kit(v); this.respawnIn(v, 5, () => this.map.spawns[v.team]!, () => {});
  }
  override checkWin() {
    if (this.state !== 'playing') return;
    const alive = [...new Set(this.active.map((p) => p.team))]; if (alive.length > (this.practice ? 0 : 1)) return;
    const w = alive[0], order = [...this.roster.values()].sort((a, b) => Number(b.team === w) - Number(a.team === w) || (b.d.outAt ?? 0) - (a.d.outAt ?? 0) || b.kills - a.kills);
    this.finish(order, w === undefined ? [] : order.filter((p) => p.team === w), w === undefined ? 'Fin de la práctica' : `Gana el equipo ${teamName(w)}`);
  }
  override canOpen(p: Player, c: Chest) { const t = this.map.teamChests.findIndex((q) => q === c.p); return t < 0 || t === p.team || !this.bed[t] || (this.say('Ese cofre es de otro equipo', '#ff9d8a', p), false); }
  override chestTitle() { return 'Cofre del equipo'; }
  private rows(p: Player): ShopRow[] {
    return SHOP.map(([cat, item, n, cur, price, name, desc]) => {
      const lvl = item === -2 ? this.sharp[p.team]! : item === -3 ? this.prot[p.team]! : item === -4 ? this.forge[p.team]! : 0, up = item < -1, max = item === -2 ? 1 : 3;
      const icon = item === -1 ? teamWool(p.team) : item === -2 ? I.DIAMOND_SWORD : item === -3 ? I.DIAMOND_ARMOR : item === -4 ? B.FURNACE : item;
      return { cat, item: icon, n, cost: [cur, up ? price * (lvl + 1) : price], name: (name ?? ITEMS.get(item)!.name) + (up ? ` ${Math.min(lvl + 1, max)}` : ''), desc, owned: (up && lvl >= max) || (!up && ((KEEP.includes(item) && Inv.count(p.inv, item) > 0) || (ITEMS.get(item)?.kind === 'armor' && (ITEMS.get(p.armor)?.armor ?? 0) >= ITEMS.get(item)!.armor!))) };
    });
  }
  override onNpc(p: Player) { if (this.state === 'playing') p.send({ t: 'open', k: 'shop', title: 'Tienda', shop: this.rows(p) }); }
  override onBuy(p: Player, i: number) {
    const s = SHOP[i]; if (!s || this.state !== 'playing' || !this.map.shops.some((q) => Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) < 8)) return;
    const row = this.rows(p)[i]!, item = s[1];
    if (row.owned) return this.snd('no', p);
    if (!Inv.take(p.inv, row.cost[0], row.cost[1])) { this.snd('no', p); p.send({ t: 'toast', m: `Te falta ${ITEMS.get(row.cost[0])!.name.toLowerCase()}`, k: 'err' }); return; }
    const t = p.team;
    if (item < -1) {
      if (item === -2) this.sharp[t]!++; else if (item === -3) this.prot[t]!++; else this.forge[t]!++;
      for (const q of this.active) if (q.team === t) { q.d.sharp = this.sharp[t]! * 1.25; q.d.prot = this.prot[t]! * 0.08; this.say(`${p.name} ha comprado ${row.name}`, '#7fe8dc', q); }
    } else if (ITEMS.get(item)?.kind === 'armor') { p.armor = item; this.cast({ t: 'ent', id: p.id, p: { armor: item } }); }
    else {
      if (SWORDS.includes(item)) for (let k = 0; k < p.inv.length; k++) if (p.inv[k] && SWORDS.includes(p.inv[k]![0]) && p.inv[k]![0] < item) p.inv[k] = null;
      this.give(p, item === -1 ? teamWool(t) : item, s[2]);
    }
    p.invDirty = true; this.snd('buy', p); p.send({ t: 'open', k: 'shop', title: 'Tienda', shop: this.rows(p) });
  }
  override canDrop(_p: Player, id: number) { return !KEEP.includes(id) && id !== I.WOOD_SWORD; }
  override side(p: Player): Sidebar | null {
    if (this.state !== 'playing') return null; const t = this.elapsed();
    return { title: 'BED WARS', lines: [t < 900 ? `Fin de camas ${col('#ffe27a', mmss(900 - t))}` : `Final ${col('#ff6b5a', mmss(1260 - t))}`, '', ...TEAMS.map((q, i) => { const n = this.active.filter((x) => x.team === i).length; return `${col(q.hex, q.name)} ${this.bed[i] ? col('#66d94c', 'cama') : n ? col('#ffe27a', `${n} en pie`) : col('#8a8a8a', 'fuera')}${i === p.team ? ' (tú)' : ''}`; }), '', `Bajas ${col('#66d94c', p.kills)}`, `Camas ${col('#66d94c', p.d.beds ?? 0)}`] };
  }
}
