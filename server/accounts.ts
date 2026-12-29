import type { SoloState } from './room.ts';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cleanLook, cosmetic, defaultLook, type Look } from '../shared/cosmetics.ts';
import { MODES, PARKOUR_COURSES } from '../shared/modes.ts';
import type { FriendRow, Me } from '../shared/protocol.ts';
import type { Db } from './db.ts';

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const SESSION_DAYS = 30;

/** Error con mensaje apto para mostrar al jugador. */
export class UserError extends Error { readonly status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }

export interface MatchRow { uid: number; place: number; won: boolean; kills: number; deaths: number; score: string; coins: number }

export class Accounts {
  readonly db: Db;
  constructor(db: Db) { this.db = db; }

  async register(name: unknown, pass: unknown): Promise<{ me: Me; token: string }> {
    if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new UserError('El nombre debe tener de 3 a 16 letras, números o guiones bajos.');
    if (typeof pass !== 'string' || pass.length < 6 || pass.length > 100) throw new UserError('La contraseña debe tener al menos 6 caracteres.');
    const salt = randomBytes(16), hash = await kdf(pass, salt, 32);
    const seed = parseInt(sha(name).slice(0, 6), 16);
    const rows = await this.db.q('insert into users(name, name_key, pass, look) values ($1,$2,$3,$4) on conflict (name_key) do nothing returning id',
      [name, name.toLowerCase(), `${salt.toString('hex')}:${hash.toString('hex')}`, JSON.stringify(defaultLook(seed))]);
    if (!rows[0]) throw new UserError('Ese nombre ya está en uso.', 409);
    return this.open(rows[0].id);
  }
  async login(name: unknown, pass: unknown): Promise<{ me: Me; token: string }> {
    if (typeof name !== 'string' || typeof pass !== 'string' || pass.length > 100) throw new UserError('Faltan el nombre o la contraseña.');
    const [u] = await this.db.q('select id, pass from users where name_key=$1', [name.toLowerCase()]);
    // Se calcula el hash aunque el usuario no exista para no revelar qué nombres están registrados.
    const [salt, want] = (u?.pass ?? `${'00'.repeat(16)}:${'00'.repeat(32)}`).split(':');
    const got = await kdf(pass, Buffer.from(salt, 'hex'), 32);
    if (!timingSafeEqual(got, Buffer.from(want, 'hex')) || !u) throw new UserError('Nombre o contraseña incorrectos.', 401);
    return this.open(u.id);
  }
  private async open(uid: number) {
    const token = randomBytes(32).toString('base64url');
    await this.db.q('delete from sessions where expires_at < now()');
    await this.db.q(`insert into sessions(token_hash, user_id, expires_at) values ($1,$2, now() + interval '${SESSION_DAYS} days')`, [sha(token), uid]);
    return { me: (await this.me(uid))!, token };
  }
  async bySession(token: string | undefined): Promise<number | null> {
    if (!token) return null;
    const [s] = await this.db.q('select user_id from sessions where token_hash=$1 and expires_at > now()', [sha(token)]);
    return s?.user_id ?? null;
  }
  logout(token: string) { return this.db.q('delete from sessions where token_hash=$1', [sha(token)]); }

