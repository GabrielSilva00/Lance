/**
 * Leitura mínima de playlists HLS com EXT-X-PROGRAM-DATE-TIME e seleção
 * dos segmentos que cobrem a janela de um corte.
 */
import path from 'node:path';

export interface HlsSegment {
  uri: string;
  sequence: number;
  durationSec: number;
  /** PDT do início do segmento (ms epoch), ou null se a playlist não tem PDT. */
  startMs: number | null;
}

export interface MediaPlaylist {
  targetDurationSec: number;
  mediaSequence: number;
  initUri: string | null;
  segments: HlsSegment[];
  endList: boolean;
}

export interface VariantRef {
  uri: string;
  bandwidth: number;
}

export function resolveUri(uri: string, base: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(uri)) return uri;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(base)) return new URL(uri, base).toString();
  return path.resolve(path.dirname(base), uri);
}

function attr(line: string, name: string): string | undefined {
  const m = new RegExp(`${name}=("([^"]*)"|[^,]*)`).exec(line);
  if (!m) return undefined;
  return m[2] ?? m[1];
}

export function isMultivariant(text: string): boolean {
  return text.includes('#EXT-X-STREAM-INF');
}

export function parseMultivariant(text: string, baseUrl: string): VariantRef[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const out: VariantRef[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const next = lines.slice(i + 1).find((l) => l && !l.startsWith('#'));
    if (!next) continue;
    out.push({ uri: resolveUri(next, baseUrl), bandwidth: Number(attr(line, 'BANDWIDTH') ?? 0) });
  }
  return out.sort((a, b) => b.bandwidth - a.bandwidth);
}

export function parseMediaPlaylist(text: string, baseUrl: string): MediaPlaylist {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  if (lines[0] !== '#EXTM3U') throw new Error('playlist HLS inválida');

  const pl: MediaPlaylist = {
    targetDurationSec: 0,
    mediaSequence: 0,
    initUri: null,
    segments: [],
    endList: false,
  };
  let pendingDuration: number | null = null;
  let pendingPdt: number | null = null;
  let nextStart: number | null = null;

  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      pl.targetDurationSec = Number(line.split(':')[1]);
    } else if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      pl.mediaSequence = Number(line.split(':')[1]);
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const uri = attr(line, 'URI');
      if (uri) pl.initUri = resolveUri(uri, baseUrl);
    } else if (line.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) {
      const ms = Date.parse(line.slice('#EXT-X-PROGRAM-DATE-TIME:'.length));
      if (!Number.isNaN(ms)) pendingPdt = ms;
    } else if (line.startsWith('#EXTINF:')) {
      pendingDuration = Number.parseFloat(line.slice('#EXTINF:'.length));
    } else if (line === '#EXT-X-ENDLIST') {
      pl.endList = true;
    } else if (line.startsWith('#EXT-X-DISCONTINUITY')) {
      // Depois de uma descontinuidade só confiamos em um novo PDT explícito.
      nextStart = null;
    } else if (!line.startsWith('#') && pendingDuration != null) {
      const startMs: number | null = pendingPdt ?? nextStart;
      pl.segments.push({
        uri: resolveUri(line, baseUrl),
        sequence: pl.mediaSequence + pl.segments.length,
        durationSec: pendingDuration,
        startMs,
      });
      nextStart = startMs == null ? null : startMs + pendingDuration * 1000;
      pendingDuration = null;
      pendingPdt = null;
    }
  }
  return pl;
}

export interface SegmentSelection {
  segments: HlsSegment[];
  /** Onde a janela começa dentro do primeiro segmento selecionado (s). */
  offsetSec: number;
  /** Duração efetiva do corte (s), já limitada ao que existe na playlist. */
  durationSec: number;
  /** true quando o último segmento publicado já cobre o fim da janela. */
  complete: boolean;
  /** true quando o começo da janela já saiu da playlist (janela deslizante). */
  truncatedStart: boolean;
}

/**
 * Seleciona os segmentos que cobrem [startMs, endMs]. Retorna null se a
 * playlist não tem PDT ou se nada da janela foi publicado ainda.
 */
export function selectSegments(pl: MediaPlaylist, startMs: number, endMs: number): SegmentSelection | null {
  const timed = pl.segments.filter((s): s is HlsSegment & { startMs: number } => s.startMs != null);
  if (timed.length === 0 || endMs <= startMs) return null;

  const chosen = timed.filter((s) => s.startMs < endMs && s.startMs + s.durationSec * 1000 > startMs);
  if (chosen.length === 0) return null;

  const first = chosen[0]!;
  const last = chosen[chosen.length - 1]!;
  const lastEnd = last.startMs + last.durationSec * 1000;
  const effectiveStart = Math.max(startMs, first.startMs);
  const effectiveEnd = Math.min(endMs, lastEnd);

  return {
    segments: chosen,
    offsetSec: (effectiveStart - first.startMs) / 1000,
    durationSec: (effectiveEnd - effectiveStart) / 1000,
    complete: lastEnd >= endMs || pl.endList,
    truncatedStart: first.startMs > startMs,
  };
}
