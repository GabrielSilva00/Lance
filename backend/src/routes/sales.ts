/**
 * Venda de cortes (plano Pro): quem assiste vê a prévia protegida e paga no
 * Pix para baixar o vídeo limpo. Não precisa de conta: quem compra recebe um
 * token secreto (guardado no navegador) que libera o download.
 *
 * O dinheiro entra na conta do Lance no Mercado Pago; o Lance fica com
 * CLIP_SALE_FEE_PCT e repassa o resto a quem gravou (repasse manual por Pix
 * por enquanto: GET /v1/me/sales mostra o saldo).
 */
import QRCode from 'qrcode';
import type { FastifyInstance } from 'fastify';
import { HttpError, requireOwnChannel, requireViewableGame, type Ctx } from '../context.js';
import { newId, newSecret, safeEqual, sha256 } from '../domain/ids.js';
import { CLIP_SALE_FEE_PCT } from '../domain/plans.js';
import type { PaymentProvider } from '../payments/provider.js';
import type { ClipSale } from '../store/types.js';

const PIX_TTL_MS = 30 * 60_000;

export function saleView(s: ClipSale, baseUrl: string, token?: string) {
  return {
    id: s.id,
    clipId: s.clipId,
    amountCents: s.amountCents,
    status: s.status,
    pix: s.status === 'pending' ? { copyPaste: s.pixCopyPaste, qrBase64: s.pixQrBase64, expiresAt: s.expiresAt } : null,
    downloadUrl:
      s.status === 'approved' && s.clipId && token
        ? `${baseUrl}/v1/clips/${s.clipId}/download?sale=${encodeURIComponent(s.id)}&token=${encodeURIComponent(token)}`
        : null,
    provider: s.provider,
  };
}

export function registerSales(app: FastifyInstance, ctx: Ctx, provider: PaymentProvider) {
  const { store, cfg } = ctx;

  /** Quem assiste pede o Pix de um corte à venda. */
  app.post('/v1/clips/:id/purchase', async (req, reply) => {
    const clip = await store.getClip((req.params as { id: string }).id);
    if (!clip || clip.status !== 'ready') throw new HttpError(404, 'corte não encontrado');
    await requireViewableGame(ctx, req, clip.gameId);
    if (clip.priceCents == null || !clip.previewKey) throw new HttpError(409, 'este corte não está à venda');
    const now = Date.now();
    const id = newId();
    const token = newSecret();
    const charge = await provider
      .createPix({
        paymentId: id,
        amountCents: clip.priceCents,
        description: `Lance · corte "${clip.title.slice(0, 60)}"`,
        payerEmail: `comprador+${id}@lance.app`,
        expiresAt: now + PIX_TTL_MS,
        notificationUrl: provider.name === 'mercadopago' ? `${cfg.publicBaseUrl}/webhooks/mercadopago` : null,
      })
      .catch((e: Error) => {
        req.log.error(e);
        throw new HttpError(502, 'Não deu para gerar o Pix agora. Tente de novo em instantes.');
      });
    const qr = charge.qrBase64 ?? (await QRCode.toDataURL(charge.copyPaste, { margin: 1, width: 360 })).replace(/^data:image\/png;base64,/, '');
    const sale: ClipSale = {
      id,
      clipId: clip.id,
      channelId: clip.channelId,
      amountCents: clip.priceCents,
      feeCents: Math.round((clip.priceCents * CLIP_SALE_FEE_PCT) / 100),
      status: 'pending',
      provider: provider.name,
      providerId: charge.providerId,
      pixCopyPaste: charge.copyPaste,
      pixQrBase64: qr,
      buyerTokenHash: sha256(token),
      expiresAt: now + PIX_TTL_MS,
      approvedAt: null,
      createdAt: now,
    };
    await store.createClipSale(sale);
    // O token só aparece aqui: quem perder não consegue baixar de novo por outro aparelho.
    return reply.code(201).send({ sale: saleView(sale, cfg.publicBaseUrl, token), token });
  });

  /** Quem comprou acompanha o Pix (consulta o provedor; não depende do webhook). */
  app.get('/v1/clip-sales/:id', async (req) => {
    const token = String((req.query as { token?: string }).token ?? '');
    let sale = await store.getClipSale((req.params as { id: string }).id);
    if (!sale || !token || !safeEqual(sha256(token), sale.buyerTokenHash)) throw new HttpError(404, 'compra não encontrada');
    sale = await refreshSale(sale);
    return saleView(sale, cfg.publicBaseUrl, token);
  });

  /** Só com o provedor de teste e fora de produção: aprova sem pagar. */
  app.post('/v1/clip-sales/:id/dev-approve', async (req) => {
    if (provider.name !== 'fake' || !cfg.payments.devPayments) throw new HttpError(404, 'não encontrado');
    const token = String((req.query as { token?: string }).token ?? '');
    const sale = await store.getClipSale((req.params as { id: string }).id);
    if (!sale || !safeEqual(sha256(token), sale.buyerTokenHash)) throw new HttpError(404, 'compra não encontrada');
    return saleView((await store.updateClipSale(sale.id, { status: 'approved', approvedAt: Date.now() }))!, cfg.publicBaseUrl, token);
  });

  /** Dono do canal: vendas e saldo a receber. */
  app.get('/v1/me/sales', async (req) => {
    const { channel } = await requireOwnChannel(ctx, req);
    const sales = (await store.listClipSalesByChannel(channel.id, 200)).filter((s) => s.status === 'approved');
    const gross = sales.reduce((n, s) => n + s.amountCents, 0);
    const fees = sales.reduce((n, s) => n + s.feeCents, 0);
    return {
      selling: Boolean(channel.sellClips),
      priceCents: channel.clipPriceCents ?? 500,
      feePct: CLIP_SALE_FEE_PCT,
      count: sales.length,
      grossCents: gross,
      netCents: gross - fees,
      recent: sales.slice(0, 30).map((s) => ({ id: s.id, clipId: s.clipId, amountCents: s.amountCents, netCents: s.amountCents - s.feeCents, approvedAt: s.approvedAt })),
    };
  });

  async function refreshSale(sale: ClipSale): Promise<ClipSale> {
    if (sale.status !== 'pending') return sale;
    if (sale.provider === 'mercadopago' && sale.providerId && provider.name === 'mercadopago') {
      const remote = await provider.getPayment(sale.providerId).catch(() => null);
      if (remote?.status === 'approved') return (await store.updateClipSale(sale.id, { status: 'approved', approvedAt: Date.now() }))!;
      if (remote && remote.status !== 'pending') return (await store.updateClipSale(sale.id, { status: remote.status }))!;
    }
    if (Date.now() > sale.expiresAt + 10 * 60_000) return (await store.updateClipSale(sale.id, { status: 'expired' }))!;
    return sale;
  }
}

/** Webhook do Mercado Pago: a referência externa pode ser uma venda de corte. */
export async function approveSaleFromWebhook(ctx: Ctx, saleId: string, providerId: string, status: ClipSale['status']): Promise<boolean> {
  const sale = await ctx.store.getClipSale(saleId);
  if (!sale || sale.providerId !== providerId) return false;
  if (status === 'approved' && sale.status !== 'approved') await ctx.store.updateClipSale(sale.id, { status: 'approved', approvedAt: Date.now() });
  else if (status !== 'pending' && sale.status === 'pending') await ctx.store.updateClipSale(sale.id, { status });
  return true;
}
