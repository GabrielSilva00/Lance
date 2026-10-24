/**
 * Webhooks do servidor de mídia (MediaMTX):
 * - authHTTPAddress → /internal/media/auth (publicar exige a chave do jogo)
 * - runOnReady / runOnNotReady → /internal/media/ready e /notready
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { hashPin, HttpError, type Ctx } from '../context.js';
import { safeEqual } from '../domain/ids.js';
import { WORKER_MEDIA_USER } from '../jobs/clipWorker.js';

const authBody = z.object({
  user: z.string().optional().default(''),
  password: z.string().optional().default(''),
  action: z.string(),
  path: z.string().optional().default(''),
  protocol: z.string().optional(),
  query: z.string().optional().default(''),
  ip: z.string().optional(),
});

function gameIdFromPath(p: string): string | null {
  const m = /^g\/([A-Za-z0-9_-]{6,32})$/.exec(p);
  return m?.[1] ?? null;
}

export function registerMediaHooks(app: FastifyInstance, ctx: Ctx) {
  const { store, cfg } = ctx;

  function checkSecret(req: FastifyRequest) {
    const s = (req.query as Record<string, string | undefined>).secret ?? req.headers['x-hook-secret'];
    if (typeof s !== 'string' || !safeEqual(s, cfg.media.hookSecret)) throw new HttpError(401, 'segredo inválido');
  }

  app.post('/internal/media/auth', async (req, reply) => {
    checkSecret(req);
    const b = authBody.parse(req.body);
    const deny = () => reply.code(401).send({ ok: false });

    if (b.user === WORKER_MEDIA_USER && safeEqual(b.password, cfg.media.hookSecret)) return { ok: true };
    const gameId = gameIdFromPath(b.path);
    const game = gameId ? await store.getGame(gameId) : null;
    if (!game) return deny();

    if (b.action === 'publish') {
      return game.status !== 'ended' && safeEqual(b.password, game.streamKey) ? { ok: true } : deny();
    }
    if (b.action === 'read' || b.action === 'playback') {
      if (game.visibility !== 'private') return { ok: true };
      const pin = new URLSearchParams(b.query).get('pin') ?? b.password;
      return pin && game.pinHash && safeEqual(hashPin(game.id, pin), game.pinHash) ? { ok: true } : deny();
    }
    return deny();
  });

  app.post('/internal/media/ready', async (req) => {
    checkSecret(req);
    const gameId = gameIdFromPath(String((req.query as Record<string, string>).path ?? ''));
    const game = gameId ? await store.getGame(gameId) : null;
    if (!game) throw new HttpError(404, 'jogo não encontrado');
    if (game.status !== 'ended') {
      await store.updateGame(game.id, { status: 'live', liveStartedAt: game.liveStartedAt ?? Date.now() });
    }
    return { ok: true };
  });

  app.post('/internal/media/notready', async (req) => {
    checkSecret(req);
    // Queda de sinal não encerra o jogo: o app reconecta e a gravação local
    // continua. Só o gravador encerra (POST /v1/games/:id/finish).
    req.log.warn({ path: (req.query as Record<string, string>).path }, 'live sem sinal');
    return { ok: true };
  });
}
