import { createApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';

const app = createApp(await openDb());
app.server.listen(config.port, '0.0.0.0', () => console.log(`Minecraft Play Web en http://localhost:${config.port} · base de datos: ${config.databaseUrl ? 'Postgres' : 'PGlite local'}`));
let closing = false;
const stop = () => { if (closing) return; closing = true; app.close().finally(() => process.exit(0)); setTimeout(() => process.exit(1), 20_000).unref(); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
process.on('unhandledRejection', (e) => console.error('[promesa]', e));
