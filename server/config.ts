const env = process.env;
export const config = {
  port: Number(env.PORT ?? 8080),
  /** Sin DATABASE_URL se usa PGlite (Postgres embebido) en ./data: solo para desarrollo. */
  // Neon ofrece copiarla como `psql 'postgresql://…'`: se acepta también así.
  databaseUrl: /postgres(?:ql)?:\/\/[^\s'"]+/.exec(env.DATABASE_URL ?? '')?.[0] ?? (env.DATABASE_URL ?? '').trim(),
  dataDir: env.DATA_DIR ?? './data/pg',
  production: env.NODE_ENV === 'production',
  /** Render, Fly y similares ponen la IP real en X-Forwarded-For. */
  trustProxy: env.TRUST_PROXY === '1' || !!env.RENDER,
  maxConnections: Number(env.MAX_CONNECTIONS ?? 200),
  maxPerIp: Number(env.MAX_PER_IP ?? (env.TEST_MODE === '1' ? 500 : 20)),
  lobbySize: Number(env.LOBBY_SIZE ?? 50),
  /** Acelera las cuentas atrás y desactiva el límite de altas. Solo para pruebas automáticas. */
  test: env.TEST_MODE === '1' && env.NODE_ENV !== 'production',
};
