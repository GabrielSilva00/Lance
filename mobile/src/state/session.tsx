import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getApiUrl, offlineProfile, setApiUrl, setOffline, setToken, type Channel, type User } from '../api/client';

const KEY = 'lance.token';
const SERVER_KEY = 'lance.server';
/** Nome de quem usa o modo sem servidor (presença = modo ligado). */
const OFFLINE_KEY = 'lance.offline';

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
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [apiUrl, setApiUrlState] = useState(getApiUrl());
  const [offline, setOfflineState] = useState(false);

  useEffect(() => {
    (async () => {
      const server = await SecureStore.getItemAsync(SERVER_KEY);
      if (server) {
        setApiUrl(server);
        setApiUrlState(getApiUrl());
      }
      const offlineName = await SecureStore.getItemAsync(OFFLINE_KEY);
      if (offlineName) {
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

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(OFFLINE_KEY);
    setOffline(false);
    setOfflineState(false);
    await SecureStore.deleteItemAsync(KEY);
    setToken(null);
    setUser(null);
    setChannel(null);
  }, []);

  const rename = useCallback(
    async (name: string) => {
      const n = name.trim();
      if (!n) return;
      if (offline) {
        await enterOffline(n);
        return;
      }
      const c = await api.updateChannel({ name: n });
      setChannel(c);
      setUser((u) => (u ? { ...u, displayName: n } : u));
    },
    [offline, enterOffline],
  );

  return <Ctx.Provider value={{ ready, apiUrl, setServer, user, channel, offline, enterOffline, signIn, signOut, setChannel, rename }}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession fora do SessionProvider');
  return s;
}
