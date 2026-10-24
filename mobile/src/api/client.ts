import Constants from 'expo-constants';

export const API_URL: string =
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? 'http://localhost:8080';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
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

export interface Game {
  id: string;
  title: string;
  sport: string;
  homeTeam: Team;
  awayTeam: Team;
  visibility: 'public' | 'unlisted' | 'private';
  status: 'scheduled' | 'live' | 'ended';
  scoreboard: Scoreboard;
  playbackUrl: string;
  shareUrl: string;
  ingest?: { rtmpUrl: string; srtUrl: string; streamKey: string };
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
    const r = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (r.status === 204) return undefined as T;
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, (json as { error?: string }).error ?? `erro ${r.status}`);
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  serverTime: () => req<{ serverTimeMs: number }>('GET', '/v1/time', undefined, 3000).then((r) => r.serverTimeMs),
  requestCode: (destination: string) => req<{ destination: string; devCode?: string }>('POST', '/v1/auth/otp/request', { destination }),
  verifyCode: (destination: string, code: string, displayName?: string) =>
    req<{ token: string; user: User; channel: Channel }>('POST', '/v1/auth/otp/verify', { destination, code, displayName }),
  me: () => req<{ user: User; channel: Channel }>('GET', '/v1/me'),
  updateChannel: (patch: Partial<Pick<Channel, 'name' | 'bio' | 'handle' | 'watermarkEnabled' | 'defaultClipSeconds'>>) =>
    req<Channel>('PATCH', '/v1/me/channel', patch),
  myGames: () => req<{ games: Game[] }>('GET', '/v1/me/games'),
  channel: (handle: string) => req<{ channel: Channel; games: Game[]; clips: Clip[] }>('GET', `/v1/channels/${handle}`),
  createGame: (g: { sport: string; homeTeam: Team; awayTeam: Team; visibility: Game['visibility']; pin?: string; title?: string }) =>
    req<Game>('POST', '/v1/games', g),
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
  updateClip: (id: string, patch: { title?: string; tags?: string[] }) => req<Clip>('PATCH', `/v1/clips/${id}`, patch),
  deleteClip: (id: string) => req<void>('DELETE', `/v1/clips/${id}`),
};
