import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { B, BASE, LIQ, SPILL, isPortal } from '../shared/blocks.ts';
import { ENCH, deals, enchantable, forge, xpNeed } from '../shared/enchants.ts';
import { I, RECIPES, WEAR, digTime } from '../shared/items.ts';
import { NETHER, NETHER_H, netherMap } from '../shared/maps/nether.ts';
import { wildMap } from '../shared/maps/wild.ts';
import { rng } from '../shared/rng.ts';
import { World } from '../shared/world.ts';
import { newBody, step } from '../shared/physics.ts';
import * as Inv from '../server/inventory.ts';
import { Liquids } from '../server/liquid.ts';
import { createApp, type App } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import { Bot, put, roomOf, sleep, until } from './bot.ts';

let app: App, base = ''; const bots: Bot[] = [], db = await openDb(process.env.TEST_DATABASE_URL ?? '', null);
before(async () => { app = createApp(db); await new Promise<void>((r) => app.server.listen(0, r)); base = `http://localhost:${(app.server.address() as { port: number }).port}`; });
after(async () => { for (const b of bots) b.close(); await app.close(); });
const open = async (b: Bot, variant?: string) => { b.send({ t: 'quick', mode: 'solo', variant }); await until(() => b.room?.mode === 'solo', 8000); const { room, p } = roomOf(app, b); room.spawnFoe = room.spawnFiend = () => {}; return { room, p }; };
/** Mundo nuevo con una plataforma despejada en el cielo, lejos de todo. */
const start = async (name: string) => {
  const b = await new Bot(base, name).start(); bots.push(b); const { room, p } = await open(b), x = 60, y = 66, z = 60; room.mobs.clear();
  for (let a = -9; a <= 9; a++) for (let c = -9; c <= 9; c++) for (let k = -1; k < 8; k++) room.set(x + a, y + k, z + c, k < 0 ? B.STONE : 0); await put(app, b, x + 0.5, y, z + 0.5); p.safeUntil = 0;
  const hold = async (...s: any[]) => { p.inv[0] = s as any; p.slot = b.slot = 0; p.invDirty = true; b.move(); await until(() => b.inv[0]?.[0] === s[0]); await sleep(60); };
  return { b, room, p, x, y, z, hold };
};
const tank = (hot = false) => { const w = new World(24, 12, 24); w.fill(0, 0, 0, 23, 0, 23, B.STONE); const l = new Liquids(w, (x, y, z, id) => { w.set(x, y, z, id); l.wake(x, y, z); }, () => {}, hot); return { w, l, put: (x: number, y: number, z: number, id: number) => { w.set(x, y, z, id); l.wake(x, y, z); }, run: (n = 400) => { for (let i = 0; i < n && l.busy; i++) l.tick(); return l.busy; } }; };
const wets = (w: World, k = 1) => w.data.reduce((n, v) => n + (LIQ[v] === k ? 1 : 0), 0);

