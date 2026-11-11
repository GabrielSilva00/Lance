import type { GameMarker } from '../lib/markers';
import Constants from 'expo-constants';
import { localStore, OFFLINE_PLAN } from '../state/localStore';

export const DEFAULT_API_URL: string =
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? 'http://localhost:8080';

/** Endereço do servidor; pode ser trocado na tela de login (ex.: IP do PC na rede). */
let apiUrl = DEFAULT_API_URL;
export function getApiUrl(): string {
  return apiUrl;
}
export function setApiUrl(url: string) {
  apiUrl = normalizeApiUrl(url);
}
export function normalizeApiUrl(url: string): string {
  let u = url.trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = `http://${u}`;
  return u;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Ex.: LIMIT_GAMES, LIMIT_CLIPS (402 = limite do plano grátis). */
    readonly code?: string,
    /** Produtos sugeridos para liberar (ex.: ['pro_month', 'game_pass']). */
    readonly offer?: ProductId[],
  ) {
    super(message);
  }
}

export type PlanId = 'free' | 'pro' | 'team';
export type ProductId = 'pro_month' | 'pro_year' | 'team_month' | 'game_pass';

export interface PlanLimits {
  gamesPerMonth: number | null;
  clipsPerGame: number | null;
  clipSeconds: number[];
  retentionDays: number | null;
  forcedWatermark: boolean;
  fullVideo: boolean;
  members: number;
  sponsorLogo: boolean;
}

export interface Product {
  id: ProductId;
  title: string;
  description: string;
  priceCents: number;
  introPriceCents?: number;
  priceForYouCents: number;
}

export interface MyPlan {
  plan: PlanId;
  planExpiresAt: number | null;
  gameCredits: number;
  limits: PlanLimits;
  usage: { gamesThisMonth: number };
  products: Product[];
  provider: 'mercadopago' | 'fake';
}

export interface Payment {
  id: string;
  product: ProductId;
  title: string;
  gameId: string | null;
  amountCents: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
  provider: 'mercadopago' | 'fake';
  pix: { copyPaste: string; qrBase64: string; expiresAt: number } | null;
}

