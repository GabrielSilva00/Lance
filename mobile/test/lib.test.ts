import { describe, expect, it } from 'vitest';
import { estimateOffset, syncClock } from '../src/lib/clock';
import { connectionQuality, recommend, type DeviceHealth } from '../src/lib/health';
import { SegmentRing, type LocalSegment } from '../src/lib/segmentRing';
import { addPoint, elapsedAt, formatClock, initialScore, toggleClock } from '../src/lib/scoreboard';
import { backoffMs, TapQueue, type PendingTap } from '../src/lib/tapQueue';

const seg = (i: number, bytes = 1_000_000): LocalSegment => ({ uri: `seg${i}.ts`, startMs: i * 2000, durationMs: 2000, bytes });

describe('SegmentRing (buffer circular)', () => {
  it('mantém só os últimos N segundos no modo "só cortes"', () => {
    const ring = new SegmentRing({ keepSeconds: 60, maxBytes: Infinity });
    const evicted: LocalSegment[] = [];
    for (let i = 0; i < 40; i++) evicted.push(...ring.add(seg(i)));
    expect(ring.bufferedMs).toBe(60_000);
    expect(evicted.map((s) => s.uri)).toEqual(Array.from({ length: 10 }, (_, i) => `seg${i}.ts`));
  });

  it('calcula os segmentos e o offset dos últimos 30 s', () => {
    const ring = new SegmentRing({ keepSeconds: 90, maxBytes: Infinity });
    for (let i = 0; i < 40; i++) ring.add(seg(i));
    const c = ring.coverLast(30, 61_000)!;
    expect(c.segments[0]!.uri).toBe('seg15.ts');
    expect(c.segments.at(-1)!.uri).toBe('seg30.ts');
    expect(c.offsetMs).toBe(1000);
    expect(c.durationMs).toBe(30_000);
  });

  it('não apaga segmento preso por um corte em exportação', () => {
    const ring = new SegmentRing({ keepSeconds: 10, maxBytes: Infinity });
    for (let i = 0; i < 6; i++) ring.add(seg(i));
    const release = ring.pin(ring.coverLast(10, 12_000)!.segments);
    for (let i = 6; i < 12; i++) expect(ring.add(seg(i))).toEqual([]);
    const freed = release();
    expect(freed.length).toBeGreaterThan(0);
    expect(release()).toEqual([]);
  });

  it('o mesmo pedaço vindo do evento e do flush entra uma vez só', () => {
    const ring = new SegmentRing({ keepSeconds: 90, maxBytes: Infinity });
    ring.add(seg(1));
    ring.add(seg(1));
    expect(ring.size).toBe(1);
  });

  it('gravação completa nunca apaga, mesmo acima do limite de disco', () => {
    const ring = new SegmentRing({ keepSeconds: Infinity, maxBytes: 5 });
    for (let i = 0; i < 100; i++) expect(ring.add(seg(i))).toEqual([]);
    expect(ring.size).toBe(100);
  });

  it('respeita o limite de bytes no modo circular', () => {
    const ring = new SegmentRing({ keepSeconds: 600, maxBytes: 5_000_000 });
    for (let i = 0; i < 10; i++) ring.add(seg(i));
    expect(ring.totalBytes).toBeLessThanOrEqual(5_000_000);
  });
});

describe('relógio', () => {
  it('usa a amostra de menor RTT', () => {
    expect(
      estimateOffset([
        { t0: 0, server: 1500, t1: 400 },
        { t0: 1000, server: 2050, t1: 1100 },
      ]),
    ).toEqual({ offsetMs: 1000, rttMs: 100 });
    expect(estimateOffset([])).toBeNull();
  });

  it('sincroniza mesmo com falhas de rede', async () => {
    let t = 0;
    let calls = 0;
    const r = await syncClock(
      async () => {
        calls++;
        if (calls % 2) throw new Error('offline');
        return t + 5000;
      },
      { now: () => (t += 10) },
    );
    expect(r?.offsetMs).toBe(4995);
  });
});

class MemPersistence {
  saved: PendingTap[] = [];
  async load() {
    return [...this.saved];
  }
  async save(t: PendingTap[]) {
    this.saved = JSON.parse(JSON.stringify(t));
  }
}

