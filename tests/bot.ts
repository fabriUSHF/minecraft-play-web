import { inflateRawSync } from 'node:zlib';
import WebSocket from 'ws';
import type { AddressInfo } from 'node:net';
import { createApp, type App } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import type { Room } from '../server/room.ts';
import type { Slot } from '../shared/items.ts';
import { newBody, step, type Body } from '../shared/physics.ts';
import { F, decodeSnap, encodeMove, type C2S, type RoomInfo, type S2C, type Snap } from '../shared/protocol.ts';
import { World } from '../shared/world.ts';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until<T>(f: () => T | undefined | null | false, ms = 6000, what = f.toString()): Promise<T> {
  const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error(`Tiempo agotado esperando: ${what}`); await sleep(15); }
}
export async function startApp(): Promise<{ app: App; url: string }> {
  const app = createApp(await openDb('', null)); await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  return { app, url: `http://127.0.0.1:${(app.server.address() as AddressInfo).port}` };
}
export async function api(url: string, path: string, body?: unknown, cookie = '', origin = url) {
  const r = await fetch(`${url}/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { origin, cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json() as any, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0]! };
}

/** Cliente sin pantalla que habla el mismo protocolo que el navegador. */
export class Bot {
  name: string; url: string; cookie = ''; ws!: WebSocket; log: S2C[] = []; room!: RoomInfo; world!: World; inv: Slot[] = []; hp = 20; seq = 0; slot = 0;
  b: Body = newBody(); yaw = 0; pitch = 0; tps = 0; seen = new Map<number, Snap>(); state = '';
  constructor(url: string, name: string) { this.url = url; this.name = name; }
  async start() { const r = await api(this.url, 'register', { name: this.name, pass: 'secreto1' }); if (r.status !== 201) throw new Error(JSON.stringify(r.data)); this.cookie = r.cookie; await this.connect(); return this; }
  async connect() {
    const old = this.room; this.ws = new WebSocket(this.url.replace('http', 'ws') + '/ws', { headers: { cookie: this.cookie, origin: this.url } }); this.ws.binaryType = 'arraybuffer';
    this.ws.on('message', (d, bin) => {
      if (bin) { const u = new Uint8Array(d as ArrayBuffer); if (u[0] === 3) { const [x, y, z] = this.room.size; this.world = new World(x, y, z, new Uint8Array(inflateRawSync(u.subarray(1)))); } else for (const s of decodeSnap(d as ArrayBuffer).list) this.seen.set(s.id, s); return; }
      const m = JSON.parse(Buffer.from(d as ArrayBuffer).toString()) as S2C; this.log.push(m);
      if (m.t === 'room') { this.room = m.r; this.seen.clear(); this.state = m.r.state; } if (m.t === 'state') this.state = m.state;
      if (m.t === 'tp') { this.seq = m.seq; Object.assign(this.b, { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0 }); if (m.yaw !== undefined) this.yaw = m.yaw; this.tps++; }
      if (m.t === 'vel') Object.assign(this.b, { vx: m.x, vy: m.y, vz: m.z }); if (m.t === 'inv') this.inv = m.s; if (m.t === 'hp') this.hp = m.hp;
      if (m.t === 'set') for (let i = 0; i < m.b.length; i += 4) this.world.set(m.b[i]!, m.b[i + 1]!, m.b[i + 2]!, m.b[i + 3]!);
    });
    await new Promise((r, j) => { this.ws.once('open', r); this.ws.once('error', j); }); await until(() => this.world && this.room !== old && this.room); await sleep(30); this.tps = 0;
  }
  send(m: C2S) { this.ws.send(JSON.stringify(m)); }
  move(x = this.b.x, y = this.b.y, z = this.b.z) { this.ws.send(encodeMove({ seq: this.seq, x, y, z, yaw: this.yaw, pitch: this.pitch, flags: F.GROUND, slot: this.slot })); }
  has<T extends S2C['t']>(t: T, f: (m: Extract<S2C, { t: T }>) => boolean = () => true) { return this.log.find((m) => m.t === t && f(m as any)) as Extract<S2C, { t: T }> | undefined; }
  /** Física real a 60 Hz enviando posición cada 50 ms, como el navegador. */
  async run(ms: number, inp: Partial<{ fwd: number; side: number; jump: boolean; sprint: boolean; sneak: boolean }> = {}) {
    const end = Date.now() + ms; let last = Date.now(), acc = 0, sent = 0;
    while (Date.now() < end) { await sleep(8); const n = Date.now(); acc += (n - last) / 1000; last = n; while (acc > 1 / 60) { step(this.world, this.b, { fwd: 0, side: 0, jump: false, sprint: false, sneak: false, yaw: this.yaw, ...inp }, 1 / 60); acc -= 1 / 60; } if (n - sent > 48) { sent = n; this.move(); } }
  }
  look(x: number, y: number, z: number) { const dx = x - this.b.x, dy = y - this.b.y - 1.62, dz = z - this.b.z; this.yaw = Math.atan2(-dx, -dz); this.pitch = Math.atan2(dy, Math.hypot(dx, dz)); this.move(); }
  async dig(x: number, y: number, z: number, ms: number) { this.look(x + 0.5, y + 0.5, z + 0.5); this.send({ t: 'dig', s: 0, x, y, z }); await sleep(ms); this.send({ t: 'dig', s: 1, x, y, z }); }
  sel(id: number) { const i = this.inv.findIndex((s) => s?.[0] === id); if (i < 0 || i > 8) throw new Error(`${this.name} no lleva ${id}: ${JSON.stringify(this.inv)}`); this.slot = i; this.move(); }
  close() { this.ws.terminate(); }
}
export const roomOf = (app: App, b: Bot) => { const s = [...app.hub.sessions.values()].find((q) => q.name === b.name)!; const r = [...app.hub.rooms.values()].find((q) => s.player && q.players.get(s.player.id) === s.player) as Room; return { room: r as any, p: s.player! }; };
/** Coloca a un bot desde el servidor para no tener que recorrer el mapa entero. */
export async function put(app: App, b: Bot, x: number, y: number, z: number) { const { room, p } = roomOf(app, b); const n = b.tps; room.place(p, x, y, z); await until(() => b.tps > n); b.move(); await sleep(60); }
