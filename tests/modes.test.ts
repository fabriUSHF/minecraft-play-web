import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { B, isBed } from '../shared/blocks.ts';
import { I } from '../shared/items.ts';
import type { GameId } from '../shared/modes.ts';
import { Bot, api, put, roomOf, sleep, startApp, until } from './bot.ts';

const { app, url } = await startApp(); after(() => app.close());
/** Crea una sala pública propia con n bots y espera a que empiece por la cuenta atrás normal. */
async function match(mode: GameId, names: string[], variant?: string) {
  const bots = await Promise.all(names.map((n) => new Bot(url, n).start())); bots[0]!.send({ t: 'create', mode, priv: true, variant }); await until(() => bots[0]!.room.mode === mode);
  for (const b of bots.slice(1)) { b.send({ t: 'enter', code: bots[0]!.room.code }); await until(() => b.room.id === bots[0]!.room.id); }
  if (mode !== 'parkour') { bots[0]!.send({ t: 'start' }); await until(() => bots.every((b) => b.state === 'playing'), 9000); assert.equal(roomOf(app, bots[0]!).room.practice, false); }
  await sleep(80); return { bots, a: bots[0]!, b: bots[1]!, room: roomOf(app, bots[0]!).room, pa: roomOf(app, bots[0]!).p, pb: bots[1] ? roomOf(app, bots[1]).p : (null as never) };
}
const ended = (b: Bot, won: boolean) => until(() => b.has('end', (m) => m.won === won), 9000, `fin con won=${won} para ${b.name}`);
/** Golpea hasta eliminar, a través del protocolo. */
async function kill(a: Bot, b: Bot, id: number, ms = 9000) { const n = b.log.filter((m) => m.t === 'die' && m.id === b.room.you).length; const t = Date.now(); while (b.log.filter((m) => m.t === 'die' && m.id === b.room.you).length === n) { assert.ok(Date.now() - t < ms, 'no consigue eliminar'); a.look(b.b.x, b.b.y + 1.2, b.b.z); a.send({ t: 'attack', id }); await sleep(150); } }