test('el agua se extiende siete bloques, cae, se seca y hace fuentes; la lava es más corta', () => {
  let t = tank(); t.put(12, 1, 12, B.WATER); assert.equal(t.run(), 0, 'se queda quieta'); assert.equal(SPILL[t.w.get(19, 1, 12)], 7); assert.equal(t.w.get(20, 1, 12), 0); assert.equal(wets(t.w), 113);
  t.put(12, 1, 12, 0); assert.equal(t.run(900), 0); assert.equal(wets(t.w), 0, 'sin fuente se seca');
  t = tank(); t.w.fill(8, 5, 8, 16, 5, 16, B.STONE); t.put(12, 6, 12, B.WATER); t.run(900); assert.equal(SPILL[t.w.get(12, 3, 7)], 8, 'cae por el borde'); assert.ok(LIQ[t.w.get(12, 1, 4)]);
  t = tank(); t.w.fill(10, 1, 10, 14, 1, 14, B.STONE); t.w.fill(11, 1, 12, 13, 1, 12, 0); t.put(11, 1, 12, B.WATER); t.put(13, 1, 12, B.WATER); t.run(); assert.equal(t.w.get(12, 1, 12), B.WATER, 'dos fuentes hacen otra');
  t = tank(); t.put(12, 1, 12, B.LAVA); t.run(900); assert.ok(LIQ[t.w.get(15, 1, 12)] === 2 && !t.w.get(16, 1, 12)); t = tank(true); t.put(12, 1, 12, B.LAVA); t.run(900); assert.ok(LIQ[t.w.get(19, 1, 12)] === 2);
  // Hacia el desnivel, no en todas direcciones.
  t = tank(); t.w.fill(0, 1, 0, 23, 1, 23, B.STONE); t.w.set(15, 1, 12, 0); t.put(12, 2, 12, B.WATER); t.run(); assert.ok(LIQ[t.w.get(15, 1, 12)]); assert.equal(t.w.get(11, 2, 12), 0);
});
test('agua y lava al tocarse dan obsidiana y roca, y la corriente empuja', () => {
  let t = tank(); t.put(12, 1, 12, B.LAVA); t.put(10, 1, 12, B.WATER); t.run(900); assert.equal(t.w.get(12, 1, 12), B.OBSIDIAN); assert.equal(wets(t.w, 2), 0);
  t = tank(); t.put(12, 1, 12, B.LAVA); t.run(900); t.put(12, 1, 17, B.WATER); t.run(900); assert.ok(t.w.data.includes(B.COBBLE) || t.w.data.includes(B.OBSIDIAN));
  t = tank(); t.put(4, 1, 12, B.WATER); t.run(); const b = newBody(6.5, 1, 12.5); for (let i = 0; i < 90; i++) step(t.w, b, { fwd: 0, side: 0, jump: false, sprint: false, sneak: false, yaw: 0 }, 1 / 60); assert.ok(b.x > 7.2, `arrastra: ${b.x}`);
});
test('el Nether es estable y tiene de todo', () => {
  assert.deepEqual(netherMap(5).world.data, netherMap(5).world.data);
  for (const s of [1, 77, 4242, 99999]) { const m = netherMap(s), n = new Uint32Array(256); for (const v of m.world.data) n[v]!++; for (const id of [B.LAVA, B.QUARTZ_ORE, B.NETHER_GOLD, B.GLOWSTONE, B.SOUL_SAND, B.NETHER_BRICKS, B.NYLIUM]) assert.ok(n[id]! > 80, `${id}: ${n[id]} en ${s}`); assert.ok(n[0]! > NETHER * NETHER * NETHER_H * 0.15); assert.equal(m.chests.length, 6); for (const c of m.chests) assert.equal(m.world.get(...c.p), B.CHEST); }
  const w = wildMap(5).world.data, old = wildMap(5, false).world.data; assert.ok(w.includes(B.LAPIS_ORE) && w.includes(B.LAVA)); assert.ok(!old.includes(B.LAVA));
});
test('encantamientos: ofertas válidas, yunque y casillas que no se mezclan', () => {
  for (let s = 0; s < 400; s++) for (const id of [I.IRON_SWORD, I.DIAMOND_PICK, I.BOW, I.IRON_ARMOR, I.BOOK]) for (const n of [0, 7, 15]) { const d = deals(id, n, rng(s)); assert.equal(d.length, 3); for (const o of d) { assert.ok(o.need >= 1 && o.need <= 30 && o.list.length > 0); for (const [e, lv] of o.list) { assert.ok(lv >= 1 && lv <= ENCH[e].max && ENCH[e].weight > 0); if (id !== I.BOOK) assert.ok(ENCH[e].on(id)); if (ENCH[e].clash) assert.ok(!o.list.some(([q]) => q === ENCH[e].clash)); } } }
  assert.ok(Math.max(...Array.from({ length: 50 }, (_, s) => deals(I.IRON_SWORD, 15, rng(s))[2]!.need)) === 30); assert.ok(Math.max(...Array.from({ length: 50 }, (_, s) => deals(I.IRON_SWORD, 0, rng(s))[2]!.need)) <= 8);
  assert.ok(!enchantable([I.IRON_SWORD, 1, { e: { sharp: 1 } }])); assert.ok(!enchantable([I.BREAD, 1]));
  assert.deepEqual(forge([I.IRON_PICK, 1, { w: 100, e: { eff: 2 } }], [I.IRON, 5]), { out: [I.IRON_PICK, 1, { w: 0, e: { eff: 2 } }].map((v, i) => (i === 2 ? { e: { eff: 2 } } : v)), cost: 2, use: 2 });
  assert.deepEqual(forge([I.IRON_SWORD, 1], [I.MAGIC_BOOK, 1, { e: { sharp: 3 } }])!.out, [I.IRON_SWORD, 1, { e: { sharp: 3 } }]); assert.equal(forge([I.IRON_SWORD, 1], [I.MAGIC_BOOK, 1, { e: { eff: 3 } }]), null); assert.equal(forge([I.IRON_SWORD, 1], [I.IRON_SWORD, 1]), null, 'unir dos nuevas no sirve de nada');
  assert.equal(forge([I.DIAMOND_PICK, 1, { e: { fort: 3 } }], [I.MAGIC_BOOK, 1, { e: { silk: 1 } }]), null); assert.ok(digTime(B.STONE, I.IRON_PICK, 5) < digTime(B.STONE, I.IRON_PICK) / 2);
  const inv = Inv.emptyInv(4); Inv.add(inv, I.IRON_PICK, 1, { w: 9 }); assert.ok(Inv.move(inv, 0, inv, 2)); assert.deepEqual(inv[2], [I.IRON_PICK, 1, { w: 9 }]); const c = Inv.emptyInv(3); assert.ok(Inv.quick(inv, 2, c)); assert.deepEqual(c[0], [I.IRON_PICK, 1, { w: 9 }]); assert.equal(inv[2], null);
});

