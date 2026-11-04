import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { clipJobHandler } from '../src/jobs/clipWorker.js';
import { MemoryQueue } from '../src/jobs/queue.js';
import { LocalStorage } from '../src/media/storage.js';
import { FakeProvider } from '../src/payments/provider.js';
import { buildApp } from '../src/server.js';
import { MemoryStore } from '../src/store/memory.js';
import { makeMp4 } from './helpers.js';

describe('venda de cortes (Pro)', () => {
  let tmp: string;
  let app: FastifyInstance;
  let queue: MemoryQueue;
  let auth: Record<string, string>;
  let clipId: string;

  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'lance-sales-'));
    const cfg = loadConfig({
      PUBLIC_BASE_URL: 'http://lance.test',
      LOCAL_STORAGE_DIR: path.join(tmp, 'storage'),
      AUTH_SECRET: 't',
      DEV_OTP: 'true',
      DEV_PAYMENTS: 'true',
    });
    const store = new MemoryStore();
    const storage = new LocalStorage(path.join(tmp, 'storage'), cfg.publicBaseUrl, cfg.authSecret);
    queue = new MemoryQueue(1, (_j, e) => console.error(e));
    app = buildApp({ cfg, store, storage, queue, paymentProvider: new FakeProvider() });
    queue.start(clipJobHandler({ store, storage, cfg, log: { info: () => {}, error: () => {} } }));
    const r1 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { destination: 'dono@exemplo.com' } })).json();
    const r2 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination: 'dono@exemplo.com', code: r1.devCode } })).json();
    auth = { authorization: `Bearer ${r2.token}` };
  });
  afterAll(async () => {
    await queue?.stop();
    await app?.close();
    await rm(tmp, { recursive: true, force: true });
  });

  it('grátis não vende', async () => {
    const r = await app.inject({ method: 'PATCH', url: '/v1/me/channel', headers: auth, payload: { sellClips: true } });
    expect(r.statusCode).toBe(402);
    expect(r.json().code).toBe('PLAN_SELL');
  });

  it('Pro liga a venda; o corte novo sai com prévia e preço', async () => {
    const p = (await app.inject({ method: 'POST', url: '/v1/payments', headers: auth, payload: { product: 'pro_month' } })).json();
    await app.inject({ method: 'POST', url: `/v1/payments/${p.id}/dev-approve`, headers: auth });
    const ch = await app.inject({ method: 'PATCH', url: '/v1/me/channel', headers: auth, payload: { sellClips: true, clipPriceCents: 700 } });
    expect(ch.statusCode).toBe(200);

    const g = (await app.inject({ method: 'POST', url: '/v1/games', headers: auth, payload: { homeTeam: { name: 'A' }, awayTeam: { name: 'B' } } })).json();
    const tap = (
      await app.inject({ method: 'POST', url: `/v1/games/${g.id}/clips`, headers: auth, payload: { clientTapId: 'venda-0001', tapAtDeviceMs: Date.now(), source: 'device', seconds: 15 } })
    ).json();
    if (!tap.clip) throw new Error(JSON.stringify(tap));
    clipId = tap.clip.id;
    const file = path.join(tmp, 'buf.mp4');
    await makeMp4(file, 16);
    await app.inject({ method: 'PUT', url: tap.upload.url.replace('http://lance.test', ''), headers: { 'content-type': 'video/mp4' }, payload: await readFile(file) });
    await app.inject({ method: 'POST', url: `/v1/clips/${clipId}/uploaded`, headers: auth });
    await queue.drain();

    const owner = (await app.inject({ method: 'GET', url: `/v1/clips/${clipId}`, headers: auth })).json();
    expect(owner.forSale).toEqual({ priceCents: 700, locked: false });
    expect(owner.previewUrl).toBeTruthy();
    const visitor = (await app.inject({ method: 'GET', url: `/v1/clips/${clipId}` })).json();
    expect(visitor.forSale).toEqual({ priceCents: 700, locked: true });
    expect(visitor.videoUrl).toContain('preview.mp4'); // quem assiste só vê a prévia
    expect(visitor.downloadUrl).toContain('#comprar');
    expect((await app.inject({ method: 'GET', url: `/v1/clips/${clipId}/download` })).statusCode).toBe(402);
    expect((await app.inject({ method: 'GET', url: `/v1/clips/${clipId}/download`, headers: auth })).statusCode).toBe(302);
    const page = await app.inject({ method: 'GET', url: `/k/${clipId}` });
    expect(page.body).toContain('Comprar e baixar');
    expect(page.body).not.toContain('/clip.mp4');
  });

  it('quem assiste paga no Pix e baixa com o token; o dono vê o saldo', async () => {
    const buy = (await app.inject({ method: 'POST', url: `/v1/clips/${clipId}/purchase`, payload: {} })).json();
    expect(buy.sale).toMatchObject({ status: 'pending', amountCents: 700 });
    expect(buy.sale.pix.copyPaste).toContain('BR.GOV.BCB.PIX');
    expect((await app.inject({ method: 'GET', url: `/v1/clip-sales/${buy.sale.id}?token=errado` })).statusCode).toBe(404);
    const wrong = await app.inject({ method: 'GET', url: `/v1/clips/${clipId}/download?sale=${buy.sale.id}&token=${buy.token}` });
    expect(wrong.statusCode).toBe(402); // ainda não pagou

    const ok = (await app.inject({ method: 'POST', url: `/v1/clip-sales/${buy.sale.id}/dev-approve?token=${buy.token}` })).json();
    expect(ok.status).toBe('approved');
    const dl = await app.inject({ method: 'GET', url: ok.downloadUrl.replace('http://lance.test', '') });
    expect(dl.statusCode).toBe(302);
    expect(dl.headers.location).toContain('clip.mp4');

    const sales = (await app.inject({ method: 'GET', url: '/v1/me/sales', headers: auth })).json();
    expect(sales).toMatchObject({ selling: true, count: 1, grossCents: 700, netCents: 560, feePct: 20 });
  });

  it('desligar a venda libera os cortes de novo', async () => {
    const off = await app.inject({ method: 'PATCH', url: '/v1/me/channel', headers: auth, payload: { sellClips: false } });
    expect(off.json()).toMatchObject({ sellClips: false });
    const visitor = (await app.inject({ method: 'GET', url: `/v1/clips/${clipId}` })).json();
    expect(visitor.forSale).toBeNull();
    expect((await app.inject({ method: 'GET', url: `/v1/clips/${clipId}/download` })).statusCode).toBe(302);
  });
});

