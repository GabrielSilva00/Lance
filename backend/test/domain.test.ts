import { describe, expect, it } from 'vitest';
import { computeClipWindow } from '../src/domain/clipWindow.js';
import { groupOverlappingClips } from '../src/domain/dedup.js';
import { parseMediaPlaylist, parseMultivariant, selectSegments } from '../src/domain/hls.js';
import { clockAt, gameMinute } from '../src/domain/scoreboard.js';
import { autoClipTitle, downloadFileName } from '../src/domain/titles.js';
import { normalizeDestination, signToken, verifyToken } from '../src/auth.js';

const T0 = Date.parse('2026-10-24T18:00:00.000Z');

describe('computeClipWindow', () => {
  const opts = { ingestDelayMs: 1000, postRollMs: 1000 };

  it('gravador: 30 s terminando no toque + atraso de ingestão + pós-rolagem', () => {
    const w = computeClipWindow({ kind: 'recorder', tapAtDeviceMs: T0, clockOffsetMs: 250 }, 30, opts);
    expect(w.tapPdtMs).toBe(T0 + 250 + 1000);
    expect(w.endMs).toBe(T0 + 250 + 2000);
    expect(w.endMs - w.startMs).toBe(30_000);
  });

  it('espectador: usa o PDT do player, sem estimar atraso', () => {
    const w = computeClipWindow({ kind: 'viewer', playheadPdtMs: T0 }, 15, opts);
    expect(w).toEqual({ tapPdtMs: T0, endMs: T0 + 1000, startMs: T0 + 1000 - 15_000 });
  });

  it('não começa antes do início da live', () => {
    const w = computeClipWindow({ kind: 'viewer', playheadPdtMs: T0 + 10_000 }, 30, { ...opts, streamStartedAtMs: T0 });
    expect(w.startMs).toBe(T0);
    expect(w.endMs).toBe(T0 + 11_000);
  });

  it('rejeita durações fora de 15/30/45/60', () => {
    expect(() => computeClipWindow({ kind: 'viewer', playheadPdtMs: T0 }, 20, opts)).toThrow(RangeError);
  });
});