test('las herramientas se gastan, se rompen y aguantan más con Irrompibilidad', async () => {
  const { b, room, p, x, y, z, hold } = await start('Gastona');
  await hold(I.WOOD_PICK, 1, { w: 58 }); room.set(x + 2, y, z, B.STONE); await b.dig(x + 2, y, z, 900); await until(() => p.inv[0]?.[2]?.w === 59); await until(() => b.inv[0]?.[2]?.w === 59);
  room.set(x + 2, y, z, B.STONE); await b.dig(x + 2, y, z, 900); await until(() => p.inv[0] === null); assert.ok(b.has('bar', (m) => /Se ha roto/.test(m.text)));
  room.set(x + 2, y, z, B.POPPY); await hold(I.IRON_PICK, 1); await b.dig(x + 2, y, z, 60); await sleep(80); assert.deepEqual(p.inv[0], [I.IRON_PICK, 1], 'lo instantáneo no gasta');
  const m = room.spawnMob('cow', x + 2.5, y, z + 0.5); await hold(I.IRON_SWORD, 1, { e: { fire: 1 } }); b.look(m.b.x, m.b.y + 0.7, m.b.z); await sleep(70); b.send({ t: 'attack', id: m.id }); await until(() => p.inv[0]?.[2]?.w === 1); assert.ok(m.fire > 0 || !room.mobs.has(m.id)); room.mobs.clear();
  p.inv[0] = [I.STONE_PICK, 1, { e: { unb: 3 } }]; for (let i = 0; i < 100; i++) room.wear(p); assert.ok((p.inv[0]![2] as any).w > 8 && (p.inv[0]![2] as any).w < 50, `${p.inv[0]![2]!.w}`);
  p.armor = I.LEATHER_ARMOR; p.armorX = { w: WEAR.get(I.LEATHER_ARMOR)! - 1 }; p.hurtUntil = 0; room.hurt(p, 3, { cause: 'mob' }); assert.equal(p.armor, 0);
  // Reparación convierte experiencia en usos, y tirar algo gastado lo conserva.
  p.inv[0] = [I.IRON_PICK, 1, { w: 20, e: { mend: 1 } }]; room.giveXp(p, 5); assert.equal(p.inv[0]![2]!.w, 10); assert.equal(p.xp, 0); b.send({ t: 'inv', op: 'drop', from: 'i', a: 0 }); await until(() => !p.inv[0]); await put(app, b, p.x - Math.sin(p.yaw) * 1.9, y, p.z - Math.cos(p.yaw) * 1.9); await until(() => p.inv.some((s) => s?.[0] === I.IRON_PICK)); assert.deepEqual(p.inv.find((s) => s?.[0] === I.IRON_PICK)![2], { w: 10, e: { mend: 1 } });
});

