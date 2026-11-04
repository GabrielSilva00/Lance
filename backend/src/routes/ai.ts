/**
 * POST /v1/me/ai/find-player: foto do jogador -> cortes em que ele aparece.
 * Só para o dono do canal (cortes dele), plano Pro. A foto fica só na memória.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PlayerMatch, PlayerMatcher } from '../ai/findPlayer.js';
import { HttpError, planLimit, requireOwnChannel, type Ctx } from '../context.js';
import { effectivePlan } from '../domain/plans.js';
import { makeThumbnail } from '../media/ffmpeg.js';
import type { Clip } from '../store/types.js';

const MAX_CLIPS = 40;
const PER_REQUEST = 8; // cortes por chamada à IA (3 quadros cada)

const body = z.object({
  photoBase64: z.string().min(100).max(8_000_000),
  photoType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
  hint: z.string().trim().max(120).optional(),
  gameId: z.string().optional(),
});

export function registerAi(app: FastifyInstance, ctx: Ctx, matcher: PlayerMatcher | null) {
  const { store, storage, cfg } = ctx;

  app.post('/v1/me/ai/find-player', async (req) => {
    const { channel } = await requireOwnChannel(ctx, req);
    if (!matcher) throw new HttpError(503, 'A busca por IA ainda não está ligada neste servidor.');
    if (effectivePlan(channel) === 'free') {
      throw planLimit('PLAN_AI', 'Achar lances com IA é do plano Pro.', ['pro_month']);
    }
    const b = body.parse(req.body);
    let clips: Clip[];
    if (b.gameId) {
      const game = await store.getGame(b.gameId);
      if (!game || game.channelId !== channel.id) throw new HttpError(404, 'jogo não encontrado');
      clips = await store.listClipsByGame(game.id, { readyOnly: true, limit: MAX_CLIPS });
    } else {
      clips = await store.listClipsByChannel(channel.id, { limit: MAX_CLIPS });
    }
    clips = clips.filter((c) => c.videoKey);
    if (clips.length === 0) return { matches: [], checked: 0 };

    const work = await mkdtemp(path.join(os.tmpdir(), 'lance-ai-'));
    try {
      const withFrames = [];
      for (const c of clips) {
        const video = path.join(work, `${c.id}.mp4`);
        await storage.downloadTo(c.videoKey!, video);
        const dur = c.durationSec ?? c.seconds;
        const frames: string[] = [];
        for (const [i, at] of [0.25, 0.5, 0.8].entries()) {
          const jpg = path.join(work, `${c.id}-${i}.jpg`);
          await makeThumbnail({ ffmpegPath: cfg.ffmpegPath, ffprobePath: cfg.ffprobePath }, video, jpg, dur * at).catch(() => {});
          const data = await readFile(jpg).catch(() => null);
          if (data) frames.push(data.toString('base64'));
        }
        await rm(video, { force: true });
        if (frames.length) withFrames.push({ clipId: c.id, title: c.title, frames });
      }
      const matches: PlayerMatch[] = [];
      for (let i = 0; i < withFrames.length; i += PER_REQUEST) {
        const part = await matcher({ photoBase64: b.photoBase64, photoType: b.photoType, hint: b.hint }, withFrames.slice(i, i + PER_REQUEST)).catch((e: Error) => {
          req.log.error(e, 'ia: find-player');
          throw new HttpError(502, 'A IA não conseguiu analisar agora. Tente de novo em instantes.');
        });
        matches.push(...part);
      }
      const order = { alta: 0, media: 1, baixa: 2 } as const;
      return {
        checked: withFrames.length,
        matches: matches.filter((m) => m.appears).sort((a, b2) => order[a.confidence] - order[b2.confidence]),
      };
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  });
}
