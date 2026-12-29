import * as THREE from 'three';
import { B, BASE, BLOCKS, LIQ, isBed, toward } from '../../../shared/blocks.ts';
import { I, digTime, isPlaceable, itemDef, type Slot } from '../../../shared/items.ts';
import { enchanted, levelOn, type Extra } from '../../../shared/enchants.ts';
import { EYE, EYE_SNEAK, HEIGHT, WIDTH, bodyCollides, lookDir, newBody, step } from '../../../shared/physics.ts';
import { MOBS } from '../../../shared/mobs.ts';
import { F, type C2S, type EntInfo, type Me, type NpcInfo, type RoomInfo, type RoomState, type S2C, type Snap } from '../../../shared/protocol.ts';
import { World, raycast, rayBox, type Hit } from '../../../shared/world.ts';
import { defaultLook } from '../../../shared/cosmetics.ts';
import { blockSound, listener, setMusic, sfx } from '../audio/audio.ts';
import { Avatar, freeSprite, teamColor, textSprite } from '../engine/avatar.ts';
import { grab, gripped, itemMesh } from '../engine/icons.ts';
import { paintSkin } from '../engine/skins.ts';
import { View } from '../engine/view.ts';
import { Net } from '../net.ts';
import { settings } from '../settings.ts';
import { autoHop } from '../ui/touch.ts';
import { Controls } from './controls.ts';

export interface Ent { info: EntInfo; av: Avatar; tag: THREE.Sprite | null; hist: (Snap & { t: number })[]; x: number; y: number; z: number; yaw: number; pitch: number; flags: number; held: number; speed: number; walked: number; npc?: NpcInfo }
export interface Target { hit: Hit | null; ent: Ent | null }

/** Estado del juego en el cliente: predicción local, interpolación de los demás y acciones. */
export class Game {
  readonly view: View; readonly net: Net; readonly ctl: Controls; readonly on: (m: S2C) => void; onLoaded: () => void = () => {}; onStatus: (s: 'open' | 'lost' | 'closed', why?: string) => void = () => {}; onUse: (e: Ent) => boolean = () => false;
  me: Me | null = null; room: RoomInfo | null = null; world: World | null = null; state: RoomState = 'open'; ents = new Map<number, Ent>(); npcs: Ent[] = [];
  b = newBody(); inv: Slot[] = Array(36).fill(null); armor = 0; armorX: Extra | undefined; /** Nivel de experiencia (−1 si el modo no lo usa) y avance hasta el siguiente. */ lv = -1; xp = 0; fire = false; slot = 0; hp = 20; food = -1; private clock = { v: 0, len: 720, at: 0 }; caps = { fly: false, build: false, pvp: false, creative: false, djump: 0 }; spec = false; self: Avatar | null = null;
  private hop = false; /** La cámara se ha girado sola para enseñar un gesto. */ private selfie = false; private low = 0; persp = 0; target: Target = { hit: null, ent: null }; loading = true;
  private seq = 0; private acc = 0; private sent = 0; private lastSent = ''; private off: number | null = null; private using = false; private useT = 0; private dig: { x: number; y: number; z: number; t: number; need: number; hitT: number } | null = null; private digCool = 0; private placeCool = 0; private walked = 0; private bob = 0; private bobA = 0; private eye = EYE; private yOff = 0; private wasGround = true; private fallV = 0; private swingT = 1; private shake = 0; private runT = 0;
  private hand = new THREE.Group(); private handItem: THREE.Object3D | null = null; private handId = -1; private handMagic = false; private arm: THREE.Mesh; private trailT = 0; private pingT = 0; private inwardT = 0;
  private prev = { x: 0, y: 0, z: 0 };

