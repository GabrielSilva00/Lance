import type { DisplaySettings, GameMode, Orientation } from '../domain/display.js';
import type { PlanId, ProductId } from '../domain/plans.js';
import type { Scoreboard, Team } from '../domain/scoreboard.js';
import type { ClipTag } from '../domain/titles.js';

export interface User {
  id: string;
  /** E-mail ou telefone E.164 normalizado. */
  destination: string;
  displayName: string;
  createdAt: number;
}

export interface OtpRecord {
  destination: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

export interface Channel {
  id: string;
  ownerId: string;
  handle: string;
  name: string;
  bio: string;
  watermarkEnabled: boolean;
  defaultClipSeconds: number;
  /** Fase 2: espectadores podem publicar cortes no canal do jogo. */
  allowViewerClips: boolean;
  /** Plano pago (vale até planExpiresAt; depois volta ao grátis). */
  plan: PlanId;
  planExpiresAt: number | null;
  /** "Jogos avulsos" comprados e ainda não usados. */
  gameCredits: number;
  /** Pro: quem assiste paga para baixar o corte (prévia protegida). */
  sellClips?: boolean;
  clipPriceCents?: number;
  createdAt: number;
}

export type Visibility = 'public' | 'unlisted' | 'private';
export type GameStatus = 'scheduled' | 'live' | 'ended';
export const SPORTS = ['futsal', 'society', 'futebol', 'volei', 'basquete', 'handebol', 'beach_tennis', 'outro'] as const;
export type Sport = (typeof SPORTS)[number];

export interface Game {
  id: string;
  channelId: string;
  title: string;
  sport: Sport;
  homeTeam: Team;
  awayTeam: Team;
  visibility: Visibility;
  pinHash: string | null;
  streamKey: string;
  status: GameStatus;
  scheduledAt: number | null;
  liveStartedAt: number | null;
  endedAt: number | null;
  scoreboard: Scoreboard;
  display: DisplaySettings;
  orientation: Orientation;
  mode: GameMode;
  /** Jogo avulso pago: tudo do Pro neste jogo. */
  pass: boolean;
  /** Tirado da lista de quem grava (os cortes continuam). */
  hidden?: boolean;
  createdAt: number;
}

export type ClipSource = 'live' | 'device';
export type ClipStatus = 'pending' | 'processing' | 'ready' | 'failed';
export type ClipOrigin = 'recorder' | 'viewer';

export interface Clip {
  id: string;
  gameId: string;
  channelId: string;
  createdBy: string | null;
  /** Id gerado no aparelho para o toque; torna o POST idempotente. */
  clientTapId: string | null;
  origin: ClipOrigin;
  source: ClipSource;
  status: ClipStatus;
  seconds: number;
  windowStartMs: number;
  windowEndMs: number;
  tappedAtMs: number;
  title: string;
  tags: ClipTag[];
  scoreHome: number;
  scoreAway: number;
  gameMinute: number | null;
  videoKey: string | null;
  thumbKey: string | null;
  sizeBytes: number | null;
  durationSec: number | null;
  error: string | null;
  readyAt: number | null;
  downloads: number;
  /** Plano grátis: o corte some depois desta data. null = para sempre. */
  expiresAt: number | null;
  /** À venda: prévia com marca d'água e borrão; o vídeo limpo só após o Pix. */
  previewKey?: string | null;
  priceCents?: number | null;
  createdAt: number;
}

export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';

export interface Payment {
  id: string;
  channelId: string;
  userId: string;
  product: ProductId;
  /** Jogo liberado pelo "jogo avulso" (se comprado de dentro de um jogo). */
  gameId: string | null;
  amountCents: number;
  status: PaymentStatus;
  provider: 'mercadopago' | 'fake';
  providerId: string | null;
  pixCopyPaste: string | null;
  pixQrBase64: string | null;
  expiresAt: number;
  approvedAt: number | null;
  /** Benefício já entregue (evita entregar duas vezes). */
  fulfilled: boolean;
  createdAt: number;
}

/** Compra de um corte por quem assiste (sem conta): o comprador guarda um token. */
export interface ClipSale {
  id: string;
  clipId: string | null;
  channelId: string;
  amountCents: number;
  /** Parte do Lance (o resto é do dono do canal). */
  feeCents: number;
  status: PaymentStatus;
  provider: 'mercadopago' | 'fake';
  providerId: string | null;
  pixCopyPaste: string | null;
  pixQrBase64: string | null;
  buyerTokenHash: string;
  expiresAt: number;
  approvedAt: number | null;
  createdAt: number;
}

export interface Store {
  getUser(id: string): Promise<User | null>;
  getUserByDestination(destination: string): Promise<User | null>;
  createUser(u: User): Promise<void>;

