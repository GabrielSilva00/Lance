/**
 * Marcações do CORTAR por esporte: o corte já sai com o nome do lance.
 * Rótulos curtos para caber 4 botões na largura de um celular em pé.
 */
export interface SportTag {
  tag: string;
  label: string;
}

const FUTEBOL: SportTag[] = [
  { tag: 'gol', label: 'Gol' },
  { tag: 'defesa', label: 'Defesa' },
  { tag: 'falta', label: 'Falta' },
  { tag: 'jogada', label: 'Jogada' },
];

export const SPORT_TAGS: Record<string, SportTag[]> = {
  futsal: FUTEBOL,
  society: FUTEBOL,
  futebol: FUTEBOL,
  volei: [
    { tag: 'ponto', label: 'Ponto' },
    { tag: 'bloqueio', label: 'Bloqueio' },
    { tag: 'recepcao', label: 'Recepção' },
    { tag: 'saque', label: 'Saque' },
  ],
  basquete: [
    { tag: 'cesta', label: 'Cesta' },
    { tag: 'tres', label: '3 pontos' },
    { tag: 'toco', label: 'Toco' },
    { tag: 'assistencia', label: 'Assist.' },
  ],
  handebol: [
    { tag: 'gol', label: 'Gol' },
    { tag: 'defesa', label: 'Defesa' },
    { tag: 'contra_ataque', label: 'Contra-at.' },
    { tag: 'falta', label: 'Falta' },
  ],
  beach_tennis: [
    { tag: 'ponto', label: 'Ponto' },
    { tag: 'smash', label: 'Smash' },
    { tag: 'voleio', label: 'Voleio' },
    { tag: 'defesa', label: 'Defesa' },
  ],
};

export function tagsFor(sport: string | undefined): SportTag[] {
  return SPORT_TAGS[sport ?? ''] ?? FUTEBOL;
}
