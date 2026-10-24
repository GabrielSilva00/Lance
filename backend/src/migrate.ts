import { loadConfig } from './config.js';
import { PostgresStore } from './store/postgres.js';

const cfg = loadConfig();
if (!cfg.databaseUrl) throw new Error('defina DATABASE_URL');
const store = PostgresStore.connect(cfg.databaseUrl);
await store.migrate();
await store.close();
console.log('migrações aplicadas');
