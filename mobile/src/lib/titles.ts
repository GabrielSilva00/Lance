/** Mesmo título automático do servidor (backend/src/domain/titles.ts), para o modo sem servidor. */
const TAG_LABEL: Record<string, string> = {
  replay: 'Replay',
  gol: 'Gol',
  defesa: 'Defesa',
  falta: 'Falta',
  jogada: 'Jogada',
  cartao: 'Cartão',
  ponto: 'Ponto',
  cesta: 'Cesta',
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

export function autoClipTitle(t: {
  home: string;
  away: string;
  score: { home: number; away: number } | null;
  period?: number | null;
  minute?: number | null;
  tag?: string | null;
}): string {
  const parts = [t.tag ? (TAG_LABEL[t.tag] ?? 'Lance') : 'Lance', t.score ? `${t.home} ${t.score.home} x ${t.score.away} ${t.away}` : `${t.home} x ${t.away}`];
  if (t.minute != null) parts.push(t.period && t.period > 1 ? `${t.period}ºT ${t.minute}'` : `${t.minute}'`);
  return parts.join(' • ');
}

/** Nome da marcação (gol → Gol). */
export function tagLabel(tag?: string | null): string {
  return tag ? (TAG_LABEL[tag] ?? 'Lance') : 'Lance';
}
