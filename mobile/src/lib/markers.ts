/**
 * Marcadores na linha do tempo do jogo (cortes e replays).
 *
 * Um marcador não é uma gravação nova: é só um ponto (hora do toque) na
 * gravação principal. Daí sai o corte (pelos pedaços já gravados) e, no fim
 * do jogo, a posição no vídeo inteiro, para pular direto ao lance.
 */

export interface GameMarker {
  id: string;
  /** Relógio do aparelho no momento marcado. */
  atMs: number;
  kind: 'cut' | 'replay';
  /** Marcação do esporte (gol, falta…), se houver. */
  tag?: string | null;
  label: string;
  period: number;
  /** Minuto do jogo (1 = primeiro minuto), quando o tempo estava valendo. */
  minute: number | null;
  clipId?: string | null;
  /** Posição no vídeo do jogo inteiro (ms), calculada ao encerrar. */
  videoMs?: number | null;
}

export interface TimedSegment {
  startMs: number;
  durationMs: number;
}

/**
 * Onde `atMs` cai no vídeo inteiro, que é a soma dos pedaços em ordem.
 * baseMs = duração do que foi gravado antes desses pedaços (outra sessão).
 * Momento fora dos pedaços (ex.: intervalo sem gravar) vai para o pedaço seguinte.
 */
export function videoOffsetMs(atMs: number, segments: TimedSegment[], baseMs = 0): number | null {
  const segs = [...segments].sort((a, b) => a.startMs - b.startMs);
  let acc = baseMs;
  for (const s of segs) {
    if (atMs < s.startMs) return acc;
    if (atMs <= s.startMs + s.durationMs) return acc + (atMs - s.startMs);
    acc += s.durationMs;
  }
  return segs.length ? acc : null;
}

/** 0:05, 12:34, 1:02:03 */
export function formatTimestamp(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${String(m).padStart(2, '0')}:${s}`;
}

/** "Gol · 1ºT 12'" */
export function markerTitle(m: Pick<GameMarker, 'label' | 'period' | 'minute'>): string {
  return m.minute != null ? `${m.label} · ${m.period}ºT ${m.minute}'` : m.label;
}

/**
 * Capítulos para colar na descrição do vídeo no YouTube (depois da live).
 * Regras do YouTube: começa em 00:00, pelo menos 3 capítulos, cada um com
 * 10 s ou mais. O marcador vai um pouco antes do lance (leadMs).
 */
export function chaptersText(markers: GameMarker[], leadMs = 10_000): string | null {
  const points = markers
    .filter((m) => m.videoMs != null)
    .map((m) => ({ at: Math.max(0, m.videoMs! - leadMs), title: markerTitle(m) }))
    .sort((a, b) => a.at - b.at);
  const lines = [{ at: 0, title: 'Início' }];
  for (const p of points) {
    if (p.at - lines[lines.length - 1]!.at >= 10_000) lines.push(p);
  }
  if (lines.length < 3) return null;
  return lines.map((l) => `${formatTimestamp(l.at)} ${l.title}`).join('\n');
}
