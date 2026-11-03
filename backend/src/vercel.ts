/**
 * Entrada da Vercel (função serverless). Só o modo demonstração roda aqui:
 * a API completa precisa de processo contínuo (worker) e do servidor de
 * mídia RTMP/SRT, que a Vercel não oferece. Ver docs/06-deploy.md.
 */
import { accessSync, constants, copyFileSync, chmodSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { loadConfig } from './config.js';
import { HttpError } from './context.js';
import { registerDemo } from './demo/routes.js';

const here = import.meta.dirname;
const cfg = loadConfig();

/** O binário empacotado precisa ser executável; se não for, copia para /tmp. */
function ffmpegBinary(): string {
  const bundled = path.join(here, 'bin', 'ffmpeg');
  try {
    accessSync(bundled, constants.X_OK);
    return bundled;
  } catch {
    const tmp = path.join(os.tmpdir(), 'ffmpeg');
    try {
      accessSync(tmp, constants.X_OK);
    } catch {
      copyFileSync(bundled, tmp);
      chmodSync(tmp, 0o755);
    }
    return tmp;
  }
}

const app = Fastify({ logger: true, trustProxy: true, routerOptions: { maxParamLength: 1024 } });
app.setErrorHandler((err, req, reply) => {
  if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.message, ...err.extra });
  if (err instanceof ZodError) return reply.code(400).send({ error: 'dados inválidos' });
  req.log.error(err);
  return reply.code(500).send({ error: 'erro interno' });
});
app.get('/', async (_req, reply) => reply.redirect('/demo', 302));
app.get('/health', async () => ({ ok: true, mode: 'demo' }));
registerDemo(app, {
  assetsDir: path.join(here, 'demo-assets'),
  workDir: os.tmpdir(),
  tools: { ffmpegPath: ffmpegBinary(), ffprobePath: 'ffprobe-indisponivel' },
  secret: cfg.authSecret,
});

const ready = app.ready();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ready;
  app.server.emit('request', req, res);
}
