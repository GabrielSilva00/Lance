import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { DEFAULT_DISPLAY, DEFAULT_MODE, DEFAULT_ORIENTATION } from '../domain/display.js';
import type { Channel, Clip, ClipSale, Game, OtpRecord, Payment, Store, User } from './types.js';

type Row = Record<string, unknown>;

const num = (v: unknown): number => Number(v);
const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v));

const CHANNEL_COLS = {
  handle: 'handle',
  name: 'name',
  bio: 'bio',
  watermarkEnabled: 'watermark_enabled',
  defaultClipSeconds: 'default_clip_seconds',
  allowViewerClips: 'allow_viewer_clips',
  plan: 'plan',
  planExpiresAt: 'plan_expires_at',
  gameCredits: 'game_credits',
  sellClips: 'sell_clips',
  clipPriceCents: 'clip_price_cents',
} as const;

const GAME_COLS = {
  title: 'title',
  sport: 'sport',
  homeTeam: 'home_team',
  awayTeam: 'away_team',
  visibility: 'visibility',
  pinHash: 'pin_hash',
  streamKey: 'stream_key',
  status: 'status',
  scheduledAt: 'scheduled_at',
  liveStartedAt: 'live_started_at',
  endedAt: 'ended_at',
  scoreboard: 'scoreboard',
  display: 'display',
  orientation: 'orientation',
  mode: 'mode',
  pass: 'pass',
  hidden: 'hidden',
} as const;
const GAME_JSON = new Set(['home_team', 'away_team', 'scoreboard', 'display']);

const CLIP_COLS = {
  createdBy: 'created_by',
  origin: 'origin',
  source: 'source',
  status: 'status',
  seconds: 'seconds',
  windowStartMs: 'window_start_ms',
  windowEndMs: 'window_end_ms',
  tappedAtMs: 'tapped_at_ms',
  title: 'title',
  tags: 'tags',
  scoreHome: 'score_home',
  scoreAway: 'score_away',
  gameMinute: 'game_minute',
  videoKey: 'video_key',
  thumbKey: 'thumb_key',
  sizeBytes: 'size_bytes',
  durationSec: 'duration_sec',
  error: 'error',
  readyAt: 'ready_at',
  downloads: 'downloads',
  expiresAt: 'expires_at',
  previewKey: 'preview_key',
  priceCents: 'price_cents',
} as const;

const PAYMENT_COLS = {
  status: 'status',
  providerId: 'provider_id',
  pixCopyPaste: 'pix_copy_paste',
  pixQrBase64: 'pix_qr_base64',
  expiresAt: 'expires_at',
  approvedAt: 'approved_at',
  fulfilled: 'fulfilled',
  gameId: 'game_id',
} as const;

function toChannel(r: Row): Channel {
  return {
    id: r.id as string,
    ownerId: r.owner_id as string,
    handle: r.handle as string,
    name: r.name as string,
    bio: r.bio as string,
    watermarkEnabled: r.watermark_enabled as boolean,
    defaultClipSeconds: num(r.default_clip_seconds),
    allowViewerClips: r.allow_viewer_clips as boolean,
    plan: (r.plan as Channel['plan']) ?? 'free',
    planExpiresAt: numOrNull(r.plan_expires_at),
    gameCredits: num(r.game_credits ?? 0),
    sellClips: Boolean(r.sell_clips ?? false),
    clipPriceCents: num(r.clip_price_cents ?? 500),
    createdAt: num(r.created_at),
  };
}

function toGame(r: Row): Game {
  return {
    id: r.id as string,
    channelId: r.channel_id as string,
    title: r.title as string,
    sport: r.sport as Game['sport'],
    homeTeam: r.home_team as Game['homeTeam'],
    awayTeam: r.away_team as Game['awayTeam'],
    visibility: r.visibility as Game['visibility'],
    pinHash: (r.pin_hash as string | null) ?? null,
    streamKey: r.stream_key as string,
    status: r.status as Game['status'],
    scheduledAt: numOrNull(r.scheduled_at),
    liveStartedAt: numOrNull(r.live_started_at),
    endedAt: numOrNull(r.ended_at),
    scoreboard: r.scoreboard as Game['scoreboard'],
    display: (r.display as Game['display']) ?? { ...DEFAULT_DISPLAY },
    orientation: (r.orientation as Game['orientation']) ?? DEFAULT_ORIENTATION,
    mode: (r.mode as Game['mode']) ?? DEFAULT_MODE,
    pass: Boolean(r.pass),
    hidden: Boolean(r.hidden ?? false),
    createdAt: num(r.created_at),
  };
}

