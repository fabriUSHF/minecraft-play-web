// Prueba de extremo a extremo: dos navegadores reales, una sala y una partida completa.
// Uso: npm run build && npm run test:e2e        (SHOTS=carpeta guarda capturas)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 18000 + Math.floor(Math.random() * 2000), URL = `http://localhost:${PORT}`, dir = mkdtempSync(join(tmpdir(), 'mpw-')), shots = process.env.SHOTS;
const srv = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT, DATA_DIR: join(dir, 'db'), TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); srv.stdout.resume();
for (let i = 0; i < 100; i++) { if (await fetch(URL + '/healthz').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errors = [];
const until = (p, f, a, what) => p.waitForFunction(f, a, { timeout: 25000 }).catch(() => { throw new Error('No ocurrió: ' + what); });
const step = (t) => console.log('✓', t);
const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, `e2e-${n}.png`) }); };
async function join_(name, query = '') {
  const c = await b.newContext({ viewport: { width: 1000, height: 600 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(); p.setDefaultTimeout(12000); await p.addInitScript(() => { localStorage.setItem('mpw.help', '1'); localStorage.setItem('mpw.settings', JSON.stringify({ scale: 0.5, shadows: 0, dist: 4 })); });
  p.on('pageerror', (e) => errors.push(`${name}: ${e.stack}`)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await p.goto(`${URL}/?debug${query}`); await p.waitForSelector('#title form'); await p.fill('#f-name', name); await p.fill('#f-pass', 'secreto123'); await p.keyboard.press('Enter'); await until(p, () => mpw.app.playing, null, name + ' entra en el mundo'); return p;
}
const seen = (p, n) => p.evaluate((n) => { const e = [...mpw.app.game.ents.values()].find((q) => q.info.name === n); return e && { x: e.x, y: e.y, z: e.z, yaw: e.yaw }; }, n), self = (p) => p.evaluate(() => { const b = mpw.app.game.b; return { x: b.x, y: b.y, z: b.z }; });
const near = (a, c, d) => Math.hypot(a.x - c.x, a.z - c.z) < d, mode = (p) => p.evaluate(() => mpw.app.game.room.mode);
let code = 0;
try {
  const [A, B] = await Promise.all([join_('Ana_e2e'), join_('Beto_e2e')]);
  await until(A, (n) => [...mpw.app.game.ents.values()].some((e) => e.info.name === n), 'Beto_e2e', 'Ana ve a Beto'); await until(B, (n) => [...mpw.app.game.ents.values()].some((e) => e.info.name === n), 'Ana_e2e', 'Beto ve a Ana'); step('dos personas se registran y se ven en la plaza');
  const p0 = await self(A); await A.keyboard.down('KeyW'); await A.waitForTimeout(1300); await A.keyboard.up('KeyW'); await A.waitForTimeout(900); const p1 = await self(A), q1 = await seen(B, 'Ana_e2e'); assert(!near(p0, p1, 2), 'Ana debería haberse movido'); assert(near(p1, q1, 0.6), `Beto ve a Ana en ${JSON.stringify(q1)}, está en ${JSON.stringify(p1)}`); step(`W mueve a Ana ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} bloques y Beto la ve en el mismo sitio`); await shot(B, 'plaza');
  await A.keyboard.press('KeyT'); await A.keyboard.type('hola a todos'); await A.keyboard.press('Enter'); await until(B, () => document.querySelector('.log').textContent.includes('hola a todos'), null, 'llega el chat global');
  await B.keyboard.press('KeyT'); await B.keyboard.type('/w Ana_e2e secreto'); await B.keyboard.press('Enter'); await until(A, () => /Privado.*secreto/.test(document.querySelector('.log').textContent), null, 'llega el privado'); step('chat global y privado');
  await A.evaluate(() => mpw.app.panels.open('social')); await A.fill('.codeform input', 'Beto_e2e'); await A.click('.codeform button'); await until(B, () => !!document.querySelector('.toast [type=button], .toast button'), null, 'llega la solicitud'); await B.keyboard.press('KeyY'); await until(A, () => mpw.app.panels.friends.l.some((f) => f.name === 'Beto_e2e' && f.online), null, 'son amigos'); await A.keyboard.press('Escape'); step('solicitud de amistad enviada y aceptada con la tecla Y');
  await A.keyboard.press('KeyM'); await A.waitForSelector('.view.modes'); await A.keyboard.press('Digit4'); await until(A, () => document.querySelector('.info h1').textContent === 'Spleef', null, 'se elige Spleef'); await shot(A, 'selector'); await A.click('.info .alt'); await until(A, () => mpw.app.playing && mpw.app.game.room.mode === 'spleef', null, 'sala privada creada'); const room = await A.evaluate(() => mpw.app.game.room.code); assert.match(room, /^[A-Z0-9]{5}$/);
  await A.keyboard.press('KeyI'); const link = await A.evaluate(() => navigator.clipboard.readText()); assert.equal(link, `${URL}/?sala=${room}`); step('sala privada con enlace de invitación');
  const [C] = await Promise.all([join_('Caro_e2e', '&sala=' + room), (async () => { await B.keyboard.press('KeyM'); await B.fill('.open .codeform input', room); await B.click('.open .codeform button'); await until(B, () => mpw.app.playing && mpw.app.game.room.mode === 'spleef', null, 'Beto entra con el código'); })()]);
  await until(C, () => mpw.app.playing && mpw.app.game.room.mode === 'spleef', null, 'Caro entra por el enlace'); step('Beto entra con el código y Caro con el enlace');
  await A.keyboard.press('KeyL'); for (const p of [A, B, C]) await until(p, () => mpw.app.game.state === 'playing', null, 'empieza la partida'); await shot(A, 'spleef');
  // Beto cava bajo sus pies; el bloque debe desaparecer también para Ana.
  await B.waitForTimeout(3300); await B.evaluate(() => { mpw.app.game.ctl.pitch = -1.54; }); const cell = await B.evaluate(() => { const b = mpw.app.game.b; return [Math.floor(b.x), Math.floor(b.y - 0.1), Math.floor(b.z)]; }); await B.mouse.down(); await until(A, ([x, y, z]) => mpw.app.game.world.get(x, y, z) === 0, cell, 'Ana ve el bloque roto por Beto'); step('romper un bloque se sincroniza entre clientes');
  await B.evaluate(() => { mpw.app.game.ctl.pitch = -1.25; }); await B.keyboard.down('KeyW'); await until(B, () => mpw.app.game.spec || mpw.app.game.state === 'ended', null, 'Beto cae y queda de espectador'); await B.keyboard.up('KeyW'); await B.mouse.up(); step('caer al vacío elimina y pasa a espectador');
  await C.evaluate(() => { mpw.app.game.ctl.pitch = -1.25; }); await C.mouse.down(); await C.keyboard.down('KeyW'); await until(A, () => mpw.app.panels.current === 'end' && /Victoria/.test(document.querySelector('.view.end').textContent), null, 'Ana gana'); await C.keyboard.up('KeyW'); await C.mouse.up(); await shot(A, 'victoria'); await until(C, () => /Derrota/.test(document.querySelector('.view.end')?.textContent ?? ''), null, 'Caro ve la derrota'); await shot(C, 'derrota'); step('la partida termina con pantallas de victoria y derrota');
  await until(A, () => mpw.app.playing && mpw.app.game.state === 'waiting' && mpw.app.game.room.mode === 'spleef', null, 'revancha'); assert.equal(await A.evaluate(() => mpw.app.game.room.code), room); step('revancha en la misma sala con el mismo código');
  await A.evaluate(() => mpw.app.panels.open('profile', 'Ana_e2e')); await until(A, () => /Spleef/.test(document.querySelector('.hist')?.textContent ?? ''), null, 'historial'); assert.match(await A.textContent('.sums'), /Victorias1/); await shot(A, 'perfil'); await A.keyboard.press('Escape'); step('victoria guardada en el perfil y el historial');
  // Corte de red: la conexión se cierra y el cliente vuelve solo a su sala.
  await B.evaluate(() => mpw.app.game.net.ws.close()); await until(B, () => document.querySelector('.lost.on'), null, 'aviso de desconexión'); await until(B, () => !document.querySelector('.lost.on') && mpw.app.playing && mpw.app.game.room.mode === 'spleef', null, 'Beto se reconecta a su sala'); step('reconexión automática a la misma sala');
  await B.reload(); await until(B, () => window.mpw?.app.playing, null, 'la sesión sobrevive a recargar'); assert.equal(await mode(B), 'spleef'); step('recargar la página conserva sesión y sala');
  // Supervivencia: un mundo propio donde se cava, se recoge y se vuelve al mismo sitio.
  await C.evaluate(() => { mpw.app.panels.close(false); mpw.app.game.send({ t: 'quick', mode: 'solo' }); }); await until(C, () => mpw.app.playing && mpw.app.game.room.mode === 'solo' && !mpw.app.wipe.shut && !!document.querySelector('.hud.hunger, .hunger .food'), null, 'Caro entra en su mundo');
  await C.waitForTimeout(1500); await C.mouse.click(640, 360); await C.evaluate(() => { mpw.app.game.ctl.pitch = -1.54; }); await C.mouse.down(); await until(C, () => mpw.app.game.inv.some(Boolean), null, 'recoge lo que cava'); await C.mouse.up();
  assert.equal(await C.evaluate(() => { const e = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, cancelable: true, bubbles: true }); document.getElementById('world').dispatchEvent(e); return e.defaultPrevented; }), true, 'Ctrl + rueda no debe cambiar el zoom'); await C.keyboard.press('KeyE'); await C.waitForSelector('.bag .craft li'); await shot(C, 'supervivencia');
  const has = await C.evaluate(() => mpw.app.game.inv.filter(Boolean).map((q) => q[0])); await C.evaluate(() => { mpw.app.panels.close(false); mpw.app.game.send({ t: 'lobby' }); }); await until(C, () => mpw.app.playing && mpw.app.game.room.mode === 'lobby', null, 'vuelve a la plaza'); await C.evaluate(() => mpw.app.game.send({ t: 'quick', mode: 'solo' }));
  await until(C, () => mpw.app.playing && mpw.app.game.room.mode === 'solo' && mpw.app.game.inv.some(Boolean), null, 'continúa su mundo'); const now = await C.evaluate(() => mpw.app.game.inv.filter(Boolean).map((q) => q[0])); assert.ok(has.every((i) => now.includes(i)), 'la mochila se conserva'); step('Supervivencia: cavar, recoger, Ctrl + rueda sin zoom y mundo guardado');
  assert.deepEqual(errors, []); step('sin errores en consola');
} catch (e) { code = 1; console.error('✗', e.message); console.error(errors.join('\n')); let i = 0; for (const c of b.contexts()) for (const p of c.pages()) await shot(p, 'fallo' + i++).catch(() => {}); }
await b.close(); srv.kill(); await new Promise((r) => srv.once('exit', r)); rmSync(dir, { recursive: true, force: true }); process.exit(code);
