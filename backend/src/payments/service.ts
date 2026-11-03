import QRCode from 'qrcode';
import { HttpError, type Ctx } from '../context.js';
import { newId } from '../domain/ids.js';
import { extendPlan, PRODUCTS, type ProductId } from '../domain/plans.js';
import type { Channel, Payment, User } from '../store/types.js';
import type { PaymentProvider } from './provider.js';

const PIX_TTL_MS = 30 * 60_000;

export interface PaymentsDeps extends Ctx {
  provider: PaymentProvider;
}

/** Preço para este canal: o 1º mês do Pro sai mais barato para quem nunca pagou o Pro. */
export async function priceFor(deps: PaymentsDeps, channel: Channel, product: ProductId): Promise<number> {
  const p = PRODUCTS[product];
  if (p.introPriceCents != null && !(await deps.store.hasApprovedPayment(channel.id, ['pro_month', 'pro_year', 'team_month']))) {
    return p.introPriceCents;
  }
  return p.priceCents;
}

export async function startPayment(
  deps: PaymentsDeps,
  input: { user: User; channel: Channel; product: ProductId; gameId: string | null },
): Promise<Payment> {
  const product = PRODUCTS[input.product];
  if (input.gameId && input.product !== 'game_pass') throw new HttpError(400, 'só o jogo avulso é ligado a um jogo');
  const amountCents = await priceFor(deps, input.channel, input.product);
  const now = Date.now();
  const id = newId();
  const expiresAt = now + PIX_TTL_MS;
  // O Mercado Pago pede e-mail do pagador; quem entrou por celular recebe um e-mail técnico.
  const payerEmail = input.user.destination.includes('@') ? input.user.destination : `pagador+${input.user.id}@lance.app`;
  const charge = await deps.provider.createPix({
    paymentId: id,
    amountCents,
    description: `Lance · ${product.title}`,
    payerEmail,
    expiresAt,
    notificationUrl: deps.provider.name === 'mercadopago' ? `${deps.cfg.publicBaseUrl}/webhooks/mercadopago` : null,
  });
  const qr = charge.qrBase64 ?? (await QRCode.toDataURL(charge.copyPaste, { margin: 1, width: 360 })).replace(/^data:image\/png;base64,/, '');
  const payment: Payment = {
    id,
    channelId: input.channel.id,
    userId: input.user.id,
    product: input.product,
    gameId: input.gameId,
    amountCents,
    status: 'pending',
    provider: deps.provider.name,
    providerId: charge.providerId,
    pixCopyPaste: charge.copyPaste,
    pixQrBase64: qr,
    expiresAt,
    approvedAt: null,
    fulfilled: false,
    createdAt: now,
  };
  await deps.store.createPayment(payment);
  return payment;
}

/** Consulta o provedor (sem depender do webhook) e entrega o benefício se aprovou. */
export async function refreshPayment(deps: PaymentsDeps, payment: Payment): Promise<Payment> {
  if (payment.status !== 'pending') return payment;
  if (payment.provider === 'mercadopago' && payment.providerId && deps.provider.name === 'mercadopago') {
    const remote = await deps.provider.getPayment(payment.providerId);
    if (remote.status === 'approved') return approvePayment(deps, payment);
    if (remote.status !== 'pending') return (await deps.store.updatePayment(payment.id, { status: remote.status }))!;
  }
  // Pix venceu sem pagamento (com folga para o banco confirmar).
  if (Date.now() > payment.expiresAt + 10 * 60_000) return (await deps.store.updatePayment(payment.id, { status: 'expired' }))!;
  return payment;
}

export async function approvePayment(deps: PaymentsDeps, payment: Payment): Promise<Payment> {
  let p = payment;
  if (p.status !== 'approved') p = (await deps.store.updatePayment(p.id, { status: 'approved', approvedAt: Date.now() }))!;
  // markFulfilled é atômico: webhook e consulta simultâneos não entregam duas vezes.
  if (await deps.store.markPaymentFulfilled(p.id)) await fulfill(deps, p);
  return (await deps.store.getPayment(p.id))!;
}

async function fulfill(deps: PaymentsDeps, p: Payment) {
  const { store } = deps;
  const channel = await store.getChannel(p.channelId);
  if (!channel) return;
  const product = PRODUCTS[p.product];
  if (product.plan && product.days) {
    const next = extendPlan(channel, product.plan, product.days);
    await store.updateChannel(channel.id, next);
    await store.clearClipExpiry({ channelId: channel.id });
    return;
  }
  // jogo avulso: libera o jogo indicado ou vira crédito para o próximo jogo
  const game = p.gameId ? await store.getGame(p.gameId) : null;
  if (game && game.channelId === channel.id) {
    await store.updateGame(game.id, { pass: true });
    await store.clearClipExpiry({ gameId: game.id });
  } else {
    await store.updateChannel(channel.id, { gameCredits: channel.gameCredits + 1 });
  }
}

export function paymentView(p: Payment) {
  return {
    id: p.id,
    product: p.product,
    title: PRODUCTS[p.product].title,
    gameId: p.gameId,
    amountCents: p.amountCents,
    status: p.status,
    provider: p.provider,
    pix: p.status === 'pending' ? { copyPaste: p.pixCopyPaste, qrBase64: p.pixQrBase64, expiresAt: p.expiresAt } : null,
    approvedAt: p.approvedAt,
    createdAt: p.createdAt,
  };
}
