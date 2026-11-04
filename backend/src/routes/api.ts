import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { normalizeDestination, signToken } from '../auth.js';
import {
  planLimit,
  clipView,
  gameView,
  isLocked,
  ownsChannel,
  hashPin,
  HttpError,
  requireOwnChannel,
  requireOwnGame,
  requireUser,
  requireViewableGame,
  type Ctx,
} from '../context.js';
import { computeClipWindow, isAllowedClipSeconds, ALLOWED_CLIP_SECONDS } from '../domain/clipWindow.js';
import { handleFromName, newId, newOtpCode, newSecret, safeEqual, sha256 } from '../domain/ids.js';
import { DEFAULT_DISPLAY, DEFAULT_MODE, DEFAULT_ORIENTATION } from '../domain/display.js';
import { CLIP_PRICE_MAX_CENTS, CLIP_PRICE_MIN_CENTS, effectivePlan, limitsFor, monthStartBrt, PLAN_LIMITS } from '../domain/plans.js';
import { emptyScoreboard, gameMinute } from '../domain/scoreboard.js';
import { autoClipTitle, CLIP_TAGS, downloadFileName } from '../domain/titles.js';
import { clipKeys, JOB_CUT_LIVE, JOB_FINALIZE_DEVICE, JOB_MAKE_PREVIEW } from '../jobs/clipWorker.js';
import { SPORTS, type Clip, type Game } from '../store/types.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const clipSeconds = z
  .number()
  .int()
  .refine(isAllowedClipSeconds, { message: `use ${ALLOWED_CLIP_SECONDS.join(', ')}` });

const team = z.object({
  name: z.string().trim().min(1).max(40),
  shortName: z.string().trim().max(5).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const displayBody = z.object({ scoreboard: z.boolean(), clock: z.boolean() });
const orientationBody = z.enum(['landscape', 'portrait']);
const modeBody = z.enum(['record', 'live']);

const createGameBody = z.object({
  title: z.string().trim().max(80).optional(),
  sport: z.enum(SPORTS).default('futsal'),
  homeTeam: team,
  awayTeam: team,
  visibility: z.enum(['public', 'unlisted', 'private']).default('public'),
  pin: z
    .string()
    .regex(/^\d{4,8}$/)
    .optional(),
  scheduledAt: z.number().int().optional(),
  display: displayBody.default(DEFAULT_DISPLAY),
  orientation: orientationBody.default(DEFAULT_ORIENTATION),
  mode: modeBody.default(DEFAULT_MODE),
});

const patchGameBody = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  display: displayBody.optional(),
  orientation: orientationBody.optional(),
  mode: modeBody.optional(),
  hidden: z.boolean().optional(),
});

const scoreboardBody = z.object({
  home: z.number().int().min(0).max(999),
  away: z.number().int().min(0).max(999),
  period: z.number().int().min(1).max(20),
  clockRunning: z.boolean(),
  clockElapsedMs: z.number().int().min(0),
});

const createClipBody = z.object({
  clientTapId: z.string().min(8).max(64),
  tapAtDeviceMs: z.number().int(),
  clockOffsetMs: z.number().int().default(0),
  seconds: clipSeconds.optional(),
  source: z.enum(['live', 'device']).default('live'),
  tag: z.enum(CLIP_TAGS).optional(),
});

const patchClipBody = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  tags: z.array(z.enum(CLIP_TAGS)).max(5).optional(),
});