  putOtp(o: OtpRecord): Promise<void>;
  getOtp(destination: string): Promise<OtpRecord | null>;
  bumpOtpAttempts(destination: string): Promise<void>;
  deleteOtp(destination: string): Promise<void>;

  createChannel(c: Channel): Promise<void>;
  getChannel(id: string): Promise<Channel | null>;
  getChannelByOwner(ownerId: string): Promise<Channel | null>;
  getChannelByHandle(handle: string): Promise<Channel | null>;
  updateChannel(id: string, patch: Partial<Omit<Channel, 'id' | 'ownerId' | 'createdAt'>>): Promise<Channel | null>;

  createGame(g: Game): Promise<void>;
  getGame(id: string): Promise<Game | null>;
  updateGame(id: string, patch: Partial<Omit<Game, 'id' | 'channelId' | 'createdAt'>>): Promise<Game | null>;
  listGamesByChannel(channelId: string, opts?: { publicOnly?: boolean; limit?: number }): Promise<Game[]>;

  createClip(c: Clip): Promise<void>;
  getClip(id: string): Promise<Clip | null>;
  findClipByClientTapId(gameId: string, clientTapId: string): Promise<Clip | null>;
  updateClip(id: string, patch: Partial<Omit<Clip, 'id' | 'gameId' | 'channelId' | 'createdAt'>>): Promise<Clip | null>;
  deleteClip(id: string): Promise<void>;
  incrementDownloads(id: string): Promise<void>;
  listClipsByGame(gameId: string, opts?: { readyOnly?: boolean; limit?: number }): Promise<Clip[]>;
  /** Cortes prontos do canal, apenas de jogos públicos quando publicOnly. */
  listClipsByChannel(channelId: string, opts?: { publicOnly?: boolean; limit?: number }): Promise<Clip[]>;

  countGamesByChannelSince(channelId: string, sinceMs: number): Promise<number>;
  /** Cortes que contam no limite do jogo (não conta os que falharam). */
  countClipsByGame(gameId: string): Promise<number>;
  /** Plano pago ou jogo avulso: os cortes deixam de expirar. */
  clearClipExpiry(filter: { channelId: string } | { gameId: string }): Promise<void>;
  listExpiredClips(now: number, limit: number): Promise<Clip[]>;

  createPayment(p: Payment): Promise<void>;
  getPayment(id: string): Promise<Payment | null>;
  updatePayment(id: string, patch: Partial<Omit<Payment, 'id' | 'channelId' | 'userId' | 'createdAt'>>): Promise<Payment | null>;
  /** Já pagou este produto alguma vez (preço de primeiro mês só vale uma vez). */
  hasApprovedPayment(channelId: string, products: string[]): Promise<boolean>;
  /** Marca como entregue; true só para quem marcou primeiro (atômico). */
  markPaymentFulfilled(id: string): Promise<boolean>;

  createClipSale(s: ClipSale): Promise<void>;
  getClipSale(id: string): Promise<ClipSale | null>;
  updateClipSale(id: string, patch: Partial<Pick<ClipSale, 'status' | 'approvedAt'>>): Promise<ClipSale | null>;
  listClipSalesByChannel(channelId: string, limit: number): Promise<ClipSale[]>;

  close(): Promise<void>;
}
