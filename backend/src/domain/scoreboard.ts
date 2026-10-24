export interface Team {
  name: string;
  shortName?: string;
  color?: string;
  logoUrl?: string;
}

export interface Scoreboard {
  home: number;
  away: number;
  /** 1º tempo, 2º tempo, set, quarto... */
  period: number;
  clockRunning: boolean;
  /** Tempo de jogo acumulado até clockUpdatedAtMs. */
  clockElapsedMs: number;
  clockUpdatedAtMs: number;
}

export function emptyScoreboard(now: number): Scoreboard {
  return { home: 0, away: 0, period: 1, clockRunning: false, clockElapsedMs: 0, clockUpdatedAtMs: now };
}

/** Tempo de jogo em um instante qualquer (ex.: no toque do corte). */
export function clockAt(sb: Scoreboard, atMs: number): number {
  if (!sb.clockRunning) return sb.clockElapsedMs;
  return sb.clockElapsedMs + Math.max(0, atMs - sb.clockUpdatedAtMs);
}

/** Minuto no estilo do futebol: 0:00–0:59 é o minuto 1. */
export function gameMinute(sb: Scoreboard, atMs: number): number | null {
  const elapsed = clockAt(sb, atMs);
  if (elapsed <= 0 && !sb.clockRunning) return null;
  return Math.floor(elapsed / 60_000) + 1;
}
