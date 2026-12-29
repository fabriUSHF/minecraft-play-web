import { mkdirSync, readFileSync } from 'node:fs';
import { config } from './config.ts';

type Row = Record<string, any>;
export type Query = <T extends Row = Row>(sql: string, params?: unknown[]) => Promise<T[]>;
export interface Db { q: Query; tx<T>(fn: (q: Query) => Promise<T>): Promise<T>; close(): Promise<void> }

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** Mismo SQL en ambos motores: Postgres real en producción, PGlite en local y en pruebas. */
export async function openDb(url = config.databaseUrl, dir: string | null = config.dataDir): Promise<Db> {
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
    pool.on('error', (e) => console.error('[db]', e.message));
    await pool.query(schema);
    return {
      q: async (sql, p) => (await pool.query(sql, p as any[])).rows,
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('begin');
          const out = await fn(async (sql, p) => (await c.query(sql, p as any[])).rows);
          await c.query('commit');
          return out;
        } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
      },
      close: () => pool.end(),
    };
  }
  if (config.production) throw new Error('Falta DATABASE_URL: en producción hace falta un Postgres externo.');
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dir, { recursive: true });
  const db = dir ? new PGlite(dir) : new PGlite();
  await db.exec(schema);
  return {
    q: async (sql, p) => (await db.query(sql, p as any[])).rows as any[],
    tx: (fn) => db.transaction((t) => fn(async (sql, p) => (await t.query(sql, p as any[])).rows as any[])) as Promise<any>,
    close: () => db.close(),
  };
}
