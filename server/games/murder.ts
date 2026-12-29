import { I } from '../../shared/items.ts';
import { murderMap, type MurderMap } from '../../shared/maps/worlds.ts';
import type { Sidebar } from '../../shared/protocol.ts';
import * as Inv from '../inventory.ts';
import type { Player } from '../player.ts';
import { Room, type Hurt, type RoomHost, type RoomOpts } from '../room.ts';
import { col, mmss } from './common.ts';

type Role = 'murderer' | 'detective' | 'innocent';
const ROLE: Record<Role, [name: string, hint: string, color: string]> = { murderer: ['Asesino', 'Elimina a todos sin que te descubran', '#ff5a4d'], detective: ['Detective', 'Encuentra al asesino y dispara', '#5b8cff'], innocent: ['Inocente', 'Reúne oro y sobrevive', '#66d94c'] };
const LIMIT = 240, HEAD = 10;

export class Murder extends Room {
  declare map: MurderMap; private nextGold = 0; private armed = false;
  constructor(hub: RoomHost, o: RoomOpts) { super('murder', murderMap(Math.floor(Math.random() * 1e6)), hub, o); this.fallDamage = false; this.regen = false; this.voidY = -5; this.keepInv = true; this.grace = 40; this.lockInv = true; }
  private role(p: Player) { return p.d.role as Role | undefined; }
  override setup(p: Player) { p.build = false; }
  override onStart() {
    const l = [...this.active]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j]!, l[i]!]; }
    l.forEach((p, i) => { p.d.role = i === 0 ? 'murderer' : i === 1 ? 'detective' : 'innocent'; const [n, h, c] = ROLE[this.role(p)!]; this.title(n, h, c, 5000, p); this.place(p, ...this.map.spawns[i % this.map.spawns.length]!); });
    this.say(`Las armas aparecen en ${HEAD} segundos`);
    this.after(HEAD, () => { this.armed = true; for (const p of this.living) { if (this.role(p) === 'murderer') p.inv[1] = [I.KNIFE, 1]; if (this.role(p) === 'detective') { p.inv[1] = [I.BOW, 1]; p.inv[8] = [I.ARROW, 1]; } p.invDirty = true; } this.title('Empieza la caza', '', '#e9b8ff'); this.snd('horn'); });
    this.after(LIMIT, () => this.win(false, 'Se acabó el tiempo: ganan los inocentes'));
  }
  override onTick() { if (this.elapsed() > this.nextGold) { this.nextGold = this.elapsed() + Math.max(0.7, 3.2 - this.living.length * 0.25); const g = this.map.gold[Math.floor(Math.random() * this.map.gold.length)]!; if (!this.dropsAt(g[0] + 0.5, g[1], g[2] + 0.5, I.GOLD)) this.drop(g[0] + 0.5, g[1], g[2] + 0.5, I.GOLD, 1, 60); } }
  override canPick(p: Player, id: number) { return id !== I.BOW || this.role(p) !== 'murderer'; }
  override pickup(p: Player, id: number, n: number) {
    if (id === I.BOW) { p.d.role = 'detective'; p.inv[1] = [I.BOW, 1]; p.inv[8] = [I.ARROW, 1]; this.title('Ahora eres detective', 'El arco es tuyo', '#5b8cff', 3000, p); this.say('Alguien ha recogido el arco del detective', '#5b8cff'); return 0; }
    p.score += n; const g = Math.min(64, (p.inv[7]?.[1] ?? 0) + n); p.inv[7] = [I.GOLD, g];
    if (g >= 10) { p.inv[7] = g > 10 ? [I.GOLD, g - 10] : null; p.inv[2] ??= [I.BOW, 1]; if (this.role(p) === 'detective') p.inv[2] = null; Inv.add(p.inv, I.ARROW, 1); this.title('', 'Has conseguido un arco y una flecha', '#ffe27a', 2500, p); }
    return 0;
  }
  override canShoot(p: Player) { return this.armed && this.state === 'playing' && p.alive; }
  override shoot(p: Player, k: string, v: number, g: number, d: number) { super.shoot(p, k, v, g, d); if (this.role(p) === 'detective') this.after(5, () => { if (p.alive && this.role(p) === 'detective' && !Inv.count(p.inv, I.ARROW)) { p.inv[8] = [I.ARROW, 1]; p.invDirty = true; } }); }
  override canHurt(v: Player, h: Hurt) {
    if (h.cause === 'knife') return h.by !== null && this.role(h.by!) === 'murderer';
    if (h.cause !== 'arrow' || !h.by) return false;
    const by = h.by, guilty = this.role(v) === 'murderer'; this.after(0, () => { if (!v.alive) return; this.die(v, { by, cause: 'arrow' }); if (!guilty && this.role(by) !== 'murderer' && by.alive) { this.title('Era inocente', 'Has pagado tu error', '#ff6b5a', 4000, by); this.die(by, { cause: 'melee' }); } });
    return false;
  }
  override deathText() { return ''; }
  override onDeath(v: Player, by: Player | null) {
    const role = this.role(v); this.fx('blood', v.x, v.y + 1, v.z); this.snd('scream');
    if (role === 'detective') { this.drop(v.x, v.y + 0.5, v.z, I.BOW, 1, 999); this.say('El detective ha caído: su arco está en el suelo', '#5b8cff'); }
    this.eliminate(v); this.title('Has muerto', by && this.role(by) === 'murderer' ? 'Te alcanzó el asesino' : 'Un disparo acabó contigo', '#ff6b5a', 3500, v);
    if (role === 'murderer') this.win(false, by ? `${by.name} ha detenido al asesino` : 'El asesino ha caído');
  }
  override onLeave(p: Player) { if (this.role(p) === 'murderer') this.win(false, 'El asesino ha huido'); else if (this.role(p) === 'detective') this.drop(p.x, p.y + 0.5, p.z, I.BOW, 1, 999); }
  override checkWin() { if (this.state !== 'playing' || this.practice) { if (this.practice && !this.living.length) this.finish([...this.roster.values()], [], 'Fin de la práctica'); return; } if (!this.living.some((p) => this.role(p) !== 'murderer')) this.win(true, 'El asesino ha ganado'); }
  private win(killer: boolean, title: string) {
    if (this.state !== 'playing') return; const all = [...this.roster.values()], m = all.find((p) => this.role(p) === 'murderer');
    const w = killer ? all.filter((p) => p === m) : all.filter((p) => p !== m && p.alive && !p.spec && this.players.has(p.id)); if (m) this.say(`El asesino era ${m.name}`, '#ff5a4d');
    this.finish([...w, ...all.filter((p) => !w.includes(p)).sort((a, b) => b.score - a.score)], this.practice ? [] : w, title);
  }
  override scoreText(p: Player) { return ROLE[this.role(p) ?? 'innocent'][0]; }
  override side(p: Player): Sidebar | null { if (this.state !== 'playing') return null; const r = ROLE[this.role(p) ?? 'innocent']; return { title: 'MURDER MYSTERY', lines: [p.spec && !this.role(p) ? 'Espectador' : `Rol ${col(r[2], r[0])}`, `Tiempo ${col('#ffe27a', mmss(LIMIT - this.elapsed()))}`, '', `Con vida ${col('#66d94c', this.living.length)}`, `Oro ${col('#ffe27a', p.inv[7]?.[1] ?? 0)}/10`] }; }
}
