import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { Bot, api, put, roomOf, sleep, startApp, until } from './bot.ts';

const { app, url } = await startApp(); after(() => app.close());
const bot = (n: string) => new Bot(url, n).start();

describe('multijugador', { concurrency: 10 }, () => {
test('dos jugadores se ven moverse, saludar y salir en el lobby', async () => {
  const a = await bot('Ana1'), b = await bot('Blas1'); const e = await until(() => a.has('join', (m) => m.e.name === 'Blas1')); assert.ok(b.room.ents.some((q) => q.name === 'Ana1'));
  const x0 = b.b.z; await b.run(1500, { fwd: 1, sprint: true }); assert.ok(x0 - b.b.z > 5, `avanzó ${x0 - b.b.z}`); assert.equal(b.tps, 0, 'el servidor corrigió un movimiento legítimo');
  await until(() => { const s = a.seen.get(e.e.id); return s && Math.abs(s.z - b.b.z) < 0.6 && Math.abs(s.x - b.b.x) < 0.6; });
  b.send({ t: 'emote', k: 1 }); await until(() => a.has('emote', (m) => m.id === e.e.id)); b.close(); await until(() => a.has('ent', (m) => m.id === e.e.id && m.p.away === true)); a.close();
});
test('saltar, girar y subir terreno no provoca correcciones', async () => { const a = await bot('Ana2'); for (let i = 0; i < 4; i++) { a.yaw = i * 1.7; await a.run(900, { fwd: 1, sprint: true, jump: true }); } assert.equal(a.tps, 0); a.close(); });
test('trampas: velocidad, vuelo y atravesar bloques se rechazan', async () => {
  const a = await bot('Ana3'), { p } = roomOf(app, a); const z = p.z; a.move(a.b.x, a.b.y, a.b.z - 25); await until(() => a.tps === 1); assert.ok(Math.abs(p.z - z) < 0.01);
  for (let i = 0; i < 30; i++) { a.b.y += 0.25; a.move(); await sleep(25); } assert.ok(p.y < 33.5, `voló hasta ${p.y}`);
  await put(app, a, 76.5, 31, 86); const n = a.tps; for (let i = 0; i < 12; i++) { a.b.z -= 0.3; a.move(); await sleep(50); } assert.ok(a.tps > n && p.z > 83, `atravesó la fuente hasta ${p.z}`); a.close();
});
test('chat global y privado, con límite de envío', async () => {
  const a = await bot('Ana4'), b = await bot('Blas4'), c = await bot('Cloe4'); a.send({ t: 'chat', ch: 'global', m: ' hola <b>a todos</b>\u0000 ' }); await until(() => b.has('chat', (m) => m.m === 'hola <b>a todos</b>' && m.from === 'Ana4'));
  a.send({ t: 'chat', ch: 'pm', to: 'blas4', m: 'secreto' }); await until(() => b.has('chat', (m) => m.ch === 'pm' && m.m === 'secreto')); await sleep(100); assert.ok(!c.has('chat', (m) => m.m === 'secreto'));
  for (let i = 0; i < 12; i++) a.send({ t: 'chat', ch: 'global', m: 'spam ' + i }); await until(() => a.has('toast', (m) => m.k === 'err')); await sleep(100); assert.ok(b.log.filter((m) => m.t === 'chat' && m.m.startsWith('spam')).length <= 5); for (const q of [a, b, c]) q.close();
});
test('grupo: invitar, unirse y viajar juntos a una sala privada por código', async () => {
  const a = await bot('Ana5'), b = await bot('Blas5'), c = await bot('Cloe5'); a.send({ t: 'party', op: 'invite', name: 'Blas5' }); const t = await until(() => b.has('toast', (m) => !!m.act)); b.send(t.act!.send); await until(() => a.has('party', (m) => m.l.length === 2));
  a.send({ t: 'create', mode: 'spleef', priv: true }); await until(() => a.room.mode === 'spleef' && b.room.mode === 'spleef'); assert.equal(a.room.id, b.room.id); assert.match(a.room.code, /^[A-Z2-9]{5}$/);
  c.send({ t: 'enter', id: a.room.id }); await until(() => c.has('toast', (m) => m.k === 'err')); c.send({ t: 'enter', code: a.room.code.toLowerCase() }); await until(() => c.room.id === a.room.id);
  c.send({ t: 'start' }); await sleep(100); assert.equal(a.state, 'waiting', 'solo arranca quien dirige'); a.send({ t: 'start' }); await until(() => a.state === 'playing'); for (const q of [a, b, c]) q.close();
});
test('reconexión: se vuelve a la misma partida con el inventario intacto', async () => {
  const a = await bot('Ana6'), b = await bot('Blas6'); a.send({ t: 'quick', mode: 'bedwars' }); b.send({ t: 'quick', mode: 'bedwars' }); await until(() => a.state === 'playing' && a.inv[0], 8000); const id = a.room.id, inv = JSON.stringify(a.inv), me = a.room.you;
  a.close(); await until(() => b.has('ent', (m) => m.id === me && m.p.away === true)); await a.connect(); assert.equal(a.room.id, id); assert.equal(a.room.you, me); await until(() => JSON.stringify(a.inv) === inv); await a.run(300, { fwd: 1 }); a.close(); b.close();
});
test('espectadores: entran a una partida en curso sin aparecer ni influir', async () => {
  const a = await bot('Ana7'), b = await bot('Blas7'), c = await bot('Cloe7'); a.send({ t: 'create', mode: 'tntrun', priv: false }); await until(() => a.room.mode === 'tntrun'); b.send({ t: 'enter', id: a.room.id }); await until(() => a.state === 'playing', 8000);
  c.send({ t: 'rooms' }); const l = await until(() => c.has('rooms', (m) => m.l.some((r) => r.id === a.room.id))); assert.ok(l.l.length); c.send({ t: 'enter', id: a.room.id }); await until(() => c.has('toast', (m) => m.k === 'err')); c.send({ t: 'enter', id: a.room.id, spec: true }); await until(() => c.has('spectate', (m) => m.on)); await a.run(300, { fwd: 1 }); assert.ok(!a.seen.has(c.room.you)); await until(() => c.seen.size > 0); for (const q of [a, b, c]) q.close();
});
test('sesiones: origen ajeno, sin cookie y doble ventana', async () => {
  const a = await bot('Ana8'); assert.equal((await api(url, 'look', { look: {} }, a.cookie, 'https://malo.example')).status, 403); assert.equal((await api(url, 'look', { look: {} })).status, 401); assert.equal((await api(url, 'me')).data.me, null);
  const WS = a.ws.constructor as any; const st = (h: object) => new Promise((r) => { const w = new WS(url.replace('http', 'ws') + '/ws', { headers: h }); w.on('unexpected-response', (_: any, q: any) => { r(q.statusCode); w.terminate(); }); w.on('open', () => r(200)); w.on('error', () => {}); });
  assert.equal(await st({ cookie: a.cookie, origin: 'https://malo.example' }), 403); assert.equal(await st({ origin: url }), 401);
  const two = new Bot(url, 'Ana8'); two.cookie = a.cookie; await two.connect(); await until(() => a.has('kicked')); two.close();
});
test('mensajes corruptos no tumban el servidor', async () => {
  const a = await bot('Ana9'); for (const x of ['{', 'null', '[]', '{"t":1}', '{"t":"dig"}', '{"t":"inv","op":"move","from":"c","a":-1}', '{"t":"quick","mode":"__proto__"}', '{"t":"chat","ch":"pm","to":{},"m":[]}', '{"t":"buy","i":1e9}', '{"t":"craft","i":-4}', '{"t":"party","op":"accept"}', '{"t":"enter","code":7}', '{"t":"friend","op":"add","name":null}']) a.ws.send(x);
  a.ws.send(new Uint8Array(3)); a.ws.send(new Uint8Array(24).fill(255)); await sleep(200); a.send({ t: 'ping', n: 5 }); await until(() => a.has('pong')); a.close();
});
test('las salas vacías se limpian', async () => { const a = await bot('Ana0'); a.send({ t: 'create', mode: 'bridge', priv: true }); await until(() => a.room.mode === 'bridge'); const id = a.room.id; a.send({ t: 'lobby' }); await until(() => a.room.mode === 'lobby'); await until(() => !app.hub.rooms.has(id), 6000); a.close(); });
});