describe('tirar jogos encerrados da lista', () => {
  it('o jogo some de /v1/me/games mas os cortes continuam', async () => {
    const tmp2 = await mkdtemp(path.join(os.tmpdir(), 'lance-hide-'));
    const cfg = loadConfig({ PUBLIC_BASE_URL: 'http://lance.test', LOCAL_STORAGE_DIR: tmp2, AUTH_SECRET: 't', DEV_OTP: 'true' });
    const app2 = buildApp({ cfg, store: new MemoryStore(), storage: new LocalStorage(tmp2, cfg.publicBaseUrl, 't'), queue: new MemoryQueue(), paymentProvider: new FakeProvider() });
    const r1 = (await app2.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { destination: 'h@exemplo.com' } })).json();
    const r2 = (await app2.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination: 'h@exemplo.com', code: r1.devCode } })).json();
    const a = { authorization: `Bearer ${r2.token}` };
    const g = (await app2.inject({ method: 'POST', url: '/v1/games', headers: a, payload: { homeTeam: { name: 'A' }, awayTeam: { name: 'B' } } })).json();
    await app2.inject({ method: 'POST', url: `/v1/games/${g.id}/finish`, headers: a });
    expect((await app2.inject({ method: 'PATCH', url: `/v1/games/${g.id}`, headers: a, payload: { hidden: true } })).statusCode).toBe(200);
    const list = (await app2.inject({ method: 'GET', url: '/v1/me/games', headers: a })).json();
    expect(list.games.map((x: { id: string }) => x.id)).not.toContain(g.id);
    await app2.close();
    await rm(tmp2, { recursive: true, force: true });
  });
});
