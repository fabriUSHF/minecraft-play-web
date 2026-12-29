// Prueba de Supervivencia en un navegador real: cubo, desgaste, mesa, yunque y portal, con ratón y teclado.
// Uso: npm run build && npm run test:supervivencia        (SHOTS=carpeta guarda capturas)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { B, LIQ, isPortal } from '../../shared/blocks.ts';
import { I } from '../../shared/items.ts';
import { createApp } from '../../server/app.ts';
import { openDb } from '../../server/db.ts';

const { chromium } = createRequire(import.meta.url)('playwright'), app = createApp(await openDb('', null)); await new Promise<void>((r) => app.server.listen(0, r)); const base = `http://localhost:${(app.server.address() as { port: number }).port}`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 1000, height: 600 } })).newPage(), errors: string[] = []; let code = 0;
p.on('pageerror', (e: Error) => errors.push(String(e.stack))); p.on('console', (m: any) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const until = async (f: () => boolean | Promise<boolean>, what: string, ms = 12_000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error('No ocurrió: ' + what); await new Promise((r) => setTimeout(r, 60)); } }, step = (t: string) => console.log('✓', t), shot = async (n: string) => { if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, `sup-${n}.png`) }); };
const page = <T,>(f: string): Promise<T> => p.evaluate(`(() => { const a = mpw.app, g = a.game; return ${f}; })()`);
try {
  await p.addInitScript(() => { localStorage.setItem('mpw.help', '1'); localStorage.setItem('mpw.settings', JSON.stringify({ scale: 0.5, shadows: 0, dist: 4 })); }); await p.goto(base + '/?debug'); await p.waitForSelector('#title form'); await p.fill('#f-name', 'Sol_e2e'); await p.fill('#f-pass', 'secreto123'); await p.keyboard.press('Enter');
  await until(() => page('!!a.playing'), 'entra'); await page(`g.send({ t: 'quick', mode: 'solo' })`); await until(() => page(`a.playing && g.room.mode === 'solo' && !a.wipe.shut`), 'entra en su mundo');
  const room: any = [...app.hub.rooms.values()].find((r) => r.mode === 'solo'), pl: any = [...room.players.values()][0], x = 60, y = 68, z = 60; room.spawnFoe = room.spawnFiend = () => {}; room.mobs.clear();
  for (let i = -8; i <= 8; i++) for (let k = -8; k <= 8; k++) for (let j = -1; j < 8; j++) room.set(x + i, y + j, z + k, j < 0 ? B.STONE : 0);
  const stand = async (px: number, py: number, pz: number) => { room.place(pl, px, py, pz, 0); await until(async () => Math.abs((await page<number>('g.b.x')) - px) < 0.3 && Math.abs((await page<number>('g.b.z')) - pz) < 0.3, 'se coloca'); };
  const give = async (...l: any[]) => { l.forEach((s, i) => { pl.inv[i] = s; }); pl.invDirty = true; await until(() => page(`g.inv[0]?.[0] === ${l[0][0]}`), 'recibe los objetos'); };
  const aim = async (tx: number, ty: number, tz: number) => { await p.mouse.move(500, 300); await p.waitForTimeout(80); await page(`(() => { const dx = ${tx} - g.b.x, dy = ${ty} - g.b.y - 1.62, dz = ${tz} - g.b.z; g.ctl.yaw = Math.atan2(-dx, -dz); g.ctl.pitch = Math.atan2(dy, Math.hypot(dx, dz)); })()`); await p.waitForTimeout(350); };
  await stand(x + 0.5, y, z + 0.5); await p.mouse.click(500, 300); await give([I.WATER_BUCKET, 1], [I.IRON_PICK, 1], [I.LAPIS, 9], [I.IRON_SWORD, 1], [I.IRON, 9], [I.FLINT_STEEL, 1]);

  await p.keyboard.press('Digit1'); await aim(x + 0.5, y, z - 1.5); await p.mouse.click(500, 300, { button: 'right' }); await until(() => pl.inv[0]?.[0] === I.BUCKET, 'vacía el cubo'); await until(() => page(`[...g.world.data].filter((v) => v >= 150 && v < 158).length > 20`), 'el agua se extiende en la pantalla'); await shot('agua');
  const src = [x, y, z - 2]; assert.equal(room.world.get(...src), B.WATER); await stand(x + 0.5, y, z + 0.5); await aim(x + 0.5, y + 0.4, z - 1.5); await p.mouse.click(500, 300, { button: 'right' }); await until(() => pl.inv[0]?.[0] === I.WATER_BUCKET, 'recoge el agua'); await until(() => !room.world.data.some((v: number, i: number) => LIQ[v] === 1 && Math.floor(i / (room.world.sx * room.world.sz)) >= y), 'se seca'); step('cubo: el agua se vierte, corre, se recoge y se seca');

  await p.keyboard.press('Digit2'); room.set(x, y, z - 2, B.STONE); await aim(x + 0.5, y + 0.5, z - 1.5); await p.mouse.down(); await until(() => !room.world.get(x, y, z - 2), 'pica la piedra'); await p.mouse.up(); await until(() => page('g.inv[1]?.[2]?.w === 1 && !!document.querySelector(".hotbar .dur")'), 'se ve el desgaste'); step('el pico se gasta y se ve en la barra');

  room.set(x, y, z - 2, B.ENCHANTING); room.set(x + 2, y, z - 1, B.ANVIL); pl.lv = 20; pl.xp = 0; room.sendHp(pl); await aim(x + 0.5, y + 0.5, z - 1.5); await p.mouse.click(500, 300, { button: 'right' }); await p.waitForSelector('.bag .magic'); const cells = p.locator('.mine .slot'), at = (i: number) => cells.nth(i + 27);
  await at(3).click({ modifiers: ['Shift'] }); await at(2).click({ modifiers: ['Shift'] }); await until(async () => (await p.locator('.offers button').count()) === 3, 'salen tres ofertas'); await shot('mesa'); await p.locator('.offers button').nth(2).click(); await until(() => pl.lv < 20, 'cobra niveles'); await p.locator('.magic .slot').first().click({ modifiers: ['Shift'] });
  await until(() => pl.inv.some((s: any) => s?.[0] === I.IRON_SWORD && s[2]?.e), 'recupera la espada encantada'); await p.waitForSelector('.mine .glint'); await p.keyboard.press('KeyE'); step('mesa: tres ofertas, cobra y encanta');

  const pick = pl.inv.findIndex((s: any) => s?.[0] === I.IRON_PICK); pl.inv[pick][2] = { w: 200 }; pl.invDirty = true; await aim(x + 2.5, y + 0.6, z - 0.5); await p.mouse.click(500, 300, { button: 'right' }); await p.waitForSelector('.bag .plus'); await at(pick).click({ modifiers: ['Shift'] }); await at(4).click({ modifiers: ['Shift'] }); await p.waitForSelector('.slot.can'); await shot('yunque'); await p.click('.slot.can');
  await until(() => pl.inv.some((s: any) => s?.[0] === I.IRON_PICK && !s[2]?.w), 'pico arreglado'); await p.keyboard.press('KeyE'); step('yunque: arregla el pico con hierro');

  for (let i = -1; i <= 2; i++) for (let k = 0; k < 5; k++) if (i === -1 || i === 2 || k === 0 || k === 4) room.set(x + i, y - 1 + k, z + 4, B.OBSIDIAN); await p.keyboard.press('Digit6'); await stand(x + 0.5, y, z + 0.5); await aim(x + 0.5, y, z + 4.5); await p.mouse.click(500, 300, { button: 'right' }); await until(() => isPortal(room.world.get(x, y + 1, z + 4)), 'se enciende el portal');
  for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) room.set(x + i, y + k, z + 5, B.STONE); // Una pared detrás para no pasarse de largo.
  await p.keyboard.down('KeyW'); await until(() => room.where === 1, 'cruza andando'); await p.keyboard.up('KeyW'); await until(() => page(`a.playing && g.room.env.sky === 'nether' && !a.wipe.shut`), 'llega al Nether'); assert.equal(await page('g.slot'), 5, 'sigue con lo mismo en la mano'); assert.ok(await page(`g.inv.some((s) => s?.[2]?.e)`)); await shot('nether'); step('portal: se enciende, se cruza y se conserva la mochila');
  assert.deepEqual(errors, []); step('sin errores en consola');
} catch (e) { code = 1; console.error(e, errors); await shot('fallo'); } finally { await b.close(); await app.close(); process.exit(code); }