function toClip(r: Row): Clip {
  return {
    id: r.id as string,
    gameId: r.game_id as string,
    channelId: r.channel_id as string,
    createdBy: (r.created_by as string | null) ?? null,
    clientTapId: (r.client_tap_id as string | null) ?? null,
    origin: r.origin as Clip['origin'],
    source: r.source as Clip['source'],
    status: r.status as Clip['status'],
    seconds: num(r.seconds),
    windowStartMs: num(r.window_start_ms),
    windowEndMs: num(r.window_end_ms),
    tappedAtMs: num(r.tapped_at_ms),
    title: r.title as string,
    tags: (r.tags as Clip['tags']) ?? [],
    scoreHome: num(r.score_home),
    scoreAway: num(r.score_away),
    gameMinute: numOrNull(r.game_minute),
    videoKey: (r.video_key as string | null) ?? null,
    thumbKey: (r.thumb_key as string | null) ?? null,
    sizeBytes: numOrNull(r.size_bytes),
    durationSec: numOrNull(r.duration_sec),
    error: (r.error as string | null) ?? null,
    readyAt: numOrNull(r.ready_at),
    downloads: num(r.downloads),
    expiresAt: numOrNull(r.expires_at),
    previewKey: (r.preview_key as string | null) ?? null,
    priceCents: numOrNull(r.price_cents),
    createdAt: num(r.created_at),
  };
}

/** Monta "SET a = $2, b = $3" a partir de um patch e de um mapa campo→coluna. */
function buildSet(
  patch: Record<string, unknown>,
  cols: Record<string, string>,
  json: Set<string> = new Set(),
): { sql: string; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    const col = cols[k];
    if (!col || v === undefined) continue;
    values.push(json.has(col) ? JSON.stringify(v) : v);
    sets.push(`${col} = $${values.length + 1}`);
  }
  return { sql: sets.join(', '), values };
}

export class PostgresStore implements Store {
  constructor(private pool: pg.Pool) {}

  static connect(url: string): PostgresStore {
    return new PostgresStore(new pg.Pool({ connectionString: url, max: 10 }));
  }

  get db(): pg.Pool {
    return this.pool;
  }

