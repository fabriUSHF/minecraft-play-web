import { B, concrete, wool } from '../../shared/blocks.ts';
import { BUILD_Y, PLOT, PLOT_H, buildMap, type BuildMap } from '../../shared/maps/arenas.ts';
import { BUILD_THEMES } from '../../shared/modes.ts';
import type { Sidebar } from '../../shared/protocol.ts';
import { config } from '../config.ts';
import type { Player } from '../player.ts';
import { Room, inBox, type RoomHost, type RoomOpts } from '../room.ts';
import { col, mmss } from './common.ts';

const BUILD_S = config.test ? 8 : 240, VOTE_S = config.test ? 4 : 14;

export class BuildBattle extends Room {
  declare map: BuildMap;
  readonly theme = BUILD_THEMES[Math.floor(Math.random() * BUILD_THEMES.length)]!;
  private phase: 'build' | 'vote' = 'build'; private queue: Player[] = []; private showing: Player | null = null; private phaseEnd = 0;
  constructor(hub: RoomHost, o: RoomOpts) { super('build', buildMap(), hub, o); this.pvp = false; this.fallDamage = false; this.blockDrops = false; this.primeTnt = false; this.grace = 90; }
  override onStart() {
    for (const p of this.active) {
      p.fly = p.creative = true; p.d.blocks = 0; p.d.votes = new Map<number, number>();
      [B.PLANKS, B.LOG, B.STONE_BRICKS, B.QUARTZ, B.GLASS, wool('red'), wool('yellow'), concrete('blue'), B.GLOWSTONE].forEach((id, i) => (p.inv[i] = [id, 64])); p.invDirty = true;
      this.place(p, ...this.map.spawns[p.d.spawn]!); this.sendCaps(p);
    }
    this.phaseEnd = this.now + BUILD_S * 1000; this.title(this.theme, `Tienes ${mmss(BUILD_S)} para construirlo`, '#ffe7a8', 4500);
    this.after(BUILD_S, () => this.startVote()); if (BUILD_S > 60) this.after(BUILD_S - 30, () => this.title('30 segundos', 'Últimos retoques', '#ff9d5a'));
  }
  private startVote() {
    this.phase = 'vote'; for (const p of this.active) { p.build = p.creative = false; p.inv.fill(null); p.invDirty = true; this.sendCaps(p); }
    this.queue = [...this.roster.values()].filter((p) => p.d.blocks > 0 && this.players.has(p.id)); this.nextPlot();
  }
  private nextPlot() {
    this.showing = this.queue.shift() ?? null;
    if (!this.showing) return this.tally();
    const q = this.showing, m = this.map.plots[q.d.spawn]!, cx = m.min[0] + PLOT / 2, cz = m.min[2] + PLOT / 2; this.phaseEnd = this.now + VOTE_S * 1000;
    this.list.forEach((p, i) => { const a = i / this.list.length * 6.28, x = cx + Math.sin(a) * (PLOT / 2 + 3), z = cz + Math.cos(a) * (PLOT / 2 + 3); this.place(p, x, BUILD_Y + 5, z, Math.atan2(x - cx, z - cz)); p.send({ t: 'vote', on: p !== q && !p.spec, who: q.name, theme: this.theme }); });
    this.title(`Parcela de ${q.name}`, this.theme, '#ffe7a8', 2500); this.after(VOTE_S, () => this.nextPlot());
  }
  override onVote(p: Player, n: number) { const q = this.showing; if (this.phase !== 'vote' || !q || q === p || p.spec || n < 1 || n > 5) return; q.d.votes.set(p.s.uid, n); this.snd('click', p); }
  private avg(p: Player) { const v = [...(p.d.votes as Map<number, number>).values()]; return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
  private tally() {
    this.cast({ t: 'vote', on: false }); const order = [...this.roster.values()].sort((a, b) => this.avg(b) - this.avg(a) || b.d.blocks - a.d.blocks), top = order[0], best = top ? this.avg(top) : 0;
    const win = best > 0 ? order.filter((p) => this.avg(p) === best) : [];
    if (win[0] && this.players.has(win[0].id)) { const m = this.map.plots[win[0].d.spawn]!; this.list.forEach((p, i) => this.place(p, m.min[0] + PLOT / 2 + i, BUILD_Y + 6, m.max[2] + 5, 0)); }
    this.finish(order, win, win.length ? `Gana ${win.map((p) => p.name).join(' y ')}: ${this.theme}` : 'Sin votos: no hay ganador');
  }
  private mine(p: Player, x: number, y: number, z: number) { const m = this.map.plots[p.d.spawn]; return this.phase === 'build' && !!m && inBox({ x, y, z }, m.min, m.max); }
  override canBreak(p: Player, x: number, y: number, z: number) { const ok = this.mine(p, x, y, z); if (ok) p.d.blocks++; return ok; }
  override canPlace(p: Player, x: number, y: number, z: number) { const ok = this.mine(p, x, y, z); if (ok) p.d.blocks++; return ok; }
  override canBeAt(p: Player, x: number, y: number, z: number) { const m = this.map.plots[p.d.spawn]; return this.state !== 'playing' || this.phase !== 'build' || !m || (x > m.min[0] - 7 && x < m.max[0] + 8 && z > m.min[2] - 7 && z < m.max[2] + 8 && y < BUILD_Y + PLOT_H + 8); }
  override canHurt() { return false; }
  override canDrop() { return false; }
  override onLeave() { if (this.phase === 'build' && this.active.length === 0) this.finish([...this.roster.values()], [], 'Parcela abandonada'); }
  override scoreText(p: Player) { return p.d.votes?.size ? `${this.avg(p).toFixed(2)} de 5` : 'sin votos'; }
  override side(): Sidebar | null { return this.state === 'playing' ? { title: 'BUILD BATTLE', lines: [`Tema ${col('#ffe7a8', this.theme)}`, '', this.phase === 'build' ? `Construye ${col('#ffe27a', mmss((this.phaseEnd - this.now) / 1000))}` : `Votación ${col('#7fe8dc', mmss((this.phaseEnd - this.now) / 1000))}`, this.showing ? `Parcela de ${this.showing.name}` : `Parcelas ${this.active.length}`] } : null; }
}
