import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ClipFrames, PlayerQuery } from '../src/ai/findPlayer.js';
import { loadConfig } from '../src/config.js';
import { clipJobHandler } from '../src/jobs/clipWorker.js';
import { MemoryQueue } from '../src/jobs/queue.js';
import { LocalStorage } from '../src/media/storage.js';
import { FakeProvider } from '../src/payments/provider.js';
import { buildApp } from '../src/server.js';
import { MemoryStore } from '../src/store/memory.js';
import { makeMp4 } from './helpers.js';

describe('IA: achar os lances de um jogador', () => {
  let tmp: string;
  let app: FastifyInstance;
  let queue: MemoryQueue;
  let auth: Record<string, string>;
  const calls: Array<{ q: PlayerQuery; clips: ClipFrames[] }> = [];
  const clipIds: string[] = [];

  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'lance-ai-'));
    const cfg = loadConfig({ PUBLIC_BASE_URL: 'http://lance.test', LOCAL_STORAGE_DIR: path.join(tmp, 's'), AUTH_SECRET: 't', DEV_OTP: 'true', DEV_PAYMENTS: 'true' });
    const store = new MemoryStore();
    const storage = new LocalStorage(path.join(tmp, 's'), cfg.publicBaseUrl, cfg.authSecret);
    queue = new MemoryQueue(1, (_j, e) => console.error(e));
    // IA falsa: "aparece" no primeiro corte de cada lote
    const matcher = async (q: PlayerQuery, clips: ClipFrames[]) => {
      calls.push({ q, clips });
      return clips.map((c, i) => ({ clipId: c.clipId, appears: i === 0, confidence: 'alta' as const, reason: 'camisa 10' }));
    };
    app = buildApp({ cfg, store, storage, queue, paymentProvider: new FakeProvider(), playerMatcher: matcher });
    queue.start(clipJobHandler({ store, storage, cfg, log: { info: () => {}, error: () => {} } }));
    const r1 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { destination: 'ia@exemplo.com' } })).json();
    const r2 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination: 'ia@exemplo.com', code: r1.devCode } })).json();
    auth = { authorization: `Bearer ${r2.token}` };
  });
  afterAll(async () => {
    await queue?.stop();
    await app?.close();
    await rm(tmp, { recursive: true, force: true });
  });

  const photo = Buffer.alloc(300, 7).toString('base64');

  it('é do Pro', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/me/ai/find-player', headers: auth, payload: { photoBase64: photo } });
    expect(r.statusCode).toBe(402);
    expect(r.json().code).toBe('PLAN_AI');
  });

  it('manda a foto e 3 quadros por corte; devolve só onde aparece', async () => {
    const p = (await app.inject({ method: 'POST', url: '/v1/payments', headers: auth, payload: { product: 'pro_month' } })).json();
    await app.inject({ method: 'POST', url: `/v1/payments/${p.id}/dev-approve`, headers: auth });
    const g = (await app.inject({ method: 'POST', url: '/v1/games', headers: auth, payload: { homeTeam: { name: 'A' }, awayTeam: { name: 'B' } } })).json();
    const file = path.join(tmp, 'b.mp4');
    await makeMp4(file, 16);
    for (let n = 0; n < 2; n++) {
      const t = (
        await app.inject({ method: 'POST', url: `/v1/games/${g.id}/clips`, headers: auth, payload: { clientTapId: `ia-tap-000${n}`, tapAtDeviceMs: Date.now() + n, source: 'device', seconds: 15 } })
      ).json();
      clipIds.push(t.clip.id);
      await app.inject({ method: 'PUT', url: t.upload.url.replace('http://lance.test', ''), headers: { 'content-type': 'video/mp4' }, payload: await readFile(file) });
      await app.inject({ method: 'POST', url: `/v1/clips/${t.clip.id}/uploaded`, headers: auth });
    }
    await queue.drain();

    const r = await app.inject({ method: 'POST', url: '/v1/me/ai/find-player', headers: auth, payload: { photoBase64: photo, hint: 'camisa 10', gameId: g.id } });
    expect(r.statusCode).toBe(200);
    const out = r.json();
    expect(out.checked).toBe(2);
    expect(out.matches).toHaveLength(1);
    expect(calls[0]!.q.hint).toBe('camisa 10');
    expect(calls[0]!.clips).toHaveLength(2);
    expect(calls[0]!.clips[0]!.frames).toHaveLength(3);
  });
});
