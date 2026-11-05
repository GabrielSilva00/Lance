/**
 * Contas guardadas neste celular, enquanto o app ainda não usa banco de dados.
 *
 * - Senha nunca fica em texto: guardamos SHA-256(sal + senha).
 * - Teste grátis do Pro (7 dias) uma vez por CPF e por e-mail. A lista de quem
 *   já usou o teste guarda só o hash (não dá para ler o CPF nem o e-mail) e
 *   continua mesmo se a conta for apagada. ATENÇÃO: aqui a
 *   checagem vale só para este celular; para valer de verdade (em qualquer
 *   aparelho) ela precisa ir para o servidor.
 * - Três contas de demonstração já vêm criadas no APK de teste (DEMO_ACCOUNTS).
 *   Na versão da loja elas não existem.
 */
import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { SHOW_TEST_TOOLS } from '../lib/build';
import { isValidCpf, isValidEmail, normEmail, onlyDigits } from '../lib/cpf';

export type AccountRole = 'creator' | 'viewer';

export interface Account {
  id: string;
  name: string;
  email: string;
  /** Só dígitos. Vazio nas contas de quem só assiste. */
  cpf: string;
  role: AccountRole;
  salt: string;
  passwordHash: string;
  createdAt: number;
  /** Fim do teste grátis do Pro (ms). null = nunca teve teste. */
  trialEndsAt: number | null;
  /** Pro pago até (ms). null = não assinou. */
  proUntil: number | null;
  /** Conta de demonstração (mostra atalhos de teste no perfil). */
  demo?: boolean;
  /** Links de jogos/canais que quem assiste já abriu. */
  following?: string[];
}

interface Db {
  version: 1;
  accounts: Account[];
  /** Quem já usou o teste grátis (para não repetir): hash do e-mail e do CPF. */
  trialUsed: { emails: string[]; cpfs: string[] };
}

export const TRIAL_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;
export const DEMO_PASSWORD = 'lance123';

export const DEMO_ACCOUNTS = [
  { email: 'visualizador@lance.app', name: 'Torcedor Demo', role: 'viewer' as const, label: 'Visualizador', hint: 'Só assiste e baixa lances pelo link' },
  { email: 'gratis@lance.app', name: 'Grátis Demo', role: 'creator' as const, label: 'Plano Grátis', hint: 'Teste de 7 dias já acabou' },
  { email: 'pro@lance.app', name: 'Pro Demo', role: 'creator' as const, label: 'Plano Pro', hint: 'Tudo liberado' },
];

const dbFile = () => new File(Paths.document, 'contas.json');

