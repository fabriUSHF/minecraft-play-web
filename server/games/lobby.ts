import { B, BASE } from '../../shared/blocks.ts';
import { I } from '../../shared/items.ts';
import { lobbyMap, type LobbyMap } from '../../shared/maps/lobby.ts';
import type { Label } from '../../shared/protocol.ts';
import { config } from '../config.ts';
import type { Player } from '../player.ts';
import { Room, inBox, type RoomHost, type RoomOpts } from '../room.ts';

export class Lobby extends Room {
  declare map: LobbyMap;
  private lastCounts = '';
  constructor(hub: RoomHost, o: RoomOpts) {
    super('lobby', lobbyMap(), hub, o);
    this.state = 'open'; this.pvp = false; this.fallDamage = false; this.max = config.lobbySize; this.min = 1; this.lockInv = true; this.voidY = 6; this.grace = 15;
  }
  override spawnFor(p: Player) { return this.map.spawns[p.id % this.map.spawns.length]!; }
  override setup(p: Player) { p.build = false; p.inv[0] = [I.MENU, 1]; p.inv[1] = [I.PROFILE, 1]; p.inv[4] = [I.FIREWORK, 1]; }
  override canHurt() { return false; }
  override labels(): Label[] { const c = this.hub.counts(); return this.map.labels.map((l) => (l.id ? { ...l, text: `${c[l.id.slice(2)] ?? 0} jugando` } : l)); }
  override onTick() {
    const j = JSON.stringify(this.hub.counts()); if (j !== this.lastCounts) { this.lastCounts = j; this.cast({ t: 'labels', l: this.labels() }); }
    for (const p of this.players.values()) {
      const g = this.map.gates.find((q) => inBox(p, q.min, q.max)); if (!g) continue;
      this.place(p, ...g.front, p.yaw); p.send({ t: 'open', k: 'menu', title: '', mode: g.mode }); p.send({ t: 'snd', k: 'portal' });
    }
  }
  override onStep(p: Player) {
    for (const q of this.map.pads) if (Math.abs(p.x - q.p[0] - 0.5) < 0.9 && Math.abs(p.z - q.p[2] - 0.5) < 0.9 && Math.abs(p.y - q.p[1]) < 0.6 && this.now > (p.cool.get('pad') ?? 0)) { p.cool.set('pad', this.now + 900); this.push(p, ...q.v); this.fx('pad', p.x, p.y, p.z); }
  }
  override onVoid(p: Player) { this.place(p, ...this.spawnFor(p)); this.snd('portal', p); }
  override onNpc(p: Player, id: string) { p.send({ t: 'open', k: 'menu', title: '', mode: id }); }
  override onUseItem(p: Player, id: number) {
    if (id === I.MENU) p.send({ t: 'open', k: 'menu', title: '' });
    if (id === I.FIREWORK && this.now > (p.cool.get('fw') ?? 0)) { p.cool.set('fw', this.now + 1500); this.fx('firework', p.x - Math.sin(p.yaw) * 4, p.y + 9, p.z - Math.cos(p.yaw) * 4, Math.floor(Math.random() * 8)); }
    return true;
  }
  override onUseBlock(p: Player, x: number, y: number, z: number, id: number) { const d = this.map.dailyChest; if (BASE[id] === B.CHEST && x === d[0] && y === d[1] && z === d[2]) { this.hub.daily(p.s); this.fx('chest', x + 0.5, y + 0.5, z + 0.5); return true; } return false; }
}