describe('TapQueue', () => {
  const base = { gameId: 'g', tapAtDeviceMs: 1, clockOffsetMs: 0, seconds: 30, source: 'live' as const };

  it('persiste antes de enviar, reenvia com backoff e é idempotente', async () => {
    let now = 0;
    const p = new MemPersistence();
    const q = new TapQueue(p, () => now);
    await q.enqueue({ ...base, clientTapId: 'a' });
    await q.enqueue({ ...base, clientTapId: 'a' });
    expect(p.saved).toHaveLength(1);

    const sent: string[] = [];
    await q.flush(async (t) => {
      sent.push(t.clientTapId);
      return 'retry';
    });
    expect(p.saved[0]!.attempts).toBe(1);
    // ainda no backoff: não reenvia
    await q.flush(async () => 'done');
    expect(p.saved).toHaveLength(1);
    now += backoffMs(1);
    await q.flush(async () => 'done');
    expect(p.saved).toHaveLength(0);
  });

  it('sobrevive a reinício do app (carrega da persistência)', async () => {
    const p = new MemPersistence();
    await new TapQueue(p).enqueue({ ...base, clientTapId: 'x' });
    const q2 = new TapQueue(p);
    expect((await q2.pending()).map((t) => t.clientTapId)).toEqual(['x']);
  });

  it('exceção conta como nova tentativa e 4xx descarta', async () => {
    const p = new MemPersistence();
    const q = new TapQueue(p, () => 0);
    await q.enqueue({ ...base, clientTapId: 'e' });
    await q.enqueue({ ...base, clientTapId: 'f' });
    await q.flush(async (t) => {
      if (t.clientTapId === 'e') throw new Error('rede');
      return 'drop';
    });
    expect(p.saved.map((t) => t.clientTapId)).toEqual(['e']);
  });
});

describe('saúde do aparelho', () => {
  const ok: DeviceHealth = { thermal: 'nominal', batteryLevel: 0.8, charging: false, lowPowerMode: false, uplinkKbps: 8000, online: true, freeDiskBytes: 20e9 };

  it('condições boas: 1080p e sem avisos', () => {
    const r = recommend(ok);
    expect(r).toMatchObject({ recordProfile: '1080p30', liveProfile: '1080p30', connection: 'boa', warnings: [] });
  });

  it('internet fraca reduz só a live; gravação local continua alta', () => {
    const r = recommend({ ...ok, uplinkKbps: 1500 });
    expect(r.recordProfile).toBe('1080p30');
    expect(r.liveProfile).toBe('480p24');
    expect(r.liveKbps).toBe(800);
  });

  it('calor e bateria baixa sugerem economia', () => {
    const r = recommend({ ...ok, thermal: 'serious', batteryLevel: 0.15 });
    expect(r.recordProfile).toBe('720p30');
    expect(r.suggestSaver).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/quente/);
    expect(r.warnings.join(' ')).toMatch(/carregador/);
  });

  it('sem internet avisa que a gravação continua', () => {
    expect(connectionQuality(false, null)).toBe('sem internet');
    expect(recommend({ ...ok, online: false, uplinkKbps: null }).warnings.join(' ')).toMatch(/gravando no celular/);
  });

  it('pouco espaço em disco', () => {
    expect(recommend({ ...ok, freeDiskBytes: 500e6 }).warnings.join(' ')).toMatch(/Pouco espaço/);
  });
});

describe('placar local', () => {
  it('cronômetro pausa e retoma', () => {
    let s = initialScore(0);
    s = toggleClock(s, 1000);
    expect(elapsedAt(s, 61_000)).toBe(60_000);
    s = toggleClock(s, 61_000);
    expect(elapsedAt(s, 999_999)).toBe(60_000);
    expect(formatClock(elapsedAt(s, 0))).toBe('01:00');
    expect(addPoint(addPoint(s, 'home', -1), 'away', 1)).toMatchObject({ home: 0, away: 1 });
  });
});

describe('título automático (modo sem servidor)', () => {
  it('igual ao do servidor, respeitando placar e tempo escondidos', async () => {
    const { autoClipTitle } = await import('../src/lib/titles');
    expect(autoClipTitle({ home: 'Tigres', away: 'Leões', score: { home: 2, away: 1 }, period: 2, minute: 23, tag: 'gol' })).toBe("Gol • Tigres 2 x 1 Leões • 2ºT 23'");
    expect(autoClipTitle({ home: 'A', away: 'B', score: null, minute: null })).toBe('Lance • A x B');
    expect(autoClipTitle({ home: 'A', away: 'B', score: { home: 0, away: 0 }, minute: 5, tag: 'defesa' })).toBe("Defesa • A 0 x 0 B • 5'");
  });
});

describe('perdi o lance', () => {
  it('corta um momento passado da gravação inteira', () => {
    const ring = new SegmentRing({ keepSeconds: Infinity, maxBytes: Infinity });
    for (let i = 0; i < 60; i++) ring.add({ uri: `s${i}.mp4`, startMs: i * 4000, durationMs: 4000, bytes: 1 });
    const now = 60 * 4000;
    const c = ring.coverLast(30, now - 120_000)!;
    expect(c.segments[0]!.startMs).toBeLessThanOrEqual(now - 150_000);
    expect(c.segments[c.segments.length - 1]!.startMs + 4000).toBeGreaterThanOrEqual(now - 120_000);
    expect(c.durationMs).toBe(30_000);
  });
});
