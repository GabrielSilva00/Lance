/**
 * Live de demonstração "virtual": 30 fragmentos fMP4 de 1 s repetidos em
 * loop e mapeados no relógio. O fragmento de sequência N cobre o segundo
 * [N, N+1) do relógio (PDT), então qualquer instância do servidor gera a
 * mesma playlist e os mesmos bytes, sem processo contínuo e sem estado.
 * Isso permite rodar na Vercel.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { readTimescales, restampFragment } from './fmp4.js';

/** Início da linha do tempo da demo (mantém os tfdt pequenos). */
const EPOCH_SEQ = Math.floor(Date.UTC(2026, 0, 1) / 1000);

export class DemoLive {
  readonly loopLength: number;
  readonly init: Buffer;
  private fragments: Buffer[];
  private timescales: Map<number, number>;
  private cache = new Map<number, Buffer>();

  constructor(readonly assetsDir: string) {
    const dir = path.join(assetsDir, 'live');
    this.init = readFileSync(path.join(dir, 'init.mp4'));
    this.timescales = readTimescales(this.init);
    this.fragments = [];
    for (let i = 0; ; i++) {
      try {
        this.fragments.push(readFileSync(path.join(dir, `seg-${String(i).padStart(2, '0')}.m4s`)));
      } catch {
        break;
      }
    }
    if (this.fragments.length === 0) throw new Error(`sem fragmentos em ${dir}`);
    this.loopLength = this.fragments.length;
  }

  /** Último fragmento já "publicado" (completo) no instante now. */
  edgeSeq(nowMs: number): number {
    return Math.floor(nowMs / 1000) - 1;
  }

  isPublished(seq: number, nowMs: number): boolean {
    return seq >= EPOCH_SEQ && seq <= this.edgeSeq(nowMs);
  }

  fragment(seq: number): Buffer {
    const hit = this.cache.get(seq);
    if (hit) return hit;
    const rel = seq - EPOCH_SEQ;
    const k = rel % this.loopLength;
    const loopStartSec = rel - k;
    const buf = restampFragment(this.fragments[k]!, this.timescales, loopStartSec, rel + 1);
    if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(seq, buf);
    return buf;
  }

  /** Playlist HLS (fMP4) com PDT, terminando no fragmento mais recente. */
  playlist(nowMs: number, count: number, uri: (seq: number) => string, initUri: string): string {
    const last = this.edgeSeq(nowMs);
    const first = last - count + 1;
    const lines = [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      '#EXT-X-TARGETDURATION:1',
      `#EXT-X-MEDIA-SEQUENCE:${first - EPOCH_SEQ}`,
      '#EXT-X-INDEPENDENT-SEGMENTS',
      `#EXT-X-MAP:URI="${initUri}"`,
    ];
    for (let seq = first; seq <= last; seq++) {
      lines.push(`#EXT-X-PROGRAM-DATE-TIME:${new Date(seq * 1000).toISOString()}`, '#EXTINF:1.000,', uri(seq));
    }
    return lines.join('\n') + '\n';
  }
}
