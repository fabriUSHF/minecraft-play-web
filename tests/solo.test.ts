import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { B, BASE, BLOCKS } from '../shared/blocks.ts';
import { I, RECIPES } from '../shared/items.ts';
import { SEA, WILD, wildMap } from '../shared/maps/wild.ts';
import { bodyCollides } from '../shared/physics.ts';
import { createApp, type App } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import { Bot, put, roomOf, sleep, until } from './bot.ts';

let app: App, base = ''; const bots: Bot[] = [], db = await openDb(process.env.TEST_DATABASE_URL ?? '', null);
before(async () => { app = createApp(db); await new Promise<void>((r) => app.server.listen(0, r)); base = `http://localhost:${(app.server.address() as { port: number }).port}`; });
after(async () => { for (const b of bots) b.close(); await app.close(); });
const enter = async (name: string) => { const b = await new Bot(base, name).start(); bots.push(b); return b; };
const open = async (b: Bot, variant?: string) => { b.send({ t: 'quick', mode: 'solo', variant }); await until(() => b.room?.mode === 'solo', 8000); const { room, p } = roomOf(app, b); room.spawnFoe = () => {}; return { room, p }; };
const recipe = (out: number, n: number) => RECIPES.findIndex((r) => r.out[0] === out && r.in.length === n && r.only !== 'oneblock');

test('el mundo salvaje es estable, tiene de todo y se empieza en suelo firme', () => {
  assert.deepEqual(wildMap(5).world.data, wildMap(5).world.data); assert.notDeepEqual(wildMap(5).world.data, wildMap(6).world.data);
  for (let s = 1; s <= 12; s++) {
    const m = wildMap(s * 7919), n = new Uint32Array(256); for (const v of m.world.data) n[v]!++; const [x, y, z] = m.spawns[0]!;
    assert.ok(!bodyCollides(m.world, x, y, z), `inicio atascado ${s}`); assert.ok(m.world.solid(Math.floor(x), y - 1, Math.floor(z)) && y > SEA, `inicio sin suelo ${s}`);
    for (const id of [B.COAL_ORE, B.IRON_ORE, B.GOLD_ORE, B.DIAMOND_ORE, B.WATER, B.SAND]) assert.ok(n[id]! > 60, `${BLOCKS[id]!.key} ${n[id]} en ${s}`); assert.ok(n[B.LOG]! + n[B.SPRUCE_LOG]! + n[B.BIRCH_LOG]! > 200, `pocos árboles ${s}`);
    for (const c of m.chests) assert.equal(BASE[m.world.get(...c.p)], B.CHEST);
  }
});