test('los cubos recogen y vierten agua y lava, y la lava quema', async () => {
  const { b, room, p, x, y, z, hold } = await start('Aguadora'); for (let a = 1; a <= 3; a++) for (let c = -1; c <= 1; c++) room.set(x + a, y, z + c, a === 2 && !c ? B.WATER : B.STONE);
  b.look(x + 2.5, y + 0.9, z + 0.5); await hold(I.BUCKET, 2); b.look(x + 2.5, y + 0.9, z + 0.5); await sleep(70); b.send({ t: 'use' }); await until(() => p.inv.some((s) => s?.[0] === I.WATER_BUCKET)); assert.equal(room.world.get(x + 2, y, z), 0); assert.deepEqual(p.inv[0], [I.BUCKET, 1]);
  await hold(I.WATER_BUCKET, 1); b.look(x - 2.5, y, z + 0.5); await sleep(70); b.send({ t: 'use' }); await until(() => p.inv[0]?.[0] === I.BUCKET); const at = [x - 3, y, z] as const; assert.equal(room.world.get(...at), B.WATER); await until(() => LIQ[room.world.get(x - 5, y, z)] === 1, 3000); await until(() => LIQ[b.world.get(x - 5, y, z)] === 1);
  // La misma fuente no se puede coger dos veces.
  b.look(x - 2.5, y + 0.85, z + 0.5); await sleep(70); b.send({ t: 'use' }); b.send({ t: 'use' }); await sleep(200); assert.equal(p.inv.reduce((n, s) => n + (s?.[0] === I.WATER_BUCKET ? 1 : 0), 0), 2, 'uno del principio y este'); await until(() => LIQ[room.world.get(x - 4, y, z)] === 0, 5000);
  p.hp = 20; p.hurtUntil = 0; room.set(Math.floor(p.x), y, Math.floor(p.z), B.LAVA); await until(() => p.hp < 19, 3000); assert.ok(p.fire > Date.now()); await until(() => b.has('hp', (m) => m.fire === true)); room.set(Math.floor(p.x), y, Math.floor(p.z), B.WATER); await until(() => p.fire <= room.now, 2000);
});

test('mesa de encantamientos y yunque: cobran, no regalan y conservan lo que guardan', async () => {
  const { b, room, p, x, y, z } = await start('Maga'); room.set(x + 2, y, z, B.ENCHANTING); for (let a = 0; a <= 4; a++) for (let k = 0; k < 2; k++) for (const c of [-2, 2]) room.set(x + a, y + k, z + c, B.BOOKSHELF);
  b.send({ t: 'block', x: x + 2, y, z }); await until(() => b.has('open', (m) => m.k === 'enchant')); p.inv[0] = [I.IRON_SWORD, 1, { w: 5 }]; p.inv[1] = [I.LAPIS, 5]; p.inv[2] = [I.BREAD, 1];
  b.send({ t: 'inv', op: 'quick', from: 'i', a: 2 }); b.send({ t: 'inv', op: 'quick', from: 'i', a: 0 }); b.send({ t: 'inv', op: 'quick', from: 'i', a: 1 }); const c = room.chests.get(`${x + 2},${y},${z}`); await until(() => c.s[1]?.[1] === 5); assert.equal(p.inv[2]![0], I.BREAD); await until(() => b.has('offers', (m) => m.l.length === 3 && m.l.every((o) => !o.ok)));
  b.send({ t: 'enchant', i: 2 }); await sleep(120); assert.deepEqual(c.s[0], [I.IRON_SWORD, 1, { w: 5 }], 'sin niveles no hay trato'); p.lv = 30; b.send({ t: 'enchant', i: 2 }); b.send({ t: 'enchant', i: 2 }); await until(() => c.s[0][2].e); await sleep(100); assert.equal(p.lv, 27); assert.equal(c.s[1][1], 2); const got: any = c.s[0]; assert.equal(got[2].w, 5); assert.ok(Object.keys(got[2].e).length); await until(() => room.goals.has('magia'), 6000);
  b.send({ t: 'inv', op: 'quick', from: 'c', a: 0 }); await until(() => p.inv.some((s) => s?.[2]?.e)); const e = (p.inv.find((s) => s?.[2]?.e)![2] as any).e;
  room.set(x - 2, y, z, B.ANVIL); b.send({ t: 'block', x: x - 2, y, z }); await until(() => b.has('open', (m) => m.k === 'anvil')); const i = p.inv.findIndex((s) => s?.[2]?.e); p.inv[8] = [I.IRON, 3]; b.send({ t: 'inv', op: 'move', from: 'i', a: i, to: 'c', b: 0 }); b.send({ t: 'inv', op: 'move', from: 'i', a: 8, to: 'c', b: 1 }); await until(() => b.has('offers', (m) => !!m.l[0]?.out)); const lv = p.lv; b.send({ t: 'enchant', i: 0 }); b.send({ t: 'enchant', i: 0 }); await until(() => p.lv === lv - 1); await sleep(120);
  assert.deepEqual(p.inv.filter((s) => s?.[0] === I.IRON_SWORD), [[I.IRON_SWORD, 1, { e }]]); const av = room.chests.get(`${x - 2},${y},${z}`); assert.equal(av.s[0], null); assert.equal(av.s[1][1], 2); b.send({ t: 'close' });
  const mine = p.inv.findIndex((s) => s?.[0] === I.IRON_SWORD); b.send({ t: 'lobby' }); await until(() => b.room?.mode === 'lobby'); const again = await open(b); assert.deepEqual(again.p.inv[mine], [I.IRON_SWORD, 1, { e }]); assert.equal(again.p.lv, lv - 1); assert.equal(again.room.chests.get(`${x - 2},${y},${z}`).s[1][1], 2); assert.equal(xpNeed(0), 7);
});