describe('minijuegos', { concurrency: 10 }, () => {
  test('Bed Wars: recursos, tienda, cama, eliminación, victoria y recompensa única', async () => {
    const { a, b, room, pa, pb } = await match('bedwars', ['BwA', 'BwB']); assert.notEqual(pa.team, pb.team);
    const g = room.map.gens[pa.team]; await put(app, a, ...(g as [number, number, number])); await until(() => a.inv.some((s) => s?.[0] === I.IRON && s[1] >= 4), 9000, 'hierro del generador'); const sh = room.map.shops[pa.team]; await put(app, a, sh[0], sh[1], sh[2] + 1.5);
    a.send({ t: 'buy', i: 0 }); await until(() => a.inv.some((s) => s && s[0] >= 80 && s[0] < 96 && s[1] === 16), 3000, 'compra de lana'); const iron = a.inv.reduce((n, s) => n + (s?.[0] === I.IRON ? s[1] : 0), 0); a.send({ t: 'buy', i: 5 }); await sleep(150); assert.ok(iron >= 10 || !a.inv.some((s) => s?.[0] === I.STONE_SWORD));
    const own = room.map.beds[pa.team][0], foe = room.map.beds[pb.team][0]; assert.ok(isBed(room.world.get(...foe)));
    await put(app, a, own[0] + 1.6, own[1], own[2] + 0.5); await a.dig(own[0], own[1], own[2], 600); await sleep(120); assert.ok(isBed(room.world.get(...own)), 'nadie rompe su propia cama');
    await put(app, a, foe[0] + 1.6, foe[1], foe[2] + 0.5); await a.dig(foe[0], foe[1], foe[2], 100); await sleep(100); assert.ok(isBed(room.world.get(...foe)), 'romper antes de tiempo se rechaza'); await a.dig(foe[0], foe[1], foe[2], 600); await until(() => !isBed(b.world.get(...(foe as [number, number, number]))));
    room.players.get(pb.id).safeUntil = 0; await put(app, b, foe[0] + 1.6, foe[1], foe[2] + 2); a.sel(I.WOOD_SWORD); await kill(a, b, pb.id); await ended(a, true); await ended(b, false);
    await until(() => pa.s.me.coins > 100, 3000, 'monedas'); const pr = (await api(url, 'profile/BwA', undefined, a.cookie)).data; assert.equal(pr.stats[0].wins, 1); assert.equal(pr.history.length, 1); assert.equal(pa.s.me.coins, 165);
  });
  test('SkyWars: cofres, construir, combate con armadura y vacío', async () => {
    const { a, b, room, pa, pb } = await match('skywars', ['SwA', 'SwB']); const c = room.map.chests[0].p as [number, number, number]; await put(app, a, c[0] + 1.5, c[1], c[2] + 0.5); a.send({ t: 'block', x: c[0], y: c[1], z: c[2] });
    const o = await until(() => a.has('open', (m) => m.k === 'chest')); const i = o.s!.findIndex(Boolean), it = o.s![i]!; a.send({ t: 'inv', op: 'quick', from: 'c', a: i }); await until(() => a.inv.some((s) => s?.[0] === it[0])); a.send({ t: 'inv', op: 'quick', from: 'c', a: i }); await sleep(100); assert.equal(a.inv.filter((s) => s?.[0] === it[0]).length, 1, 'no se duplica');
    pa.inv.fill(null); pa.inv[0] = [B.PLANKS, 10]; pa.inv[1] = [I.DIAMOND_SWORD, 1]; pa.inv[2] = [I.IRON_ARMOR, 1]; pa.invDirty = true; await until(() => a.inv[2]?.[0] === I.IRON_ARMOR); a.sel(I.IRON_ARMOR); a.send({ t: 'use' }); await until(() => pa.armor === I.IRON_ARMOR);
    const s = room.map.spawns[pa.d.spawn], x = Math.floor(s[0]), z = Math.floor(s[2]); await put(app, a, x + 0.5, room.world.top(x, z, 32), z + 0.5); const y = Math.floor(a.b.y); a.sel(B.PLANKS); const px = [2, -2].find((k) => !room.world.get(x + k, y, z) && room.world.get(x + k, y - 1, z))!; assert.ok(px, 'sin hueco'); a.send({ t: 'place', x: x + px, y, z }); await until(() => b.world.get(x + px, y, z) === B.PLANKS); a.send({ t: 'place', x: x + 9, y, z }); a.send({ t: 'place', x, y, z }); await sleep(120); assert.equal(room.world.get(x + 9, y, z) === B.PLANKS, false, 'fuera de alcance'); assert.equal(room.world.get(x, y, z), 0, 'encima de un jugador'); assert.equal(pa.inv[0]![1], 9);
    pb.safeUntil = pa.safeUntil = 0; await put(app, b, x + 0.5, y, z + 1.9); a.sel(I.DIAMOND_SWORD); a.look(b.b.x, b.b.y + 1, b.b.z); a.send({ t: 'attack', id: pb.id }); await until(() => b.has('vel') && b.hp < 20); pb.y = 2; await ended(a, true); assert.equal(pa.kills, 1, 'empujar al vacío cuenta como baja');
  });
  test('TNT Run: el suelo desaparece y gana quien queda', async () => {
    const { a, b, room, pa, pb } = await match('tntrun', ['TrA', 'TrB']); const y = Math.floor(pb.y) - 1, x = Math.floor(pb.x), z = Math.floor(pb.z); assert.ok(room.world.get(x, y, z)); const run = b.run(9000); let on = true; const flee = (async () => { while (on) { a.yaw += 0.35; await a.run(200, { fwd: 1, sprint: true }); } })();
    await until(() => a.world.get(x, y, z) === 0, 6000, 'bloque pisado desaparece'); a.send({ t: 'djump' }); await until(() => pa.djump === 2); pb.y = 5; b.b.y = 5; await ended(a, true); on = false; await run; await flee; await ended(b, false);
  });
  test('Spleef: la pala rompe nieve, no otra cosa, y las bolas también', async () => {
    const { a, b, room, pa, pb } = await match('spleef', ['SpA', 'SpB']); await sleep(2600); const x = Math.floor(a.b.x) + 1, y = Math.floor(a.b.y) - 1, z = Math.floor(a.b.z); await a.dig(x, y, z, 0); await until(() => b.world.get(x, y, z) === 0); a.send({ t: 'dig', s: 1, x: 32, y, z: 32 }); await sleep(80); assert.notEqual(room.world.get(32, y, 32), 0, 'fuera de alcance');
    pa.inv[1] = [I.SNOWBALL, 3]; pa.invDirty = true; await until(() => a.inv[1]); a.sel(I.SNOWBALL); a.look(x + 2.5, y + 1, z + 0.5); a.send({ t: 'use' }); await until(() => a.has('shot')); await until(() => a.has('unshot')); pb.y = 5; await ended(a, true);
  });
  test('Build Battle: solo se edita la parcela propia y el voto decide', async () => {
    const { a, b, room, pa, pb } = await match('build', ['BbA', 'BbB']); const m = room.map.plots[pa.d.spawn], f = room.map.plots[pb.d.spawn], y = m.min[1] + 1; a.sel(B.PLANKS); const x = Math.floor(a.b.x), z = Math.floor(a.b.z) - 2; a.send({ t: 'place', x, y, z }); await until(() => b.world.get(x, y, z) === B.PLANKS); a.send({ t: 'inv', op: 'creative', item: B.BRICKS, b: 3 }); await until(() => a.inv[3]?.[0] === B.BRICKS);
    pa.x = f.min[0] + 3; pa.y = y; pa.z = f.min[2] + 3; a.send({ t: 'place', x: f.min[0] + 4, y, z: f.min[2] + 4 }); await sleep(100); assert.equal(room.world.get(f.min[0] + 4, y, f.min[2] + 4), 0, 'parcela ajena');
    await until(() => b.has('vote', (v) => v.on && v.who === 'BbA'), 12000); a.send({ t: 'vote', n: 5 }); b.send({ t: 'vote', n: 9 }); b.send({ t: 'vote', n: 4 }); await ended(a, true); assert.equal(room.avg(pa), 4);
  });
  test('Parkour: cronómetro, controles en orden y récord guardado', async () => {
    const { a, room, pa } = await match('parkour', ['PkA']); const c = room.map.courses[0]; const at = async (p: number[]) => { await put(app, a, p[0]! + 0.5, p[1]!, p[2]! + 0.5); };
    await at(c.start); await until(() => a.has('timer', (m) => !!m.up)); await at(c.end); await sleep(100); assert.ok(pa.d.run, 'no vale saltarse controles'); await at(c.checks[0]); assert.equal(pa.d.run.next, 1); await put(app, a, 60, 9, 60); await until(() => Math.abs(pa.x - c.checks[0][0] - 0.5) < 0.1, 3000, 'vuelve al control');
    for (const k of c.checks.slice(1)) await at(k); pa.d.run.t0 -= 60_000; await at(c.end); await until(() => a.has('chat', (m) => m.ch === 'sys' && m.m.includes('completa'))); assert.equal((await api(url, 'top/bosque', undefined, a.cookie)).data.rows[0].name, 'PkA'); assert.equal(pa.s.me.coins, 160);
  });
  test('Murder Mystery: roles secretos, cuchillo y castigo por disparar a inocentes', async () => {
    const { bots, room } = await match('murder', ['MmA', 'MmB', 'MmC', 'MmD']); const by = (r: string) => bots.find((q) => roomOf(app, q).p.d.role === r)!, k = by('murderer'), d = by('detective'), inn = bots.filter((q) => q !== k && q !== d); assert.ok(k && d && inn.length === 2);
    for (const q of bots) assert.ok(!JSON.stringify(q.log.filter((m) => m.t !== 'title' && m.t !== 'side')).includes('murderer'), 'el rol no se filtra'); room.timers.filter((t: any) => t.at - room.now > 4000 && t.at - room.now < 11000).forEach((t: any) => (t.at = 0)); await until(() => k.inv.some((s) => s?.[0] === I.KNIFE) && d.inv.some((s) => s?.[0] === I.BOW));
    const g = [32.5, 6, 30.5] as const; await put(app, inn[0]!, g[0], g[1], g[2]); await put(app, d, g[0], g[1], g[2] + 3); d.sel(I.BOW); d.look(g[0], g[1] + 1.2, g[2]); d.send({ t: 'use' }); await sleep(1000); d.send({ t: 'release' }); await until(() => inn[0]!.has('spectate', (m) => m.on) && d.has('spectate', (m) => m.on), 3000, 'caen inocente y detective');
    await put(app, k, g[0] + 1.5, g[1], g[2]); await put(app, inn[1]!, g[0], g[1], g[2]); k.sel(I.KNIFE); await kill(k, inn[1]!, inn[1]!.room.you, 2000); await ended(k, true); await ended(d, false);
  });
  test('The Bridge: rondas, puntos en la portería rival y cinco para ganar', async () => {
    const { a, b, room, pa, pb } = await match('bridge', ['BrA', 'BrB']); assert.notEqual(pa.team, pb.team); assert.ok(room.hold);
    for (let i = 0; i < 5; i++) { await until(() => !room.hold, 6000, 'fin de la jaula'); const g = room.map.goals[pb.team]; room.place(pa, (g.min[0] + g.max[0]) / 2, g.min[1] + 2, (g.min[2] + g.max[2]) / 2); await until(() => room.pts[pa.team] === i + 1); room.timers.forEach((t: any) => { if (t.at - room.now > 200 && room.state === 'playing') t.at = room.now + 200; }); }
    await ended(a, true); await ended(b, false); assert.equal(pa.score, 5);
  });
  test('Survival Games: tregua, cofres, borde y flechas', async () => {
    const { a, b, room, pa, pb } = await match('survival', ['SgA', 'SgB']); assert.ok([...room.chests.values()].every((c: any) => c.s.some(Boolean))); assert.equal(room.hurt(pb, 5, { by: pa, cause: 'melee' }), false, 'tregua');
    room.startedAt -= 30_000; await sleep(80); const [cx, cz] = room.map.center, y = room.world.top(Math.floor(cx) + 12, Math.floor(cz)); await put(app, a, cx + 12, y, cz); await put(app, b, cx + 12, y, cz + 6); pa.inv[0] = [I.BOW, 1]; pa.inv[1] = [I.ARROW, 5]; pa.invDirty = true; await until(() => a.inv[0]); a.sel(I.BOW); a.look(cx + 12, y + 1.6, cz + 6); a.send({ t: 'use' }); await sleep(950); a.send({ t: 'release' }); await until(() => b.hp < 20, 3000, 'impacto de flecha'); assert.equal(pa.inv[1]![1], 4);
    await put(app, b, 80, 30, 9); room.startedAt -= 400_000; await until(() => b.hp < 12 && b.has('zone'), 5000, 'daño del borde'); pb.hp = 1; await ended(a, true);
  });
  test('OneBlock cooperativo: el bloque renace, hay fases, fabricación y final común', async () => {
    const { a, b, room, pa, pb } = await match('oneblock', ['ObA', 'ObB'], 'coop'); const c = room.map.cores[0] as [number, number, number]; await put(app, b, c[0] + 0.8, c[1] + 1, c[2] + 0.5); pa.inv[3] = [B.LOG, 4]; pa.invDirty = true; await until(() => a.inv[3]); a.send({ t: 'craft', i: 0 }); await until(() => a.inv.some((s) => s?.[0] === B.PLANKS && s[1] === 4)); a.sel(B.PLANKS); a.send({ t: 'place', x: c[0] + 1, y: c[1], z: c[2] }); await until(() => b.world.get(c[0] + 1, c[1], c[2]) === B.PLANKS);
    pa.inv[4] = [I.DIAMOND_PICK, 1]; pa.invDirty = true; await until(() => a.inv[4]); a.sel(I.DIAMOND_PICK); for (let i = 0; i < 60 && room.state === 'playing'; i++) { const id = room.world.get(...c); assert.notEqual(id, 0); room.world.set(...c, B.GRASS); await a.dig(...c, 620); await sleep(70); if (room.cores[0].total < i + 1) throw new Error('no rompe'); if (room.cores[0].total >= 18) break; } await ended(a, true); await ended(b, true); void pb;
  });
});