test('Supervivencia: empezar, fabricar, cocinar, cultivar, guardar y continuar', async () => {
  const b = await enter('Robinson'), { room, p } = await open(b); assert.equal(room.state, 'playing'); assert.equal(room.priv, true); assert.equal(room.night, false);
  const [x, y, z] = [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)]; for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) { for (let k = 0; k < 5; k++) room.set(x + a, y + k, z + c, 0); room.set(x + a, y - 1, z + c, B.GRASS); } room.mobs.clear();
  // Tronco → tablones → mesa → pico; la piedra sin pico no da nada.
  room.set(x + 2, y, z, B.LOG); await b.dig(x + 2, y, z, 1900); await until(() => room.world.get(x + 2, y, z) === 0); await put(app, b, x + 1.6, y, z + 0.5); await until(() => b.inv.some((s) => s?.[0] === B.LOG));
  room.give(p, B.LOG, 7); b.send({ t: 'craft', i: recipe(B.PLANKS, 1) }); for (let k = 0; k < 7; k++) b.send({ t: 'craft', i: 0 }); await until(() => b.inv.some((s) => s?.[0] === B.PLANKS && s[1] >= 28)); await sleep(700);
  const iron = RECIPES.findIndex((r) => r.out[0] === I.IRON); room.give(p, B.IRON_ORE, 3); room.give(p, I.COAL, 2); b.send({ t: 'craft', i: iron }); await sleep(200); assert.ok(!b.inv.some((s) => s?.[0] === I.IRON), 'el hierro solo sale del horno');
  room.set(x - 2, y, z, B.STONE); p.slot = 8; b.slot = 8; await b.dig(x - 2, y, z, 2500); await until(() => room.world.get(x - 2, y, z) === 0); assert.equal(room.dropsAt(x - 1.5, y, z + 0.5, B.COBBLE), 0, 'sin pico no hay roca');
  // Horno.
  await put(app, b, x + 0.5, y, z + 0.5); room.give(p, B.FURNACE, 1); await until(() => b.inv.some((s) => s?.[0] === B.FURNACE)); const at = b.inv.findIndex((s) => s?.[0] === B.FURNACE); b.send({ t: 'inv', op: 'move', from: 'i', a: at, to: 'i', b: 0 }); await until(() => b.inv[0]?.[0] === B.FURNACE); b.slot = 0; b.look(x + 0.5, y, z + 2.5); await sleep(80); b.send({ t: 'place', x, y, z: z + 2 }); await until(() => BASE[room.world.get(x, y, z + 2)] === B.FURNACE);
  b.send({ t: 'block', x, y, z: z + 2 }); await until(() => p.open !== null); const slot = (id: number) => b.inv.findIndex((s) => s?.[0] === id); b.send({ t: 'inv', op: 'quick', from: 'i', a: slot(B.IRON_ORE) }); b.send({ t: 'inv', op: 'quick', from: 'i', a: slot(I.COAL) }); const oven = room.chests.get(p.open); await until(() => oven.s[2]?.[1] === 3, 9000);
  assert.equal(BLOCKS[room.world.get(x, y, z + 2)]!.light, 13, 'encendido da luz'); b.send({ t: 'inv', op: 'move', from: 'i', a: slot(B.PLANKS), to: 'c', b: 2 }); await sleep(150); assert.equal(oven.s[2][0], I.IRON, 'la salida no admite objetos'); b.send({ t: 'inv', op: 'quick', from: 'c', a: 2 }); await until(() => slot(I.IRON) >= 0); b.send({ t: 'close' });
  await until(() => p.s.me.coins > 100, 6000); // Logros pagados.
  // Huerto.
  p.inv[0] = [I.WOOD_HOE, 1]; p.inv[1] = [I.SEEDS, 3]; p.invDirty = true; b.slot = 0; b.move(); await sleep(80); b.send({ t: 'block', x: x - 2, y: y - 1, z }); await until(() => room.world.get(x - 2, y - 1, z) === B.FARMLAND); b.slot = 1; b.move(); await sleep(80); b.send({ t: 'block', x: x - 2, y: y - 1, z }); await until(() => room.world.get(x - 2, y, z) === B.WHEAT_0); assert.equal(p.inv[1][1], 2); await until(() => room.world.get(x - 2, y, z) === B.WHEAT_2, 6000);
  // Dormir de noche pasa al día siguiente y fija el punto de reaparición.
  room.set(x, y, z - 2, B.BED_RED); room.time = 0.7; b.send({ t: 'block', x, y, z: z - 2 }); await until(() => room.day === 2, 4000); assert.ok(Math.hypot(room.home()[0] - x, room.home()[2] - z + 2) < 3);
  // Morir suelta la mochila en el sitio.
  room.hurt(p, 100, { cause: 'fall' }); assert.ok(room.dropsAt(x + 0.5, y, z + 0.5, I.SEEDS) > 0); await until(() => p.alive && p.hp === 20, 6000); assert.equal(p.food, 20);
  // Salir guarda; volver a entrar encuentra lo mismo.
  p.inv[3] = [I.DIAMOND, 5]; p.food = 11; room.set(x + 3, y, z + 3, B.DIAMOND_BLOCK); b.send({ t: 'lobby' }); await until(() => b.room?.mode === 'lobby'); const again = await open(b); assert.notEqual(again.room, room); assert.equal(again.room.day, 2); assert.equal(again.room.world.get(x + 3, y, z + 3), B.DIAMOND_BLOCK); assert.deepEqual(again.p.inv[3], [I.DIAMOND, 5]); assert.equal(Math.ceil(again.p.food), 11); assert.equal(again.room.chests.size > 0, true); assert.equal(again.p.s.me.solo, 2);
  const top = await app.acc.leaderboard('solo'); assert.equal(top[0]!.name, 'Robinson'); assert.equal(top[0]!.value, 2);
  // Un mundo nuevo empieza de cero y no vuelve a pagar los mismos logros.
  const coins = again.p.s.me.coins, neu = await open2(b); assert.equal(neu.room.day, 1); assert.ok(!neu.p.inv.some(Boolean)); neu.room.give(neu.p, B.LOG, 1); await sleep(1500); assert.equal(neu.p.s.me.coins, coins);
});
const open2 = async (b: Bot) => { const old = roomOf(app, b).room; b.send({ t: 'quick', mode: 'solo', variant: 'new' }); await until(() => { try { const r = roomOf(app, b).room; return r.mode === 'solo' && r !== old; } catch { return false; } }, 8000); return roomOf(app, b); };

test('Supervivencia: nadie más entra, se pausa y las criaturas cumplen', async () => {
  const a = await enter('Solitaria'), c = await enter('Curioso'), { room, p } = await open(a); c.send({ t: 'enter', code: room.code }); await sleep(250); assert.equal(c.room?.mode, 'lobby'); c.send({ t: 'enter', code: room.code, spec: true }); await sleep(250); assert.equal(c.room?.mode, 'lobby'); assert.equal(room.players.size, 1);
  const t = room.time; a.send({ t: 'pause', on: true }); await sleep(150); const t1 = room.time; await sleep(500); assert.equal(room.time, t1); assert.ok(t1 >= t); a.send({ t: 'pause', on: false }); await until(() => room.time > t1);
  const [x, y, z] = [Math.floor(p.x), 70, Math.floor(p.z)]; for (let i = -9; i <= 9; i++) for (let k = -9; k <= 9; k++) room.set(x + i, y - 1, z + k, B.STONE); await put(app, a, x + 0.5, y, z + 0.5); room.time = 0.7; p.safeUntil = 0; room.mobs.clear();
  room.spawnMob('zombie', x + 4.5, y, z + 0.5); await until(() => p.hp < 20, 6000); room.mobs.clear(); p.hp = 20; p.hurtUntil = 0;
  room.spawnMob('skeleton', x + 6.5, y, z + 0.5); await until(() => p.hp < 20, 12000); room.mobs.clear(); p.hp = 20; p.hurtUntil = 0;
  room.spawnMob('boomer', x + 3.5, y, z + 0.5); await until(() => room.mobs.size === 0, 8000); assert.ok(p.hp < 20 || !p.alive, 'la explosión alcanza');
  p.hp = 20; p.food = 0; p.sat = 0; await until(() => p.hp < 20 || !p.alive, 6000);
});
test('Supervivencia: apagar el servidor guarda los mundos abiertos', async () => {
  const b = await enter('Apagon'), { room, p } = await open(b); p.inv[0] = [I.GOLD, 7]; room.set(40, 60, 40, B.GOLD_BLOCK); await app.hub.stop(); const w = await app.acc.world(roomOf(app, b).p.s.uid); assert.deepEqual(w!.state.me!.inv[0], [I.GOLD, 7]); assert.ok(w!.data.length > 1000);
});