export function formatBRL(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

export interface Team {
  name: string;
  shortName?: string;
  color?: string;
}

export interface Channel {
  id: string;
  handle: string;
  name: string;
  bio: string;
  watermarkEnabled: boolean;
  defaultClipSeconds: number;
  /** Pro: vender os cortes (prévia protegida + Pix). */
  sellClips?: boolean;
  clipPriceCents?: number;
}

export interface User {
  id: string;
  displayName: string;
  destination: string;
}

export interface Scoreboard {
  home: number;
  away: number;
  period: number;
  clockRunning: boolean;
  clockElapsedMs: number;
  clockUpdatedAtMs: number;
}

/** O que aparece por cima do vídeo; quem grava decide. */
export interface DisplaySettings {
  scoreboard: boolean;
  clock: boolean;
}

export type Orientation = 'landscape' | 'portrait';

/** Só gravar (vídeo no celular + cortes) ou gravar e transmitir ao vivo. */
export type GameMode = 'record' | 'live';

export interface Game {
  id: string;
  title: string;
  sport: string;
  homeTeam: Team;
  awayTeam: Team;
  visibility: 'public' | 'unlisted' | 'private';
  status: 'scheduled' | 'live' | 'ended';
  scoreboard: Scoreboard;
  /** Jogo avulso pago: tudo do Pro neste jogo. */
  pass: boolean;
  /** Tirado da lista de quem grava (os cortes continuam). */
  hidden?: boolean;
  display: DisplaySettings;
  orientation: Orientation;
  mode: GameMode;
  playbackUrl: string;
  shareUrl: string;
  ingest?: { rtmpUrl: string; srtUrl: string; streamKey: string };
  /** Cortes e replays marcados na linha do tempo (jogos do celular). */
  markers?: GameMarker[];
}

export interface Clip {
  id: string;
  gameId: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  title: string;
  tags: string[];
  seconds: number;
  durationSec: number | null;
  tappedAtMs: number;
  readyAt: number | null;
  downloads: number;
  pageUrl: string;
  downloadUrl: string;
  videoUrl: string | null;
  thumbUrl: string | null;
  error: string | null;
  /** À venda: locked=true para quem só vê a prévia. */
  forSale?: { priceCents: number; locked: boolean } | null;
  previewUrl?: string | null;
}

export interface Sales {
  selling: boolean;
  priceCents: number;
  feePct: number;
  count: number;
  grossCents: number;
  netCents: number;
}

export interface PlayerMatch {
  clipId: string;
  appears: boolean;
  confidence: 'alta' | 'media' | 'baixa';
  reason: string;
}

export interface Upload {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

let token: string | null = null;
export function setToken(t: string | null) {
  token = t;
}

async function req<T>(method: string, path: string, body?: unknown, timeoutMs = 10_000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let r: Response;
    try {
      r = await fetch(`${apiUrl}${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
    } catch {
      // status 0 = sem resposta (rede, servidor fora do ar, IP errado); a fila de toques tenta de novo.
      throw new ApiError(0, `Sem conexão com o servidor ${apiUrl}`);
    }
    if (r.status === 204) return undefined as T;
    const json = await r.json().catch(() => ({}));
    if (!r.ok) {
      const j = json as { error?: string; code?: string; offer?: ProductId[] };
      throw new ApiError(r.status, j.error ?? `erro ${r.status}`, j.code, j.offer);
    }
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

const remoteApi = {
  serverTime: () => req<{ serverTimeMs: number }>('GET', '/v1/time', undefined, 3000).then((r) => r.serverTimeMs),
  requestCode: (destination: string) => req<{ destination: string; devCode?: string }>('POST', '/v1/auth/otp/request', { destination }),
  verifyCode: (destination: string, code: string, displayName?: string) =>
    req<{ token: string; user: User; channel: Channel }>('POST', '/v1/auth/otp/verify', { destination, code, displayName }),
  me: () => req<{ user: User; channel: Channel }>('GET', '/v1/me'),
  updateChannel: (patch: Partial<Pick<Channel, 'name' | 'bio' | 'handle' | 'watermarkEnabled' | 'defaultClipSeconds' | 'sellClips' | 'clipPriceCents'>>) =>
    req<Channel>('PATCH', '/v1/me/channel', patch),
  mySales: () => req<Sales>('GET', '/v1/me/sales'),
  /** IA: cortes em que o jogador da foto aparece (Pro). */
  findPlayer: (b: { photoBase64: string; photoType: 'image/jpeg' | 'image/png' | 'image/webp'; hint?: string; gameId?: string }) =>
    req<{ checked: number; matches: PlayerMatch[] }>('POST', '/v1/me/ai/find-player', b, 180_000),
  myGames: () => req<{ games: Game[] }>('GET', '/v1/me/games'),
  channel: (handle: string) => req<{ channel: Channel; games: Game[]; clips: Clip[] }>('GET', `/v1/channels/${handle}`),
  createGame: (g: {
    sport: string;
    homeTeam: Team;
    awayTeam: Team;
    visibility: Game['visibility'];
    pin?: string;
    title?: string;
    display?: DisplaySettings;
    orientation?: Orientation;
    mode?: GameMode;
  }) => req<Game>('POST', '/v1/games', g),
  updateGame: (id: string, patch: { title?: string; display?: DisplaySettings; orientation?: Orientation; mode?: GameMode; hidden?: boolean }) =>
    req<Game>('PATCH', `/v1/games/${id}`, patch),
  game: (id: string) => req<Game>('GET', `/v1/games/${id}`),
  startGame: (id: string) => req<Game>('POST', `/v1/games/${id}/start`),
  finishGame: (id: string) => req<Game>('POST', `/v1/games/${id}/finish`),
  putScoreboard: (id: string, sb: Omit<Scoreboard, 'clockUpdatedAtMs'>) => req<Scoreboard>('PUT', `/v1/games/${id}/scoreboard`, sb, 5000),
  gameClips: (id: string) => req<{ clips: Clip[] }>('GET', `/v1/games/${id}/clips`),
  createClip: (
    gameId: string,
    tap: { clientTapId: string; tapAtDeviceMs: number; clockOffsetMs: number; seconds: number; source: 'live' | 'device'; tag?: string },
  ) => req<{ clip: Clip; upload: Upload | null }>('POST', `/v1/games/${gameId}/clips`, tap, 8000),
  clipUploaded: (id: string) => req<{ clip: Clip }>('POST', `/v1/clips/${id}/uploaded`),
  clip: (id: string) => req<Clip>('GET', `/v1/clips/${id}`),
  myPlan: () => req<MyPlan>('GET', '/v1/me/plan'),
  createPayment: (product: ProductId, gameId?: string) => req<Payment>('POST', '/v1/payments', { product, gameId }, 20_000),
  payment: (id: string) => req<Payment>('GET', `/v1/payments/${id}`),
  devApprovePayment: (id: string) => req<Payment>('POST', `/v1/payments/${id}/dev-approve`),
  updateClip: (id: string, patch: { title?: string; tags?: string[] }) => req<Clip>('PATCH', `/v1/clips/${id}`, patch),
  deleteClip: (id: string) => req<void>('DELETE', `/v1/clips/${id}`),
};

// ---------- modo sem servidor (tudo neste celular) ----------

let offline = false;
let offlineName = 'Meu celular';

export function setOffline(on: boolean, name?: string) {
  offline = on;
  if (name) offlineName = name;
}
export function isOffline(): boolean {
  return offline;
}
/** Plano da conta deste celular (definido pela sessão). */
let localPlan: MyPlan = OFFLINE_PLAN;
export function setLocalPlan(p: MyPlan) {
  localPlan = p;
}

export function offlineProfile(): { user: User; channel: Channel } {
  return {
    user: { id: 'local', displayName: offlineName, destination: '' },
    channel: { id: 'local', handle: 'neste-celular', name: offlineName, bio: '', watermarkEnabled: false, defaultClipSeconds: 30 },
  };
}

const localApi: Partial<Record<keyof typeof remoteApi, (...args: never[]) => Promise<unknown>>> = {
  serverTime: async () => Date.now(),
  myGames: async () => ({ games: (await localStore.games()).filter((g) => !g.hidden) }),
  createGame: async (g: Parameters<typeof remoteApi.createGame>[0]) => localStore.createGame(g),
  game: async (id: string) => {
    const g = await localStore.game(id);
    if (!g) throw new ApiError(404, 'jogo não encontrado');
    return g;
  },
  startGame: async (id: string) => localStore.updateGame(id, { status: 'live' }),
  finishGame: async (id: string) => localStore.updateGame(id, { status: 'ended' }),
  updateGame: async (id: string, patch: Partial<Game>) => localStore.updateGame(id, patch),
  putScoreboard: async (id: string, sb: Omit<Scoreboard, 'clockUpdatedAtMs'>) => localStore.setScoreboard(id, sb),
  gameClips: async (id: string) => ({ clips: (await localStore.clips()).filter((c) => c.gameId === id) }),
  channel: async () => ({ channel: offlineProfile().channel, games: await localStore.games(), clips: await localStore.clips() }),
  clip: async (id: string) => {
    const c = await localStore.clip(id);
    if (!c) throw new ApiError(404, 'corte não encontrado');
    return c;
  },
  updateClip: async (id: string, patch: { title?: string; tags?: string[] }) => localStore.updateClip(id, patch),
  deleteClip: async (id: string) => localStore.deleteClip(id),
  myPlan: async () => localPlan,
};

/** Servidor quando há; no modo sem servidor, o armazenamento do celular. */
export const api: typeof remoteApi = new Proxy(remoteApi, {
  get(target, key: keyof typeof remoteApi) {
    if (!offline) return target[key];
    return localApi[key] ?? (() => Promise.reject(new ApiError(0, 'Disponível só com servidor (o app está no modo sem servidor).')));
  },
});
