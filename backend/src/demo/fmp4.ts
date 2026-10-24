/**
 * Leitura mínima de caixas MP4 para "recarimbar" fragmentos fMP4 no tempo:
 * a live de demonstração repete 30 fragmentos em loop, e cada repetição
 * precisa de tempos crescentes (tfdt) para tocar e cortar sem saltos.
 */

interface Box {
  type: string;
  start: number;
  /** Início do conteúdo (depois do cabeçalho). */
  body: number;
  end: number;
}

function* boxes(buf: Buffer, start = 0, end = buf.length): Generator<Box> {
  let off = start;
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    let header = 8;
    if (size === 1) {
      size = Number(buf.readBigUInt64BE(off + 8));
      header = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < header || off + size > end) throw new Error(`caixa MP4 inválida: ${type}`);
    yield { type, start: off, body: off + header, end: off + size };
    off += size;
  }
}

function child(buf: Buffer, parent: Box, type: string): Box | undefined {
  for (const b of boxes(buf, parent.body, parent.end)) if (b.type === type) return b;
  return undefined;
}

function children(buf: Buffer, parent: Box, type: string): Box[] {
  return [...boxes(buf, parent.body, parent.end)].filter((b) => b.type === type);
}

/** track_ID → timescale, a partir do init segment (moov/trak/{tkhd,mdia/mdhd}). */
export function readTimescales(init: Buffer): Map<number, number> {
  const out = new Map<number, number>();
  const moov = [...boxes(init)].find((b) => b.type === 'moov');
  if (!moov) throw new Error('init sem moov');
  for (const trak of children(init, moov, 'trak')) {
    const tkhd = child(init, trak, 'tkhd');
    const mdhd = child(init, child(init, trak, 'mdia') ?? trak, 'mdhd');
    if (!tkhd || !mdhd) continue;
    const trackId = init.readUInt32BE(tkhd.body + (init[tkhd.body] === 1 ? 20 : 12));
    const timescale = init.readUInt32BE(mdhd.body + (init[mdhd.body] === 1 ? 20 : 12));
    out.set(trackId, timescale);
  }
  return out;
}

/**
 * Copia o fragmento somando shiftSec a todos os tempos (tfdt de cada faixa e
 * sidx, se houver) e trocando o número de sequência (mfhd).
 */
export function restampFragment(frag: Buffer, timescales: Map<number, number>, shiftSec: number, sequence: number): Buffer {
  const out = Buffer.from(frag);
  for (const top of boxes(out)) {
    if (top.type === 'sidx') {
      const v = out[top.body]!;
      const timescale = out.readUInt32BE(top.body + 8);
      const delta = BigInt(Math.round(shiftSec * timescale));
      if (v === 1) out.writeBigUInt64BE(out.readBigUInt64BE(top.body + 12) + delta, top.body + 12);
      else out.writeUInt32BE(Number(BigInt(out.readUInt32BE(top.body + 12)) + delta), top.body + 12);
    }
    if (top.type !== 'moof') continue;
    const mfhd = child(out, top, 'mfhd');
    if (mfhd) out.writeUInt32BE(sequence >>> 0, mfhd.body + 4);
    for (const traf of children(out, top, 'traf')) {
      const tfhd = child(out, traf, 'tfhd');
      const tfdt = child(out, traf, 'tfdt');
      if (!tfhd || !tfdt) continue;
      const timescale = timescales.get(out.readUInt32BE(tfhd.body + 4));
      if (!timescale) throw new Error('faixa sem timescale no init');
      const delta = BigInt(Math.round(shiftSec * timescale));
      if (out[tfdt.body] === 1) {
        out.writeBigUInt64BE(out.readBigUInt64BE(tfdt.body + 4) + delta, tfdt.body + 4);
      } else {
        const v = BigInt(out.readUInt32BE(tfdt.body + 4)) + delta;
        if (v > 0xffffffffn) throw new Error('tfdt de 32 bits estourou');
        out.writeUInt32BE(Number(v), tfdt.body + 4);
      }
    }
  }
  return out;
}

/** Primeiro tfdt (em segundos) de cada faixa — usado nos testes. */
export function fragmentStartSec(frag: Buffer, timescales: Map<number, number>): Map<number, number> {
  const out = new Map<number, number>();
  for (const top of boxes(frag)) {
    if (top.type !== 'moof') continue;
    for (const traf of children(frag, top, 'traf')) {
      const tfhd = child(frag, traf, 'tfhd')!;
      const tfdt = child(frag, traf, 'tfdt')!;
      const id = frag.readUInt32BE(tfhd.body + 4);
      const t = frag[tfdt.body] === 1 ? frag.readBigUInt64BE(tfdt.body + 4) : BigInt(frag.readUInt32BE(tfdt.body + 4));
      if (!out.has(id)) out.set(id, Number(t) / timescales.get(id)!);
    }
  }
  return out;
}
