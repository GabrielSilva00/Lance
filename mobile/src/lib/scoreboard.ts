export interface ScoreState {
  home: number;
  away: number;
  period: number;
  clockRunning: boolean;
  clockElapsedMs: number;
  /** Relógio local quando clockElapsedMs foi medido. */
  clockUpdatedAtMs: number;
}

export function initialScore(now: number): ScoreState {
  return { home: 0, away: 0, period: 1, clockRunning: false, clockElapsedMs: 0, clockUpdatedAtMs: now };
}

export function elapsedAt(s: ScoreState, now: number): number {
  return s.clockRunning ? s.clockElapsedMs + Math.max(0, now - s.clockUpdatedAtMs) : s.clockElapsedMs;
}

export function toggleClock(s: ScoreState, now: number): ScoreState {
  return { ...s, clockElapsedMs: elapsedAt(s, now), clockUpdatedAtMs: now, clockRunning: !s.clockRunning };
}

export function addPoint(s: ScoreState, side: 'home' | 'away', delta: 1 | -1): ScoreState {
  return { ...s, [side]: Math.max(0, s[side] + delta) };
}

export function nextPeriod(s: ScoreState, now: number): ScoreState {
  return { ...s, period: s.period + 1, clockRunning: false, clockElapsedMs: 0, clockUpdatedAtMs: now };
}

/** "12:05" */
export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** Volta um tempo (marcou o próximo sem querer). O cronômetro não muda. */
export function prevPeriod(s: ScoreState, now: number): ScoreState {
  if (s.period <= 1) return s;
  void now;
  return { ...s, period: s.period - 1 };
}