  async me(uid: number): Promise<Me | null> {
    const [u] = await this.db.q('select u.id, u.name, u.coins, u.xp, u.look, u.created_at, w.day from users u left join worlds w on w.user_id = u.id where u.id=$1', [uid]);
    if (!u) return null;
    const own = await this.db.q('select item from owned where user_id=$1', [uid]);
    return { id: u.id, name: u.name, coins: u.coins, xp: u.xp, look: u.look, owned: own.map((o) => o.item), created: new Date(u.created_at).toISOString(), solo: u.day ?? 0 };
  }
  // --- Mundo de Supervivencia: uno por cuenta. ---
  async world(uid: number): Promise<{ data: Uint8Array; state: SoloState; nether: Uint8Array | null } | null> { const [w] = await this.db.q('select data, state, nether from worlds where user_id=$1', [uid]); return w ? { data: w.data, state: w.state, nether: w.nether ?? null } : null; }
  /** Sin `data` o sin `nether` (undefined) se conservan los que hay; `nether` null borra el de un mundo anterior. */
  async saveWorld(uid: number, data: Uint8Array | null, state: string, day: number, nether?: Uint8Array | null) {
    const keep = nether === undefined;
    if (data) await this.db.q('insert into worlds(user_id, data, state, day, best, nether) values ($1,$2,$3,$4,$4,$5) on conflict (user_id) do update set data=excluded.data, state=excluded.state, day=excluded.day, best=greatest(worlds.best, excluded.day), nether=case when $6::boolean then worlds.nether else excluded.nether end, updated_at=now()', [uid, data, state, day, nether ?? null, keep]);
    else await this.db.q('update worlds set state=$2, day=$3, best=greatest(best, $3), nether=case when $5::boolean then nether else $4::bytea end, updated_at=now() where user_id=$1', [uid, state, day, nether ?? null, keep]);
  }
  /** Premio de un logro. Queda anotado en la cuenta, así que empezar otro mundo no lo vuelve a pagar. */
  goal(uid: number, id: string, coins: number): Promise<number | null> {
    return this.db.tx(async (q) => {
      const got = await q('insert into owned(user_id, item) values ($1,$2) on conflict do nothing returning item', [uid, 'goal:' + id]); if (!got[0]) return null;
      const [u] = await q('update users set coins = coins + $1, xp = xp + $1 where id=$2 returning coins', [coins, uid]); return u?.coins ?? null;
    });
  }
  async setLook(me: Me, raw: unknown): Promise<Look> {
    const look = cleanLook(raw, me.look, new Set(me.owned));
    await this.db.q('update users set look=$1 where id=$2', [JSON.stringify(look), me.id]);
    return look;
  }
  /** Compra atómica: o se cobra y se entrega, o no pasa nada. */
  buy(uid: number, kind: string, id: string): Promise<{ coins: number; item: string }> {
    const c = cosmetic(kind, id);
    if (!c) throw new UserError('Ese artículo no existe.');
    const item = `${kind}:${id}`;
    return this.db.tx(async (q) => {
      const got = await q('insert into owned(user_id, item) values ($1,$2) on conflict do nothing returning item', [uid, item]);
      if (!got[0]) throw new UserError('Ya lo tienes.');
      const [u] = await q('update users set coins = coins - $1 where id=$2 and coins >= $1 returning coins', [c.price, uid]);
      if (!u) throw new UserError('No tienes monedas suficientes.');
      return { coins: u.coins, item };
    });
  }
  /** Cofre diario: una vez cada 20 horas. */
  async daily(uid: number): Promise<{ coins: number; got: number } | { wait: number }> {
    const got = 40 + Math.floor(Math.random() * 61);
    const [u] = await this.db.q(`update users set coins = coins + $1, daily_at = now() where id=$2 and (daily_at is null or daily_at < now() - interval '20 hours') returning coins`, [got, uid]);
    if (u) return { coins: u.coins, got };
    const [w] = await this.db.q(`select extract(epoch from daily_at + interval '20 hours' - now()) as s from users where id=$1`, [uid]);
    return { wait: Math.max(0, Number(w?.s ?? 0)) };
  }

  /** Guarda la partida y paga. La clave (partida, jugador) impide cobrar dos veces. */
  saveMatch(id: string, mode: string, seconds: number, rows: MatchRow[]): Promise<Map<number, { coins: number; xp: number }>> {
    return this.db.tx(async (q) => {
      const out = new Map<number, { coins: number; xp: number }>();
      const [m] = await q('insert into matches(id, mode, players, seconds) values ($1,$2,$3,$4) on conflict do nothing returning id', [id, mode, rows.length, seconds]);
      if (!m) return out;
      for (const r of rows) {
        await q('insert into match_players(match_id, user_id, place, won, kills, deaths, score, coins) values ($1,$2,$3,$4,$5,$6,$7,$8)', [id, r.uid, r.place, r.won, r.kills, r.deaths, r.score, r.coins]);
        await q(`insert into stats(user_id, mode, played, wins, kills, deaths) values ($1,$2,1,$3,$4,$5)
          on conflict (user_id, mode) do update set played = stats.played + 1, wins = stats.wins + excluded.wins, kills = stats.kills + excluded.kills, deaths = stats.deaths + excluded.deaths`, [r.uid, mode, r.won ? 1 : 0, r.kills, r.deaths]);
        const [u] = await q('update users set coins = coins + $1, xp = xp + $2 where id=$3 returning coins, xp', [r.coins, 20 + (r.won ? 60 : 0) + r.kills * 5, r.uid]);
        if (u) out.set(r.uid, u as { coins: number; xp: number });
      }
      return out;
    });
  }
  /** Registra un tiempo de parkour. Solo paga la primera vez que se completa cada circuito. */
  async parkour(uid: number, course: string, ms: number): Promise<{ best: number; record: boolean; first: boolean; coins?: number }> {
    const reward = [60, 120, 250][PARKOUR_COURSES.findIndex((c) => c.id === course)] ?? 0;
    return this.db.tx(async (q) => {
      const ins = await q('insert into parkour(user_id, course, ms) values ($1,$2,$3) on conflict do nothing returning ms', [uid, course, ms]);
      if (ins[0]) {
        const [u] = await q('update users set coins = coins + $1, xp = xp + $1 where id=$2 returning coins', [reward, uid]);
        return { best: ms, record: true, first: true, coins: u?.coins };
      }
      const up = await q('update parkour set ms=$3, at=now() where user_id=$1 and course=$2 and ms > $3 returning ms', [uid, course, ms]);
      if (up[0]) return { best: ms, record: true, first: false };
      const [r] = await q('select ms from parkour where user_id=$1 and course=$2', [uid, course]);
      return { best: r!.ms, record: false, first: false };
    });
  }

