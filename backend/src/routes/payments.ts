/**
 * Planos e pagamento por Pix (docs/11-pagamentos-pix.md).
 *
 * Pix não renova sozinho: cada compra do Pro vale 30 ou 365 dias e soma ao
 * que ainda resta. O app consulta o status a cada poucos segundos (não
 * depende do webhook, que só acelera a confirmação).
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { HttpError, requireOwnChannel, type Ctx } from '../context.js';
import { effectivePlan, monthStartBrt, PLAN_LIMITS, PRODUCTS, type ProductId } from '../domain/plans.js';
import { verifyMercadoPagoSignature, type PaymentProvider } from '../payments/provider.js';
import { approvePayment, paymentView, priceFor, refreshPayment, startPayment, type PaymentsDeps } from '../payments/service.js';
import { approveSaleFromWebhook } from './sales.js';

const PRODUCT_IDS = Object.keys(PRODUCTS) as [ProductId, ...ProductId[]];

export function registerPayments(app: FastifyInstance, ctx: Ctx, provider: PaymentProvider) {
  const deps: PaymentsDeps = { ...ctx, provider };
  const { store, cfg } = ctx;

  /** Tabela pública de planos (para a tela de planos e o site). */
  app.get('/v1/plans', async () => ({
    plans: PLAN_LIMITS,
    products: Object.values(PRODUCTS),
  }));

  /** Plano atual, uso do mês e preços para este canal. */
  app.get('/v1/me/plan', async (req) => {
    const { channel } = await requireOwnChannel(ctx, req);
    const plan = effectivePlan(channel);
    const products = await Promise.all(
      Object.values(PRODUCTS).map(async (p) => ({ ...p, priceForYouCents: await priceFor(deps, channel, p.id) })),
    );
    return {
      plan,
      planExpiresAt: plan === 'free' ? null : channel.planExpiresAt,
      gameCredits: channel.gameCredits,
      limits: PLAN_LIMITS[plan],
      usage: { gamesThisMonth: await store.countGamesByChannelSince(channel.id, monthStartBrt()) },
      products,
      provider: provider.name,
    };
  });

  app.post('/v1/payments', async (req, reply) => {
    const { user, channel } = await requireOwnChannel(ctx, req);
    const body = z.object({ product: z.enum(PRODUCT_IDS), gameId: z.string().optional() }).parse(req.body);
    if (body.gameId) {
      const game = await store.getGame(body.gameId);
      if (!game || game.channelId !== channel.id) throw new HttpError(404, 'jogo não encontrado');
    }
    const payment = await startPayment(deps, { user, channel, product: body.product, gameId: body.gameId ?? null }).catch((e: Error) => {
      req.log.error(e);
      throw new HttpError(502, 'Não deu para gerar o Pix agora. Tente de novo em instantes.');
    });
    return reply.code(201).send(paymentView(payment));
  });

  async function ownPayment(req: FastifyRequest) {
    const { channel } = await requireOwnChannel(ctx, req);
    const p = await store.getPayment((req.params as { id: string }).id);
    if (!p || p.channelId !== channel.id) throw new HttpError(404, 'pagamento não encontrado');
    return p;
  }

  app.get('/v1/payments/:id', async (req) => {
    const p = await ownPayment(req);
    const fresh = await refreshPayment(deps, p).catch(() => p);
    return paymentView(fresh);
  });

  /** Só com o provedor de teste e fora de produção: aprova sem pagar. */
  app.post('/v1/payments/:id/dev-approve', async (req) => {
    if (provider.name !== 'fake' || !cfg.payments.devPayments) throw new HttpError(404, 'não encontrado');
    const p = await ownPayment(req);
    return paymentView(await approvePayment(deps, p));
  });

  /** Aviso do Mercado Pago. Nunca confia no corpo: consulta o pagamento na API. */
  app.post('/webhooks/mercadopago', async (req, reply) => {
    if (provider.name !== 'mercadopago') return reply.code(404).send();
    const q = req.query as Record<string, string | undefined>;
    const body = (req.body ?? {}) as { data?: { id?: string | number }; type?: string };
    const dataId = String(q['data.id'] ?? body.data?.id ?? q.id ?? '');
    if (!dataId) return reply.code(200).send({ ok: true });
    if (cfg.payments.mpWebhookSecret) {
      const ok = verifyMercadoPagoSignature({
        secret: cfg.payments.mpWebhookSecret,
        signature: req.headers['x-signature'] as string | undefined,
        requestId: req.headers['x-request-id'] as string | undefined,
        dataId,
      });
      if (!ok) return reply.code(401).send({ ok: false });
    }
    try {
      const remote = await provider.getPayment(dataId);
      const ours = remote.externalReference ? await store.getPayment(remote.externalReference) : null;
      if (ours && ours.providerId === dataId) {
        if (remote.status === 'approved') await approvePayment(deps, ours);
        else if (remote.status !== 'pending' && ours.status === 'pending') await store.updatePayment(ours.id, { status: remote.status });
      } else if (remote.externalReference) {
        await approveSaleFromWebhook(ctx, remote.externalReference, dataId, remote.status);
      }
    } catch (e) {
      req.log.error(e, 'webhook do Mercado Pago');
      return reply.code(500).send({ ok: false }); // o Mercado Pago tenta de novo
    }
    return reply.code(200).send({ ok: true });
  });
}
