import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Config } from './config.js';
import { registerDemo } from './demo/routes.js';
import { HttpError, type Ctx } from './context.js';
import type { JobQueue } from './jobs/queue.js';
import { LocalStorage, type ObjectStorage } from './media/storage.js';
import { FakeProvider, MercadoPagoProvider, type PaymentProvider } from './payments/provider.js';
import { registerApi } from './routes/api.js';
import { registerPayments } from './routes/payments.js';
import { registerSales } from './routes/sales.js';
import { registerAi } from './routes/ai.js';
import { claudeMatcher, type PlayerMatcher } from './ai/findPlayer.js';
import { registerLocalFiles } from './routes/files.js';
import { registerMediaHooks } from './routes/media.js';
import type { Store } from './store/types.js';
import { registerPages } from './web/pages.js';

export interface AppDeps {
  cfg: Config;
  store: Store;
  storage: ObjectStorage;
  queue: JobQueue;
  logger?: boolean;
  /** Para testes; por padrão Mercado Pago (com token) ou o provedor de teste. */
  paymentProvider?: PaymentProvider;
  /** Para testes; por padrão Claude (com ANTHROPIC_API_KEY) ou desligada. */
  playerMatcher?: PlayerMatcher | null;
}

export function createPaymentProvider(cfg: Config): PaymentProvider {
  return cfg.payments.mpAccessToken ? new MercadoPagoProvider(cfg.payments.mpAccessToken) : new FakeProvider();
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 200 * 1024 * 1024, trustProxy: true, routerOptions: { maxParamLength: 512 } });
  const ctx: Ctx = { cfg: deps.cfg, store: deps.store, storage: deps.storage, queue: deps.queue };

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.message, ...err.extra });
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: 'dados inválidos', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as Error).message });
    req.log.error(err);
    return reply.code(500).send({ error: 'erro interno' });
  });

  // App mobile e páginas web consomem a mesma API.
  app.addHook('onSend', async (req, reply) => {
    reply.header('access-control-allow-origin', '*');
    reply.header('access-control-allow-headers', 'authorization, content-type, x-game-pin');
    reply.header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  });
  app.options('/*', async (_req, reply) => reply.code(204).send());

  registerApi(app, ctx);
  const paymentProvider = deps.paymentProvider ?? createPaymentProvider(deps.cfg);
  registerPayments(app, ctx, paymentProvider);
  registerSales(app, ctx, paymentProvider);
  const ai = deps.cfg.ai;
  registerAi(app, ctx, deps.playerMatcher !== undefined ? deps.playerMatcher : ai.anthropicApiKey ? claudeMatcher(ai.anthropicApiKey, ai.model) : null);
  registerMediaHooks(app, ctx);
  registerPages(app, ctx);
  if (deps.storage instanceof LocalStorage) registerLocalFiles(app, deps.storage);
  if (deps.cfg.demo.enabled) {
    registerDemo(app, {
      assetsDir: path.resolve(deps.cfg.demo.assetsDir),
      workDir: os.tmpdir(),
      tools: { ffmpegPath: deps.cfg.ffmpegPath, ffprobePath: deps.cfg.ffprobePath },
      secret: deps.cfg.authSecret,
    });
  }
  return app;
}
