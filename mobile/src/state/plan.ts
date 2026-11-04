/**
 * Regras do plano Grátis x Pro (ver docs/14-planos-gratis-pro.md).
 *
 * Toda conta nova de quem grava ganha 7 dias de Pro. Depois, o Grátis continua
 * gravando e cortando sem travar o jogo, mas os recursos que dão "cara de
 * transmissão profissional" ficam no Pro.
 */
import type { MyPlan } from '../api/client';
import type { Account } from './accounts';

export type ProFeature =
  | 'longCut' // segurar o CORTAR = 60 s
  | 'unlimitedCuts' // mais de FREE_CUTS_PER_GAME cortes por jogo
  | 'missedLong' // "Perdi o lance" além de 2 min
  | 'voiceCut'
  | 'volumeCut'
  | 'customScreens' // imagem e música próprias na espera e no intervalo
  | 'logos' // escudos no placar
  | 'fullVideo' // jogo inteiro na galeria
  | 'sellClips'
  | 'ai';

export const FREE_CUTS_PER_GAME = 10;
/** "Perdi o lance" no Grátis: só até 2 minutos atrás. */
export const FREE_MISSED_MAX_MIN = 2;

export const FEATURE_TEXT: Record<ProFeature, { title: string; text: string }> = {
  longCut: { title: 'Corte de 60 segundos', text: 'Segurar o CORTAR para salvar 60 s é do Pro. No Grátis, cada toque salva 30 s.' },
  unlimitedCuts: { title: 'Cortes sem limite', text: `No Grátis são até ${FREE_CUTS_PER_GAME} cortes por jogo. O jogo continua gravando normalmente.` },
  missedLong: { title: 'Perdi o lance: até 10 min', text: `No Grátis dá para voltar até ${FREE_MISSED_MAX_MIN} min. No Pro, até 10 min.` },
  voiceCut: { title: 'Comando de voz "Corta!"', text: 'Fale e o lance é salvo, sem tocar no celular.' },
  volumeCut: { title: 'Corte pelo controle', text: 'Botão de volume e controle Bluetooth de selfie viram CORTAR.' },
  customScreens: { title: 'Telas com a sua cara', text: 'Imagem e música próprias no "Já vamos começar" e no intervalo. No Grátis, usa a tela do Lance.' },
  logos: { title: 'Escudos no placar', text: 'O escudo de cada time no placar da tela, da live e dos cortes.' },
  fullVideo: { title: 'Jogo inteiro na galeria', text: 'Salvar o vídeo do jogo todo no celular. No Grátis, você salva os cortes e os melhores momentos.' },
  sellClips: { title: 'Vender cortes', text: 'Quem abre o link vê a prévia protegida e paga no Pix para baixar.' },
  ai: { title: 'Achar jogador (IA)', text: 'Mande a foto do jogador e a IA separa os lances em que ele aparece.' },
};

export interface Entitlements {
  plan: 'free' | 'pro';
  role: Account['role'];
  /** Pro por causa do teste grátis. */
  trial: boolean;
  trialDaysLeft: number;
  /** O teste já acabou e não assinou. */
  trialEnded: boolean;
  proUntil: number | null;
  can(f: ProFeature): boolean;
}

const DAY = 24 * 60 * 60 * 1000;

export function entitlementsFor(a: Account | null, now = Date.now()): Entitlements {
  const paid = a?.proUntil != null && a.proUntil > now;
  const trial = !paid && a?.trialEndsAt != null && a.trialEndsAt > now;
  const pro = paid || trial;
  return {
    plan: pro ? 'pro' : 'free',
    role: a?.role ?? 'creator',
    trial,
    trialDaysLeft: trial && a?.trialEndsAt ? Math.max(1, Math.ceil((a.trialEndsAt - now) / DAY)) : 0,
    trialEnded: !pro && a?.trialEndsAt != null,
    proUntil: paid ? a!.proUntil : trial ? a!.trialEndsAt : null,
    can: () => pro,
  };
}

/** Plano no formato que as telas antigas (vindas do servidor) já entendem. */
export function toMyPlan(e: Entitlements): MyPlan {
  const pro = e.plan === 'pro';
  return {
    plan: e.plan,
    planExpiresAt: e.proUntil,
    gameCredits: 0,
    limits: {
      gamesPerMonth: null,
      clipsPerGame: pro ? null : FREE_CUTS_PER_GAME,
      clipSeconds: pro ? [15, 30, 45, 60] : [30],
      retentionDays: null,
      forcedWatermark: false,
      fullVideo: pro,
      members: 1,
      sponsorLogo: false,
    },
    usage: { gamesThisMonth: 0 },
    products: [
      { id: 'pro_month', title: 'Pro mensal', description: 'Tudo liberado por 30 dias', priceCents: 1990, priceForYouCents: 1990 },
      { id: 'pro_year', title: 'Pro anual', description: '12 meses', priceCents: 17900, priceForYouCents: 17900 },
      { id: 'team_month', title: 'Time', description: 'Escolinhas e times', priceCents: 4990, priceForYouCents: 4990 },
      { id: 'game_pass', title: 'Jogo avulso', description: 'Pro só para um jogo', priceCents: 490, priceForYouCents: 490 },
    ] as MyPlan['products'],
    provider: 'fake',
  };
}
