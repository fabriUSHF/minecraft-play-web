// Fotografía cada mapa con el motor del juego y guarda las imágenes del selector.
// Uso: npm run build && npm run thumbs   (necesita Playwright y ffmpeg o Python con Pillow)
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const web = createServer(async (q, r) => { const p = new URL(q.url, 'http://x').pathname; try { const f = await readFile('dist' + (p === '/' ? '/index.html' : p)); r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'text/html' }).end(f); } catch { r.writeHead(p.startsWith('/api') ? 200 : 404, { 'content-type': 'application/json' }).end('{"me":null}'); } });
await new Promise((r) => web.listen(0, r)); const url = `http://localhost:${web.address().port}/?debug`, out = 'client/public/thumbs', tmp = process.env.TMPDIR ?? '/tmp'; await mkdir(out, { recursive: true });
const FN = { bedwars: 'bedwarsMap', skywars: 'skywarsMap', tntrun: 'tntrunMap', spleef: 'spleefMap', build: 'buildMap', parkour: 'parkourMap', murder: 'murderMap', bridge: 'bridgeMap', survival: 'survivalMap', oneblock: 'oneblockMap', solo: 'wildMap' };
// Encuadres propios donde la vista de espectador no luce; el resto usa la del mapa. [x, y, z, mirando a x, y, z]
const CAM = { murder: [30.5, 15.5, 27.5, 42, 8.5, 38], oneblock: [51.6, 32.6, 51.2, 48.5, 30.6, 48.5] };
const only = process.argv.slice(2), jobs = Object.keys(FN).filter((k) => !only.length || only.includes(k));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await Promise.all([0, 1, 2].map(async () => {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); await p.goto(url); await p.waitForSelector('#title form'); await p.addStyleTag({ content: '#ui{display:none!important}' });
  for (let k; (k = jobs.shift());) {
    await p.evaluate(async ([k, fn, cam]) => { const M = await mpw.maps(), m = M[fn](k === 'oneblock' ? 1 : 7), v = mpw.app.game.view; mpw.app.free = true; localStorage.setItem('mpw.settings', JSON.stringify({ dist: 12 })); v.load(m.world.orient(), m.env); v.setLabels([]); const [x, y, z, yaw, pitch] = m.view; v.cam.position.set(x, y, z); v.cam.rotation.set(pitch, yaw, 0, 'YXZ'); if (cam) { v.cam.position.set(cam[0], cam[1], cam[2]); v.cam.lookAt(cam[3], cam[4], cam[5]); } v.cam.setViewOffset(1280, 720, -70, 0, 1280, 720); /* deja sitio al texto de la izquierda */ }, [k, FN[k], CAM[k]]);
    await p.waitForFunction(() => mpw.app.game.view.pending === 0, null, { timeout: 40000 }); await p.waitForTimeout(500); const f = `${tmp}/thumb-${k}.png`; await p.screenshot({ path: f });
    execFileSync('python3', ['-c', `from PIL import Image; Image.open('${f}').convert('RGB').save('${out}/${k}.webp', quality=74, method=6)`]); console.log(k);
  }
})); await b.close(); web.close();
