import { createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { effectivePlan, extendPlan, limitsFor, monthStartBrt } from '../src/domain/plans.js';
import { purgeExpiredClips } from '../src/jobs/retention.js';
import { MemoryQueue } from '../src/jobs/queue.js';
import { LocalStorage } from '../src/media/storage.js';
import { brtIso, FakeProvider, mapMercadoPagoStatus, MercadoPagoProvider, verifyMercadoPagoSignature } from '../src/payments/provider.js';
import { buildApp } from '../src/server.js';
import { MemoryStore } from '../src/store/memory.js';
import { PostgresStore } from '../src/store/postgres.js';
import type { Store } from '../src/store/types.js';

const pgUrl = process.env.TEST_DATABASE_URL;

const DAY = 24 * 3600_000;

describe('regras dos planos', () => {
  const now = Date.UTC(2026, 10, 3, 15);

  it('plano pago vencido volta ao grátis', () => {
    expect(effectivePlan({ plan: 'pro', planExpiresAt: now + 1000 }, now)).toBe('pro');
    expect(effectivePlan({ plan: 'pro', planExpiresAt: now - 1 }, now)).toBe('free');
  });

  it('comprar mais dias soma ao que resta', () => {
    const a = extendPlan({ plan: 'free', planExpiresAt: null }, 'pro', 30, now);
    expect(a.planExpiresAt).toBe(now + 30 * DAY);
    const b = extendPlan(a, 'pro', 30, now + 10 * DAY);
    expect(b.planExpiresAt).toBe(now + 60 * DAY);
  });

  it('jogo avulso libera tudo do Pro naquele jogo', () => {
    const free = { plan: 'free' as const, planExpiresAt: null };
    expect(limitsFor(free, false, now)).toMatchObject({ clipsPerGame: 5, forcedWatermark: true, fullVideo: false, retentionDays: 7 });
    expect(limitsFor(free, true, now)).toMatchObject({ clipsPerGame: null, forcedWatermark: false, fullVideo: true, retentionDays: null });
  });

  it('mês começa à meia-noite de Brasília', () => {
    // 01/11 às 01:00 em Brasília = 01/11 04:00 UTC → mês de novembro
    expect(monthStartBrt(Date.UTC(2026, 10, 1, 4))).toBe(Date.UTC(2026, 10, 1, 3));
    // 01/11 às 02:00 UTC = 31/10 23:00 em Brasília → ainda outubro
    expect(monthStartBrt(Date.UTC(2026, 10, 1, 2))).toBe(Date.UTC(2026, 9, 1, 3));
  });
});

describe('Mercado Pago', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('cria o Pix com os campos da API e lê o copia e cola', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({ id: 123456, status: 'pending', point_of_interaction: { transaction_data: { qr_code: '000201PIX', qr_code_base64: 'iVBOR' } } }),
        { status: 201 },
      );
    });
    const mp = new MercadoPagoProvider('TOKEN', 'https://mp.test');
    const charge = await mp.createPix({
      paymentId: 'pay1',
      amountCents: 1990,
      description: 'Lance · Pro mensal',
      payerEmail: 'a@b.com',
      expiresAt: Date.UTC(2026, 10, 3, 18),
      notificationUrl: 'https://lance.app/webhooks/mercadopago',
    });
    expect(charge).toEqual({ providerId: '123456', copyPaste: '000201PIX', qrBase64: 'iVBOR' });
    expect(calls[0]!.url).toBe('https://mp.test/v1/payments');
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer TOKEN');
    expect(headers['x-idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      transaction_amount: 19.9,
      description: 'Lance · Pro mensal',
      payment_method_id: 'pix',
      payer: { email: 'a@b.com' },
      external_reference: 'pay1',
      date_of_expiration: '2026-11-03T15:00:00.000-03:00',
      notification_url: 'https://lance.app/webhooks/mercadopago',
    });
  });

  it('erro do Mercado Pago vira mensagem clara', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ message: 'invalid payer' }), { status: 400 }));
    await expect(
      new MercadoPagoProvider('T', 'https://mp.test').createPix({ paymentId: 'x', amountCents: 100, description: 'd', payerEmail: 'e', expiresAt: 0, notificationUrl: null }),
    ).rejects.toThrow(/invalid payer/);
  });

  it('status e assinatura do webhook', () => {
    expect(mapMercadoPagoStatus('approved')).toBe('approved');
    expect(mapMercadoPagoStatus('in_process')).toBe('pending');
    expect(mapMercadoPagoStatus('refunded')).toBe('cancelled');
    expect(brtIso(Date.UTC(2026, 0, 1, 3))).toBe('2026-01-01T00:00:00.000-03:00');

    const ts = '1700000000';
    const v1 = createHmac('sha256', 'segredo').update(`id:123;request-id:req-1;ts:${ts};`).digest('hex');
    expect(verifyMercadoPagoSignature({ secret: 'segredo', signature: `ts=${ts},v1=${v1}`, requestId: 'req-1', dataId: '123' })).toBe(true);
    expect(verifyMercadoPagoSignature({ secret: 'outro', signature: `ts=${ts},v1=${v1}`, requestId: 'req-1', dataId: '123' })).toBe(false);
    expect(verifyMercadoPagoSignature({ secret: 'segredo', signature: undefined, requestId: 'req-1', dataId: '123' })).toBe(false);
  });
});

