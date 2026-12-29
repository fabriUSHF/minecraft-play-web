import { decodeSnap, encodeMove, type C2S, type MoveMsg, type S2C, type Snap } from '../../shared/protocol.ts';

export class ApiError extends Error { readonly status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  let r: Response; try { r = await fetch('/api/' + path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new ApiError('No hay conexión con el servidor.', 0); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new ApiError(d.error ?? 'Algo ha fallado en el servidor.', r.status); return d as T;
}
async function inflate(b: Uint8Array): Promise<Uint8Array> { const s = new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }

export interface NetEvents { msg(m: S2C): void; snap(t: number, l: Snap[]): void; world(d: Uint8Array): void; status(s: 'open' | 'lost' | 'closed', why?: string): void }
/** Conexión con reconexión automática. El orden de los mensajes se respeta aunque el mundo tarde en descomprimirse. */
export class Net {
  private ws: WebSocket | null = null; private ev: NetEvents; private tries = 0; private stop = false; private chain: Promise<void> = Promise.resolve(); private busy = 0; rtt = 0; private pings = new Map<number, number>(); private n = 0; private timer = 0;
  constructor(ev: NetEvents) { this.ev = ev; }
  open() {
    this.stop = false; clearTimeout(this.timer); const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); this.ws = ws; ws.binaryType = 'arraybuffer'; this.chain = Promise.resolve(); this.busy = 0;
    ws.onopen = () => { this.tries = 0; this.ev.status('open'); };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return; const run = () => { if (this.ws !== ws) return; if (typeof e.data === 'string') { const m = JSON.parse(e.data) as S2C; if (m.t === 'pong') { const t = this.pings.get(m.n); if (t) { this.rtt = performance.now() - t; this.pings.delete(m.n); } } this.ev.msg(m); } else { const s = decodeSnap(e.data); this.ev.snap(s.time, s.list); } };
      if (typeof e.data !== 'string') { const u = new Uint8Array(e.data); if (u[0] === 3) { const p = inflate(u.subarray(1)); this.busy++; this.chain = this.chain.then(() => p).then((d) => { if (this.ws === ws) { this.busy--; this.ev.world(d); } }).catch((err) => { console.error(err); ws.close(); }); return; } }
      if (this.busy) this.chain = this.chain.then(run); else run();
    };
    ws.onclose = (e) => { if (this.ws !== ws) return; this.ws = null; if (this.stop || e.code === 4001 || e.code === 4003) { this.ev.status('closed', e.code === 4001 ? 'Has entrado desde otra ventana.' : undefined); return; } this.tries++; this.ev.status('lost'); this.timer = window.setTimeout(() => this.check(), Math.min(8000, 500 * 2 ** Math.min(4, this.tries))); };
  }
  /** Antes de reintentar comprueba que la sesión siga siendo válida. */
  private async check() { if (this.stop) return; try { const r = await api('me'); if (!r.me) { this.ev.status('closed', 'Tu sesión ha caducado.'); return; } } catch { /* el servidor aún no responde */ } this.open(); }
  close() { this.stop = true; clearTimeout(this.timer); this.ws?.close(); this.ws = null; }
  get up() { return this.ws?.readyState === 1; }
  send(m: C2S) { if (this.up) this.ws!.send(JSON.stringify(m)); }
  move(m: MoveMsg) { if (this.up && this.ws!.bufferedAmount < 20000) this.ws!.send(encodeMove(m)); }
  ping() { this.pings.set(++this.n, performance.now()); if (this.pings.size > 10) this.pings.clear(); this.send({ t: 'ping', n: this.n }); }
}
