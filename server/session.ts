import type { WebSocket } from 'ws';
import type { Me, S2C } from '../shared/protocol.ts';
import { Bucket } from './limits.ts';
import type { Player } from './player.ts';
import type { Party } from './hub.ts';

/** Una cuenta conectada (o en periodo de gracia tras perder la conexión). */
export class Session {
  me: Me;
  ws: WebSocket | null = null;
  player: Player | null = null;
  party: Party | null = null;
  partyInvites = new Set<Party>();
  lostAt = 0;
  readonly msgs = new Bucket(90, 200);
  readonly chat = new Bucket(0.7, 5);
  readonly social = new Bucket(0.4, 8);
  readonly heavy = new Bucket(1, 6);
  lastChat = '';
  /** Nombres en minúsculas de sus amigos, para avisar de cambios de presencia. */
  friendNames: Set<string> | null = null;
  /** Mensajes descartados por exceso; demasiados cierran la conexión. */
  dropped = 0;
  constructor(me: Me) { this.me = me; }
  get uid() { return this.me.id; }
  get name() { return this.me.name; }
  get online() { return this.ws !== null; }
  send(m: S2C) { this.raw(JSON.stringify(m)); }
  raw(d: string | Uint8Array) { if (this.ws && this.ws.readyState === 1) this.ws.send(d); }
  /** Las instantáneas se descartan si el cliente no da abasto; el estado siguiente las sustituye. */
  snap(d: Uint8Array) { if (this.ws && this.ws.readyState === 1 && this.ws.bufferedAmount < 64_000) this.ws.send(d); }
}
