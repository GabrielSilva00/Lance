import { createHmac } from 'node:crypto';
import { safeEqual } from './domain/ids.js';

const TOKEN_TTL_MS = 90 * 24 * 3600 * 1000;

export function signToken(userId: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ sub: userId, exp: now + TOKEN_TTL_MS })).toString('base64url');
  const sig = createHmac('sha256', secret).update(`auth.${body}`).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token: string, secret: string, now = Date.now()): string | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', secret).update(`auth.${body}`).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const { sub, exp } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { sub: string; exp: number };
    return exp > now ? sub : null;
  } catch {
    return null;
  }
}

/**
 * Normaliza e-mail (minúsculas) ou telefone (E.164, assumindo +55 quando vier
 * só DDD + número). Retorna null se não for nenhum dos dois.
 */
export function normalizeDestination(raw: string): string | null {
  const v = raw.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return v.toLowerCase();
  const digits = v.replace(/\D/g, '');
  if (v.startsWith('+') && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  if (digits.length >= 12 && digits.length <= 13 && digits.startsWith('55')) return `+${digits}`;
  return null;
}