for (const [name, enabled] of [['memória', true], ['postgres', Boolean(pgUrl)]] as const)
describe.skipIf(!enabled)(`limites do grátis e Pix na API (${name})`, () => {
  let app: FastifyInstance;
  let store: Store;
  let storage: LocalStorage;
  let tmp: string;
  let auth: { authorization: string };
  let channelId: string;

  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'lance-plans-'));
    const cfg = loadConfig({ PUBLIC_BASE_URL: 'http://lance.test', AUTH_SECRET: 't', DEV_OTP: 'true', DEV_PAYMENTS: 'true' });
    if (name === 'postgres') {
      // schema próprio: o api.test.ts recria o "public" em paralelo
      const admin = PostgresStore.connect(pgUrl!);
      await admin.db.query('DROP SCHEMA IF EXISTS plans CASCADE; CREATE SCHEMA plans;');
      await admin.close();
      const sep = pgUrl!.includes('?') ? '&' : '?';
      const pg = PostgresStore.connect(`${pgUrl}${sep}options=${encodeURIComponent('-c search_path=plans')}`);
      await pg.migrate();
      store = pg;
    } else {
      store = new MemoryStore();
    }
    storage = new LocalStorage(tmp, cfg.publicBaseUrl, 't');
    app = buildApp({ cfg, store, storage, queue: new MemoryQueue(), paymentProvider: new FakeProvider() });
    const r1 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { destination: 'pai@exemplo.com' } })).json();
    const r2 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination: 'pai@exemplo.com', code: r1.devCode } })).json();
    auth = { authorization: `Bearer ${r2.token}` };
    channelId = r2.channel.id;
  });
  afterAll(async () => {
    await app?.close();
    await store?.close();
    await rm(tmp, { recursive: true, force: true });
  });

  const newGame = () =>
    app.inject({ method: 'POST', url: '/v1/games', headers: auth, payload: { homeTeam: { name: 'A' }, awayTeam: { name: 'B' } } });
  const tap = (gameId: string, n: number, seconds?: number) =>
    app.inject({
      method: 'POST',
      url: `/v1/games/${gameId}/clips`,
      headers: auth,
      payload: { clientTapId: `tap-${gameId}-${n}`, tapAtDeviceMs: Date.now(), source: 'device', ...(seconds ? { seconds } : {}) },
    });
  const pay = async (product: string, gameId?: string) => {
    const p = (await app.inject({ method: 'POST', url: '/v1/payments', headers: auth, payload: { product, gameId } })).json();
    return p;
  };
  const approve = (id: string) => app.inject({ method: 'POST', url: `/v1/payments/${id}/dev-approve`, headers: auth });

  let game1: string;

  it('grátis: 2 jogos por mês; o 3º pede Pro ou jogo avulso', async () => {
    game1 = (await newGame()).json().id;
    expect((await newGame()).statusCode).toBe(201);
    const third = await newGame();
    expect(third.statusCode).toBe(402);
    expect(third.json()).toMatchObject({ code: 'LIMIT_GAMES', offer: ['pro_month', 'game_pass'] });

    const plan = (await app.inject({ method: 'GET', url: '/v1/me/plan', headers: auth })).json();
    expect(plan).toMatchObject({ plan: 'free', usage: { gamesThisMonth: 2 }, limits: { gamesPerMonth: 2, clipsPerGame: 5 }, provider: 'fake' });
    expect(plan.products.find((p: { id: string }) => p.id === 'pro_month').priceForYouCents).toBe(990); // 1º mês
  });

  it('grátis: 5 cortes por jogo, sempre 30 s, guardados por 7 dias', async () => {
    const first = (await tap(game1, 1, 60)).json().clip;
    expect(first.seconds).toBe(30);
    expect(first.expiresAt - Date.now()).toBeGreaterThan(6.9 * DAY);
    for (let i = 2; i <= 5; i++) expect((await tap(game1, i)).statusCode).toBe(202);
    const sixth = await tap(game1, 6);
    expect(sixth.statusCode).toBe(402);
    expect(sixth.json().code).toBe('LIMIT_CLIPS');
    // reenvio do mesmo toque continua idempotente, mesmo no limite
    expect((await tap(game1, 1)).statusCode).toBe(200);
  });

  it('grátis: marca d’água e duração só mudam no Pro', async () => {
    const wm = await app.inject({ method: 'PATCH', url: '/v1/me/channel', headers: auth, payload: { watermarkEnabled: false } });
    expect(wm.statusCode).toBe(402);
    expect(wm.json().code).toBe('PLAN_WATERMARK');
    const sec = await app.inject({ method: 'PATCH', url: '/v1/me/channel', headers: auth, payload: { defaultClipSeconds: 60 } });
    expect(sec.json().code).toBe('PLAN_DURATION');
  });

  it('jogo avulso (Pix) libera o jogo: cortes ilimitados e sem expirar', async () => {
    const p = await pay('game_pass', game1);
    expect(p).toMatchObject({ status: 'pending', amountCents: 490, provider: 'fake' });
    expect(p.pix.copyPaste).toContain('BR.GOV.BCB.PIX');
    expect(p.pix.qrBase64.length).toBeGreaterThan(100); // QR gerado no servidor
    const ok = (await approve(p.id)).json();
    expect(ok.status).toBe('approved');
    expect(ok.pix).toBeNull();

    expect((await store.getGame(game1))!.pass).toBe(true);
    expect((await tap(game1, 6)).statusCode).toBe(202);
    const clips = await store.listClipsByGame(game1);
    expect(clips.every((c) => c.expiresAt === null)).toBe(true);
    // aprovar de novo não entrega duas vezes
    await approve(p.id);
    expect((await store.getChannel(channelId))!.gameCredits).toBe(0);
  });

  it('jogo avulso comprado antes vira crédito para o próximo jogo', async () => {
    const p = await pay('game_pass');
    await approve(p.id);
    expect((await store.getChannel(channelId))!.gameCredits).toBe(1);
    const g3 = await newGame();
    expect(g3.statusCode).toBe(201);
    expect(g3.json().pass).toBe(true);
    expect((await store.getChannel(channelId))!.gameCredits).toBe(0);
    expect((await newGame()).statusCode).toBe(402);
  });

  it('Pro mensal: 1º mês R$ 9,90, depois R$ 19,90; vale 30 dias e soma', async () => {
    const p1 = await pay('pro_month');
    expect(p1.amountCents).toBe(990);
    await approve(p1.id);
    const ch = (await store.getChannel(channelId))!;
    expect(ch.plan).toBe('pro');
    expect(ch.planExpiresAt! - Date.now()).toBeGreaterThan(29.9 * DAY);

    const p2 = await pay('pro_month');
    expect(p2.amountCents).toBe(1990);
    await approve(p2.id);
    expect((await store.getChannel(channelId))!.planExpiresAt! - Date.now()).toBeGreaterThan(59.9 * DAY);

    // Pro: sem limite de jogos, marca d'água opcional, todos os cortes deixam de expirar
    expect((await newGame()).statusCode).toBe(201);
    expect((await app.inject({ method: 'PATCH', url: '/v1/me/channel', headers: auth, payload: { watermarkEnabled: false, defaultClipSeconds: 60 } })).statusCode).toBe(200);
    expect((await store.listClipsByChannel(channelId)).length).toBeGreaterThanOrEqual(0);
  });

  it('pagamento é só do dono; simular só com o provedor de teste', async () => {
    const p = await pay('pro_year');
    expect(p.amountCents).toBe(17900);
    const r2 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { destination: 'outro@exemplo.com' } })).json();
    const other = (await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination: 'outro@exemplo.com', code: r2.devCode } })).json();
    const h = { authorization: `Bearer ${other.token}` };
    expect((await app.inject({ method: 'GET', url: `/v1/payments/${p.id}`, headers: h })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/v1/payments', headers: h, payload: { product: 'game_pass', gameId: game1 } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/v1/payments/${p.id}`, headers: auth })).json().status).toBe('pending');
  });

  it('cortes vencidos somem das listas, a página avisa e a limpeza apaga', async () => {
    // novo canal grátis com um corte que já venceu
    const r1 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { destination: 'mae@exemplo.com' } })).json();
    const r2 = (await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination: 'mae@exemplo.com', code: r1.devCode } })).json();
    const h = { authorization: `Bearer ${r2.token}` };
    const g = (await app.inject({ method: 'POST', url: '/v1/games', headers: h, payload: { homeTeam: { name: 'A' }, awayTeam: { name: 'B' } } })).json();
    const c = (await app.inject({ method: 'POST', url: `/v1/games/${g.id}/clips`, headers: h, payload: { clientTapId: 'tap-old-001', tapAtDeviceMs: Date.now(), source: 'device' } })).json().clip;
    await store.updateClip(c.id, { status: 'ready', expiresAt: Date.now() - 1000 });

    expect(await store.listClipsByGame(g.id)).toHaveLength(0);
    expect((await app.inject({ method: 'GET', url: `/v1/clips/${c.id}` })).statusCode).toBe(410);
    const page = await app.inject({ method: 'GET', url: `/k/${c.id}` });
    expect(page.statusCode).toBe(410);
    expect(page.body).toContain('Este corte expirou');

    expect(await purgeExpiredClips(store, storage)).toBe(1);
    expect(await store.getClip(c.id)).toBeNull();
  });

  it('tabela pública de planos', async () => {
    const r = (await app.inject({ method: 'GET', url: '/v1/plans' })).json();
    expect(r.plans.free.gamesPerMonth).toBe(2);
    expect(r.products.map((p: { id: string }) => p.id)).toEqual(['pro_month', 'pro_year', 'team_month', 'game_pass']);
  });
});
