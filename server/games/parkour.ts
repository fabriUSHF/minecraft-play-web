import { I } from '../../shared/items.ts';
import { parkourMap, type Course, type ParkourMap } from '../../shared/maps/parkour.ts';
import { PARKOUR_COURSES } from '../../shared/modes.ts';
import type { Sidebar } from '../../shared/protocol.ts';
import type { P3, P4 } from '../../shared/maps/types.ts';
import type { Player } from '../player.ts';
import { Room, type RoomHost, type RoomOpts } from '../room.ts';
import { col } from './common.ts';

interface Run { c: Course; t0: number; next: number; at: P4; falls: number }
export const fmtMs = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(Math.floor(ms % 1000 / 10)).padStart(2, '0')}`;

export class Parkour extends Room {
  declare map: ParkourMap;
  constructor(hub: RoomHost, o: RoomOpts) { super('parkour', parkourMap(), hub, o); this.state = 'open'; this.pvp = false; this.fallDamage = false; this.voidY = 8; this.lockInv = true; this.min = 1; }
  override spawnFor(p: Player) { return this.map.spawns[p.id % 4]!; }
  override setup(p: Player) { p.build = false; p.inv[0] = [I.RESET, 1]; p.inv[8] = [I.LEAVE, 1]; }
  override canHurt() { return false; }
  private on(p: Player, c: P3) { return Math.abs(p.x - c[0] - 0.5) < 0.85 && Math.abs(p.z - c[2] - 0.5) < 0.85 && Math.abs(p.y - c[1]) < 0.7; }
  override onStep(p: Player) {
    const r = p.d.run as Run | undefined;
    for (const c of this.map.courses) if (this.on(p, c.start)) {
      if (r?.c === c && this.now - r.t0 < 1500) return;
      p.d.run = { c, t0: this.now, next: 0, at: [c.start[0] + 0.5, c.start[1], c.start[2] + 0.5, -Math.PI / 2], falls: 0 } satisfies Run;
      p.send({ t: 'timer', label: PARKOUR_COURSES.find((q) => q.id === c.id)!.name, left: 0, up: true }); this.snd('check', p); return;
    }
    if (!r) return;
    if (r.next < r.c.checks.length) {
      const k = r.c.checks[r.next]!; if (!this.on(p, k)) return;
      r.next++; r.at = [k[0] + 0.5, k[1], k[2] + 0.5, p.yaw]; this.snd('check', p); p.send({ t: 'bar', text: `Control ${r.next} de ${r.c.checks.length} — ${fmtMs(this.now - r.t0)}` });
    } else if (this.on(p, r.c.end)) {
      const ms = this.now - r.t0; p.d.run = undefined; p.send({ t: 'timer', label: '', left: -1 });
      // Nadie recorre el circuito más rápido que la velocidad máxima validada.
      let len = 0; for (let i = 1; i < r.c.steps.length; i++) len += Math.hypot(r.c.steps[i]![0] - r.c.steps[i - 1]![0], r.c.steps[i]![2] - r.c.steps[i - 1]![2]);
      if (ms < len / 8.5 * 1000) return;
      const name = PARKOUR_COURSES.find((q) => q.id === r.c.id)!.name; this.fx('firework', p.x, p.y + 5, p.z, 2); this.snd('win', p); this.title(fmtMs(ms), name, '#ffd83d', 4000, p);
      this.hub.saveParkour(p.s, r.c.id, ms).then((q) => { if (!q) return; this.say(`${p.name} completa ${name} en ${fmtMs(ms)}${q.record ? ' (récord personal)' : ''}`, '#9fe8a0'); if (!q.record) this.say(`Tu mejor tiempo sigue siendo ${fmtMs(q.best)}`, '#e8e8e8', p); });
    }
  }
  private back(p: Player) { const r = p.d.run as Run | undefined; if (r) { r.falls++; this.place(p, ...r.at); } else this.place(p, ...this.spawnFor(p)); this.snd('fall', p); }
  override onTick() { for (const p of this.players.values()) { const r = p.d.run as Run | undefined; if (r && !p.spec && p.y < r.c.floor) this.back(p); } }
  override onVoid(p: Player) { this.back(p); }
  override onUseItem(p: Player, id: number) { if (id === I.RESET) this.back(p); if (id === I.LEAVE) this.hub.toLobby(p.s); return true; }
  override side(p: Player): Sidebar | null { const r = p.d.run as Run | undefined; return { title: 'PARKOUR', lines: r ? [col('#ffd83d', PARKOUR_COURSES.find((q) => q.id === r.c.id)!.name), `Control ${col('#66d94c', `${r.next}/${r.c.checks.length}`)}`, `Caídas ${col('#ff9d8a', r.falls)}`] : ['Elige circuito y pisa', 'la placa de hierro', '', ...PARKOUR_COURSES.map((c) => col(c.color, `${c.name} · ${c.level}`))] }; }
}
