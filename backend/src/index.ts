import { loadConfig } from './config.js';
import { clipJobHandler } from './jobs/clipWorker.js';
import { purgeExpiredClips } from './jobs/retention.js';
import { MemoryQueue, PostgresQueue, type JobQueue } from './jobs/queue.js';
import { resolveFfmpeg } from './media/ffmpeg.js';
import { createStorage } from './media/storage.js';
import { buildApp } from './server.js';
import { MemoryStore } from './store/memory.js';
import { PostgresStore } from './store/postgres.js';
import type { Store } from './store/types.js';

const cfg = loadConfig();
cfg.ffmpegPath = resolveFfmpeg(cfg.ffmpegPath);
const role = process.env.ROLE ?? 'all'; // api | worker | all

let store: Store;
let queue: JobQueue;
if (cfg.databaseUrl) {
  const pg = PostgresStore.connect(cfg.databaseUrl);
  await pg.migrate();
  store = pg;
  queue = new PostgresQueue(pg.db, { concurrency: cfg.workerConcurrency });
} else {
  console.warn('DATABASE_URL não definido: usando armazenamento em memória (dados somem ao reiniciar)');
  store = new MemoryStore();
  queue = new MemoryQueue(cfg.workerConcurrency, (job, e) => console.error('job falhou', job, e));
}
const storage = createStorage(cfg);
const app = buildApp({ cfg, store, storage, queue, logger: true });

if (role !== 'api') {
  queue.start(clipJobHandler({ store, storage, cfg, log: app.log }));
  // Cortes do grátis vencidos (7 dias): apaga a cada hora.
  const purge = () => purgeExpiredClips(store, storage).then((n) => n && app.log.info({ n }, 'cortes vencidos apagados')).catch((e) => app.log.error(e));
  void purge();
  setInterval(purge, 3600_000).unref();
}
if (role !== 'worker') {
  await app.listen({ port: cfg.port, host: cfg.host });
  console.log(`\n  Lance rodando. No app, use o servidor: ${cfg.publicBaseUrl}\n  (celular e PC na mesma rede Wi-Fi)\n  FFmpeg: ${cfg.ffmpegPath}\n`);
}

const shutdown = async () => {
  await queue.stop();
  await app.close();
  await store.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
