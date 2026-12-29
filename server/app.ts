import { createServer, type Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { Accounts } from './accounts.ts';
import { config } from './config.ts';
import type { Db } from './db.ts';
import { Web, clientIp, sameOrigin, sessionToken } from './http.ts';
import { Hub } from './hub.ts';

export interface App { server: Server; hub: Hub; acc: Accounts; close(): Promise<void> }
export function createApp(db: Db): App {
  const acc = new Accounts(db), hub = new Hub(acc), web = new Web(acc, hub, fileURLToPath(new URL('../dist', import.meta.url)));
  const server = createServer((q, r) => { web.handle(q, r).catch((e) => { if (!(e instanceof URIError)) console.error('[http]', e); if (!r.headersSent) r.writeHead(e instanceof URIError ? 400 : 500); r.end(); }); });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const perIp = new Map<string, number>(), alive = new WeakSet<WebSocket>();
  server.on('upgrade', async (req, sock, head) => {
    const no = (code: string) => { sock.write(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`); sock.destroy(); };
    sock.on('error', () => sock.destroy());
    try {
      if (new URL(req.url ?? '', 'http://x').pathname !== '/ws') return no('404 Not Found');
      if (!sameOrigin(req)) return no('403 Forbidden');
      const ip = clientIp(req); if (wss.clients.size >= config.maxConnections || (perIp.get(ip) ?? 0) >= config.maxPerIp) return no('503 Service Unavailable');
      const id = await acc.bySession(sessionToken(req)), me = id ? await acc.me(id) : null; if (!me) return no('401 Unauthorized');
      wss.handleUpgrade(req, sock, head, (ws) => {
        perIp.set(ip, (perIp.get(ip) ?? 0) + 1); ws.on('close', () => { const n = (perIp.get(ip) ?? 1) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); });
        alive.add(ws); ws.on('pong', () => alive.add(ws)); hub.connect(ws, me);
      });
    } catch (e) { console.error('[upgrade]', e); no('500 Internal Server Error'); }
  });
  // Detecta conexiones muertas: sin respuesta en 15 s se cierran y empieza el margen de reconexión.
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!alive.has(ws)) { ws.terminate(); continue; } alive.delete(ws); ws.ping(); } }, 15_000);
  return { server, hub, acc, async close() { clearInterval(beat); await hub.stop(); wss.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); await db.close(); } };
}
