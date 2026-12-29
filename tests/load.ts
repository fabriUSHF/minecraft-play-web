// Prueba de carga con clientes automáticos contra un servidor en marcha.
// Uso: node tests/load.ts http://localhost:8080 30 20      (dirección, jugadores, segundos). El servidor necesita TRUST_PROXY=1.
import WebSocket from 'ws';
import { inflateRawSync } from 'node:zlib';
import { decodeSnap, encodeMove, F, type S2C } from '../shared/protocol.ts';
const [url = 'http://localhost:8080', n = '30', secs = '20'] = process.argv.slice(2), N = +n, tag = Math.random().toString(36).slice(2, 6), rtts: number[] = [], gaps: number[] = []; let bytes = 0, tps = 0, bad = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function player(i: number) {
  const name = `c${tag}_${i}`, h = { origin: url, 'content-type': 'application/json', 'x-forwarded-for': `10.0.${i >> 8}.${i & 255}` }, t0 = Date.now(), r = await fetch(url + '/api/register', { method: 'POST', headers: h, body: JSON.stringify({ name, pass: 'secreto1' }) }); if (r.status !== 201) { bad++; console.log(await r.text()); return; } const reg = Date.now() - t0;
  const ws = new WebSocket(url.replace('http', 'ws') + '/ws', { headers: { cookie: r.headers.get('set-cookie')!.split(';')[0]!, origin: url, 'x-forwarded-for': h['x-forwarded-for'] } }); let seq = 0, x = 0, y = 0, z = 0, on = false, last = 0; const sent = new Map<number, number>();
  ws.on('message', (d: Buffer, bin) => { bytes += d.length; if (bin) { if (d[0] === 3) { inflateRawSync(d.subarray(1)); on = true; } else { decodeSnap(new Uint8Array(d).buffer); const q = Date.now(); if (last) gaps.push(q - last); last = q; } return; } const m = JSON.parse(d.toString()) as S2C; if (m.t === 'tp') { ({ seq, x, y, z } = m); if (on) tps++; } if (m.t === 'pong') rtts.push(Date.now() - sent.get(m.n)!); });
  ws.on('error', () => bad++); while (!on) await sleep(20); await sleep(300); const cx = x, end = Date.now() + +secs * 1000; let k = 0;
  while (Date.now() < end) { await sleep(50); k++; x = cx + Math.sin(k / 16 + i) * 1.2 - Math.sin(i) * 1.2; ws.send(encodeMove({ seq, x, y, z, yaw: k / 10, pitch: 0, flags: F.GROUND, slot: 0 })); if (k % 20 === 0) { sent.set(k, Date.now()); ws.send(JSON.stringify({ t: 'ping', n: k })); } }
  ws.close(); return reg;
}
const regs = (await Promise.all(Array.from({ length: N }, async (_, i) => { await sleep(i * 250); return player(i); }))).filter((q) => q !== undefined) as number[], pc = (a: number[], p: number) => a.sort((x, y) => x - y)[Math.floor(a.length * p)] ?? NaN;
console.log(JSON.stringify({ jugadores: regs.length, fallos: bad, registroP95: pc(regs, 0.95), latenciaP50: pc(rtts, 0.5), latenciaP95: pc(rtts, 0.95), instantaneaP95: pc(gaps, 0.95), correcciones: tps, kBporJugadorSeg: +(bytes / 1024 / N / +secs).toFixed(1) }));
