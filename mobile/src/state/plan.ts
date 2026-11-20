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
  | 'live' // transmitir ao vivo
  | 'replay' // replay do lance para quem assiste
  | 'story' // corte no Story do Instagram
  | 'longCut' // segurar o CORTAR = 60 s
  | 'unlimitedCuts' // mais de FREE_CUTS_PER_GAME cortes por jogo
  | 'missedLong' // "Perdi o lance" além de 2 min
  | 'voiceCut'
  | 'volumeCut'
  | 'customScreens' // imagem e música próprias na espera e no intervalo
  | 'logos' // escudos no placar
  | 'fullVideo' // jogo inteiro na galeria
  | 'sellClips';

export const FREE_CUTS_PER_GAME = 10;
/** "Perdi o lance" no Grátis: só até 2 minutos atrás. */
export const FREE_MISSED_MAX_MIN = 2;

export const FEATURE_TEXT: Record<ProFeature, { title: string; text: string }> = {
  live: { title: 'Live', text: 'Transmitir no YouTube, Instagram e Facebook.' },
  replay: { title: 'Replay', text: 'Mostra o lance de novo, em câmera lenta, para quem assiste.' },
  story: { title: 'Corte no Story', text: 'Depois de cada corte, o app pergunta se você quer postar no Story.' },
  longCut: { title: 'Corte de 60 segundos', text: 'Segure o CORTAR para salvar 60 s.' },
  unlimitedCuts: { title: 'Cortes sem limite', text: `No Grátis são até ${FREE_CUTS_PER_GAME} cortes por jogo. O jogo continua gravando normalmente.` },
  missedLong: { title: 'Perdi o lance: até 10 min', text: `No Grátis dá para voltar até ${FREE_MISSED_MAX_MIN} min. No Pro, até 10 min.` },
  voiceCut: { title: 'Comando de voz "Corta!"', text: 'Fale e o lance é salvo.' },
  volumeCut: { title: 'Corte pelo controle', text: 'Volume ou controle Bluetooth viram CORTAR.' },
  customScreens: { title: 'Telas com a sua cara', text: 'Sua imagem e música na espera e no intervalo.' },
  logos: { title: 'Escudos no placar', text: 'Escudo de cada time no placar.' },
  fullVideo: { title: 'Jogo inteiro na galeria', text: 'Salvar o jogo todo na galeria.' },
  sellClips: { title: 'Vender cortes', text: 'Cobre no Pix pelos seus cortes.' },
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
    ] as MyPlan['products'],
    provider: 'fake',
  };
}

/** Tabela Grátis x Pro (tela de planos). true = tem; texto = tem com limite. */
export const COMPARISON: Array<{ label: string; free: boolean | string; pro: boolean | string }> = [
  { label: 'Gravar jogos', free: true, pro: true },
  { label: 'Placar, tempo e marcações', free: true, pro: true },
  { label: 'Cortes por jogo', free: `${FREE_CUTS_PER_GAME}`, pro: 'Sem limite' },
  { label: 'Corte de 60 s (segurar)', free: false, pro: true },
  { label: 'Perdi o lance', free: `${FREE_MISSED_MAX_MIN} min`, pro: '10 min' },
  { label: 'Melhores momentos', free: true, pro: true },
  { label: 'Live (YouTube, Insta, Face)', free: false, pro: true },
  { label: 'Replay do lance (botão ou voz)', free: false, pro: true },
  { label: 'Corte no Story do Instagram', free: false, pro: true },
  { label: 'Comando de voz "Corta!"', free: false, pro: true },
  { label: 'Controle Bluetooth e volume', free: false, pro: true },
  { label: 'Escudos dos times', free: false, pro: true },
  { label: 'Sua imagem e música na pausa', free: false, pro: true },
  { label: 'Jogo inteiro na galeria', free: false, pro: true },
  { label: 'Vender cortes', free: false, pro: true },
];
