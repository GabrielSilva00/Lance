import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { fragmentStartSec, readTimescales, restampFragment } from '../src/demo/fmp4.js';
import { DemoLive } from '../src/demo/virtualLive.js';
import { parseMediaPlaylist } from '../src/domain/hls.js';
import { MemoryQueue } from '../src/jobs/queue.js';
import { LocalStorage } from '../src/media/storage.js';
import { buildApp } from '../src/server.js';
import { MemoryStore } from '../src/store/memory.js';

const ASSETS = path.resolve(import.meta.dirname, '../demo-assets');

describe('fMP4: recarimbo de tempo', () => {
  const init = readFileSync(path.join(ASSETS, 'live/init.mp4'));
  const ts = readTimescales(init);

  it('lê o timescale de cada faixa do init', () => {
    expect([...ts.values()]).toEqual([15360, 48000]);
  });

  it('desloca todas as faixas pelo mesmo tempo sem alterar o original', () => {
    const frag = readFileSync(path.join(ASSETS, 'live/seg-03.m4s'));
    const moved = restampFragment(frag, ts, 3600, 42);
    expect(fragmentStartSec(moved, ts).get(1)).toBe(3603);
    expect(fragmentStartSec(moved, ts).get(2)).toBeCloseTo(fragmentStartSec(frag, ts).get(2)! + 3600, 6);
    expect(fragmentStartSec(frag, ts).get(1)).toBe(3);
    expect(moved.length).toBe(frag.length);
  });
});

describe('live virtual', () => {
  const live = new DemoLive(ASSETS);
  const now = Date.UTC(2026, 9, 24, 20, 0, 0, 500);

  it('playlist com PDT de 1 s terminando no último segundo completo', () => {
    const pl = parseMediaPlaylist(live.playlist(now, 6, (s) => `seg/${s}.m4s`, 'init.mp4'), 'http://x/demo/live/index.m3u8');
    expect(pl.segments).toHaveLength(6);
    expect(pl.segments.at(-1)!.startMs).toBe(Math.floor(now / 1000) * 1000 - 1000);
    expect(pl.initUri).toBe('http://x/demo/live/init.mp4');
    expect(live.isPublished(Math.floor(now / 1000), now)).toBe(false);
  });

  it('fragmentos consecutivos são contínuos mesmo na volta do loop', () => {
    const ts = readTimescales(live.init);
    const base = Math.floor(now / 1000);
    const starts = Array.from({ length: 70 }, (_, i) => fragmentStartSec(live.fragment(base + i), ts).get(1)!);
    for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBe(1);
  });
});

describe('rotas da demonstração', () => {
  let app: FastifyInstance;
  let tmp: string;

  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'lance-demo-'));
    const cfg = loadConfig({ DEMO_MODE: 'true', DEMO_ASSETS_DIR: ASSETS, AUTH_SECRET: 't', PUBLIC_BASE_URL: 'http://lance.test' });
    app = buildApp({ cfg, store: new MemoryStore(), storage: new LocalStorage(tmp, cfg.publicBaseUrl, 't'), queue: new MemoryQueue() });
  });
  afterAll(async () => {
    await app.close();
    await rm(tmp, { recursive: true, force: true });
  });

  it('toque do espectador → corte de 30 s (sem placar: só quem grava controla), download e página', async () => {
    const page = await app.inject({ method: 'GET', url: '/demo' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('CORTAR');
    expect(page.body).not.toContain('data-side'); // espectador não mexe no placar

    const pl = await app.inject({ method: 'GET', url: '/demo/live/index.m3u8' });
    const seg = pl.body.split('\n').filter((l) => l.startsWith('seg/')).at(-1)!;
    expect((await app.inject({ method: 'GET', url: `/demo/live/${seg}` })).statusCode).toBe(200);

    const r = await app.inject({
      method: 'POST',
      url: '/demo/clips',
      payload: { playheadPdtMs: Date.now() - 4000, tag: 'gol', home: 2, away: 1 },
    });
    expect(r.statusCode).toBe(200);
    const c = r.json();
    expect(c.title).toBe('Gol • Tigres x Leões');

    const mp4 = await app.inject({ method: 'GET', url: `/demo/clips/${c.token}.mp4?dl=1` });
    expect(mp4.statusCode).toBe(200);
    expect(mp4.headers['content-disposition']).toContain('lance-gol-tigres-x-leoes');
    expect(mp4.rawPayload.length).toBeLessThan(4.5 * 1024 * 1024);
    const file = path.join(tmp, 'c.mp4');
    await writeFile(file, mp4.rawPayload);
    const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
    expect(dur).toBeGreaterThan(29.5);
    expect(dur).toBeLessThan(30.5);

    expect((await app.inject({ method: 'GET', url: `/demo/clips/${c.token}.jpg` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/demo/k/${c.token}` })).body).toContain('Baixar vídeo (MP4)');
  });

  it('modo gravador: junta os pedaços do aparelho e devolve os últimos 30 s', async () => {
    const page = await app.inject({ method: 'GET', url: '/demo/gravar' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('CORTAR');

    // 9 pedaços de 4 s como o MediaRecorder do navegador produziria (WebM).
    const fd = new FormData();
    for (let i = 0; i < 9; i++) {
      const f = path.join(tmp, `p${i}.webm`);
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine', '-t', '4', '-c:v', 'libvpx', '-b:v', '400k', '-c:a', 'libopus', f]);
      fd.append(`seg${i}`, new Blob([readFileSync(f)], { type: 'video/webm' }), `p${i}.webm`);
    }
    fd.append('meta', JSON.stringify({ seconds: 30, startSec: 6, durationSec: 30, hasAudio: true, tag: 'defesa', homeName: 'Sub-13 Azul', awayName: 'Leões', home: 1, away: 0, period: 2, minute: 7 }));
    const req = new Request('http://x/', { method: 'POST', body: fd });
    const r = await app.inject({ method: 'POST', url: '/demo/rec/clip', headers: { 'content-type': req.headers.get('content-type')! }, payload: Buffer.from(await req.arrayBuffer()) });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('video/mp4');
    expect(decodeURIComponent(String(r.headers['x-clip-title']))).toBe("Defesa • Sub-13 Azul 1 x 0 Leões • 2ºT 7'");
    const out = path.join(tmp, 'rec.mp4');
    await writeFile(out, r.rawPayload);
    const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]).toString());
    expect(dur).toBeGreaterThan(29.5);
    expect(dur).toBeLessThan(30.5);
  });

  it('recusa token adulterado e duração fora do permitido', async () => {
    const r = (await app.inject({ method: 'POST', url: '/demo/clips', payload: {} })).json();
    const forged = r.token.replace(/^./, 'x');
    expect((await app.inject({ method: 'GET', url: `/demo/clips/${forged}.mp4` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/demo/clips', payload: { seconds: 60 } })).statusCode).toBe(400);
  });
});
