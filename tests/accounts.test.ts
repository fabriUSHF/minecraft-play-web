import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { Accounts } from '../server/accounts.ts';
import { openDb } from '../server/db.ts';

const db = await openDb(process.env.TEST_DATABASE_URL ?? '', null), acc = new Accounts(db); after(() => db.close());
const reg = async (n: string) => (await acc.register(n, 'secreto1')).me;

test('registro, duplicados y acceso', async () => {
  const { me, token } = await acc.register('Alicia', 'secreto1'); assert.equal(me.coins, 100); assert.equal(await acc.bySession(token), me.id);
  await assert.rejects(acc.register('ALICIA', 'secreto1'), /en uso/); await assert.rejects(acc.register('a b', 'secreto1')); await assert.rejects(acc.register('Corta', '123'));
  await assert.rejects(acc.login('Alicia', 'mala1234'), /incorrectos/); await assert.rejects(acc.login('Nadie', 'secreto1'), /incorrectos/); assert.equal((await acc.login('alicia', 'secreto1')).me.id, me.id);
  await acc.logout(token); assert.equal(await acc.bySession(token), null);
  const [row] = await db.q('select pass from users where id=$1', [me.id]); assert.ok(!row!.pass.includes('secreto1'));
});
test('la tienda no permite deber monedas ni comprar dos veces, ni en paralelo', async () => {
  const me = await reg('Compra'); await assert.rejects(acc.buy(me.id, 'hat', 'crown'), /suficientes/); assert.equal((await acc.me(me.id))!.owned.length, 0);
  const r = await Promise.allSettled([1, 2, 3].map(() => acc.buy(me.id, 'hat', 'cap'))); assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1); const now = (await acc.me(me.id))!; assert.equal(now.coins, 40); assert.deepEqual(now.owned, ['hat:cap']);
  assert.equal((await acc.setLook(now, { hat: 'crown', tone: 99, shirt: 3 })).hat, ''); assert.equal((await acc.setLook(now, { hat: 'cap' })).hat, 'cap');
});
test('una partida solo paga una vez', async () => {
  const a = await reg('Pagos1'), b = await reg('Pagos2'), id = randomUUID(), rows = [{ uid: a.id, place: 1, won: true, kills: 2, deaths: 0, score: 'x', coins: 70 }, { uid: b.id, place: 2, won: false, kills: 0, deaths: 1, score: 'y', coins: 35 }];
  assert.equal((await acc.saveMatch(id, 'spleef', 60, rows)).size, 2); assert.equal((await acc.saveMatch(id, 'spleef', 60, rows)).size, 0); assert.equal((await acc.me(a.id))!.coins, 170);
  const p = await acc.profile('pagos1'); assert.equal(p.stats[0]!.wins, 1); assert.equal(p.history.length, 1); assert.equal((await acc.leaderboard('spleef'))[0]!.name, 'Pagos1'); assert.equal((await acc.leaderboard('wins'))[0]!.value, 1);
});
test('parkour guarda la mejor marca y paga solo la primera vez', async () => {
  const a = await reg('Corredor'); const r = await acc.parkour(a.id, 'bosque', 50000); assert.ok(r.first && r.coins === 160); assert.equal((await acc.parkour(a.id, 'bosque', 60000)).best, 50000); const c = await acc.parkour(a.id, 'bosque', 40000); assert.ok(c.record && !c.first); assert.equal((await acc.me(a.id))!.coins, 160); assert.equal((await acc.leaderboard('bosque'))[0]!.value, 40000);
});
test('cofre diario: uno cada 20 horas', async () => { const a = await reg('Diario'); assert.ok('got' in await acc.daily(a.id)); assert.ok('wait' in await acc.daily(a.id)); });
test('amistades: solicitud, aceptación y baja', async () => {
  const a = await reg('AmigoA'), b = await reg('AmigoB'); assert.equal((await acc.addFriend(a.id, 'amigob')).accepted, false); await assert.rejects(acc.addFriend(a.id, 'AmigoB')); await assert.rejects(acc.addFriend(a.id, 'AmigoA')); assert.deepEqual((await acc.friends(b.id)).inc, ['AmigoA']);
  await acc.acceptFriend(b.id, 'AmigoA'); assert.equal((await acc.friends(a.id)).l[0]!.name, 'AmigoB'); await acc.removeFriend(b.id, 'AmigoA'); assert.equal((await acc.friends(a.id)).l.length, 0); await acc.addFriend(a.id, 'AmigoB'); assert.equal((await acc.addFriend(b.id, 'AmigoA')).accepted, true);
});
