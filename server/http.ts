import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, relative } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { SESSION_DAYS, UserError, type Accounts } from './accounts.ts';
import { config } from './config.ts';
import type { Hub } from './hub.ts';
import { KeyedLimiter } from './limits.ts';

const COOKIE = 'mpw_session';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const HEADERS = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
};
interface Asset { raw: Buffer; br?: Buffer; gz?: Buffer; type: string; etag: string; immutable: boolean }

export const clientIp = (req: IncomingMessage) => (config.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',')[0]!.trim()) || req.socket.remoteAddress || '?';
export function sessionToken(req: IncomingMessage) { return /(?:^|;\s*)mpw_session=([\w-]{20,100})/.exec(req.headers.cookie ?? '')?.[1]; }
/** Rechaza peticiones que vengan de otra web (CSRF y secuestro de WebSocket). */
export function sameOrigin(req: IncomingMessage) { const o = req.headers.origin; if (!o) return false; try { return new URL(o).host === req.headers.host; } catch { return false; } }

export class Web {
  private files = new Map<string, Asset>(); private acc: Accounts; private hub: Hub;
  private login = new KeyedLimiter(12 / 60, 12); private signup = new KeyedLimiter(8 / 600, config.test ? 1000 : 8); private api = new KeyedLimiter(8, 40); private perUser = new KeyedLimiter(6 / 60, 8);
  constructor(acc: Accounts, hub: Hub, dist: string) {
    this.acc = acc; this.hub = hub;
    if (!existsSync(dist)) return;
    // Todo en memoria y ya comprimido: el plan gratuito tiene muy poca CPU.
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else { const raw = readFileSync(p), ext = extname(p), text = /\.(html|js|css|svg|json|webmanifest)$/.test(ext); this.files.set('/' + relative(dist, p).replaceAll('\\', '/'), { raw, type: TYPES[ext] ?? 'application/octet-stream', immutable: p.includes('assets'), etag: `"${createHash('sha1').update(raw).digest('base64url')}"`, ...(text ? { br: brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }), gz: gzipSync(raw) } : {}) }); } } };
    walk(dist);
  }
  get ready() { return this.files.has('/index.html'); }

  async handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://x'), path = decodeURIComponent(url.pathname);
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    if (path === '/healthz') { json(res, 200, { ok: true, online: this.hub.online, rooms: this.hub.rooms.size }); return; }
    if (path.startsWith('/api/')) {
      try { await this.route(req, res, path.slice(5), url); } catch (e) { if (e instanceof UserError) json(res, e.status, { error: e.message }); else { console.error('[api]', e); json(res, 500, { error: 'Algo ha fallado en el servidor.' }); } }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    const f = this.files.get(path === '/' ? '/index.html' : path) ?? (extname(path) ? undefined : this.files.get('/index.html'));
    if (!f) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end(this.ready ? 'No encontrado' : 'Falta compilar el cliente: npm run build'); return; }
    res.setHeader('etag', f.etag); res.setHeader('cache-control', f.immutable ? 'public, max-age=31536000, immutable' : 'no-cache'); res.setHeader('vary', 'accept-encoding');
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304).end(); return; }
    const enc = String(req.headers['accept-encoding'] ?? ''), body = f.br && enc.includes('br') ? f.br : f.gz && enc.includes('gzip') ? f.gz : f.raw;
    if (body !== f.raw) res.setHeader('content-encoding', body === f.br ? 'br' : 'gzip');
    res.writeHead(200, { 'content-type': f.type, 'content-length': body.length }).end(req.method === 'HEAD' ? undefined : body);
  }

  private async route(req: IncomingMessage, res: ServerResponse, path: string, url: URL) {
    const ip = clientIp(req), post = req.method === 'POST'; if (!this.api.take(ip)) throw new UserError('Demasiadas peticiones. Espera unos segundos.', 429);
    let body: Record<string, unknown> = {};
    if (post) { if (!sameOrigin(req)) throw new UserError('Origen no permitido.', 403); body = await readJson(req); }
    const cookie = (token: string, age: number) => res.setHeader('set-cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.production ? '; Secure' : ''}`);
    const auth = async () => { const id = await this.acc.bySession(sessionToken(req)), me = id ? await this.acc.me(id) : null; if (!me) throw new UserError('Inicia sesión para continuar.', 401); return me; };
    const key = `${req.method} ${path.split('/')[0]}`;
    switch (key) {
      case 'POST register': { if (!this.signup.take(ip)) throw new UserError('Demasiadas cuentas nuevas desde tu red. Espera unos minutos.', 429); const r = await this.acc.register(body.name, body.pass); cookie(r.token, SESSION_DAYS * 86400); return json(res, 201, { me: r.me }); }
      case 'POST login': { if (!this.login.take(ip) || !this.perUser.take(String(body.name).toLowerCase().slice(0, 20))) throw new UserError('Demasiados intentos. Espera un minuto.', 429); const r = await this.acc.login(body.name, body.pass); cookie(r.token, SESSION_DAYS * 86400); return json(res, 200, { me: r.me }); }
      case 'POST logout': { const t = sessionToken(req); if (t) { const id = await this.acc.bySession(t); await this.acc.logout(t); if (id) this.hub.kick(id); } cookie('', 0); return json(res, 200, {}); }
      case 'GET me': return json(res, 200, { me: await auth().catch((e) => { if (e instanceof UserError) return null; throw e; }) });
      case 'POST look': { const me = await auth(), look = await this.acc.setLook(me, body.look); this.hub.lookChanged(me.id, look); return json(res, 200, { look }); }
      case 'POST buy': { const me = await auth(), r = await this.acc.buy(me.id, String(body.kind), String(body.id)); this.hub.bought(me.id, r.coins, r.item); return json(res, 200, r); }
      case 'GET profile': await auth(); return json(res, 200, await this.acc.profile(path.split('/')[1] ?? ''));
      case 'GET top': await auth(); return json(res, 200, { rows: await this.acc.leaderboard(path.split('/')[1] ?? url.searchParams.get('k') ?? 'xp') });
      default: throw new UserError('Ruta desconocida.', 404);
    }
  }
}
function json(res: ServerResponse, code: number, data: unknown) { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data)); }
async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw new UserError('Formato no admitido.', 415);
  let n = 0; const parts: Buffer[] = []; for await (const c of req) { n += (c as Buffer).length; if (n > 8192) throw new UserError('Petición demasiado grande.', 413); parts.push(c as Buffer); }
  try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* abajo */ } throw new UserError('JSON no válido.');
}