test('portal al Nether: se enciende, lleva, se guarda allí, devuelve y se apaga', async () => {
  const { b, room, p, x, y, z, hold } = await start('Viajera'); for (let a = -1; a <= 2; a++) for (let k = -1; k <= 3; k++) if (a < 0 || a > 1 || k < 0 || k > 2) room.set(x + a, y + k, z + 3, B.OBSIDIAN);
  await hold(I.FLINT_STEEL, 1); b.look(x + 0.5, y, z + 3.5); await sleep(80); b.send({ t: 'use' }); await until(() => room.world.get(x, y + 2, z + 3) === B.PORTAL_X); assert.equal(p.inv[0]![2]!.w, 1); p.inv[4] = [B.OBSIDIAN, 9];
  await put(app, b, x + 1, y, z + 3.5); await until(() => room.where === 1, 8000); await until(() => b.room.env.sky === 'nether' && b.world.sx === NETHER); await sleep(150); assert.ok(isPortal(room.world.get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)))); assert.ok(Math.hypot(p.x - x * NETHER / 192, p.z - z * NETHER / 192) < 26); await sleep(900); assert.equal(room.where, 1, 'no rebota al llegar'); assert.ok(room.goals.has('nether') || await until(() => room.goals.has('nether'), 4000));
  // El agua se evapora y no se duerme.
  const [nx, ny, nz] = [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)]; room.set(nx + 3, ny + 1, nz + 3, B.GOLD_BLOCK); p.inv[1] = [I.WATER_BUCKET, 1]; p.slot = 1; p.pitch = -1.5; p.z += 1; room.onUseItem(p, I.WATER_BUCKET); p.z -= 1; assert.equal(p.inv[1]![0], I.BUCKET); assert.ok(!room.world.data.includes(B.WATER)); const island = room.dims[0].world; assert.equal(island.get(x - 1, y, z + 3), B.OBSIDIAN);
  // Salir y volver a entrar deja en el mismo sitio del Nether.
  const px = p.x; b.send({ t: 'lobby' }); await until(() => b.room?.mode === 'lobby'); const t = await open(b); assert.equal(t.room.where, 1); assert.equal(t.room.world.get(nx + 3, ny + 1, nz + 3), B.GOLD_BLOCK); assert.ok(Math.abs(t.p.x - px) < 0.01); await sleep(700); assert.equal(t.room.where, 1, 'guardar dentro del portal no lo dispara');
  // Vuelta: el portal del Nether lleva al mismo de la isla.
  t.p.d.lock = false; await until(() => t.room.where === 0, 8000); await until(() => b.world.sx === 192); assert.ok(Math.hypot(t.p.x - x - 1, t.p.z - z - 3.5) < 2, `${t.p.x} ${t.p.z}`);
  await sleep(100); t.room.set(x - 1, y, z + 3, 0); assert.ok(!isPortal(t.room.world.get(x, y, z + 3)) && !isPortal(t.room.world.get(x + 1, y + 2, z + 3)), 'sin marco se apaga');
  // Morir en el Nether devuelve a la isla y las cosas esperan allí.
  t.room.travel(t.p); await until(() => b.world.sx === NETHER); t.p.safeUntil = 0; t.p.inv[5] = [I.DIAMOND, 2]; t.room.hurt(t.p, 1000, { cause: 'void' }); await until(() => t.p.alive, 6000); assert.equal(t.room.where, 0); assert.ok([...t.room.dims[1].drops.values()].some((d: any) => d.item === I.DIAMOND)); assert.equal(BASE[t.room.world.get(x + 2, y, z + 3)], B.OBSIDIAN);
  // Un mundo nuevo no hereda el Nether del anterior.
  b.send({ t: 'quick', mode: 'solo', variant: 'new' }); await until(() => { try { const r = roomOf(app, b).room; return r.mode === 'solo' && r !== t.room; } catch { return false; } }, 8000); await roomOf(app, b).room.save(); assert.equal((await app.acc.world(t.p.s.uid))!.nether, null);
});

