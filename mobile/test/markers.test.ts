import { describe, expect, it } from 'vitest';
import { chaptersText, formatTimestamp, videoOffsetMs, type GameMarker } from '../src/lib/markers';

const segs = [
  { startMs: 1000, durationMs: 4000 },
  { startMs: 5000, durationMs: 4000 },
  // intervalo sem gravar entre 9000 e 20000
  { startMs: 20000, durationMs: 4000 },
];

describe('posição do marcador no vídeo inteiro', () => {
  it('soma os pedaços anteriores', () => {
    expect(videoOffsetMs(2000, segs)).toBe(1000);
    expect(videoOffsetMs(6000, segs)).toBe(5000);
    expect(videoOffsetMs(21000, segs)).toBe(9000);
  });
  it('momento sem gravação vai para o começo do pedaço seguinte', () => {
    expect(videoOffsetMs(15000, segs)).toBe(8000);
  });
  it('soma o que foi gravado antes (outra sessão)', () => {
    expect(videoOffsetMs(2000, segs, 60_000)).toBe(61_000);
  });
  it('sem pedaços não há posição', () => {
    expect(videoOffsetMs(2000, [])).toBeNull();
  });
});

const mk = (videoMs: number, label: string): GameMarker => ({ id: label, atMs: 0, kind: 'cut', label, period: 1, minute: Math.floor(videoMs / 60000) + 1, videoMs });

describe('capítulos do YouTube', () => {
  it('começa em 00:00 e põe o marcador antes do lance', () => {
    expect(chaptersText([mk(70_000, 'Gol'), mk(200_000, 'Defesa')])).toBe("00:00 Início\n01:00 Gol · 1ºT 2'\n03:10 Defesa · 1ºT 4'");
  });
  it('junta lances a menos de 10 s e exige 3 capítulos', () => {
    expect(chaptersText([mk(70_000, 'Gol'), mk(75_000, 'Replay')])).toBeNull();
  });
  it('formata horas', () => {
    expect(formatTimestamp(3_723_000)).toBe('1:02:03');
  });
});
