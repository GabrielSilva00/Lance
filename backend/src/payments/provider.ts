import { createHmac, randomUUID } from 'node:crypto';
import { safeEqual } from '../domain/ids.js';

export type ProviderStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';

export interface PixCharge {
  providerId: string;
  /** Código "Pix copia e cola" (BR Code). */
  copyPaste: string;
  /** PNG do QR Code em base64 (sem o prefixo data:), quando o provedor manda. */
  qrBase64: string | null;
}

export interface ProviderPayment {
  status: ProviderStatus;
  /** Nosso id de pagamento, enviado como referência externa. */
  externalReference: string | null;
}

export interface PaymentProvider {
  readonly name: 'mercadopago' | 'fake';
  createPix(input: {
    paymentId: string;
    amountCents: number;
    description: string;
    payerEmail: string;
    expiresAt: number;
    notificationUrl: string | null;
  }): Promise<PixCharge>;
  getPayment(providerId: string): Promise<ProviderPayment>;
}

/** "2026-11-03T15:00:00.000-03:00" (horário de Brasília). */
export function brtIso(ms: number): string {
  return new Date(ms - 3 * 3600_000).toISOString().replace('Z', '-03:00');
}

export function mapMercadoPagoStatus(s: string): ProviderStatus {
  switch (s) {
    case 'approved':
    case 'authorized':
      return 'approved';
    case 'rejected':
      return 'rejected';
    case 'cancelled':
    case 'refunded':
    case 'charged_back':
      return 'cancelled';
    default:
      return 'pending'; // pending, in_process, in_mediation
  }
}

/**
 * Mercado Pago — API de Pagamentos (POST /v1/payments com payment_method_id "pix").
 * Confira os campos na sandbox antes de ir para produção (docs/11-pagamentos-pix.md).
 */
export class MercadoPagoProvider implements PaymentProvider {
  readonly name = 'mercadopago' as const;
  constructor(
    private accessToken: string,
    private baseUrl = 'https://api.mercadopago.com',
  ) {}

  async createPix(i: Parameters<PaymentProvider['createPix']>[0]): Promise<PixCharge> {
    const r = await fetch(`${this.baseUrl}/v1/payments`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.accessToken}`,
        'content-type': 'application/json',
        'x-idempotency-key': randomUUID(),
      },
      body: JSON.stringify({
        transaction_amount: i.amountCents / 100,
        description: i.description,
        payment_method_id: 'pix',
        payer: { email: i.payerEmail },
        external_reference: i.paymentId,
        date_of_expiration: brtIso(i.expiresAt),
        ...(i.notificationUrl ? { notification_url: i.notificationUrl } : {}),
      }),
    });
    const body = (await r.json().catch(() => ({}))) as {
      id?: number | string;
      message?: string;
      point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string } };
    };
    const td = body.point_of_interaction?.transaction_data;
    if (!r.ok || body.id == null || !td?.qr_code) {
      throw new Error(`Mercado Pago recusou a cobrança (${r.status}): ${body.message ?? 'sem detalhes'}`);
    }
    return { providerId: String(body.id), copyPaste: td.qr_code, qrBase64: td.qr_code_base64 ?? null };
  }

  async getPayment(providerId: string): Promise<ProviderPayment> {
    const r = await fetch(`${this.baseUrl}/v1/payments/${encodeURIComponent(providerId)}`, {
      headers: { authorization: `Bearer ${this.accessToken}` },
    });
    if (!r.ok) throw new Error(`Mercado Pago: consulta do pagamento falhou (${r.status})`);
    const body = (await r.json()) as { status?: string; external_reference?: string | null };
    return { status: mapMercadoPagoStatus(body.status ?? 'pending'), externalReference: body.external_reference ?? null };
  }
}

/**
 * Valida o cabeçalho x-signature do webhook do Mercado Pago
 * ("ts=...,v1=..."; HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;").
 */
export function verifyMercadoPagoSignature(opts: {
  secret: string;
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string;
}): boolean {
  if (!opts.signature) return false;
  const parts = Object.fromEntries(
    opts.signature.split(',').map((kv) => {
      const [k, v] = kv.split('=');
      return [k?.trim(), v?.trim()];
    }),
  ) as { ts?: string; v1?: string };
  if (!parts.ts || !parts.v1) return false;
  let manifest = `id:${opts.dataId.toLowerCase()};`;
  if (opts.requestId) manifest += `request-id:${opts.requestId};`;
  manifest += `ts:${parts.ts};`;
  const expected = createHmac('sha256', opts.secret).update(manifest).digest('hex');
  return safeEqual(expected, parts.v1);
}

/** Provedor de teste: gera um Pix de mentira; aprova pelo botão "simular pagamento". */
export class FakeProvider implements PaymentProvider {
  readonly name = 'fake' as const;
  async createPix(i: Parameters<PaymentProvider['createPix']>[0]): Promise<PixCharge> {
    const valor = (i.amountCents / 100).toFixed(2);
    return {
      providerId: `fake-${i.paymentId}`,
      copyPaste: `00020126360014BR.GOV.BCB.PIX0114LANCE-TESTE-PIX5204000053039865404${valor}5802BR5905LANCE6009SAO PAULO62${String(i.paymentId.length + 4).padStart(2, '0')}05${String(i.paymentId.length).padStart(2, '0')}${i.paymentId}6304TEST`,
      qrBase64: null,
    };
  }
  async getPayment(): Promise<ProviderPayment> {
    return { status: 'pending', externalReference: null };
  }
}
