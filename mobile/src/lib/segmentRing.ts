/**
 * Índice dos segmentos gravados no aparelho (o "buffer circular").
 *
 * O módulo nativo grava segmentos curtos (ex.: 2 s) em disco e avisa a cada
 * segmento fechado. Aqui decidimos quais segmentos formam "os últimos N
 * segundos" e quais podem ser apagados, sem nunca apagar segmento que está
 * sendo exportado para um corte.
 */

export interface LocalSegment {
  uri: string;
  /** Relógio do aparelho no primeiro quadro do segmento. */
  startMs: number;
  durationMs: number;
  bytes: number;
}

export interface RingOptions {
  /**
   * Quanto manter. Infinity = gravação completa do jogo (nada é apagado,
   * só alertamos espaço); 90 = modo "só cortes".
   */
  keepSeconds: number;
  /** Limite de disco para o buffer, em bytes. */
  maxBytes: number;
}

export interface Coverage {
  segments: LocalSegment[];
  /** Quanto pular no início do primeiro segmento (ms). */
  offsetMs: number;
  durationMs: number;
}

export class SegmentRing {
  private segs: LocalSegment[] = [];
  private pins = new Map<string, number>();

  constructor(private opts: RingOptions) {}

  get size(): number {
    return this.segs.length;
  }

  get totalBytes(): number {
    return this.segs.reduce((n, s) => n + s.bytes, 0);
  }

  get bufferedMs(): number {
    return this.segs.reduce((n, s) => n + s.durationMs, 0);
  }

  /** Adiciona um segmento fechado e devolve os que podem ser apagados do disco. */
  add(seg: LocalSegment): LocalSegment[] {
    // O mesmo pedaço pode chegar pelo evento e pela resposta do flush.
    if (this.segs.some((s) => s.uri === seg.uri)) return [];
    this.segs.push(seg);
    this.segs.sort((a, b) => a.startMs - b.startMs);
    return this.evict();
  }

  /** Segmentos que cobrem [atMs - seconds, atMs]. */
  coverLast(seconds: number, atMs: number): Coverage | null {
    const from = atMs - seconds * 1000;
    const chosen = this.segs.filter((s) => s.startMs < atMs && s.startMs + s.durationMs > from);
    if (chosen.length === 0) return null;
    const first = chosen[0]!;
    const last = chosen[chosen.length - 1]!;
    const start = Math.max(from, first.startMs);
    const end = Math.min(atMs, last.startMs + last.durationMs);
    return { segments: chosen, offsetMs: start - first.startMs, durationMs: end - start };
  }

  /** Segmentos que cobrem [fromMs, toMs] (início e fim escolhidos). */
  cover(fromMs: number, toMs: number): Coverage | null {
    const chosen = this.segs.filter((s) => s.startMs < toMs && s.startMs + s.durationMs > fromMs);
    if (chosen.length === 0) return null;
    const first = chosen[0]!;
    const last = chosen[chosen.length - 1]!;
    const start = Math.max(fromMs, first.startMs);
    const end = Math.min(toMs, last.startMs + last.durationMs);
    return { segments: chosen, offsetMs: start - first.startMs, durationMs: Math.max(0, end - start) };
  }

  /** Todos os segmentos (início e duração), em ordem. */
  timeline(): Array<{ startMs: number; durationMs: number; uri: string }> {
    return this.segs.map((s) => ({ startMs: s.startMs, durationMs: s.durationMs, uri: s.uri }));
  }

  /** Protege segmentos enquanto um corte é exportado; retorna função para soltar. */
  pin(segments: LocalSegment[]): () => LocalSegment[] {
    for (const s of segments) this.pins.set(s.uri, (this.pins.get(s.uri) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return [];
      released = true;
      for (const s of segments) {
        const n = (this.pins.get(s.uri) ?? 1) - 1;
        if (n <= 0) this.pins.delete(s.uri);
        else this.pins.set(s.uri, n);
      }
      return this.evict();
    };
  }

  private evict(): LocalSegment[] {
    const out: LocalSegment[] = [];
    const newestEnd = this.segs.length ? this.segs[this.segs.length - 1]!.startMs + this.segs[this.segs.length - 1]!.durationMs : 0;
    let bytes = this.totalBytes;
    while (this.segs.length > 1) {
      const oldest = this.segs[0]!;
      const tooOld = newestEnd - (oldest.startMs + oldest.durationMs) >= this.opts.keepSeconds * 1000;
      const tooBig = bytes > this.opts.maxBytes && Number.isFinite(this.opts.keepSeconds);
      if ((!tooOld && !tooBig) || this.pins.has(oldest.uri)) break;
      this.segs.shift();
      bytes -= oldest.bytes;
      out.push(oldest);
    }
    return out;
  }
}
