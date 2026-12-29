// Prueba en móvil: dos teléfonos emulados que solo usan toques (varios dedos a la vez).
// Uso: npm run build && npm run test:movil        (SHOTS=carpeta guarda capturas)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const PORT = 20000 + Math.floor(Math.random() * 2000), URL = `http://localhost:${PORT}`, dir = mkdtempSync(join(tmpdir(), 'mpw-')), shots = process.env.SHOTS;
const srv = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT, DATA_DIR: join(dir, 'db'), TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); srv.stdout.resume();
for (let i = 0; i < 100; i++) { if (await fetch(URL + '/healthz').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errors = [], pages = [];
const step = (t) => console.log('✓', t), until = (p, f, a, what) => p.waitForFunction(f, a, { timeout: 25000 }).catch(() => { throw new Error('No ocurrió: ' + what); }), shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, `movil-${n}.png`) }); };
async function phone(name, device) {
  const c = await b.newContext({ ...devices[device], deviceScaleFactor: 1, defaultBrowserType: undefined }), p = await c.newPage(); pages.push(p); p.setDefaultTimeout(12000); await p.addInitScript(() => localStorage.setItem('mpw.help', '1'));
  p.on('pageerror', (e) => errors.push(`${name}: ${e.stack}`)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await p.goto(`${URL}/?debug`); await p.waitForSelector('#title form'); await p.tap('#f-name'); await p.fill('#f-name', name); await p.fill('#f-pass', 'secreto123'); await shot(p, 'entrada-' + name); await p.tap('.plank .huge'); await until(p, () => mpw.app.playing, null, name + ' entra');
  const cdp = await c.newCDPSession(p), pts = new Map(), send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...pts].map(([id, [x, y]]) => ({ id, x, y })) });
  p.f = { down: async (id, x, y) => { pts.set(id, [x, y]); await send('touchStart'); }, move: async (id, x, y) => { pts.set(id, [x, y]); await send('touchMove'); }, up: async (id) => { pts.delete(id); await send('touchEnd'); } };
  p.mid = async (sel) => { const q = await p.locator(sel).first().boundingBox(); assert(q, 'no se ve ' + sel); return [q.x + q.width / 2, q.y + q.height / 2]; }; return p;
}
const st = (p) => p.evaluate(() => { const g = mpw.app.game; return { x: g.b.x, y: g.b.y, z: g.b.z, yaw: g.ctl.yaw, slot: g.slot, on: g.ctl.enabled, left: g.ctl.left }; }); let code = 0;
try {
  const [A, B] = await Promise.all([phone('Movil_A', 'Pixel 7 landscape'), phone('Movil_B', 'iPhone 13 landscape')]); step('dos móviles crean cuenta con toques y entran'); const { width: W, height: H } = A.viewportSize();
  for (const [p, n] of [[A, 'Movil_B'], [B, 'Movil_A']]) await until(p, (n) => [...mpw.app.game.ents.values()].some((e) => e.info.name === n), n, 'se ven'); await shot(A, 'plaza');
  const s0 = await st(A); assert(s0.on, 'hay control sin capturar el ratón'); await A.f.down(1, 120, H - 110); await A.f.move(1, 120, H - 170); await A.waitForTimeout(500);
  const [jx, jy] = await A.mid('.tbtn.jump'); let top = 0; await A.f.down(2, jx, jy); for (let i = 0; i < 8; i++) { await A.waitForTimeout(60); top = Math.max(top, (await st(A)).y); } await A.f.up(2); await A.waitForTimeout(500); await A.f.up(1); await A.waitForTimeout(700);
  const s1 = await st(A); assert(Math.hypot(s1.x - s0.x, s1.z - s0.z) > 2, 'la palanca mueve'); assert(top > s0.y + 0.5, 'salta con el otro pulgar'); const s2 = await A.waitForTimeout(500).then(() => st(A)); assert(Math.hypot(s1.x - s2.x, s1.z - s2.z) < 0.1, 'al soltar se para');
  const seen = await B.evaluate(() => { const e = [...mpw.app.game.ents.values()].find((q) => q.info.name === 'Movil_A'); return { x: e.x, z: e.z }; }); assert(Math.hypot(seen.x - s2.x, seen.z - s2.z) < 0.3, 'el otro móvil lo ve en su sitio'); step('andar y saltar con dos dedos, sincronizado');
  await A.f.down(1, W * 0.6, 150); for (let i = 1; i < 8; i++) await A.f.move(1, W * 0.6 - i * 12, 150); await A.f.up(1); assert(Math.abs((await st(A)).yaw - s2.yaw) > 0.3, 'arrastrar gira la cámara'); await A.tap('.hotbar .slot:nth-child(5)'); assert.equal((await st(A)).slot, 4); step('mirar arrastrando y elegir objeto');
  await A.tap('.ttop[aria-label=Chat]'); await until(A, () => document.activeElement?.closest('.say'), null, 'el chat toma el foco'); await A.keyboard.type('hola desde el movil'); await shot(A, 'chat'); await A.tap('.send'); await until(B, () => document.querySelector('.log').textContent.includes('hola desde el movil'), null, 'llega el chat'); await until(A, () => mpw.app.game.ctl.enabled, null, 'vuelve el control'); step('chat');
  await A.tap('.ttop[aria-label=Gestos]'); await A.tap('.emobar > div:nth-child(2)'); assert(!(await A.evaluate(() => mpw.app.hud.emoting))); await A.tap('.ttop[aria-label="Menú"]'); await A.waitForSelector('.view.pause'); await A.tap('.entry'); await until(A, () => !mpw.app.panels.current && mpw.app.game.ctl.enabled, null, 'continuar'); step('gestos y menú');
  await A.tap('.roomtag button'); await A.waitForSelector('.view.modes'); await A.tap('.bigbar .slot:nth-child(4)'); await shot(A, 'selector'); await A.tap('.info .alt'); await until(A, () => mpw.app.playing && mpw.app.game.room.mode === 'spleef', null, 'sala de Spleef'); const room = await A.evaluate(() => mpw.app.game.room.code);
  await B.tap('.roomtag button'); await B.fill('.open .codeform input', room); await B.tap('.open .codeform button'); await until(B, () => mpw.app.playing && mpw.app.game.room.mode === 'spleef', null, 'Movil_B entra con el código'); await shot(A, 'espera'); await A.tap('.roomtag .go'); for (const p of [A, B]) await until(p, () => mpw.app.game.state === 'playing', null, 'empieza'); step('sala privada, código y empezar');
  await A.waitForTimeout(3300); await shot(A, 'spleef'); await A.evaluate(() => { mpw.app.game.ctl.pitch = -1.54; }); const cell = await A.evaluate(() => { const q = mpw.app.game.b; return [Math.floor(q.x), Math.floor(q.y - 0.1), Math.floor(q.z)]; }); await A.f.down(1, W * 0.6, 150);
  await until(B, ([x, y, z]) => mpw.app.game.world.get(x, y, z) === 0, cell, 'mantener el dedo rompe el bloque'); await A.f.up(1); assert(!(await st(A)).left); step('mantener pulsado rompe y el otro lo ve');
  await A.setViewportSize({ width: 412, height: 839 }); await A.waitForTimeout(600); await shot(A, 'vertical'); const over = await A.evaluate(() => { const r = [...document.querySelectorAll('.tbtn,.ttop,.hotbar .slot')].map((e) => e.getBoundingClientRect()).filter((q) => q.width); return r.filter((q) => q.left < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1).length; }); assert.equal(over, 0); step('en vertical caben todos los botones');
  assert.deepEqual(errors, []); step('sin errores en consola');
} catch (e) { code = 1; console.error('✗', e.message); console.error(errors.join('\n')); let i = 0; for (const p of pages) await shot(p, 'fallo' + i++).catch(() => {}); }
await b.close(); srv.kill(); await new Promise((r) => srv.once('exit', r)); rmSync(dir, { recursive: true, force: true }); process.exit(code);