export function registerApi(app: FastifyInstance, ctx: Ctx) {
  const { store, cfg } = ctx;

  app.get('/health', async () => ({ ok: true }));

  // Sincronização de relógio (estilo NTP): o app calcula offset = server - (t0 + t1) / 2.
  app.get('/v1/time', async () => ({ serverTimeMs: Date.now() }));

  // ---------- Autenticação por código (SMS/WhatsApp/e-mail) ----------

  app.post('/v1/auth/otp/request', async (req, reply) => {
    const { destination } = z.object({ destination: z.string() }).parse(req.body);
    const dest = normalizeDestination(destination);
    if (!dest) throw new HttpError(400, 'informe um e-mail ou celular válido');
    const code = newOtpCode();
    await store.putOtp({ destination: dest, codeHash: sha256(`${dest}:${code}`), expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
    // Produção: enviar por SMS/WhatsApp (ex.: Twilio, Zenvia) ou e-mail.
    req.log.info({ destination: dest }, 'código de acesso gerado');
    return reply.code(202).send({ destination: dest, ...(cfg.devOtp ? { devCode: code } : {}) });
  });

  app.post('/v1/auth/otp/verify', async (req) => {
    const body = z
      .object({ destination: z.string(), code: z.string().regex(/^\d{6}$/), displayName: z.string().trim().max(40).optional() })
      .parse(req.body);
    const dest = normalizeDestination(body.destination);
    const otp = dest ? await store.getOtp(dest) : null;
    if (!dest || !otp || otp.expiresAt < Date.now() || otp.attempts >= OTP_MAX_ATTEMPTS) {
      throw new HttpError(401, 'código expirado, peça outro');
    }
    if (!safeEqual(otp.codeHash, sha256(`${dest}:${body.code}`))) {
      await store.bumpOtpAttempts(dest);
      throw new HttpError(401, 'código incorreto');
    }
    await store.deleteOtp(dest);

    let user = await store.getUserByDestination(dest);
    if (!user) {
      const name = body.displayName || (dest.includes('@') ? dest.split('@')[0]! : 'Gravador');
      user = { id: newId(), destination: dest, displayName: name, createdAt: Date.now() };
      await store.createUser(user);
    }
    let channel = await store.getChannelByOwner(user.id);
    if (!channel) {
      // Canal criado junto com a conta: o primeiro corte não pode esperar formulário.
      let handle = handleFromName(user.displayName);
      while (await store.getChannelByHandle(handle)) handle = `${handleFromName(user.displayName).slice(0, 16)}${Math.floor(Math.random() * 9000 + 1000)}`;
      channel = {
        id: newId(),
        ownerId: user.id,
        handle,
        name: user.displayName,
        bio: '',
        watermarkEnabled: true,
        defaultClipSeconds: 30,
        allowViewerClips: false,
        plan: 'free',
        planExpiresAt: null,
        gameCredits: 0,
        createdAt: Date.now(),
      };
      await store.createChannel(channel);
    }
    return { token: signToken(user.id, cfg.authSecret), user, channel };
  });

  app.get('/v1/me', async (req) => {
    const { user, channel } = await requireOwnChannel(ctx, req);
    return { user, channel };
  });

  app.patch('/v1/me/channel', async (req) => {
    const { channel } = await requireOwnChannel(ctx, req);
    const patch = z
      .object({
        name: z.string().trim().min(1).max(40).optional(),
        bio: z.string().trim().max(280).optional(),
        handle: z
          .string()
          .regex(/^[a-z0-9_]{3,20}$/)
          .optional(),
        watermarkEnabled: z.boolean().optional(),
        defaultClipSeconds: clipSeconds.optional(),
        sellClips: z.boolean().optional(),
        clipPriceCents: z.number().int().min(CLIP_PRICE_MIN_CENTS).max(CLIP_PRICE_MAX_CENTS).optional(),
      })
      .parse(req.body);
    if (patch.handle && patch.handle !== channel.handle && (await store.getChannelByHandle(patch.handle))) {
      throw new HttpError(409, 'esse @ já está em uso');
    }
    const limits = PLAN_LIMITS[effectivePlan(channel)];
    if (patch.watermarkEnabled === false && limits.forcedWatermark) {
      throw planLimit('PLAN_WATERMARK', 'Tirar a marca d’água é do plano Pro.', ['pro_month']);
    }
    if (patch.defaultClipSeconds != null && !limits.clipSeconds.includes(patch.defaultClipSeconds)) {
      throw planLimit('PLAN_DURATION', 'No plano grátis os cortes têm 30 s. Escolher 15, 45 ou 60 s é do Pro.', ['pro_month']);
    }
    if (patch.sellClips && effectivePlan(channel) === 'free') {
      throw planLimit('PLAN_SELL', 'Vender cortes é do plano Pro.', ['pro_month']);
    }
    // (lidos antes de atualizar: o store em memória devolve o mesmo objeto)
    const wasSelling = Boolean(channel.sellClips);
    const oldPrice = channel.clipPriceCents;
    const updated = (await store.updateChannel(channel.id, patch))!;
    // Ligou a venda ou mudou o preço: prévias e preço nos cortes que já existem.
    const sellingChanged = patch.sellClips !== undefined && patch.sellClips !== wasSelling;
    const priceChanged = patch.clipPriceCents !== undefined && patch.clipPriceCents !== oldPrice;
    if (sellingChanged || (updated.sellClips && priceChanged)) {
      const clips = await store.listClipsByChannel(channel.id, { limit: 200 });
      if (updated.sellClips) {
        for (const c of clips) await ctx.queue.enqueue({ name: JOB_MAKE_PREVIEW, payload: { clipId: c.id } });
      } else {
        for (const c of clips) if (c.priceCents != null) await store.updateClip(c.id, { priceCents: null });
      }
    }
    return updated;
  });

  // ---------- Canal público ----------

  app.get('/v1/channels/:handle', async (req) => {
    const { handle } = req.params as { handle: string };
    const channel = await store.getChannelByHandle(handle);
    if (!channel) throw new HttpError(404, 'canal não encontrado');
    const [games, clips] = await Promise.all([
      store.listGamesByChannel(channel.id, { publicOnly: true, limit: 20 }),
      store.listClipsByChannel(channel.id, { publicOnly: true, limit: 50 }),
    ]);
    const { ownerId, ...publicChannel } = channel;
    return {
      channel: publicChannel,
      games: games.map((g) => gameView(ctx, g)),
      clips: await Promise.all(clips.map((c) => clipView(ctx, c))),
    };
  });

  // ---------- Jogos ----------

  app.get('/v1/me/games', async (req) => {
    const { channel } = await requireOwnChannel(ctx, req);
    const games = await store.listGamesByChannel(channel.id, { limit: 80 });
    // jogos que quem grava tirou da lista não aparecem (os cortes continuam no canal)
    return { games: games.filter((g) => !g.hidden).slice(0, 50).map((g) => gameView(ctx, g, { owner: true })) };
  });

  app.post('/v1/games', async (req, reply) => {
    const { channel } = await requireOwnChannel(ctx, req);
    const body = createGameBody.parse(req.body);
    if (body.visibility === 'private' && !body.pin) throw new HttpError(400, 'jogo privado precisa de PIN');
    const now = Date.now();
    // Grátis: 2 jogos por mês. Um "jogo avulso" comprado antes libera mais um (com tudo do Pro).
    let pass = false;
    const limit = PLAN_LIMITS[effectivePlan(channel, now)].gamesPerMonth;
    if (limit != null && (await store.countGamesByChannelSince(channel.id, monthStartBrt(now))) >= limit) {
      if (channel.gameCredits <= 0) {
        throw planLimit('LIMIT_GAMES', `O plano grátis grava ${limit} jogos por mês. Assine o Pro ou pague só este jogo.`);
      }
      await store.updateChannel(channel.id, { gameCredits: channel.gameCredits - 1 });
      pass = true;
    }
    const id = newId();
    const game: Game = {
      id,
      channelId: channel.id,
      title: body.title || `${body.homeTeam.name} x ${body.awayTeam.name}`,
      sport: body.sport,
      homeTeam: body.homeTeam,
      awayTeam: body.awayTeam,
      visibility: body.visibility,
      pinHash: body.pin ? hashPin(id, body.pin) : null,
      streamKey: newSecret(),
      status: 'scheduled',
      scheduledAt: body.scheduledAt ?? null,
      liveStartedAt: null,
      endedAt: null,
      scoreboard: emptyScoreboard(now),
      display: body.display,
      orientation: body.orientation,
      mode: body.mode,
      pass,
      createdAt: now,
    };
    await store.createGame(game);
    return reply.code(201).send(gameView(ctx, game, { owner: true }));
  });

  app.get('/v1/games/:id', async (req) => {
    const game = await requireViewableGame(ctx, req, (req.params as { id: string }).id);
    return gameView(ctx, game);
  });

  /** Quem grava muda título, o que aparece no vídeo e o formato. */
  app.patch('/v1/games/:id', async (req) => {
    const { game } = await requireOwnGame(ctx, req, (req.params as { id: string }).id);
    const patch = patchGameBody.parse(req.body);
    const updated = await store.updateGame(game.id, patch);
    return gameView(ctx, updated!, { owner: true });
  });

  app.put('/v1/games/:id/scoreboard', async (req) => {
    const { game } = await requireOwnGame(ctx, req, (req.params as { id: string }).id);
    const sb = scoreboardBody.parse(req.body);
    const updated = await store.updateGame(game.id, { scoreboard: { ...sb, clockUpdatedAtMs: Date.now() } });
    return updated!.scoreboard;
  });

  app.post('/v1/games/:id/start', async (req) => {
    const { game } = await requireOwnGame(ctx, req, (req.params as { id: string }).id);
    if (game.status === 'ended') throw new HttpError(409, 'jogo encerrado');
    const updated = await store.updateGame(game.id, { status: 'live', liveStartedAt: game.liveStartedAt ?? Date.now() });
    return gameView(ctx, updated!, { owner: true });
  });

  app.post('/v1/games/:id/finish', async (req) => {
    const { game } = await requireOwnGame(ctx, req, (req.params as { id: string }).id);
    const updated = await store.updateGame(game.id, { status: 'ended', endedAt: Date.now() });
    return gameView(ctx, updated!, { owner: true });
  });

  // ---------- Cortes ----------

  app.get('/v1/games/:id/clips', async (req) => {
    const game = await requireViewableGame(ctx, req, (req.params as { id: string }).id);
    const clips = await store.listClipsByGame(game.id, { readyOnly: true });
    const owner = await ownsChannel(ctx, req, game.channelId);
    return { clips: await Promise.all(clips.map((c) => clipView(ctx, c, { owner }))) };
  });

  /** O botão grande: salva os últimos N segundos. */
  app.post('/v1/games/:id/clips', async (req, reply) => {
    const { user, channel, game } = await requireOwnGame(ctx, req, (req.params as { id: string }).id);
    const body = createClipBody.parse(req.body);

    const existing = await store.findClipByClientTapId(game.id, body.clientTapId);
    if (existing) return reply.code(200).send({ clip: await clipView(ctx, existing, { owner: true }), upload: await uploadFor(existing) });

    if (body.source === 'live' && game.liveStartedAt == null) {
      throw new HttpError(409, 'a live não começou; envie o corte do aparelho (source=device)');
    }
    const limits = limitsFor(channel, game.pass);
    if (limits.clipsPerGame != null && (await store.countClipsByGame(game.id)) >= limits.clipsPerGame) {
      throw planLimit(
        'LIMIT_CLIPS',
        `O plano grátis faz ${limits.clipsPerGame} cortes por jogo. Libere este jogo ou assine o Pro.`,
      );
    }
    // Duração fora do plano (ex.: 60 s no grátis) vira a duração permitida, para o toque não se perder.
    const wanted = body.seconds ?? channel.defaultClipSeconds;
    const seconds = limits.clipSeconds.includes(wanted) ? wanted : limits.clipSeconds[0]!;
    const tapServerMs = body.tapAtDeviceMs + body.clockOffsetMs;
    const win = computeClipWindow({ kind: 'recorder', tapAtDeviceMs: body.tapAtDeviceMs, clockOffsetMs: body.clockOffsetMs }, seconds, {
      ingestDelayMs: cfg.media.ingestDelayMs,
      postRollMs: cfg.media.postRollMs,
      streamStartedAtMs: body.source === 'live' ? game.liveStartedAt : null,
    });
    const sb = game.scoreboard;
    const minute = gameMinute(sb, tapServerMs);
    const clip: Clip = {
      id: newId(),
      gameId: game.id,
      channelId: channel.id,
      createdBy: user.id,
      clientTapId: body.clientTapId,
      origin: 'recorder',
      source: body.source,
      status: 'pending',
      seconds,
      windowStartMs: win.startMs,
      windowEndMs: win.endMs,
      tappedAtMs: tapServerMs,
      // O título segue o que aparece no vídeo: sem placar/tempo na tela, sem placar/minuto no título.
      title: autoClipTitle({
        home: game.homeTeam,
        away: game.awayTeam,
        score: game.display.scoreboard ? sb : null,
        period: sb.period,
        minute: game.display.clock ? minute : null,
        tag: body.tag,
      }),
      tags: body.tag ? [body.tag] : [],
      scoreHome: sb.home,
      scoreAway: sb.away,
      gameMinute: minute,
      videoKey: null,
      thumbKey: null,
      sizeBytes: null,
      durationSec: null,
      error: null,
      readyAt: null,
      downloads: 0,
      // Grátis: o corte fica guardado por 7 dias.
      expiresAt: limits.retentionDays != null ? Date.now() + limits.retentionDays * 24 * 3600_000 : null,
      createdAt: Date.now(),
    };
    await store.createClip(clip);
    if (clip.source === 'live') await ctx.queue.enqueue({ name: JOB_CUT_LIVE, payload: { clipId: clip.id } });
    return reply.code(202).send({ clip: await clipView(ctx, clip, { owner: true }), upload: await uploadFor(clip) });
  });

  async function uploadFor(clip: Clip) {
    if (clip.source !== 'device' || clip.status !== 'pending') return null;
    return ctx.storage.presignUpload(clipKeys(clip.id).upload, 'video/mp4');
  }

  /** O aparelho avisa que terminou de enviar o arquivo do corte. */
  app.post('/v1/clips/:id/uploaded', async (req, reply) => {
    const clip = await ownClip(req);
    if (clip.source !== 'device') throw new HttpError(409, 'corte não é do aparelho');
    if (clip.status === 'pending') await ctx.queue.enqueue({ name: JOB_FINALIZE_DEVICE, payload: { clipId: clip.id } });
    return reply.code(202).send({ clip: await clipView(ctx, clip, { owner: true }) });
  });

  app.get('/v1/clips/:id', async (req) => {
    const clip = await viewableClip(req);
    return clipView(ctx, clip, { owner: await ownsChannel(ctx, req, clip.channelId) });
  });

  app.patch('/v1/clips/:id', async (req) => {
    const clip = await ownClip(req);
    const patch = patchClipBody.parse(req.body);
    return clipView(ctx, (await store.updateClip(clip.id, patch))!, { owner: true });
  });

  app.delete('/v1/clips/:id', async (req, reply) => {
    const clip = await ownClip(req);
    await store.deleteClip(clip.id);
    const keys = clipKeys(clip.id);
    await Promise.allSettled([ctx.storage.remove(keys.video), ctx.storage.remove(keys.thumb), ctx.storage.remove(keys.upload), ctx.storage.remove(keys.preview)]);
    return reply.code(204).send();
  });

  /** Download sem login (respeitando a privacidade do jogo). */
  app.get('/v1/clips/:id/download', async (req, reply) => {
    const clip = await viewableClip(req);
    if (clip.status !== 'ready' || !clip.videoKey) throw new HttpError(409, 'corte ainda processando');
    // À venda: só o dono ou quem comprou (compra aprovada + token do comprador).
    if (isLocked(clip, await ownsChannel(ctx, req, clip.channelId))) {
      const q = req.query as { sale?: string; token?: string };
      if (!(await saleUnlocks(clip.id, q.sale, q.token))) throw new HttpError(402, 'Este corte é vendido. Compre pelo Pix na página do corte.');
    }
    await store.incrementDownloads(clip.id);
    const url = await ctx.storage.readUrl(clip.videoKey, { downloadName: downloadFileName(clip.title, clip.id) });
    return reply.redirect(url, 302);
  });

  async function saleUnlocks(clipId: string, saleId?: string, token?: string): Promise<boolean> {
    if (!saleId || !token) return false;
    const sale = await store.getClipSale(saleId);
    return Boolean(sale && sale.clipId === clipId && sale.status === 'approved' && safeEqual(sha256(token), sale.buyerTokenHash));
  }

  async function viewableClip(req: Parameters<typeof requireUser>[1]) {
    const clip = await store.getClip((req.params as { id: string }).id);
    if (!clip) throw new HttpError(404, 'corte não encontrado');
    if (clip.expiresAt != null && clip.expiresAt <= Date.now()) {
      throw new HttpError(410, 'Este corte expirou (o plano grátis guarda os cortes por 7 dias).');
    }
    await requireViewableGame(ctx, req, clip.gameId);
    return clip;
  }

  async function ownClip(req: Parameters<typeof requireUser>[1]) {
    const { channel } = await requireOwnChannel(ctx, req);
    const clip = await store.getClip((req.params as { id: string }).id);
    if (!clip || clip.channelId !== channel.id) throw new HttpError(404, 'corte não encontrado');
    return clip;
  }
}
