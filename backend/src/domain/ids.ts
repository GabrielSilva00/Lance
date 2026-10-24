import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Id curto e seguro para URL (12 caracteres base64url). */
export function newId(): string {
  return randomBytes(9).toString('base64url');
}

export function newSecret(bytes = 18): string {
  return randomBytes(bytes).toString('base64url');
}

export function newOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function handleFromName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 20);
  return base.length >= 3 ? base : `canal${base}`;
}
