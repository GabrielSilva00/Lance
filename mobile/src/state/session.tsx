import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, getApiUrl, offlineProfile, setApiUrl, setLocalPlan, setOffline, setToken, type Channel, type User } from '../api/client';
import * as Accounts from './accounts';
import { entitlementsFor, toMyPlan, type Entitlements } from './plan';

const KEY = 'lance.token';
const SERVER_KEY = 'lance.server';
/** Nome de quem usa o modo sem servidor (presença = modo ligado). */
const OFFLINE_KEY = 'lance.offline';
/** Conta deste celular que está entrando (id). */
const ACCOUNT_KEY = 'lance.account';

interface Session {
  ready: boolean;
  apiUrl: string;
  /** Troca o servidor (ex.: IP do PC na mesma rede Wi-Fi) e lembra a escolha. */
  setServer(url: string): Promise<void>;
  user: User | null;
  channel: Channel | null;
  /** Modo sem servidor: tudo fica neste celular. */
  offline: boolean;
  enterOffline(name: string): Promise<void>;
  signIn(token: string, user: User, channel: Channel): Promise<void>;
  signOut(): Promise<void>;
  setChannel(c: Channel): void;
  /** Troca o nome mostrado no perfil e no canal. */
  rename(name: string): Promise<void>;
  /** Conta guardada neste celular (login com e-mail e senha). */
  account: Accounts.Account | null;
  /** O que o plano da conta libera (Grátis, Pro ou teste de 7 dias). */
  plan: Entitlements;
  logIn(email: string, password: string): Promise<Accounts.Account>;
  signUp(input: Accounts.SignUpInput): Promise<{ account: Accounts.Account; trial: boolean }>;
  /** Muda dados da conta (assinatura demo, links seguidos…). */
  updateAccount(patch: Parameters<typeof Accounts.updateAccount>[1]): Promise<void>;
  /** Exclui a conta deste celular (pede a senha) e sai. */
  deleteAccount(password: string): Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [apiUrl, setApiUrlState] = useState(getApiUrl());
  const [offline, setOfflineState] = useState(false);
  const [account, setAccount] = useState<Accounts.Account | null>(null);
  const plan = entitlementsFor(account);
  setLocalPlan(toMyPlan(plan));

  useEffect(() => {
    (async () => {
      const server = await SecureStore.getItemAsync(SERVER_KEY);
      if (server) {
        setApiUrl(server);
        setApiUrlState(getApiUrl());
      }
      const accountId = await SecureStore.getItemAsync(ACCOUNT_KEY);
      const acc = accountId ? await Accounts.getAccount(accountId).catch(() => null) : null;
      const offlineName = acc ? acc.name : null;
      if (!acc) await SecureStore.deleteItemAsync(OFFLINE_KEY); // modo antigo sem conta: pede login
      if (acc && offlineName) {
        setAccount(acc);
        setOffline(true, offlineName);
        const p = offlineProfile();
        setUser(p.user);
        setChannel(p.channel);
        setOfflineState(true);
        setReady(true);
        return;
      }
      const t = await SecureStore.getItemAsync(KEY);
      if (t) {
        setToken(t);
        try {
          const me = await api.me();
          setUser(me.user);
          setChannel(me.channel);
        } catch {
          // sem rede: mantém o token e tenta de novo depois
        }
      }
      setReady(true);
    })();
  }, []);

  const signIn = useCallback(async (t: string, u: User, c: Channel) => {
    await SecureStore.setItemAsync(KEY, t);
    setToken(t);
    setUser(u);
    setChannel(c);
  }, []);

  const setServer = useCallback(async (url: string) => {
    setApiUrl(url);
    await SecureStore.setItemAsync(SERVER_KEY, getApiUrl());
    setApiUrlState(getApiUrl());
  }, []);

  const enterOffline = useCallback(async (name: string) => {
    const n = name.trim() || 'Meu celular';
    await SecureStore.setItemAsync(OFFLINE_KEY, n);
    setOffline(true, n);
    const p = offlineProfile();
    setUser(p.user);
    setChannel(p.channel);
    setOfflineState(true);
  }, []);

  const enterAccount = useCallback(
    async (a: Accounts.Account) => {
      await SecureStore.setItemAsync(ACCOUNT_KEY, a.id);
      setAccount(a);
      await enterOffline(a.name);
    },
    [enterOffline],
  );

  const logIn = useCallback(
    async (email: string, password: string) => {
      const a = await Accounts.signIn(email, password);
      await enterAccount(a);
      return a;
    },
    [enterAccount],
  );

  const signUp = useCallback(
    async (input: Accounts.SignUpInput) => {
      const r = await Accounts.signUp(input);
      await enterAccount(r.account);
      return r;
    },
    [enterAccount],
  );

  const updateAccount = useCallback(
    async (patch: Parameters<typeof Accounts.updateAccount>[1]) => {
      if (!account) return;
      setAccount(await Accounts.updateAccount(account.id, patch));
    },
    [account],
  );

  const deleteAccount = useCallback(
    async (password: string) => {
      if (!account) return;
      await Accounts.deleteAccount(account.id, password);
      await signOutRef.current();
    },
    [account],
  );

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(ACCOUNT_KEY);
    setAccount(null);
    await SecureStore.deleteItemAsync(OFFLINE_KEY);
    setOffline(false);
    setOfflineState(false);
    await SecureStore.deleteItemAsync(KEY);
    setToken(null);
    setUser(null);
    setChannel(null);
  }, []);

  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;

  const rename = useCallback(
    async (name: string) => {
      const n = name.trim();
      if (!n) return;
      if (offline) {
        if (account) setAccount(await Accounts.updateAccount(account.id, { name: n }));
        await enterOffline(n);
        return;
      }
      const c = await api.updateChannel({ name: n });
      setChannel(c);
      setUser((u) => (u ? { ...u, displayName: n } : u));
    },
    [offline, enterOffline, account],
  );

  return (
    <Ctx.Provider value={{ ready, apiUrl, setServer, user, channel, offline, enterOffline, signIn, signOut, setChannel, rename, account, plan, logIn, signUp, updateAccount, deleteAccount }}>      {children}
    </Ctx.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession fora do SessionProvider');
  return s;
}
