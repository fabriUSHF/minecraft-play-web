import { B, BLOCKS } from '../../shared/blocks.ts';
import { I } from '../../shared/items.ts';
import { SPLEEF_FLOORS, skywarsMap, spleefMap, tntrunMap } from '../../shared/maps/arenas.ts';
import { survivalMap, type SurvivalMap } from '../../shared/maps/worlds.ts';
import { supports } from '../../shared/physics.ts';
import type { Sidebar } from '../../shared/protocol.ts';
import type { Player } from '../player.ts';
import { Room, key, type Hurt, type RoomHost, type RoomOpts } from '../room.ts';
import { Zone, col, fillChests, mmss } from './common.ts';

const seed = () => Math.floor(Math.random() * 1e6);

export class Skywars extends Room {
  private zone = new Zone(this, 60.5, 60.5, 64, 9, 330, 100); private refills = [120, 240];
  constructor(hub: RoomHost, o: RoomOpts) { super('skywars', skywarsMap(seed()), hub, o); this.voidY = 4; this.map.spawns.forEach((s) => this.cage(s[0], s[1], s[2], B.GLASS)); }
  private cage(x: number, y: number, z: number, id: number) { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (let j = -1; j <= 3; j++) if (Math.abs(i) + Math.abs(k) === 1 || (i === 0 && k === 0 && (j === -1 || j === 3))) this.set(a + i, b + j, c + k, id); }
  override onStart() { fillChests(this); this.map.spawns.forEach((s) => this.cage(s[0], s[1], s[2], 0)); for (const p of this.active) { p.safeUntil = this.now + 8000; } this.title('¡Adelante!', 'Abre tus cofres', '#ffe27a'); }
  override onTick() { this.zone.tick(); const t = this.elapsed(); if (this.refills.length && t > this.refills[0]!) { this.refills.shift(); fillChests(this); this.title('Cofres rellenados', '', '#7fe8dc'); this.snd('chest'); } if (t > 330 && t < 330.06) this.title('El borde se cierra', 'Corre al centro', '#ff6b5a', 3000); }
  override checkWin() { this.lastStanding((p) => `${p.name} domina los cielos`); }
  override side(p: Player): Sidebar | null { if (this.state !== 'playing') return null; const t = this.elapsed(), r = this.refills[0]; return { title: 'SKYWARS', lines: [r ? `Relleno en ${col('#7fe8dc', mmss(r - t))}` : t < 330 ? `Borde en ${col('#ff6b5a', mmss(330 - t))}` : col('#ff6b5a', 'Muerte súbita'), '', `Vivos ${col('#66d94c', this.living.length)}`, `Bajas ${col('#66d94c', p.kills)}`] }; }
}

export class TntRun extends Room {
  private doomed = new Set<string>();
  constructor(hub: RoomHost, o: RoomOpts) { super('tntrun', tntrunMap(seed()), hub, o); this.pvp = false; this.fallDamage = false; this.voidY = 15; this.grace = 20; }
  override setup(p: Player) { p.build = false; p.djump = 0; }
  override onStart() { for (const p of this.active) { p.djump = 3; this.sendCaps(p); this.place(p, ...this.map.spawns[p.d.spawn ?? 0]!); } this.title('¡Corre!', 'El suelo no te esperará', '#ffb04a'); }
  override onTick() {
    if (this.elapsed() < 2.5) return;
    for (const p of this.living) { const at = p.touched ?? (p.grounded ? [p.x, p.y, p.z] as const : null); p.touched = null; if (at) for (const [x, y, z] of supports(...at)) {
      const id = this.world.get(x, y, z), k = key(x, y, z); if (!id || this.doomed.has(k)) continue;
      this.doomed.add(k); this.after(0.38, () => { this.set(x, y, z, 0); this.set(x, y - 1, z, 0); this.fx('crumble', x + 0.5, y, z + 0.5, id); });
    } }
  }
  override canHurt(_v: Player, h: Hurt) { return h.cause === 'void'; }
  override deathText(v: Player) { return `${v.name} ha caído. Quedan ${this.living.length}`; }
  override scoreText(p: Player) { return p.d.outAt ? `aguantó ${mmss((p.d.outAt - this.startedAt) / 1000)}` : 'hasta el final'; }
  override checkWin() { this.lastStanding((p) => `${p.name} no paró de correr`); }
  override side(p: Player): Sidebar | null { return this.state === 'playing' ? { title: 'TNT RUN', lines: [`Tiempo ${col('#ffe27a', mmss(this.elapsed()))}`, `Vivos ${col('#66d94c', this.living.length)}`, '', `Dobles saltos ${col('#ffb04a', p.djump)}`] } : null; }
}

