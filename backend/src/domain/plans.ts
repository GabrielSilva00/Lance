/**
 * Planos, limites e produtos à venda (docs/10-estrategia-divulgacao.md).
 *
 * Grátis: 2 jogos/mês, 5 cortes/jogo, cortes de 30 s, marca d'água,
 * cortes guardados por 7 dias, sem vídeo completo na galeria.
 * Pro e Time: sem limites. "Jogo avulso" libera tudo do Pro em um jogo.
 */

export type PlanId = 'free' | 'pro' | 'team';

export interface PlanLimits {
  gamesPerMonth: number | null;
  clipsPerGame: number | null;
  clipSeconds: readonly number[];
  /** Dias que os cortes ficam guardados; null = para sempre. */
  retentionDays: number | null;
  /** Marca d'água obrigatória (não dá para desligar). */
  forcedWatermark: boolean;
  /** Salvar o jogo inteiro na galeria. */
  fullVideo: boolean;
  /** Pessoas gravando no mesmo canal. */
  members: number;
  sponsorLogo: boolean;
}

const ALL_SECONDS = [15, 30, 45, 60] as const;

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: {
    gamesPerMonth: 2,
    clipsPerGame: 5,
    clipSeconds: [30],
    retentionDays: 7,
    forcedWatermark: true,
    fullVideo: false,
    members: 1,
    sponsorLogo: false,
  },
  pro: {
    gamesPerMonth: null,
    clipsPerGame: null,
    clipSeconds: ALL_SECONDS,
    retentionDays: null,
    forcedWatermark: false,
    fullVideo: true,
    members: 1,
    sponsorLogo: false,
  },
  team: {
    gamesPerMonth: null,
    clipsPerGame: null,
    clipSeconds: ALL_SECONDS,
    retentionDays: null,
    forcedWatermark: false,
    fullVideo: true,
    members: 5,
    sponsorLogo: true,
  },
};

export type ProductId = 'pro_month' | 'pro_year' | 'team_month' | 'game_pass';

export interface Product {
  id: ProductId;
  title: string;
  description: string;
  priceCents: number;
  /** Preço do primeiro mês para quem nunca pagou o Pro. */
  introPriceCents?: number;
  plan?: PlanId;
  days?: number;
}

export const PRODUCTS: Record<ProductId, Product> = {
  pro_month: {
    id: 'pro_month',
    title: 'Pro mensal',
    description: 'Jogos e cortes ilimitados, sem marca d’água, jogo inteiro na galeria. 30 dias.',
    priceCents: 1990,
    introPriceCents: 990,
    plan: 'pro',
    days: 30,
  },
  pro_year: {
    id: 'pro_year',
    title: 'Pro anual',
    description: 'Tudo do Pro por 365 dias (sai por R$ 14,92 por mês).',
    priceCents: 17900,
    plan: 'pro',
    days: 365,
  },
  team_month: {
    id: 'team_month',
    title: 'Time mensal',
    description: 'Tudo do Pro com o logo do time no vídeo. 30 dias.',
    priceCents: 4990,
    plan: 'team',
    days: 30,
  },
  game_pass: {
    id: 'game_pass',
    title: 'Jogo avulso',
    description: 'Libera tudo do Pro em um jogo: cortes ilimitados, sem marca d’água, jogo inteiro na galeria.',
    priceCents: 490,
  },
};

export interface PlanState {
  plan: PlanId;
  planExpiresAt: number | null;
}

/** Plano que vale agora (um plano pago vencido volta a ser o grátis). */
export function effectivePlan(s: PlanState, now = Date.now()): PlanId {
  if (s.plan === 'free') return 'free';
  return s.planExpiresAt != null && s.planExpiresAt > now ? s.plan : 'free';
}

/** Limites que valem para um jogo: o jogo avulso libera tudo do Pro naquele jogo. */
export function limitsFor(s: PlanState, gamePass: boolean, now = Date.now()): PlanLimits {
  const plan = effectivePlan(s, now);
  if (plan === 'free' && gamePass) return PLAN_LIMITS.pro;
  return PLAN_LIMITS[plan];
}

/** Novo vencimento ao comprar `days` dias: soma ao que ainda resta, se houver. */
export function extendPlan(s: PlanState, plan: PlanId, days: number, now = Date.now()): PlanState {
  const current = effectivePlan(s, now);
  const base = current !== 'free' && s.planExpiresAt != null ? s.planExpiresAt : now;
  return { plan, planExpiresAt: base + days * 24 * 3600_000 };
}

/** Início do mês corrente no horário de Brasília (UTC−3), em ms. */
export function monthStartBrt(now = Date.now()): number {
  const offset = 3 * 3600_000;
  const d = new Date(now - offset);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + offset;
}

export function formatBRL(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

/** Venda de cortes: parte do Lance sobre cada venda (o resto é de quem gravou). */
export const CLIP_SALE_FEE_PCT = 20;
export const CLIP_PRICE_MIN_CENTS = 200;
export const CLIP_PRICE_MAX_CENTS = 10_000;
