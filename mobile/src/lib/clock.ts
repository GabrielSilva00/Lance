/**
 * Sincronização de relógio com o servidor (estilo NTP). O toque do corte é
 * convertido para o relógio do servidor, que é o mesmo do PDT do HLS.
 */

export interface ClockSample {
  /** Relógio local antes da requisição. */
  t0: number;
  /** Relógio do servidor na resposta. */
  server: number;
  /** Relógio local depois da resposta. */
  t1: number;
}

/** offset = servidor - local, usando a amostra de menor ida e volta. */
export function estimateOffset(samples: ClockSample[]): { offsetMs: number; rttMs: number } | null {
  const valid = samples.filter((s) => s.t1 >= s.t0);
  if (valid.length === 0) return null;
  const best = valid.reduce((a, b) => (b.t1 - b.t0 < a.t1 - a.t0 ? b : a));
  return { offsetMs: Math.round(best.server - (best.t0 + best.t1) / 2), rttMs: best.t1 - best.t0 };
}

export async function syncClock(
  fetchServerTime: () => Promise<number>,
  opts: { samples?: number; now?: () => number } = {},
): Promise<{ offsetMs: number; rttMs: number } | null> {
  const now = opts.now ?? Date.now;
  const out: ClockSample[] = [];
  for (let i = 0; i < (opts.samples ?? 5); i++) {
    const t0 = now();
    try {
      const server = await fetchServerTime();
      out.push({ t0, server, t1: now() });
    } catch {
      // sem rede: usa as amostras que conseguiu
    }
  }
  return estimateOffset(out);
}