export class Spleef extends Room {
  constructor(hub: RoomHost, o: RoomOpts) { super('spleef', spleefMap(seed()), hub, o); this.pvp = false; this.fallDamage = false; this.voidY = 13; this.blockDrops = false; this.grace = 20; this.lockInv = true; }
  override onStart() { for (const p of this.active) { p.inv[0] = [I.DIAMOND_SHOVEL, 1]; p.invDirty = true; this.place(p, ...this.map.spawns[p.d.spawn ?? 0]!); } this.title('¡A cavar!', 'Rompe la nieve bajo tus rivales', '#bdefff'); }
  override onTick() { // Deshielo final: evita partidas eternas.
    const t = this.elapsed(); if (t < 150) return; if (t < 150.06) this.title('Deshielo', 'La nieve empieza a derretirse', '#7fd0e8', 3000);
    for (let i = 0, n = Math.min(12, 1 + (t - 150) / 15); i < n; i++) { const y = SPLEEF_FLOORS[Math.floor(Math.random() * 3)]!, x = Math.floor(Math.random() * 65), z = Math.floor(Math.random() * 65); if (this.breakable(this.world.get(x, y, z))) this.set(x, y, z, 0); }
  }
  private breakable(id: number) { return id === B.SNOW || BLOCKS[id]!.key.startsWith('wool'); }
  override canBreak(_p: Player, _x: number, y: number, _z: number, id: number) { return this.elapsed() > 2.5 && SPLEEF_FLOORS.includes(y) && this.breakable(id); }
  override onBroken(p: Player) { p.score++; if (Math.random() < 0.35 && (p.inv[1]?.[1] ?? 0) < 16) { p.inv[1] = [I.SNOWBALL, (p.inv[1]?.[1] ?? 0) + 1]; p.invDirty = true; } }
  override canPlace() { return false; }
  override onShotBlock(k: string, x: number, y: number, z: number, by: Player) { const id = this.world.get(x, y, z); if (k === 'snowball' && SPLEEF_FLOORS.includes(y) && this.breakable(id)) { this.set(x, y, z, 0); this.fx('break', x + 0.5, y + 0.5, z + 0.5, id); by.score++; } }
  override canHurt(v: Player, h: Hurt) { if (h.cause === 'arrow' && h.by) { v.lastHitBy = h.by; v.lastHitAt = this.now; this.push(v, h.kx ?? 0, 4, h.kz ?? 0); } return h.cause === 'void'; }
  override scoreText(p: Player) { return `${p.score} bloques`; }
  override checkWin() { this.lastStanding((p) => `${p.name} se queda con la nieve`); }
  override side(p: Player): Sidebar | null { const t = this.elapsed(); return this.state === 'playing' ? { title: 'SPLEEF', lines: [t < 150 ? `Deshielo ${col('#7fd0e8', mmss(150 - t))}` : col('#7fd0e8', 'Deshielo'), `Vivos ${col('#66d94c', this.living.length)}`, '', `Bloques rotos ${col('#ffe27a', p.score)}`] } : null; }
}

const GRACE = 20;
export class Survival extends Room {
  declare map: SurvivalMap; private zone: Zone; private refilled = false; private graced = false;
  constructor(hub: RoomHost, o: RoomOpts) { super('survival', survivalMap(seed()), hub, o); this.voidY = 1; this.zone = new Zone(this, ...this.map.center, this.map.radius, 10, 120, 270); }
  override onStart() { fillChests(this, false); for (const p of this.active) this.place(p, ...this.map.spawns[p.d.spawn ?? 0]!); this.title('¡Que empiece!', `Sin daño durante ${GRACE} segundos`, '#eaf5a5', 3000); }
  override onTick() {
    this.zone.tick(); const t = this.elapsed();
    if (!this.graced && t > GRACE) { this.graced = true; this.title('Tregua terminada', '', '#ff6b5a'); this.snd('horn'); }
    if (!this.refilled && t > 180) { this.refilled = true; fillChests(this, false); this.title('Cofres rellenados', '', '#7fe8dc'); }
  }
  override canHurt(_v: Player, h: Hurt) { return this.elapsed() > GRACE || h.cause === 'void'; }
  override canBreak(_p: Player, _x: number, _y: number, _z: number, id: number) { const b = BLOCKS[id]!; return b.shape === 'cross' || b.key.includes('leaves') || id === B.GLASS || id === B.TORCH; }
  override canPlace(_p: Player, _x: number, _y: number, _z: number, id: number) { return id === B.TNT; }
  override canExplode(_x: number, _y: number, _z: number, id: number) { return BLOCKS[id]!.shape === 'cross' || BLOCKS[id]!.key.includes('leaves') || id === B.GLASS; }
  override onBroken(_p: Player, x: number, y: number, z: number, id: number) { if (id === B.LEAVES && Math.random() < 0.15) this.drop(x + 0.5, y, z + 0.5, I.APPLE, 1); }
  override checkWin() { this.lastStanding((p) => `${p.name} es la última persona en pie`); }
  override side(p: Player): Sidebar | null { if (this.state !== 'playing') return null; const t = this.elapsed(); return { title: 'SURVIVAL GAMES', lines: [t < GRACE ? `Tregua ${col('#7fe8dc', mmss(GRACE - t))}` : t < 120 ? `Borde en ${col('#ffe27a', mmss(120 - t))}` : `Radio ${col('#ff6b5a', Math.round(this.zone.r))}`, '', `Vivos ${col('#66d94c', this.living.length)}`, `Bajas ${col('#66d94c', p.kills)}`] }; }
}