const PLAYLIST = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-TARGETDURATION:2
#EXT-X-MEDIA-SEQUENCE:100
#EXT-X-MAP:URI="init.mp4"
#EXT-X-PROGRAM-DATE-TIME:2026-10-24T18:00:00.000Z
#EXTINF:2.000,
seg100.mp4
#EXTINF:2.000,
seg101.mp4
#EXT-X-PART:DURATION=0.5,URI="part.mp4"
#EXTINF:2.000,
seg102.mp4
#EXT-X-DISCONTINUITY
#EXTINF:2.000,
seg103.mp4
#EXT-X-PROGRAM-DATE-TIME:2026-10-24T18:00:10.000Z
#EXTINF:2.000,
seg104.mp4
#EXTINF:2.000,
seg105.mp4
`;

describe('HLS', () => {
  const pl = parseMediaPlaylist(PLAYLIST, 'https://media.example/g/abc/index.m3u8');

  it('lê PDT, sequência, init e resolve URIs relativas', () => {
    expect(pl.mediaSequence).toBe(100);
    expect(pl.initUri).toBe('https://media.example/g/abc/init.mp4');
    expect(pl.segments).toHaveLength(6);
    expect(pl.segments[1]).toMatchObject({ sequence: 101, startMs: T0 + 2000, uri: 'https://media.example/g/abc/seg101.mp4' });
    // Depois da descontinuidade sem PDT o segmento fica sem tempo.
    expect(pl.segments[3]!.startMs).toBeNull();
    expect(pl.segments[5]!.startMs).toBe(T0 + 12_000);
  });

  it('seleciona os segmentos e o offset da janela', () => {
    const sel = selectSegments(pl, T0 + 3000, T0 + 5500)!;
    expect(sel.segments.map((s) => s.sequence)).toEqual([101, 102]);
    expect(sel.offsetSec).toBe(1);
    expect(sel.durationSec).toBe(2.5);
    expect(sel.complete).toBe(true);
  });

  it('marca incompleto quando o fim ainda não foi publicado', () => {
    const sel = selectSegments(pl, T0 + 11_000, T0 + 20_000)!;
    expect(sel.complete).toBe(false);
    expect(sel.durationSec).toBe(3);
  });

  it('marca início truncado quando a janela já saiu da playlist', () => {
    const sel = selectSegments(pl, T0 - 10_000, T0 + 1000)!;
    expect(sel.truncatedStart).toBe(true);
    expect(sel.offsetSec).toBe(0);
  });

  it('retorna null fora da playlist', () => {
    expect(selectSegments(pl, T0 + 60_000, T0 + 90_000)).toBeNull();
  });

  it('escolhe a variante de maior bitrate', () => {
    const v = parseMultivariant(
      '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=3000000,CODECS="avc1"\nhigh.m3u8\n',
      '/hls/g/x/index.m3u8',
    );
    expect(v[0]!.uri).toBe('/hls/g/x/high.m3u8');
  });
});

describe('placar e títulos', () => {
  const sb = { home: 2, away: 1, period: 2, clockRunning: true, clockElapsedMs: 22 * 60_000, clockUpdatedAtMs: T0 };

  it('cronômetro correndo avança com o tempo', () => {
    expect(clockAt(sb, T0 + 30_000)).toBe(22 * 60_000 + 30_000);
    expect(gameMinute(sb, T0 + 30_000)).toBe(23);
    expect(gameMinute({ ...sb, clockRunning: false, clockElapsedMs: 0 }, T0)).toBeNull();
  });

  it('título automático', () => {
    const t = autoClipTitle({ home: { name: 'Tigres' }, away: { name: 'Leões' }, score: sb, period: 2, minute: 23, tag: 'gol' });
    expect(t).toBe("Gol • Tigres 2 x 1 Leões • 2ºT 23'");
    expect(autoClipTitle({ home: { name: 'A' }, away: { name: 'B' }, score: { home: 0, away: 0 } })).toBe('Lance • A 0 x 0 B');
  });

  it('nome de arquivo sem acentos', () => {
    expect(downloadFileName("Gol • São Paulo 1 x 0 Grêmio • 9'", 'abc')).toBe('lance-gol-sao-paulo-1-x-0-gremio-9-abc.mp4');
  });
});

describe('agrupamento de cortes (lance popular)', () => {
  it('agrupa janelas sobrepostas e marca popular com 3+ pessoas', () => {
    const groups = groupOverlappingClips([
      { id: '1', userId: 'a', startMs: 0, endMs: 30_000 },
      { id: '2', userId: 'b', startMs: 2_000, endMs: 32_000 },
      { id: '3', userId: 'c', startMs: 3_000, endMs: 33_000 },
      { id: '4', userId: 'a', startMs: 120_000, endMs: 150_000 },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ distinctUsers: 3, popular: true, startMs: 0, endMs: 33_000 });
    expect(groups[1]!.popular).toBe(false);
  });
});

describe('auth', () => {
  it('normaliza telefone brasileiro e e-mail', () => {
    expect(normalizeDestination('(11) 98765-4321')).toBe('+5511987654321');
    expect(normalizeDestination('+55 21 3333-4444')).toBe('+552133334444');
    expect(normalizeDestination(' Pai@Exemplo.com ')).toBe('pai@exemplo.com');
    expect(normalizeDestination('123')).toBeNull();
  });

  it('token assinado expira e não aceita adulteração', () => {
    const t = signToken('u1', 's', T0);
    expect(verifyToken(t, 's', T0 + 1000)).toBe('u1');
    expect(verifyToken(t, 'outro', T0)).toBeNull();
    expect(verifyToken(t, 's', T0 + 91 * 24 * 3600 * 1000)).toBeNull();
    expect(verifyToken(t.replace(/^./, 'x'), 's', T0)).toBeNull();
  });
});
