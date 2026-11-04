import type { Team } from './scoreboard.js';

export const CLIP_TAGS = [
  'gol', 'defesa', 'falta', 'jogada', 'cartao', 'ponto', 'cesta', 'outro',
  // marcações por esporte (vôlei, basquete, beach tennis, handebol)
  'bloqueio', 'recepcao', 'ataque', 'saque', 'tres', 'toco', 'assistencia', 'smash', 'voleio', 'contra_ataque',
] as const;
export type ClipTag = (typeof CLIP_TAGS)[number];

const TAG_LABEL: Record<ClipTag, string> = {
  gol: 'Gol',
  defesa: 'Defesa',
  falta: 'Falta',
  jogada: 'Jogada',
  cartao: 'Cartão',
  ponto: 'Ponto',
  cesta: 'Cesta',
  outro: 'Lance',
  bloqueio: 'Bloqueio',
  recepcao: 'Recepção',
  ataque: 'Ataque',
  saque: 'Saque',
  tres: 'Bola de 3',
  toco: 'Toco',
  assistencia: 'Assistência',
  smash: 'Smash',
  voleio: 'Voleio',
  contra_ataque: 'Contra-ataque',
};

export interface TitleInput {
  home: Team;
  away: Team;
  /** null quando quem grava escondeu o placar. */
  score: { home: number; away: number } | null;
  period?: number | null;
  minute?: number | null;
  tag?: ClipTag | null;
}

/** Ex.: "Gol • Tigres 2 x 1 Leões • 2ºT 23'" */
export function autoClipTitle(t: TitleInput): string {
  const parts = [
    t.tag ? TAG_LABEL[t.tag] : 'Lance',
    t.score
      ? `${t.home.shortName ?? t.home.name} ${t.score.home} x ${t.score.away} ${t.away.shortName ?? t.away.name}`
      : `${t.home.shortName ?? t.home.name} x ${t.away.shortName ?? t.away.name}`,
  ];
  if (t.minute != null) {
    parts.push(t.period && t.period > 1 ? `${t.period}ºT ${t.minute}'` : `${t.minute}'`);
  }
  return parts.join(' • ');
}

/** Nome de arquivo seguro para o download. */
export function downloadFileName(title: string, clipId: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `lance-${slug || 'corte'}-${clipId}.mp4`;
}
