import { mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Config } from '../config.js';
import { isMultivariant, parseMediaPlaylist, parseMultivariant, selectSegments, type SegmentSelection } from '../domain/hls.js';
import { assembleSegments, cutClip, fetchText, makePreview, makeThumbnail, probeDurationSec, type MediaTools } from '../media/ffmpeg.js';
import type { ObjectStorage } from '../media/storage.js';
import { effectivePlan, limitsFor } from '../domain/plans.js';
import type { Clip, Game, Store } from '../store/types.js';
import type { Job } from './queue.js';

export const JOB_CUT_LIVE = 'clip.cut_live';
export const JOB_FINALIZE_DEVICE = 'clip.finalize_device';
export const JOB_MAKE_PREVIEW = 'clip.make_preview';

export interface WorkerDeps {
  store: Store;
  storage: ObjectStorage;
  cfg: Config;
  log: { info: (o: object, m?: string) => void; error: (o: object, m?: string) => void };
  sleep?: (ms: number) => Promise<void>;
}

/** Caminho do jogo no servidor de mídia (sem a chave de transmissão). */
export function streamPath(game: Pick<Game, 'id'>): string {
  return `g/${game.id}`;
}

export function playlistUrl(base: string, game: Pick<Game, 'id'>): string {
  return `${base.replace(/\/$/, '')}/${streamPath(game)}/index.m3u8`;
}

export function clipKeys(clipId: string) {
  return {
    video: `clips/${clipId}/clip.mp4`,
    thumb: `clips/${clipId}/thumb.jpg`,
    upload: `clips/${clipId}/upload.mp4`,
    preview: `clips/${clipId}/preview.mp4`,
  };
}

const tools = (cfg: Config): MediaTools => ({ ffmpegPath: cfg.ffmpegPath, ffprobePath: cfg.ffprobePath });

/** Credencial do worker para ler HLS de jogos privados no servidor de mídia. */
export const WORKER_MEDIA_USER = 'lance-worker';

function mediaHeaders(cfg: Config): Record<string, string> {
  const basic = Buffer.from(`${WORKER_MEDIA_USER}:${cfg.media.hookSecret}`).toString('base64');
  return { authorization: `Basic ${basic}` };
}

async function loadMediaPlaylist(cfg: Config, url: string) {
  const headers = mediaHeaders(cfg);
  const text = await fetchText(url, headers);
  if (!isMultivariant(text)) return parseMediaPlaylist(text, url);
  const best = parseMultivariant(text, url)[0];
  if (!best) throw new Error('playlist multivariante sem variantes');
  return parseMediaPlaylist(await fetchText(best.uri, headers), best.uri);
}

/** Espera até que os segmentos que fecham a janela estejam publicados. */
async function waitForWindow(deps: WorkerDeps, url: string, clip: Clip): Promise<{ sel: SegmentSelection; initUri: string | null }> {
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const deadline = Math.max(Date.now(), clip.windowEndMs) + deps.cfg.media.waitForSegmentsMs;
  let last: SegmentSelection | null = null;
  let initUri: string | null = null;
  for (;;) {
    const pl = await loadMediaPlaylist(deps.cfg, url);
    initUri = pl.initUri;
    last = selectSegments(pl, clip.windowStartMs, clip.windowEndMs);
    if (last?.complete) return { sel: last, initUri };
    if (Date.now() >= deadline) break;
    await sleep(Math.max(250, (pl.targetDurationSec * 1000) / 2));
  }
  // A live caiu antes do fim da janela: entrega o que existe.
  if (last && last.durationSec >= 3) return { sel: last, initUri };
  throw new Error('segmentos da janela não estão disponíveis no servidor de mídia');
}

async function watermarkFor(deps: WorkerDeps, clip: Clip): Promise<string | null> {
  const [ch, game] = await Promise.all([deps.store.getChannel(clip.channelId), deps.store.getGame(clip.gameId)]);
  if (!ch) return null;
  // Grátis: marca obrigatória (é a divulgação). Pro/jogo avulso: quem grava escolhe.
  const limits = limitsFor(ch, game?.pass ?? false);
  return limits.forcedWatermark || ch.watermarkEnabled ? `LANCE • @${ch.handle}` : null;
}

async function publish(deps: WorkerDeps, clip: Clip, workDir: string, input: string, offsetSec: number, durationSec: number) {
  const t = tools(deps.cfg);
  const out = path.join(workDir, 'clip.mp4');
  const thumb = path.join(workDir, 'thumb.jpg');
  await cutClip(t, {
    input,
    output: out,
    offsetSec,
    durationSec,
    watermarkText: await watermarkFor(deps, clip),
    fontFile: deps.cfg.watermarkFont,
  });
  const realDuration = await probeDurationSec(t, out);
  await makeThumbnail(t, out, thumb, Math.min(realDuration * 0.8, realDuration - 0.5));
  const keys = clipKeys(clip.id);
  await Promise.all([
    deps.storage.putFile(keys.video, out, 'video/mp4'),
    deps.storage.putFile(keys.thumb, thumb, 'image/jpeg'),
  ]);
  const readyAt = Date.now();
  await deps.store.updateClip(clip.id, {
    status: 'ready',
    videoKey: keys.video,
    thumbKey: keys.thumb,
    sizeBytes: (await stat(out)).size,
    durationSec: Math.round(realDuration * 10) / 10,
    readyAt,
    error: null,
  });
  deps.log.info({ clipId: clip.id, tapToReadyMs: readyAt - clip.tappedAtMs }, 'corte pronto');
  // Canal Pro vendendo cortes: prévia protegida já sai junto.
  const ch = await deps.store.getChannel(clip.channelId);
  if (ch && sells(ch)) await writePreview(deps, clip.id, out, ch.clipPriceCents ?? 500).catch((e) => deps.log.error({ clipId: clip.id, e: String(e) }, 'prévia'));
}