  async profile(name: string) {
    const [u] = await this.db.q('select id, name, coins, xp, look, created_at from users where name_key=$1', [name.toLowerCase()]);
    if (!u) throw new UserError('No existe ningún jugador con ese nombre.', 404);
    const [stats, history, parkour, solo] = await Promise.all([
      this.db.q('select mode, played, wins, kills, deaths from stats where user_id=$1', [u.id]),
      this.db.q(`select m.mode, m.players, m.seconds, m.ended_at as at, p.place, p.won, p.kills, p.score, p.coins from match_players p join matches m on m.id = p.match_id where p.user_id=$1 order by m.ended_at desc limit 25`, [u.id]),
      this.db.q('select course, ms from parkour where user_id=$1', [u.id]),
      this.db.q('select day, best from worlds where user_id=$1', [u.id]),
    ]);
    return { name: u.name, xp: u.xp, look: u.look, created: u.created_at, stats, history, parkour, solo: solo[0] ?? null };
  }
  async leaderboard(kind: string) {
    if (PARKOUR_COURSES.some((c) => c.id === kind))
      return this.db.q('select u.name, u.look, p.ms as value from parkour p join users u on u.id = p.user_id where p.course=$1 order by p.ms, p.at limit 50', [kind]);
    if (kind === 'xp') return this.db.q('select name, look, xp as value from users where xp > 0 order by xp desc, id limit 50');
    if (kind === 'solo') return this.db.q('select u.name, u.look, w.best as value from worlds w join users u on u.id = w.user_id where w.best > 1 order by w.best desc, w.updated_at limit 50');
    if (kind === 'wins') return this.db.q('select u.name, u.look, sum(s.wins)::int as value, sum(s.played)::int as played from stats s join users u on u.id = s.user_id group by u.id having sum(s.wins) > 0 order by value desc, played limit 50');
    if (!MODES.some((m) => m.id === kind)) throw new UserError('Clasificación desconocida.', 404);
    return this.db.q('select u.name, u.look, s.wins as value, s.played, s.kills from stats s join users u on u.id = s.user_id where s.mode=$1 and s.wins > 0 order by s.wins desc, s.played limit 50', [kind]);
  }

  // --- Amigos: una fila (a → b) por solicitud; accepted la convierte en amistad mutua. ---
  private async idOf(name: string) {
    const [u] = await this.db.q('select id, name from users where name_key=$1', [name.toLowerCase()]);
    if (!u) throw new UserError('No existe ningún jugador con ese nombre.', 404);
    return u as { id: number; name: string };
  }
  async friends(uid: number): Promise<{ l: Omit<FriendRow, 'online'>[]; inc: string[]; out: string[] }> {
    const rows = await this.db.q(`select f.a, f.accepted, u.name, u.look from friends f join users u on u.id = case when f.a=$1 then f.b else f.a end where f.a=$1 or f.b=$1 order by u.name_key`, [uid]);
    return {
      l: rows.filter((r) => r.accepted).map((r) => ({ name: r.name, look: r.look })),
      inc: rows.filter((r) => !r.accepted && r.a !== uid).map((r) => r.name), out: rows.filter((r) => !r.accepted && r.a === uid).map((r) => r.name),
    };
  }
  async addFriend(uid: number, name: string): Promise<{ id: number; name: string; accepted: boolean }> {
    const o = await this.idOf(name);
    if (o.id === uid) throw new UserError('No puedes añadirte a ti.');
    const back = await this.db.q('update friends set accepted=true where a=$1 and b=$2 returning a', [o.id, uid]);
    if (back[0]) return { ...o, accepted: true };
    const [n] = await this.db.q('select count(*)::int as n from friends where a=$1 or b=$1', [uid]);
    if (n!.n >= 200) throw new UserError('Tu lista de amigos está llena.');
    const ins = await this.db.q('insert into friends(a, b) values ($1,$2) on conflict do nothing returning a', [uid, o.id]);
    if (!ins[0]) throw new UserError('Ya le enviaste una solicitud o ya sois amigos.');
    return { ...o, accepted: false };
  }
  async acceptFriend(uid: number, name: string) {
    const o = await this.idOf(name);
    const r = await this.db.q('update friends set accepted=true where a=$1 and b=$2 and not accepted returning a', [o.id, uid]);
    if (!r[0]) throw new UserError('Esa solicitud ya no existe.');
    return o;
  }
  async removeFriend(uid: number, name: string) {
    const o = await this.idOf(name);
    await this.db.q('delete from friends where (a=$1 and b=$2) or (a=$2 and b=$1)', [uid, o.id]);
    return o;
  }
}