  constructor(canvas: HTMLCanvasElement, on: (m: S2C) => void) {
    this.on = on; this.view = new View(canvas); this.ctl = new Controls(canvas, this); this.net = new Net({ msg: (m) => this.msg(m), snap: (t, l) => this.snap(t, l), world: (d) => this.setWorld(d), status: (s, w) => this.onStatus(s, w) });
    this.arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.52, 0.13), new THREE.MeshLambertMaterial()); this.view.handScene.add(this.hand); this.hand.add(this.arm);
  }
  /** Hora del mundo entre 0 y 1, avanzada desde el último aviso del servidor. */
  get time() { const k = this.clock; return (k.v + (performance.now() - k.at) / 1000 / k.len) % 1; }
  get held() { return this.inv[this.slot]?.[0] ?? 0; }
  get alive() { return this.hp > 0 && !this.spec; }
  send(m: C2S) { this.net.send(m); }

  // ------------------------------------------------------------ Red
  private msg(m: S2C) {
    switch (m.t) {
      case 'hello': this.me = m.me; this.off = null; this.paintArm(); break;
      case 'me': if (this.me) Object.assign(this.me, m.me); break;
      case 'room': this.enter(m.r); break;
      case 'state': this.state = m.state; break;
      case 'join': this.add(m.e); break;
      case 'leave': this.drop(m.id); break;
      case 'ent': { if (m.id === this.room?.you) { if (m.p.look && this.me) { this.me.look = m.p.look; this.self?.setLook(m.p.look); this.paintArm(); } if (m.p.armor !== undefined) this.self?.setArmor(m.p.armor); const i = this.room.ents.find((e) => e.id === m.id); if (i) Object.assign(i, m.p); break; } const e = this.ents.get(m.id); if (!e) break; Object.assign(e.info, m.p); if (m.p.look) e.av.setLook(m.p.look); if (m.p.armor !== undefined) e.av.setArmor(m.p.armor); if (m.p.spec) { this.drop(m.id); break; } this.retag(e); break; }
      case 'set': this.view.setBlocks(m.b); this.unstick(); break;
      case 'tp': { this.seq = m.seq; const far = Math.hypot(m.x - this.b.x, m.y - this.b.y, m.z - this.b.z) > 3; Object.assign(this.b, { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0 }); if (m.yaw !== undefined) this.ctl.yaw = m.yaw; if (m.pitch !== undefined) this.ctl.pitch = m.pitch; this.prev = { x: m.x, y: m.y, z: m.z }; this.acc = 0; if (far) { this.dig = null; this.yOff = 0; } this.fallV = 0; this.lastSent = ''; break; }
      case 'vel': this.b.vx = m.x; this.b.vy = m.y; this.b.vz = m.z; this.b.ground = false; break;
      case 'inv': this.inv = m.s; this.armor = m.armor; this.armorX = m.ax; this.self?.setArmor(m.armor); break;
      case 'hp': if (m.hurt) { this.shake = 0.3; sfx('hurt'); this.self?.hurt(); } this.hp = m.hp; this.food = m.food ?? -1; this.fire = !!m.fire; this.lv = m.lv ?? -1; this.xp = m.xp ?? 0; break;
      case 'time': this.clock = { v: m.v, len: m.len, at: performance.now() }; break;
      case 'caps': this.caps = m; if (!m.fly) this.b.fly = false; if (m.creative) this.b.fly = false; break;
      case 'spectate': this.spec = m.on; if (m.on) this.b.fly = true; else { this.b.fly = false; this.self?.revive(); } break;
      case 'swing': { const e = this.ents.get(m.id); if (e) { e.av.swing(); } break; }
      case 'hurt': { const e = this.ents.get(m.id); if (e) { if (m.crit) { this.view.fx.burst('crit', e.x, e.y + 1.2, e.z); sfx('crit', e); } else { e.av.hurt(); sfx('hit', e); } } break; }
      case 'die': { const e = this.ents.get(m.id); if (e) { e.av.die(); if (e.tag) e.tag.visible = false; sfx('die', e); } else if (m.id === this.room?.you) { sfx('die'); this.self?.die(); this.dig = null; this.using = false; } break; }
      case 'emote': { if (m.id === this.room?.you) { this.self?.emote(m.k); if (!this.persp && this.self?.emoting) { this.persp = 2; this.selfie = true; } } else this.ents.get(m.id)?.av.emote(m.k); break; }
      case 'fx': this.effect(m.k, m.x, m.y, m.z, m.d ?? 0); break;
      case 'snd': sfx(m.k); break;
      case 'shot': this.view.shot(m.id, m.k, new THREE.Vector3(m.x, m.y, m.z), new THREE.Vector3(m.vx, m.vy, m.vz)); sfx(m.k === 'arrow' ? 'bow' : m.k === 'tnt' ? 'tnt' : m.k === 'ember' || m.k === 'fireball' ? 'ignite' : 'throw', m); break;
      case 'unshot': this.view.unshot(m.id); break;
      case 'drop': this.view.drop(m.d); break;
      case 'undrop': { const by = m.by; this.view.undrop(m.id, by === undefined ? undefined : () => (by === this.room?.you ? new THREE.Vector3(this.b.x, this.b.y + 0.8, this.b.z) : this.ents.has(by) ? new THREE.Vector3(this.ents.get(by)!.x, this.ents.get(by)!.y + 0.8, this.ents.get(by)!.z) : null)); break; }
      case 'labels': this.view.setLabels(m.l); break;
      case 'vote': if (m.on && this.caps.fly) this.b.fly = true; break; // Se vota desde el aire, con toda la obra a la vista.
      case 'zone': this.view.zone(m.x, m.z, m.r); break;
    }
    this.on(m);
  }
  private enter(r: RoomInfo) {
    const same = this.room?.id === r.id && r.mode === 'solo'; // Cruzar un portal no cambia lo que se lleva en la mano.
    this.loading = true; this.room = r; this.state = r.state; this.world = null; for (const id of [...this.ents.keys()]) this.drop(id); for (const n of this.npcs) this.free(n); this.npcs = []; this.view.unload(); this.off = null; this.spec = false; this.dig = null; this.using = false; this.hp = 20; this.food = -1; if (!same) { this.inv = Array(36).fill(null); this.slot = 0; this.armorX = undefined; this.lv = -1; } this.fire = false; this.b.fly = false;
    this.self?.dispose(); const mine = r.ents.find((e) => e.id === r.you); this.self = new Avatar(mine?.look ?? this.me?.look ?? defaultLook()); this.self.setArmor(mine?.armor ?? 0); this.view.scene.add(this.self.root);
    for (const e of r.ents) if (e.id !== r.you) this.add(e);
    for (const n of r.npcs) { const e = this.make({ id: -1, name: n.name, kind: 'npc', look: n.look, x: n.x, y: n.y, z: n.z, yaw: n.yaw }); e.npc = n; e.flags = F.GROUND; this.retag(e); this.npcs.push(e); }
    this.setPos(r.spawn[0], r.spawn[1], r.spawn[2]); this.ctl.yaw = r.spawn[3]; this.ctl.pitch = 0; setMusic(r.env.music);
  }
  private setPos(x: number, y: number, z: number) { Object.assign(this.b, { x, y, z, vx: 0, vy: 0, vz: 0 }); this.prev = { x, y, z }; }
  private setWorld(d: Uint8Array) { const r = this.room; if (!r) return; this.world = new World(...r.size, d); this.view.load(this.world, r.env); this.view.setLabels(r.labels); for (const i of r.items) this.view.drop(i); this.loading = false; this.onLoaded(); }
  private make(i: EntInfo): Ent { const av = new Avatar(i.look ?? defaultLook(), i.mob); if (i.armor) av.setArmor(i.armor); this.view.scene.add(av.root); av.root.position.set(i.x, i.y, i.z); return { info: i, av, tag: null, hist: [], x: i.x, y: i.y, z: i.z, yaw: i.yaw, pitch: 0, flags: F.GROUND, held: 0, speed: 0, walked: 0 }; }
  private add(i: EntInfo) { if (i.spec || i.id === this.room?.you) return; this.drop(i.id); const e = this.make(i); this.retag(e); this.ents.set(i.id, e); if (!this.loading && i.kind === 'player') this.view.fx.burst('poof', i.x, i.y + 1, i.z); }
  private retag(e: Ent) { if (e.tag) freeSprite(e.tag); e.tag = null; const i = e.info; if (i.kind === 'mob') return; e.tag = textSprite(i.kind === 'npc' ? i.name : i.name + (i.away ? ' (reconectando)' : ''), i.kind === 'npc' ? '#ffd83d' : i.away ? '#9aa3b2' : teamColor(i.team) ?? '#ffffff', 0.72, true, i.kind === 'npc' ? e.npc?.sub : ''); this.view.scene.add(e.tag); }
  private free(e: Ent) { if (e.tag) freeSprite(e.tag); e.av.dispose(); }
  private drop(id: number) { const e = this.ents.get(id); if (e) { this.free(e); this.ents.delete(id); } }
  private snap(t: number, l: Snap[]) {
    const now = performance.now(), o = now - t; this.off = this.off === null || Math.abs(this.off - o) > 1500 ? o : o < this.off ? o : this.off + (o - this.off) * 0.02; // Se queda con el paquete más puntual.
    for (const s of l) { if (s.id === this.room?.you) continue; const e = this.ents.get(s.id); if (!e) continue; const last = e.hist[e.hist.length - 1]; if (last && t - last.t > 160) e.hist.push({ ...last, t: t - 60 }); if (last && Math.hypot(last.x - s.x, last.y - s.y, last.z - s.z) > 8) e.hist = []; e.hist.push({ ...s, t }); if (e.hist.length > 20) e.hist.shift(); if (e.av.dead && !(s.flags & F.HIDDEN)) { e.av.revive(); if (e.tag) e.tag.visible = true; e.hist = [{ ...s, t }]; } }
  }
  private effect(k: string, x: number, y: number, z: number, d: number) {
    const at = { x, y, z }; if (k === 'break') { this.view.fx.block(d, x, y, z); blockSound('break', BLOCKS[d]?.sound ?? 'stone', at); } else if (k === 'place') blockSound('place', BLOCKS[d]?.sound ?? 'stone', at); else if (k === 'crumble') { this.view.fx.block(d, x, y, z, 5, 0.4); if (Math.random() < 0.35) sfx('crumble', at); }
    else { this.view.fx.burst(k, x, y, z, d); sfx(k, at, d); if (k === 'boom') this.shake = Math.max(this.shake, 0.6 - Math.hypot(x - this.b.x, y - this.b.y, z - this.b.z) * 0.03); }
  }
  /** Si aparece un bloque donde está el jugador (OneBlock), lo sube encima. */
  private unstick() { const w = this.world, b = this.b; if (!w || b.fly || !bodyCollides(w, b.x, b.y, b.z, HEIGHT, 0.02)) return; const y = Math.floor(b.y + 0.001) + 1; if (y - b.y <= 1.01 && !bodyCollides(w, b.x, y, b.z, HEIGHT, 0.02)) { b.y = y; b.vy = 0; b.ground = true; } }

  // ------------------------------------------------------------ Bucle
  frame(dt: number) {
    const w = this.world, c = this.ctl; if (!w || !this.room) { this.view.frame(dt, false); return; }
    this.pingT += dt; if (this.pingT > 4) { this.pingT = 0; this.net.ping(); }
    if (!this.loading) { this.acc = Math.min(0.25, this.acc + dt); while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.tick(1 / 60); } }
    const b = this.b, a = this.acc * 60, x = this.prev.x + (b.x - this.prev.x) * a, y = this.prev.y + (b.y - this.prev.y) * a, z = this.prev.z + (b.z - this.prev.z) * a;
    this.eye += ((b.sneak ? EYE_SNEAK : EYE) - this.eye) * Math.min(1, dt * 16); this.yOff *= Math.exp(-dt * 16); this.shake = Math.max(0, this.shake - dt);
    const sp = Math.hypot(b.vx, b.vz), cam = this.view.cam; this.bobA += ((b.ground && settings.bob ? Math.min(1, sp / 5) : 0) - this.bobA) * Math.min(1, dt * 9); this.bob += dt * sp * 1.75;
    const roll = Math.sin(this.bob) * 0.004 * this.bobA + (this.shake > 0 ? Math.sin(this.shake * 40) * this.shake * 0.06 : 0); let ex = x, ey = y + this.eye + this.yOff + Math.abs(Math.cos(this.bob)) * 0.045 * this.bobA, ez = z;
    if (this.selfie && (this.persp !== 2 || !this.self?.emoting)) { if (this.persp === 2) this.persp = 0; this.selfie = false; } this.low = this.persp && this.self ? this.self.lowered : 0; ey -= this.low;
    const pv = this.spec ? 0 : this.persp, yaw = c.yaw + (pv === 2 ? Math.PI : 0), pitch = pv === 2 ? -c.pitch : c.pitch, d = lookDir(yaw, pitch);
    if (pv) { const h = raycast(w, ex, ey, ez, -d[0], -d[1], -d[2], 4.2, true), k = (h ? h.dist : 4.2) - 0.25; ex -= d[0] * k; ey -= d[1] * k; ez -= d[2] * k; } else { ex += Math.cos(c.yaw) * Math.sin(this.bob) * 0.03 * this.bobA; ez -= Math.sin(c.yaw) * Math.sin(this.bob) * 0.03 * this.bobA; }
    cam.position.set(ex, ey, ez); cam.rotation.set(pitch, yaw, roll, 'YXZ'); const fov = this.view.fov() + (sp > 5.2 && !b.fly ? 5 : 0) - (this.using && this.held === I.BOW ? 12 * Math.min(1, this.useT) : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 9); cam.updateProjectionMatrix(); }
    if (this.room.env.cycle) this.view.daytime(this.time); listener(ex, ey, ez, c.yaw); this.entities(dt); if (this.self) { const s = this.self; s.root.position.set(x, y, z); s.root.visible = pv > 0 && !(s.dead && this.hp > 0); s.setHeld(this.held, enchanted(this.inv[this.slot])); s.update(dt, c.yaw, c.pitch, sp, this.flags() | (this.fire ? F.FIRE : 0)); }
    this.actions(dt); this.handFrame(dt); this.view.frame(dt, pv === 0 && this.alive);
  }
  private flags() { const b = this.b, c = this.ctl; return (b.sneak ? F.SNEAK : 0) | (c.sprinting ? F.SPRINT : 0) | (b.ground ? F.GROUND : 0) | (b.fly ? F.FLY : 0) | (this.using ? F.USING : 0); }
  private tick(dt: number) {
    const b = this.b, w = this.world!, c = this.ctl; this.prev = { x: b.x, y: b.y, z: b.z }; const inp = c.input(); if (this.hop) { inp.jump = true; this.hop = false; } if (this.using) { inp.sprint = false; if (!b.fly && b.ground) { inp.fwd *= 0.999; } }
    const y0 = b.y, g0 = b.ground, wet0 = b.water, fall0 = b.vy;
    if (this.spec) { b.fly = true; const v = lookDir(c.yaw, c.pitch), s = inp.sprint ? 22 : 13, tx = (v[0] * inp.fwd + Math.cos(c.yaw) * inp.side) * s, tz = (v[2] * inp.fwd - Math.sin(c.yaw) * inp.side) * s, ty = (v[1] * inp.fwd + (inp.jump ? 1 : 0) - (inp.sneak ? 1 : 0)) * s, k = 1 - Math.exp(-dt * 8); b.vx += (tx - b.vx) * k; b.vy += (ty - b.vy) * k; b.vz += (tz - b.vz) * k; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; this.report(); return; }
    if (this.hp <= 0) { this.report(); return; }
    if (b.vy < this.fallV) this.fallV = b.vy; const wasV = this.fallV; step(w, b, inp, dt, this.using && !b.fly ? 0.45 : 1);
    if (autoHop() && b.ground && (inp.fwd || inp.side) && !b.sneak && !b.fly && Math.hypot(b.x - this.prev.x, b.z - this.prev.z) < 0.02) { const l = Math.hypot(inp.fwd, inp.side), s = Math.sin(inp.yaw), k = Math.cos(inp.yaw), ax = Math.floor(b.x + (-s * inp.fwd + k * inp.side) / l * 0.7), az = Math.floor(b.z + (-k * inp.fwd - s * inp.side) / l * 0.7), fy = Math.floor(b.y + 0.05); this.hop = w.solid(ax, fy, az) && !w.solid(ax, fy + 1, az) && !w.solid(ax, fy + 2, az) && !w.solid(Math.floor(b.x), fy + 2, Math.floor(b.z)); }
    if (b.water && !wet0 && fall0 < -4) { sfx('splash', undefined, 0, Math.min(0.7, -fall0 / 22)); this.view.fx.burst('splash', b.x, b.y + 0.4, b.z); }
    if (g0 && b.vy > 5 && inp.jump) sfx('jump', undefined, 0, 0.3); if (b.ground && g0 && b.y > y0 + 0.1) this.yOff -= b.y - y0;
    if (b.ground && !this.wasGround) { if (wasV < -11) sfx('land', undefined, 0, Math.min(0.8, -wasV / 40)); this.fallV = 0; } if (b.ground) this.fallV = 0; this.wasGround = b.ground;
    if (b.ground && !b.sneak) { this.walked += Math.hypot(b.x - this.prev.x, b.z - this.prev.z); if (this.walked > 2.1) { this.walked = 0; const id = b.under; if (id) blockSound('step', BLOCKS[id]!.sound); } }
    const tr = this.me?.look.trail; if (tr && (Math.abs(b.vx) + Math.abs(b.vz)) > 1 && (this.trailT += dt) > 0.07) { this.trailT = 0; if (this.persp) this.view.fx.trail(tr, b.x, b.y, b.z); }
    this.report();
  }
  /** Envía la posición a 20 Hz si hay cambios; quieto en el suelo basta con un latido cada medio segundo. */
  private report(force = false) {
    const now = performance.now(), b = this.b, c = this.ctl; if (!force && now - this.sent < 49) return; const k = `${b.x.toFixed(3)},${b.y.toFixed(3)},${b.z.toFixed(3)},${c.yaw.toFixed(2)},${c.pitch.toFixed(2)},${this.flags()},${this.slot}`; if (!force && k === this.lastSent && b.ground && now - this.sent < 500) return;
    this.lastSent = k; this.sent = now; this.net.move({ seq: this.seq, x: b.x, y: b.y, z: b.z, yaw: c.yaw, pitch: c.pitch, flags: this.flags(), slot: this.slot });
  }
  private entities(dt: number) {
    const t = performance.now() - (this.off ?? 0) - (this.room?.mode === 'lobby' ? 170 : 110), cam = this.view.cam.position;
    for (const e of this.ents.values()) {
      const h = e.hist; while (h.length > 2 && h[1]!.t <= t) h.shift(); const p = h[0], q = h[1]; const ox = e.x, oz = e.z;
      if (p) { const f = q ? Math.max(0, Math.min(1, (t - p.t) / (q.t - p.t))) : 0, r = q ?? p; let dy = r.yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); e.x = p.x + (r.x - p.x) * f; e.y = p.y + (r.y - p.y) * f; e.z = p.z + (r.z - p.z) * f; e.yaw = p.yaw + dy * f; e.pitch = p.pitch + (r.pitch - p.pitch) * f; const l = f > 0.5 ? r : p; e.flags = l.flags; e.held = l.held; }
      const v = Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, 0.001); e.speed += (Math.min(v, 9) - e.speed) * Math.min(1, dt * 14); const d = Math.hypot(e.x - cam.x, e.y - cam.y, e.z - cam.z);
      e.av.root.position.set(e.x, e.y, e.z); if (!e.av.dead) e.av.root.visible = d < 100 && !(e.flags & F.HIDDEN); e.av.setHeld(e.held); if (d < 70) e.av.shade(this.view.lum(e.x, e.y + 0.9, e.z)), e.av.update(dt, e.yaw, e.pitch, e.speed, e.flags);
      if (e.tag) { e.tag.position.set(e.x, e.y + (e.flags & F.SNEAK ? 2 : 2.2) - e.av.lowered, e.z); e.tag.visible = settings.names && !e.av.dead && !(e.flags & F.HIDDEN) && d < (e.flags & F.SNEAK ? 8 : 46) && (this.room?.mode !== 'murder' || d < 14); }
      if (e.flags & F.GROUND && d < 22) { e.walked += Math.hypot(e.x - ox, e.z - oz); if (e.walked > 2.1) { e.walked = 0; const id = this.world!.get(Math.floor(e.x), Math.floor(e.y - 0.2), Math.floor(e.z)); if (id) blockSound('step', BLOCKS[id]!.sound, e); } }
      const tr = e.info.look?.trail; if (tr && e.speed > 1 && d < 40 && Math.random() < dt * 14) this.view.fx.trail(tr, e.x, e.y, e.z);
    }
    for (const n of this.npcs) { const d = Math.hypot(n.x - this.b.x, n.z - this.b.z); if (d < 9) { const y = Math.atan2(-(this.b.x - n.x), -(this.b.z - n.z)); let q = y - n.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); n.yaw += q * Math.min(1, dt * 6); } n.av.root.visible = d < 90; if (d < 60) n.av.update(dt, n.yaw, 0, 0, F.GROUND); if (n.tag) { n.tag.position.set(n.x, n.y + 2.4, n.z); n.tag.visible = d < 26; } }
  }

  // ------------------------------------------------------------ Acciones
  private pick() {
    const w = this.world!, b = this.b, c = this.ctl, d = lookDir(c.yaw, c.pitch), ey = b.y + (b.sneak ? EYE_SNEAK : EYE), hit = raycast(w, b.x, ey, b.z, ...d, this.caps.creative ? 5.4 : 4.7); let best = Math.min(3.35, hit?.dist ?? 99), ent: Ent | null = null;
    const test = (e: Ent, r = best) => { if (e.av.dead || e.flags & F.HIDDEN) return; const i = MOBS[e.info.mob ?? ''], h = i?.h ?? HEIGHT, r0 = i?.w ?? 0.36, q = rayBox(b.x, ey, b.z, ...d, e.x - r0, e.y, e.z - r0, e.x + r0, e.y + h + 0.1, e.z + r0); if (q && q.t < r) { best = q.t; ent = e; } };
    if (!this.spec) { for (const e of this.ents.values()) test(e); for (const n of this.npcs) test(n, Math.min(hit?.dist ?? 99, ent ? best : 5.5)); } this.target = { hit, ent };
  }
  private canEdit() { return this.alive && this.caps.build && (this.state === 'playing' || this.state === 'open'); }
  private swing() { if (this.swingT > 0.55) { this.swingT = 0; this.self?.swing(); } }
  private actions(dt: number) {
    this.pick(); const c = this.ctl, h = this.target.hit, w = this.world!; this.digCool -= dt; this.placeCool -= dt; if (this.using) this.useT += dt / 0.9;
    // Con el cubo vacío se señala el líquido que se puede recoger.
    const b = this.b, dip = this.alive && this.held === I.BUCKET ? raycast(w, b.x, b.y + (b.sneak ? EYE_SNEAK : EYE), b.z, ...lookDir(c.yaw, c.pitch), 4.7, false, true) : null;
    const edit = this.canEdit(); if (dip && LIQ[dip.id]) this.view.select(dip.x, dip.y, dip.z, dip.id); else if (h && this.alive && (edit || this.usable(h.id))) this.view.select(h.x, h.y, h.z, h.id, this.dig ? this.dig.t / this.dig.need : 0); else this.view.select(0, 0, 0, 0);
    if (!this.alive) { this.dig = null; return; }
    // Romper manteniendo pulsado.
    const e = this.target.ent; if (c.left && edit && h && !e) {
      const need = this.caps.creative ? 0 : digTime(h.id, this.held, levelOn(this.inv[this.slot]?.[2], 'eff')); const d = this.dig;
      if (d && (d.x !== h.x || d.y !== h.y || d.z !== h.z)) { this.dig = null; this.send({ t: 'dig', s: 2, x: 0, y: 0, z: 0 }); }
      if (Number.isFinite(need) && this.digCool <= 0) {
        if (need === 0) { this.report(true); this.finishDig(h, w); this.digCool = this.caps.creative ? 0.22 : 0.14; }
        else if (!this.dig) { this.report(true); this.dig = { x: h.x, y: h.y, z: h.z, t: 0, need, hitT: 0 }; this.send({ t: 'dig', s: 0, x: h.x, y: h.y, z: h.z }); }
        else { this.dig.t += dt; this.dig.hitT += dt; if (this.dig.hitT > 0.23) { this.dig.hitT = 0; this.swing(); blockSound('hit', BLOCKS[h.id]!.sound, { x: h.x + 0.5, y: h.y + 0.5, z: h.z + 0.5 }); this.view.fx.block(h.id, h.x + 0.5 + h.nx * 0.55, h.y + 0.5 + h.ny * 0.55, h.z + 0.5 + h.nz * 0.55, 3, 0.3); } if (this.dig.t >= need) { this.finishDig(h, w); this.dig = null; this.digCool = 0.2; } }
      }
    } else if (this.dig) { this.dig = null; this.send({ t: 'dig', s: 2, x: 0, y: 0, z: 0 }); }
    if (c.right && this.placeCool <= 0 && isPlaceable(this.held) && !e) this.tryPlace();
  }
  private finishDig(h: Hit, w: World) { this.report(true); this.send({ t: 'dig', s: 1, x: h.x, y: h.y, z: h.z }); this.swing(); if (this.room?.mode === 'oneblock') return; const id = w.get(h.x, h.y, h.z); this.view.setBlocks([h.x, h.y, h.z, 0]); this.view.fx.block(id, h.x + 0.5, h.y + 0.5, h.z + 0.5); blockSound('break', BLOCKS[id]!.sound, { x: h.x + 0.5, y: h.y + 0.5, z: h.z + 0.5 }); }
  private tryPlace(): boolean {
    const h = this.target.hit, id = this.held, w = this.world!, b = this.b; if (!h || !this.canEdit() || !isPlaceable(id)) return false; const soft = BLOCKS[h.id]!.shape === 'cross', x = h.x + (soft ? 0 : h.nx), y = h.y + (soft ? 0 : h.ny), z = h.z + (soft ? 0 : h.nz), old = w.get(x, y, z); if (!w.inside(x, y, z) || (old && !LIQ[old] && BLOCKS[old]!.shape !== 'cross')) return false;
    const q = BLOCKS[id]!, R = WIDTH / 2 - 0.02; if (q.solid && b.x + R > x + q.box[0] && b.x - R < x + q.box[3] && b.z + R > z + q.box[2] && b.z - R < z + q.box[5] && b.y + HEIGHT > y + q.box[1] && b.y + 0.02 < y + q.box[4]) return false;
    this.report(true); this.send({ t: 'place', x, y, z }); this.placeCool = 0.2; this.swing(); if (id !== B.TNT || this.caps.creative) { this.view.setBlocks([x, y, z, toward(id, this.ctl.yaw)]); blockSound('place', q.sound, { x: x + 0.5, y: y + 0.5, z: z + 0.5 }); } if (!this.caps.creative) { const s = this.inv[this.slot]; if (s && --s[1] <= 0) this.inv[this.slot] = null; this.on({ t: 'inv', s: this.inv, armor: this.armor, ax: this.armorX }); } return true;
  }
  usable(id: number) { return BASE[id] === B.CHEST || id === B.CRAFTING || id === B.NOTE || id === B.BELL || (this.room?.mode === 'solo' && this.tends(id)); }
  /** En Supervivencia también responden el horno, la cama y, según lo que se lleve, la tierra y los cultivos. */
  private tends(id: number) { const h = this.held, b = BASE[id]!; return b === B.FURNACE || b === B.FURNACE_LIT || b === B.ENCHANTING || b === B.ANVIL || isBed(id) || ((h === I.WOOD_HOE || h === I.IRON_HOE) && (id === B.GRASS || id === B.DIRT || id === B.PATH || id === B.SNOWY_GRASS)) || (h === I.SEEDS && id === B.FARMLAND) || (h === I.BONE && (id === B.WHEAT_0 || id === B.WHEAT_1 || id === B.SAPLING)); }
  leftDown() { if (!this.alive || this.loading) return; const e = this.target.ent; this.swing(); if (e && !e.npc) { this.report(true); this.send({ t: 'attack', id: e.info.id }); sfx('swing'); } else if (e?.npc) this.send({ t: 'npc', id: e.npc.id }); else if (!this.target.hit || !this.canEdit()) { this.send({ t: 'swing' }); sfx('swing', undefined, 0, 0.3); } }
  rightDown() {
    if (!this.alive || this.loading) return; const e = this.target.ent, h = this.target.hit; this.report(true);
    if (e?.npc) { this.send({ t: 'npc', id: e.npc.id }); this.swing(); return; } if (e && e.info.kind === 'player' && this.onUse(e)) return;
    if (h && this.usable(h.id) && !(this.b.sneak && isPlaceable(this.held))) { this.send({ t: 'block', x: h.x, y: h.y, z: h.z }); this.swing(); return; }
    if (this.held === I.PROFILE) { dispatchEvent(new Event('mpw:profile')); return; } if (this.tryPlace()) return; const it = itemDef(this.held); if (!it || it.kind === 'block' || it.kind === 'tool' || it.kind === 'material') return;
    this.send({ t: 'use' }); if (it.kind === 'bow') { if (this.inv.some((s) => s?.[0] === I.ARROW)) { this.using = true; this.useT = 0; } } else if (it.kind === 'food') { if ((this.food >= 0 ? this.food < 20 : this.hp < 20) || it.absorb) { this.using = true; this.useT = 0; } } else this.swing();
  }
  rightUp() { if (this.using) { this.using = false; this.report(true); this.send({ t: 'release' }); } }
  pickBlock() { const h = this.target.hit; if (!h) return; const i = this.inv.slice(0, 9).findIndex((s) => s?.[0] === BASE[h.id]); if (i >= 0) this.setSlot(i); else if (this.caps.creative) this.send({ t: 'inv', op: 'creative', item: BASE[h.id]!, b: this.slot }); }
  setSlot(i: number) { this.slot = (i + 9) % 9; if (this.using) this.rightUp(); this.dig = null; this.on({ t: 'slot', n: this.slot }); }
  jumpTap(double: boolean) { if (this.spec) return; if (double && this.caps.fly) { this.b.fly = !this.b.fly; return; } if (this.caps.djump > 0 && !this.b.ground && !this.b.water && this.alive) this.send({ t: 'djump' }); }

  // ------------------------------------------------------------ Mano en primera persona
  private paintArm() { if (!this.me) return; const s = paintSkin(this.me.look), c = document.createElement('canvas'); c.width = 4; c.height = 12; c.getContext('2d')!.drawImage(s, 44, 20, 4, 12, 0, 0, 4, 12); const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; t.center.set(0.5, 0.5); const m = this.arm.material as THREE.MeshLambertMaterial; m.map?.dispose(); m.map = t; m.needsUpdate = true; }
  private handFrame(dt: number) {
    const id = this.held, magic = enchanted(this.inv[this.slot]); if (id !== this.handId || magic !== this.handMagic) { this.handId = id; this.handMagic = magic; this.handItem?.removeFromParent(); this.handItem = id ? itemMesh(id, magic) : null; if (this.handItem) this.hand.add(this.handItem); this.inwardT = 1; this.arm.visible = !this.handItem; }
    this.inwardT = Math.max(0, this.inwardT - dt * 6); this.swingT = Math.min(1, this.swingT + dt * 3.4); const s = Math.sin(this.swingT * Math.PI), s2 = Math.sin(Math.sqrt(this.swingT) * Math.PI), bx = Math.sin(this.bob) * 0.018 * this.bobA, by = -Math.abs(Math.cos(this.bob)) * 0.018 * this.bobA, asp = Math.min(1, this.view.handCam.aspect / 1.6);
    this.hand.position.set((0.46 + bx - s2 * 0.26) * asp, -0.42 + by + s * 0.14 - this.inwardT * 0.4, -0.72 - s * 0.14); this.hand.rotation.set(-s2 * 0.7, s2 * 0.45, 0);
    this.arm.position.set(0.02, -0.02, 0.16); this.arm.rotation.set(Math.PI / 2 + 0.55, 0.1, -0.34); const it = this.handItem; if (!it) return;
    const bow = id === I.BOW, k = this.using ? Math.min(1, this.useT * 3) : 0;
    if (bow) { grab(it, 0.6, [0, Math.PI - 1.05 - 0.4 * k, -0.62 - 0.16 * k], [0.12, 0.12, 0], [0, 0.2, 0]); if (k) { this.hand.position.x -= 0.3 * k * asp; this.hand.position.y += 0.06 * k; this.hand.position.z += 0.1 * Math.min(1, this.useT); } }
    else if (gripped(id)) grab(it, 0.62, [0, Math.PI - 1.02, 0.3], [-0.3, -0.3, 0], [0.05, -0.02, 0]); // Mango abajo a la derecha, punta hacia el centro de la pantalla.
    else if (it.userData.flat) grab(it, 0.3, [0.05, -0.42, 0], [0, 0, 0], [0, 0.12, 0]);
    else grab(it, 0.25, [0.06, 0.72, 0], [0, 0, 0], [0.03, 0.1, 0]);
    if (k && !bow) { this.hand.position.x -= 0.36 * k * asp; this.hand.position.y += (0.14 + Math.sin(performance.now() / 45) * 0.025) * k; if (Math.random() < dt * 6) sfx('eat', undefined, 0, 0.2); if (this.useT * 0.9 > 1.35) this.using = false; }
  }
}
