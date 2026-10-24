import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setToken, type Channel, type User } from '../api/client';

const KEY = 'lance.token';

interface Session {
  ready: boolean;
  user: User | null;
  channel: Channel | null;
  signIn(token: string, user: User, channel: Channel): Promise<void>;
  signOut(): Promise<void>;
  setChannel(c: Channel): void;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);

  useEffect(() => {
    (async () => {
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

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(KEY);
    setToken(null);
    setUser(null);
    setChannel(null);
  }, []);

  return <Ctx.Provider value={{ ready, user, channel, signIn, signOut, setChannel }}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession fora do SessionProvider');
  return s;
}
