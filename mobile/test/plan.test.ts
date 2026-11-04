import { describe, expect, it } from 'vitest';
import { formatCpf, isValidCpf, isValidEmail } from '../src/lib/cpf';
import { entitlementsFor, toMyPlan, FREE_CUTS_PER_GAME } from '../src/state/plan';
import type { Account } from '../src/state/accounts';

const DAY = 86_400_000;
const now = Date.UTC(2026, 10, 4);
const acc = (p: Partial<Account>): Account => ({
  id: 'a',
  name: 'A',
  email: 'a@a.com',
  cpf: '',
  role: 'creator',
  salt: 's',
  passwordHash: 'h',
  createdAt: now,
  trialEndsAt: null,
  proUntil: null,
  ...p,
});

describe('CPF', () => {
  it('valida dígitos verificadores', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('123')).toBe(false);
  });
  it('formata enquanto digita', () => {
    expect(formatCpf('5299822')).toBe('529.982.2');
    expect(formatCpf('52998224725')).toBe('529.982.247-25');
  });
  it('e-mail', () => {
    expect(isValidEmail('x@y.com')).toBe(true);
    expect(isValidEmail('x@y')).toBe(false);
  });
});

describe('plano', () => {
  it('teste de 7 dias = Pro com dias restantes', () => {
    const e = entitlementsFor(acc({ trialEndsAt: now + 6.5 * DAY }), now);
    expect(e.plan).toBe('pro');
    expect(e.trial).toBe(true);
    expect(e.trialDaysLeft).toBe(7);
    expect(e.can('voiceCut')).toBe(true);
  });
  it('depois do teste: Grátis, com limites mas sem travar', () => {
    const e = entitlementsFor(acc({ trialEndsAt: now - DAY }), now);
    expect(e.plan).toBe('free');
    expect(e.trialEnded).toBe(true);
    expect(e.can('logos')).toBe(false);
    const p = toMyPlan(e);
    expect(p.limits.clipsPerGame).toBe(FREE_CUTS_PER_GAME);
    expect(p.limits.gamesPerMonth).toBeNull();
    expect(p.limits.fullVideo).toBe(false);
  });
  it('Pro pago vale mais que o teste', () => {
    const e = entitlementsFor(acc({ trialEndsAt: now - DAY, proUntil: now + 30 * DAY }), now);
    expect(e.plan).toBe('pro');
    expect(e.trial).toBe(false);
    expect(e.proUntil).toBe(now + 30 * DAY);
  });
  it('Pro vencido volta ao Grátis', () => {
    expect(entitlementsFor(acc({ proUntil: now - 1 }), now).plan).toBe('free');
  });
});