const newId = () => Crypto.randomUUID();
const hash = (salt: string, password: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${password}`);
/** Marca de "já usou o teste" sem guardar o dado em texto. */
const trialKey = (value: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `lance-trial:${value}`);
const isHashed = (v: string) => /^[0-9a-f]{64}$/.test(v);

export { formatCpf, isValidCpf, isValidEmail, normEmail, onlyDigits } from '../lib/cpf';

let cache: Db | null = null;

async function seed(): Promise<Db> {
  const now = Date.now();
  const accounts: Account[] = [];
  const demos = SHOW_TEST_TOOLS ? DEMO_ACCOUNTS : [];
  for (const d of demos) {
    const salt = newId();
    accounts.push({
      id: `demo-${d.email.split('@')[0]}`,
      name: d.name,
      email: d.email,
      cpf: '',
      role: d.role,
      salt,
      passwordHash: await hash(salt, DEMO_PASSWORD),
      createdAt: now - 30 * DAY,
      // grátis: o teste acabou há 23 dias; pro: assinatura válida por 1 ano
      trialEndsAt: d.role === 'creator' ? now - 23 * DAY : null,
      proUntil: d.email.startsWith('pro@') ? now + 365 * DAY : null,
      demo: true,
    });
  }
  return { version: 1, accounts, trialUsed: { emails: await Promise.all(demos.map((d) => trialKey(d.email))), cpfs: [] } };
}

async function load(): Promise<Db> {
  if (cache) return cache;
  const f = dbFile();
  try {
    if (f.exists) {
      const db = JSON.parse(await f.text()) as Db;
      // versões antigas guardavam o e-mail e o CPF em texto: troca pelo hash
      const plain = [...db.trialUsed.emails, ...db.trialUsed.cpfs].some((v) => !isHashed(v));
      if (plain) {
        const h = (v: string) => (isHashed(v) ? v : trialKey(v));
        db.trialUsed = { emails: await Promise.all(db.trialUsed.emails.map(h)), cpfs: await Promise.all(db.trialUsed.cpfs.map(h)) };
        save(db);
      }
      cache = db;
      return cache;
    }
  } catch {
    // arquivo corrompido: recria (as contas de demonstração voltam)
  }
  cache = await seed();
  save(cache);
  return cache;
}

function save(db: Db) {
  cache = db;
  const f = dbFile();
  if (!f.exists) f.create();
  f.write(JSON.stringify(db));
}

export class AccountError extends Error {}

export interface SignUpInput {
  name: string;
  email: string;
  cpf: string;
  password: string;
  role: AccountRole;
}

export async function signUp(input: SignUpInput): Promise<{ account: Account; trial: boolean }> {
  const db = await load();
  const email = normEmail(input.email);
  const cpf = onlyDigits(input.cpf);
  const name = input.name.trim();
  if (name.length < 2) throw new AccountError('Digite seu nome.');
  if (!isValidEmail(email)) throw new AccountError('E-mail inválido.');
  if (input.role === 'creator' && !isValidCpf(cpf)) throw new AccountError('CPF inválido. Confira os números.');
  if (input.role === 'viewer' && cpf && !isValidCpf(cpf)) throw new AccountError('CPF inválido. Confira os números.');
  if (input.password.length < 6) throw new AccountError('A senha precisa ter pelo menos 6 caracteres.');
  if (db.accounts.some((a) => a.email === email)) throw new AccountError('Já existe uma conta com esse e-mail. Toque em Entrar.');
  if (cpf && db.accounts.some((a) => a.cpf === cpf)) throw new AccountError('Já existe uma conta com esse CPF.');

  // teste grátis: só quem grava, e uma vez por e-mail e por CPF
  const emailKey = await trialKey(email);
  const cpfKey = cpf ? await trialKey(cpf) : '';
  const usedBefore = db.trialUsed.emails.includes(emailKey) || (cpfKey !== '' && db.trialUsed.cpfs.includes(cpfKey));
  const trial = input.role === 'creator' && !usedBefore;
  const now = Date.now();
  const salt = newId();
  const account: Account = {
    id: newId(),
    name,
    email,
    cpf,
    role: input.role,
    salt,
    passwordHash: await hash(salt, input.password),
    createdAt: now,
    trialEndsAt: trial ? now + TRIAL_DAYS * DAY : null,
    proUntil: null,
  };
  const trialUsed = trial ? { emails: [...db.trialUsed.emails, emailKey], cpfs: cpfKey ? [...db.trialUsed.cpfs, cpfKey] : db.trialUsed.cpfs } : db.trialUsed;
  save({ ...db, accounts: [...db.accounts, account], trialUsed });
  return { account, trial };
}

export async function signIn(emailInput: string, password: string): Promise<Account> {
  const db = await load();
  const a = db.accounts.find((x) => x.email === normEmail(emailInput));
  if (!a || (await hash(a.salt, password)) !== a.passwordHash) throw new AccountError('E-mail ou senha errados.');
  return a;
}

export async function getAccount(id: string): Promise<Account | null> {
  const db = await load();
  return db.accounts.find((a) => a.id === id) ?? null;
}

export async function updateAccount(id: string, patch: Partial<Pick<Account, 'name' | 'proUntil' | 'trialEndsAt' | 'following' | 'role'>>): Promise<Account> {
  const db = await load();
  const cur = db.accounts.find((a) => a.id === id);
  if (!cur) throw new AccountError('Conta não encontrada.');
  const next = { ...cur, ...patch };
  save({ ...db, accounts: db.accounts.map((a) => (a.id === id ? next : a)) });
  return next;
}

/** Volta as contas de demonstração ao estado inicial. */
export async function resetDemoAccounts(): Promise<void> {
  const db = await load();
  const fresh = await seed();
  save({ ...db, accounts: [...fresh.accounts, ...db.accounts.filter((a) => !a.demo)] });
}

/**
 * Exclui a conta (pede a senha). Some nome, e-mail, CPF e senha; fica só o
 * hash de "já usou o teste grátis".
 */
export async function deleteAccount(id: string, password: string): Promise<void> {
  const db = await load();
  const a = db.accounts.find((x) => x.id === id);
  if (!a) return;
  if ((await hash(a.salt, password)) !== a.passwordHash) throw new AccountError('Senha errada.');
  save({ ...db, accounts: db.accounts.filter((x) => x.id !== id) });
}