  async migrate(dir = path.resolve(import.meta.dirname, '../../migrations')): Promise<void> {
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) await this.pool.query(await readFile(path.join(dir, f), 'utf8'));
  }

  private async one<T>(sql: string, values: unknown[], map: (r: Row) => T): Promise<T | null> {
    const r = await this.pool.query(sql, values);
    return r.rows[0] ? map(r.rows[0]) : null;
  }

  async getUser(id: string) {
    return this.one('SELECT * FROM users WHERE id = $1', [id], toUser);
  }
  async getUserByDestination(destination: string) {
    return this.one('SELECT * FROM users WHERE destination = $1', [destination], toUser);
  }
  async createUser(u: User) {
    await this.pool.query('INSERT INTO users (id, destination, display_name, created_at) VALUES ($1,$2,$3,$4)', [
      u.id,
      u.destination,
      u.displayName,
      u.createdAt,
    ]);
  }

  async putOtp(o: OtpRecord) {
    await this.pool.query(
      `INSERT INTO otp_codes (destination, code_hash, expires_at, attempts) VALUES ($1,$2,$3,$4)
       ON CONFLICT (destination) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = EXCLUDED.attempts`,
      [o.destination, o.codeHash, o.expiresAt, o.attempts],
    );
  }
  async getOtp(destination: string) {
    return this.one('SELECT * FROM otp_codes WHERE destination = $1', [destination], (r) => ({
      destination: r.destination as string,
      codeHash: r.code_hash as string,
      expiresAt: num(r.expires_at),
      attempts: num(r.attempts),
    }));
  }
  async bumpOtpAttempts(destination: string) {
    await this.pool.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE destination = $1', [destination]);
  }
  async deleteOtp(destination: string) {
    await this.pool.query('DELETE FROM otp_codes WHERE destination = $1', [destination]);
  }

  async createChannel(c: Channel) {
    await this.pool.query(
      `INSERT INTO channels (id, owner_id, handle, name, bio, watermark_enabled, default_clip_seconds, allow_viewer_clips, created_at,
         plan, plan_expires_at, game_credits)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [c.id, c.ownerId, c.handle, c.name, c.bio, c.watermarkEnabled, c.defaultClipSeconds, c.allowViewerClips, c.createdAt, c.plan, c.planExpiresAt, c.gameCredits],
    );
  }
  async getChannel(id: string) {
    return this.one('SELECT * FROM channels WHERE id = $1', [id], toChannel);
  }
  async getChannelByOwner(ownerId: string) {
    return this.one('SELECT * FROM channels WHERE owner_id = $1', [ownerId], toChannel);
  }
  async getChannelByHandle(handle: string) {
    return this.one('SELECT * FROM channels WHERE handle = $1', [handle], toChannel);
  }
  async updateChannel(id: string, patch: Partial<Channel>) {
    const { sql, values } = buildSet(patch, CHANNEL_COLS);
    if (!sql) return this.getChannel(id);
    return this.one(`UPDATE channels SET ${sql} WHERE id = $1 RETURNING *`, [id, ...values], toChannel);
  }

  async createGame(g: Game) {
    await this.pool.query(
      `INSERT INTO games (id, channel_id, title, sport, home_team, away_team, visibility, pin_hash, stream_key, status,
         scheduled_at, live_started_at, ended_at, scoreboard, created_at, display, orientation, mode, pass)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        g.id,
        g.channelId,
        g.title,
        g.sport,
        JSON.stringify(g.homeTeam),
        JSON.stringify(g.awayTeam),
        g.visibility,
        g.pinHash,
        g.streamKey,
        g.status,
        g.scheduledAt,
        g.liveStartedAt,
        g.endedAt,
        JSON.stringify(g.scoreboard),
        g.createdAt,
        JSON.stringify(g.display),
        g.orientation,
        g.mode,
        g.pass,
      ],
    );
  }
  async getGame(id: string) {
    return this.one('SELECT * FROM games WHERE id = $1', [id], toGame);
  }
  async updateGame(id: string, patch: Partial<Game>) {
    const { sql, values } = buildSet(patch, GAME_COLS, GAME_JSON);
    if (!sql) return this.getGame(id);
    return this.one(`UPDATE games SET ${sql} WHERE id = $1 RETURNING *`, [id, ...values], toGame);
  }
  async listGamesByChannel(channelId: string, opts: { publicOnly?: boolean; limit?: number } = {}) {
    const r = await this.pool.query(
      `SELECT * FROM games WHERE channel_id = $1 ${opts.publicOnly ? "AND visibility = 'public'" : ''}
       ORDER BY created_at DESC LIMIT $2`,
      [channelId, opts.limit ?? 50],
    );
    return r.rows.map(toGame);
  }

  async createClip(c: Clip) {
    await this.pool.query(
      `INSERT INTO clips (id, game_id, channel_id, created_by, client_tap_id, origin, source, status, seconds, window_start_ms, window_end_ms,
         tapped_at_ms, title, tags, score_home, score_away, game_minute, video_key, thumb_key, size_bytes, duration_sec,
         error, ready_at, downloads, created_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)`,
      [
        c.id,
        c.gameId,
        c.channelId,
        c.createdBy,
        c.clientTapId,
        c.origin,
        c.source,
        c.status,
        c.seconds,
        c.windowStartMs,
        c.windowEndMs,
        c.tappedAtMs,
        c.title,
        c.tags,
        c.scoreHome,
        c.scoreAway,
        c.gameMinute,
        c.videoKey,
        c.thumbKey,
        c.sizeBytes,
        c.durationSec,
        c.error,
        c.readyAt,
        c.downloads,
        c.createdAt,
        c.expiresAt,
      ],
    );
  }
  async getClip(id: string) {
    return this.one('SELECT * FROM clips WHERE id = $1', [id], toClip);
  }
  async findClipByClientTapId(gameId: string, clientTapId: string) {
    return this.one('SELECT * FROM clips WHERE game_id = $1 AND client_tap_id = $2', [gameId, clientTapId], toClip);
  }
  async updateClip(id: string, patch: Partial<Clip>) {
    const { sql, values } = buildSet(patch, CLIP_COLS);
    if (!sql) return this.getClip(id);
    return this.one(`UPDATE clips SET ${sql} WHERE id = $1 RETURNING *`, [id, ...values], toClip);
  }
  async deleteClip(id: string) {
    await this.pool.query('DELETE FROM clips WHERE id = $1', [id]);
  }
  async incrementDownloads(id: string) {
    await this.pool.query('UPDATE clips SET downloads = downloads + 1 WHERE id = $1', [id]);
  }
  async listClipsByGame(gameId: string, opts: { readyOnly?: boolean; limit?: number } = {}) {
    const r = await this.pool.query(
      `SELECT * FROM clips WHERE game_id = $1 AND (expires_at IS NULL OR expires_at > ${Date.now()}) ${opts.readyOnly ? "AND status = 'ready'" : ''}
       ORDER BY tapped_at_ms DESC LIMIT $2`,
      [gameId, opts.limit ?? 100],
    );
    return r.rows.map(toClip);
  }
  async listClipsByChannel(channelId: string, opts: { publicOnly?: boolean; limit?: number } = {}) {
    const r = await this.pool.query(
      `SELECT c.* FROM clips c JOIN games g ON g.id = c.game_id
       WHERE c.channel_id = $1 AND c.status = 'ready' AND (c.expires_at IS NULL OR c.expires_at > ${Date.now()}) ${opts.publicOnly ? "AND g.visibility = 'public'" : ''}
       ORDER BY c.tapped_at_ms DESC LIMIT $2`,
      [channelId, opts.limit ?? 50],
    );
    return r.rows.map(toClip);
  }

  async countGamesByChannelSince(channelId: string, sinceMs: number) {
    const r = await this.pool.query('SELECT count(*)::int AS n FROM games WHERE channel_id = $1 AND created_at >= $2', [channelId, sinceMs]);
    return r.rows[0].n as number;
  }
  async countClipsByGame(gameId: string) {
    const r = await this.pool.query("SELECT count(*)::int AS n FROM clips WHERE game_id = $1 AND status <> 'failed'", [gameId]);
    return r.rows[0].n as number;
  }
  async clearClipExpiry(filter: { channelId: string } | { gameId: string }) {
    if ('channelId' in filter) await this.pool.query('UPDATE clips SET expires_at = NULL WHERE channel_id = $1', [filter.channelId]);
    else await this.pool.query('UPDATE clips SET expires_at = NULL WHERE game_id = $1', [filter.gameId]);
  }
  async listExpiredClips(now: number, limit: number) {
    const r = await this.pool.query('SELECT * FROM clips WHERE expires_at IS NOT NULL AND expires_at <= $1 LIMIT $2', [now, limit]);
    return r.rows.map(toClip);
  }

  async createPayment(p: Payment) {
    await this.pool.query(
      `INSERT INTO payments (id, channel_id, user_id, product, game_id, amount_cents, status, provider, provider_id,
         pix_copy_paste, pix_qr_base64, expires_at, approved_at, fulfilled, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [p.id, p.channelId, p.userId, p.product, p.gameId, p.amountCents, p.status, p.provider, p.providerId,
        p.pixCopyPaste, p.pixQrBase64, p.expiresAt, p.approvedAt, p.fulfilled, p.createdAt],
    );
  }
  async getPayment(id: string) {
    return this.one('SELECT * FROM payments WHERE id = $1', [id], toPayment);
  }
  async updatePayment(id: string, patch: Partial<Payment>) {
    const { sql, values } = buildSet(patch, PAYMENT_COLS);
    if (!sql) return this.getPayment(id);
    return this.one(`UPDATE payments SET ${sql} WHERE id = $1 RETURNING *`, [id, ...values], toPayment);
  }
  async markPaymentFulfilled(id: string) {
    const r = await this.pool.query('UPDATE payments SET fulfilled = TRUE WHERE id = $1 AND fulfilled = FALSE', [id]);
    return r.rowCount === 1;
  }
  async hasApprovedPayment(channelId: string, products: string[]) {
    const r = await this.pool.query("SELECT 1 FROM payments WHERE channel_id = $1 AND status = 'approved' AND product = ANY($2) LIMIT 1", [channelId, products]);
    return r.rowCount! > 0;
  }

  async createClipSale(x: ClipSale) {
    await this.pool.query(
      `INSERT INTO clip_sales (id, clip_id, channel_id, amount_cents, fee_cents, status, provider, provider_id, pix_copy_paste,
         pix_qr_base64, buyer_token_hash, expires_at, approved_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [x.id, x.clipId, x.channelId, x.amountCents, x.feeCents, x.status, x.provider, x.providerId, x.pixCopyPaste,
        x.pixQrBase64, x.buyerTokenHash, x.expiresAt, x.approvedAt, x.createdAt],
    );
  }
  async getClipSale(id: string) {
    return this.one('SELECT * FROM clip_sales WHERE id = $1', [id], toClipSale);
  }
  async updateClipSale(id: string, patch: Partial<Pick<ClipSale, 'status' | 'approvedAt'>>) {
    const { sql, values } = buildSet(patch, { status: 'status', approvedAt: 'approved_at' });
    if (!sql) return this.getClipSale(id);
    return this.one(`UPDATE clip_sales SET ${sql} WHERE id = $1 RETURNING *`, [id, ...values], toClipSale);
  }
  async listClipSalesByChannel(channelId: string, limit: number) {
    const r = await this.pool.query('SELECT * FROM clip_sales WHERE channel_id = $1 ORDER BY created_at DESC LIMIT $2', [channelId, limit]);
    return r.rows.map(toClipSale);
  }

  async close() {
    await this.pool.end();
  }
}