/** O canal vende cortes agora (precisa estar no Pro/Time). */
export function sells(ch: { sellClips?: boolean; plan: Parameters<typeof effectivePlan>[0]['plan']; planExpiresAt: number | null }): boolean {
  return Boolean(ch.sellClips) && effectivePlan(ch) !== 'free';
}

async function writePreview(deps: WorkerDeps, clipId: string, video: string, priceCents: number) {
  const out = path.join(path.dirname(video), 'preview.mp4');
  await makePreview(tools(deps.cfg), video, out);
  const key = clipKeys(clipId).preview;
  await deps.storage.putFile(key, out, 'video/mp4');
  await deps.store.updateClip(clipId, { previewKey: key, priceCents });
}

/** Põe à venda um corte que já estava pronto (o dono ligou a venda depois). */
export async function processPreview(deps: WorkerDeps, clipId: string): Promise<void> {
  const clip = await deps.store.getClip(clipId);
  const ch = clip ? await deps.store.getChannel(clip.channelId) : null;
  if (!clip || !ch || clip.status !== 'ready' || !clip.videoKey || !sells(ch)) return;
  if (clip.previewKey) {
    await deps.store.updateClip(clip.id, { priceCents: ch.clipPriceCents ?? 500 });
    return;
  }
  const workDir = await mkdtemp(path.join(os.tmpdir(), `lance-pv-${clip.id}-`));
  try {
    const video = path.join(workDir, 'clip.mp4');
    await deps.storage.downloadTo(clip.videoKey, video);
    await writePreview(deps, clip.id, video, ch.clipPriceCents ?? 500);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

export async function processLiveClip(deps: WorkerDeps, clipId: string): Promise<void> {
  const clip = await deps.store.getClip(clipId);
  if (!clip || clip.status === 'ready') return;
  const game = await deps.store.getGame(clip.gameId);
  if (!game) throw new Error('jogo não encontrado');
  await deps.store.updateClip(clip.id, { status: 'processing' });

  const workDir = await mkdtemp(path.join(os.tmpdir(), `lance-${clip.id}-`));
  try {
    const { sel, initUri } = await waitForWindow(deps, playlistUrl(deps.cfg.media.hlsInternalBaseUrl, game), clip);
    const joined = await assembleSegments(
      sel.segments.map((s) => s.uri),
      initUri,
      workDir,
      mediaHeaders(deps.cfg),
    );
    await publish(deps, clip, workDir, joined, sel.offsetSec, sel.durationSec);
  } catch (e) {
    await deps.store.updateClip(clip.id, { status: 'failed', error: String((e as Error).message ?? e) });
    throw e;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** Corte enviado pelo aparelho (gravação sem internet, ou live fora do ar). */
export async function processDeviceClip(deps: WorkerDeps, clipId: string): Promise<void> {
  const clip = await deps.store.getClip(clipId);
  if (!clip || clip.status === 'ready') return;
  await deps.store.updateClip(clip.id, { status: 'processing' });
  const workDir = await mkdtemp(path.join(os.tmpdir(), `lance-${clip.id}-`));
  const keys = clipKeys(clip.id);
  try {
    const raw = path.join(workDir, 'upload.mp4');
    await deps.storage.downloadTo(keys.upload, raw);
    const dur = await probeDurationSec(tools(deps.cfg), raw);
    // O aparelho manda o buffer inteiro; ficamos com os últimos N segundos.
    const offset = Math.max(0, dur - clip.seconds);
    await publish(deps, clip, workDir, raw, offset, Math.min(dur, clip.seconds));
    await deps.storage.remove(keys.upload);
  } catch (e) {
    await deps.store.updateClip(clip.id, { status: 'failed', error: String((e as Error).message ?? e) });
    throw e;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

export function clipJobHandler(deps: WorkerDeps) {
  return async (job: Job) => {
    const clipId = String(job.payload.clipId);
    if (job.name === JOB_CUT_LIVE) return processLiveClip(deps, clipId);
    if (job.name === JOB_FINALIZE_DEVICE) return processDeviceClip(deps, clipId);
    if (job.name === JOB_MAKE_PREVIEW) return processPreview(deps, clipId);
    deps.log.error({ job }, 'job desconhecido');
  };
}