test('las criaturas del Nether atacan como deben', async () => {
  const { room, p, x, y, z } = await start('Cazadora'); room.time = 0.7;
  const pig = room.spawnMob('pigman', x + 3.5, y, z + 0.5), pal = room.spawnMob('pigman', x + 6.5, y, z + 0.5); await sleep(1200); assert.equal(p.hp, 20, 'el porcino no empieza'); room.hurtMob(pig, 1, p); assert.ok(pal.angry); await until(() => p.hp < 20, 8000); room.mobs.clear(); p.hp = 20;
  const bl = room.spawnMob('blaze', x + 6.5, y + 1, z + 0.5); await until(() => p.fire > Date.now(), 12000); bl.fire = 0; await sleep(100); assert.equal(room.mobs.get(bl.id).hp, 20, 'al blaze no le quema el fuego'); room.mobs.clear(); p.hp = 20; p.fire = 0; p.food = 20;
  room.set(x, y, z, 0); room.spawnMob('ghast', x + 8.5, y + 3, z + 0.5); await until(() => p.hp < 18 || !p.alive, 25000);
});

test('un mundo guardado antes de esta versión se abre, gana mineral y no pierde nada', async () => {
  const b = await new Bot(base, 'Veterana').start(); bots.push(b); const uid = [...app.hub.sessions.values()].find((s) => s.name === 'Veterana')!.uid, m = wildMap(321, false), w = m.world.orient(), sp = m.spawns[0]!; for (let i = 0; i < 12; i++) w.set(100, 40 + i, 100, B.BRICKS);
  await app.hub.saveWorld(uid, w.data.slice(), { v: 1, seed: 321, time: 0.2, day: 5, spawn: sp, bed: null, goals: ['madera'], kills: 1, deaths: 0, me: { at: sp, hp: 17, abs: 0, food: 14, sat: 2, inv: [[I.IRON_PICK, 1], [B.COBBLE, 40]], armor: I.IRON_ARMOR }, chests: [{ p: [10, 40, 10], s: [[I.DIAMOND, 3]], tier: -1 }], mobs: [['cow', sp[0] + 5, sp[1], sp[2]]] });
  const { room, p } = await open(b); assert.equal(room.day, 5); assert.deepEqual(p.inv[1], [B.COBBLE, 40]); assert.equal(p.armor, I.IRON_ARMOR); assert.equal(p.lv, 0); for (let i = 0; i < 12; i++) assert.equal(room.world.get(100, 40 + i, 100), B.BRICKS); assert.ok(room.world.data.includes(B.LAPIS_ORE) && room.world.data.includes(B.LAVA)); assert.equal(room.chests.get('10,40,10').s[0][1], 3);
  await room.save(); assert.equal((await app.acc.world(uid))!.state.rich, true);
});
test('todas las recetas nuevas usan objetos que existen', () => { for (const id of [I.BUCKET, I.FLINT_STEEL, I.BOOK, B.ENCHANTING, B.ANVIL]) assert.ok(RECIPES.some((r) => r.out[0] === id && r.only === 'solo'), `${id}`); });

test('quitarse la armadura: una sola vez, con su desgaste y sus encantamientos', async () => {
  const { b, room, p } = await start('Armadura_n'); p.armor = I.IRON_ARMOR; p.armorX = { w: 30, e: { prot: 2 } }; p.invDirty = true; for (let i = 0; i < 4; i++) b.send({ t: 'inv', op: 'strip' }); await until(() => p.armor === 0); await sleep(200);
  const l = p.inv.filter((s: any) => s?.[0] === I.IRON_ARMOR); assert.deepEqual(l, [[I.IRON_ARMOR, 1, { w: 30, e: { prot: 2 } }]], 'no se duplica');
  p.armor = I.IRON_ARMOR; p.armorX = undefined; p.inv.fill([B.STONE, 64]); b.send({ t: 'inv', op: 'strip' }); await sleep(200); assert.equal(p.armor, I.IRON_ARMOR, 'sin sitio se queda puesta'); void room;
});
