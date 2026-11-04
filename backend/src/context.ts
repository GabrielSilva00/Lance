import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifyToken } from './auth.js';
import type { Config } from './config.js';
import { safeEqual, sha256 } from './domain/ids.js';
import type { JobQueue } from './jobs/queue.js';
import { playlistUrl } from './jobs/clipWorker.js';
import type { ObjectStorage } from './media/storage.js';
import type { Channel, Clip, Game, Store, User } from './store/types.js';

export interface Ctx {
  cfg: Config;
  store: Store;
  storage: ObjectStorage;
  queue: JobQueue;
}

export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    /** Campos extras na resposta (ex.: code e offer para a tela de planos). */
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** 402: limite do plano grátis. O app abre a tela de planos com a oferta. */
export function planLimit(code: string, message: string, offer: string[] = ['pro_month', 'game_pass']) {
  return new HttpError(402, message, { code, offer });
}

export async function currentUser(ctx: Ctx, req: FastifyRequest): Promise<User | null> {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  const id = verifyToken(h.slice(7), ctx.cfg.authSecret);
  return id ? ctx.store.getUser(id) : null;
}

export async function requireUser(ctx: Ctx, req: FastifyRequest): Promise<User> {
  const u = await currentUser(ctx, req);
  if (!u) throw new HttpError(401, 'faça login');
  return u;
}

export async function requireOwnChannel(ctx: Ctx, req: FastifyRequest): Promise<{ user: User; channel: Channel }> {
  const user = await requireUser(ctx, req);
  const channel = await ctx.store.getChannelByOwner(user.id);
  if (!channel) throw new HttpError(404, 'canal não encontrado');
  return { user, channel };
}

export function hashPin(gameId: string, pin: string): string {
  return sha256(`${gameId}:${pin}`);
}

function pinFrom(req: FastifyRequest): string | null {
  const h = req.headers['x-game-pin'];
  if (typeof h === 'string') return h;
  const q = (req.query as Record<string, unknown> | undefined)?.pin;
  return typeof q === 'string' ? q : null;
}

/** Público e não listado: qualquer um com o link. Privado: dono ou PIN. */
export async function canViewGame(ctx: Ctx, req: FastifyRequest, game: Game): Promise<boolean> {
  if (game.visibility !== 'private') return true;
  const pin = pinFrom(req);
  if (pin && game.pinHash && safeEqual(hashPin(game.id, pin), game.pinHash)) return true;
  const user = await currentUser(ctx, req);
  if (!user) return false;
  const ch = await ctx.store.getChannel(game.channelId);
  return ch?.ownerId === user.id;
}

export async function requireViewableGame(ctx: Ctx, req: FastifyRequest, gameId: string): Promise<Game> {
  const game = await ctx.store.getGame(gameId);
  if (!game) throw new HttpError(404, 'jogo não encontrado');
  if (!(await canViewGame(ctx, req, game))) throw new HttpError(403, 'jogo privado: informe o PIN');
  return game;
}

export async function requireOwnGame(ctx: Ctx, req: FastifyRequest, gameId: string) {
  const { user, channel } = await requireOwnChannel(ctx, req);
  const game = await ctx.store.getGame(gameId);
  if (!game || game.channelId !== channel.id) throw new HttpError(404, 'jogo não encontrado');
  return { user, channel, game };
}

export function gameView(ctx: Ctx, game: Game, opts: { owner?: boolean } = {}) {
  const { streamKey, pinHash, ...rest } = game;
  return {
    ...rest,
    hasPin: pinHash != null,
    playbackUrl: playlistUrl(ctx.cfg.media.hlsPublicBaseUrl, game),
    shareUrl: `${ctx.cfg.publicBaseUrl}/j/${game.id}`,
    ...(opts.owner ? { ingest: ingestFor(ctx, game) } : {}),
  };
}

export function ingestFor(ctx: Ctx, game: Game) {
  const path = `g/${game.id}`;
  return {
    path,
    rtmpUrl: `${ctx.cfg.media.rtmpBaseUrl}/${path}?user=lance&pass=${game.streamKey}`,
    srtUrl: `${ctx.cfg.media.srtBaseUrl}?streamid=publish:${path}:lance:${game.streamKey}`,
    streamKey: game.streamKey,
  };
}

/** Corte à venda: quem não é o dono só vê a prévia (marca d'água + borrão). */
export function isLocked(clip: Pick<Clip, 'priceCents' | 'previewKey'>, owner: boolean): boolean {
  return !owner && clip.priceCents != null && clip.previewKey != null;
}

export async function clipView(ctx: Ctx, clip: Clip, opts: { owner?: boolean } = {}) {
  const { windowStartMs, windowEndMs, clientTapId, videoKey, thumbKey, previewKey, priceCents, error, ...rest } = clip;
  const locked = isLocked(clip, opts.owner ?? false);
  const forSale = priceCents != null && previewKey != null;
  return {
    ...rest,
    error: clip.status === 'failed' ? error : null,
    pageUrl: `${ctx.cfg.publicBaseUrl}/k/${clip.id}`,
    downloadUrl: locked ? `${ctx.cfg.publicBaseUrl}/k/${clip.id}#comprar` : `${ctx.cfg.publicBaseUrl}/v1/clips/${clip.id}/download`,
    videoUrl: locked ? await ctx.storage.readUrl(previewKey!) : videoKey ? await ctx.storage.readUrl(videoKey) : null,
    thumbUrl: thumbKey ? await ctx.storage.readUrl(thumbKey) : null,
    forSale: forSale ? { priceCents: priceCents!, locked } : null,
    previewUrl: opts.owner && previewKey ? await ctx.storage.readUrl(previewKey) : null,
  };
}

/** Quem faz a requisição é o dono deste canal? (sem login = não) */
export async function ownsChannel(ctx: Ctx, req: FastifyRequest, channelId: string): Promise<boolean> {
  try {
    const { channel } = await requireOwnChannel(ctx, req);
    return channel.id === channelId;
  } catch {
    return false;
  }
}

export function sendError(reply: FastifyReply, e: HttpError) {
  return reply.code(e.statusCode).send({ error: e.message });
}
