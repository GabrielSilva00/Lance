/**
 * Modo sem servidor: jogos e cortes guardados só neste celular
 * (Paths.document/offline.json + arquivos MP4 dos cortes).
 */
import { File, Paths } from 'expo-file-system';
import type { Clip, Game, MyPlan, Scoreboard } from '../api/client';
import type { GameMarker } from '../lib/markers';

interface LocalData {
  games: Game[];
  clips: Clip[];
}

const file = () => new File(Paths.document, 'offline.json');
let cache: LocalData | null = null;

async function load(): Promise<LocalData> {
  if (cache) return cache;
  try {
    const f = file();
    cache = f.exists ? (JSON.parse(await f.text()) as LocalData) : { games: [], clips: [] };
  } catch {
    cache = { games: [], clips: [] };
  }
  return cache;
}

async function save() {
  if (cache) await file().write(JSON.stringify(cache));
}

const newLocalId = (p: string) => `local-${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const localStore = {
  async games(): Promise<Game[]> {
    return [...(await load()).games].sort((a, b) => (b as unknown as { createdAt: number }).createdAt - (a as unknown as { createdAt: number }).createdAt);
  },
  async game(id: string): Promise<Game | null> {
    return (await load()).games.find((g) => g.id === id) ?? null;
  },
  async createGame(input: Partial<Game> & Pick<Game, 'homeTeam' | 'awayTeam'>): Promise<Game> {
    const d = await load();
    const now = Date.now();
    const g = {
      id: newLocalId('jogo'),
      title: input.title || `${input.homeTeam.name} x ${input.awayTeam.name}`,
      sport: input.sport ?? 'futsal',
      homeTeam: input.homeTeam,
      awayTeam: input.awayTeam,
      visibility: 'private',
      status: 'scheduled',
      scoreboard: { home: 0, away: 0, period: 1, clockRunning: false, clockElapsedMs: 0, clockUpdatedAtMs: now },
      pass: true,
      display: input.display ?? { scoreboard: true, clock: true },
      orientation: input.orientation ?? 'landscape',
      mode: 'record',
      playbackUrl: '',
      shareUrl: '',
      createdAt: now,
    } as Game & { createdAt: number };
    d.games.push(g);
    await save();
    return g;
  },
  async updateGame(id: string, patch: Partial<Game>): Promise<Game> {
    const d = await load();
    const g = d.games.find((x) => x.id === id);
    if (!g) throw new Error('jogo não encontrado');
    Object.assign(g, patch);
    await save();
    return g;
  },
  async addMarker(gameId: string, m: GameMarker): Promise<void> {
    const d = await load();
    const g = d.games.find((x) => x.id === gameId);
    if (!g) return;
    g.markers = [...(g.markers ?? []).filter((x) => x.id !== m.id), m].sort((a, b) => a.atMs - b.atMs);
    await save();
  },
  async setScoreboard(id: string, sb: Omit<Scoreboard, 'clockUpdatedAtMs'>): Promise<Scoreboard> {
    const g = await localStore.updateGame(id, { scoreboard: { ...sb, clockUpdatedAtMs: Date.now() } });
    return g.scoreboard;
  },
  async clips(): Promise<Clip[]> {
    return [...(await load()).clips].sort((a, b) => b.tappedAtMs - a.tappedAtMs);
  },
  async clip(id: string): Promise<Clip | null> {
    return (await load()).clips.find((c) => c.id === id) ?? null;
  },
  async addClip(input: { gameId: string; uri: string; title: string; tag?: string; seconds: number; tappedAtMs: number; thumbUri?: string | null }): Promise<Clip> {
    const d = await load();
    const c: Clip = {
      id: newLocalId('corte'),
      gameId: input.gameId,
      status: 'ready',
      title: input.title,
      tags: input.tag ? [input.tag] : [],
      seconds: input.seconds,
      durationSec: null,
      tappedAtMs: input.tappedAtMs,
      readyAt: Date.now(),
      downloads: 0,
      pageUrl: '',
      downloadUrl: input.uri,
      videoUrl: input.uri,
      thumbUrl: input.thumbUri ?? null,
      error: null,
    };
    d.clips.push(c);
    await save();
    return c;
  },
  async updateClip(id: string, patch: { title?: string; tags?: string[]; thumbUrl?: string | null }): Promise<Clip> {
    const d = await load();
    const c = d.clips.find((x) => x.id === id);
    if (!c) throw new Error('corte não encontrado');
    Object.assign(c, patch);
    await save();
    return c;
  },
  async deleteClip(id: string): Promise<void> {
    const d = await load();
    const c = d.clips.find((x) => x.id === id);
    if (c?.videoUrl) {
      try {
        const f = new File(c.videoUrl);
        if (f.exists) f.delete();
      } catch {
        // arquivo já apagado
      }
    }
    d.clips = d.clips.filter((x) => x.id !== id);
    await save();
  },
};

/** Sem servidor não há plano nem limites: tudo liberado neste celular. */
export const OFFLINE_PLAN: MyPlan = {
  plan: 'pro',
  planExpiresAt: null,
  gameCredits: 0,
  limits: {
    gamesPerMonth: null,
    clipsPerGame: null,
    clipSeconds: [15, 30, 45, 60],
    retentionDays: null,
    forcedWatermark: false,
    fullVideo: true,
    members: 1,
    sponsorLogo: false,
  },
  usage: { gamesThisMonth: 0 },
  products: [],
  provider: 'fake',
};