function toClipSale(r: Row): ClipSale {
  return {
    id: r.id as string,
    clipId: (r.clip_id as string | null) ?? null,
    channelId: r.channel_id as string,
    amountCents: num(r.amount_cents),
    feeCents: num(r.fee_cents),
    status: r.status as ClipSale['status'],
    provider: r.provider as ClipSale['provider'],
    providerId: (r.provider_id as string | null) ?? null,
    pixCopyPaste: (r.pix_copy_paste as string | null) ?? null,
    pixQrBase64: (r.pix_qr_base64 as string | null) ?? null,
    buyerTokenHash: r.buyer_token_hash as string,
    expiresAt: num(r.expires_at),
    approvedAt: numOrNull(r.approved_at),
    createdAt: num(r.created_at),
  };
}

function toUser(r: Row): User {
  return {
    id: r.id as string,
    destination: r.destination as string,
    displayName: r.display_name as string,
    createdAt: num(r.created_at),
  };
}

function toPayment(r: Row): Payment {
  return {
    id: r.id as string,
    channelId: r.channel_id as string,
    userId: r.user_id as string,
    product: r.product as Payment['product'],
    gameId: (r.game_id as string | null) ?? null,
    amountCents: num(r.amount_cents),
    status: r.status as Payment['status'],
    provider: r.provider as Payment['provider'],
    providerId: (r.provider_id as string | null) ?? null,
    pixCopyPaste: (r.pix_copy_paste as string | null) ?? null,
    pixQrBase64: (r.pix_qr_base64 as string | null) ?? null,
    expiresAt: num(r.expires_at),
    approvedAt: numOrNull(r.approved_at),
    fulfilled: Boolean(r.fulfilled),
    createdAt: num(r.created_at),
  };
}
