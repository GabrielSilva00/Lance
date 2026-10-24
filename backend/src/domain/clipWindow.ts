/**
 * Cálculo da janela de tempo de um corte.
 *
 * Toda a linha do tempo do jogo é medida em "tempo de programa" (PDT do HLS),
 * ou seja, o relógio de parede do servidor de mídia no momento em que recebeu
 * cada segmento. Isso deixa o corte independente do provedor de mídia.
 */

export const ALLOWED_CLIP_SECONDS = [15, 30, 45, 60] as const;
export type ClipSeconds = (typeof ALLOWED_CLIP_SECONDS)[number];
export const DEFAULT_CLIP_SECONDS: ClipSeconds = 30;

export function isAllowedClipSeconds(n: number): n is ClipSeconds {
  return (ALLOWED_CLIP_SECONDS as readonly number[]).includes(n);
}

/**
 * Toque do gravador: ele olha o preview da câmera (tempo real), então o
 * instante do toque está "à frente" do PDT pelo atraso de ingestão
 * (codificação + upload até o servidor de mídia).
 */
export interface RecorderTap {
  kind: 'recorder';
  /** Relógio do aparelho no toque. */
  tapAtDeviceMs: number;
  /** serverTime - deviceTime, medido via GET /v1/time. */
  clockOffsetMs: number;
}

/**
 * Toque do espectador: o player (hls.js / AVPlayer / ExoPlayer) sabe o PDT
 * do quadro que está na tela, então o atraso real do espectador já está
 * embutido e não precisa ser estimado.
 */
export interface ViewerTap {
  kind: 'viewer';
  playheadPdtMs: number;
}

export type Tap = RecorderTap | ViewerTap;

export interface WindowOptions {
  /** Atraso estimado entre a captura e o PDT no servidor de mídia. */
  ingestDelayMs: number;
  /** Margem depois do toque, para não cortar o fim do lance. */
  postRollMs: number;
  /** Início da live em PDT; a janela nunca começa antes disso. */
  streamStartedAtMs?: number | null;
}

export interface ClipWindow {
  startMs: number;
  endMs: number;
  /** Instante do toque já convertido para tempo de programa. */
  tapPdtMs: number;
}

export function tapToProgramTime(tap: Tap, ingestDelayMs: number): number {
  if (tap.kind === 'viewer') return tap.playheadPdtMs;
  return tap.tapAtDeviceMs + tap.clockOffsetMs + ingestDelayMs;
}

export function computeClipWindow(tap: Tap, seconds: number, opts: WindowOptions): ClipWindow {
  if (!isAllowedClipSeconds(seconds)) {
    throw new RangeError(`duração inválida: ${seconds}s (use ${ALLOWED_CLIP_SECONDS.join(', ')})`);
  }
  const tapPdtMs = tapToProgramTime(tap, opts.ingestDelayMs);
  const endMs = tapPdtMs + opts.postRollMs;
  let startMs = endMs - seconds * 1000;
  if (opts.streamStartedAtMs != null && startMs < opts.streamStartedAtMs) {
    startMs = Math.min(opts.streamStartedAtMs, endMs);
  }
  return { startMs, endMs, tapPdtMs };
}
