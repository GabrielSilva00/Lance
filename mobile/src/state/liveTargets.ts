/**
 * Para onde a live vai. A chave de transmissão é segredo: fica só no
 * armazenamento seguro do celular, nunca vai para o servidor do Lance.
 */
import * as SecureStore from 'expo-secure-store';

export type LivePlatform = 'youtube' | 'instagram' | 'facebook' | 'custom';

export interface PlatformInfo {
  id: LivePlatform;
  name: string;
  defaultUrl: string;
  /** A chave muda a cada live (Instagram). */
  keyPerLive: boolean;
  /** O endereço do servidor muda e precisa ser colado (Instagram, outro). */
  urlRequired: boolean;
  help: string;
}

export const PLATFORMS: Record<LivePlatform, PlatformInfo> = {
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    defaultUrl: 'rtmp://a.rtmp.youtube.com/live2',
    keyPerLive: false,
    urlRequired: false,
    help: 'YouTube Studio → Criar → Transmitir ao vivo → copie a "Chave de transmissão". Na primeira vez o YouTube pode levar até 24 h para liberar a live.',
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    defaultUrl: '',
    keyPerLive: true,
    urlRequired: true,
    help: 'Só conta profissional. No computador, instagram.com → Criar → Ao vivo: copie a URL e a chave (mudam a cada live). Grave em pé. Depois de conectar, clique em "Ir ao vivo" no Instagram.',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook',
    defaultUrl: 'rtmps://live-api-s.facebook.com:443/rtmp',
    keyPerLive: false,
    urlRequired: false,
    help: 'Facebook → Ao vivo → Software de transmissão → copie a chave (ative "chave persistente" para não trocar).',
  },
  custom: {
    id: 'custom',
    name: 'Outro (RTMP)',
    defaultUrl: '',
    keyPerLive: false,
    urlRequired: true,
    help: 'Cole o endereço RTMP ou RTMPS e a chave do serviço.',
  },
};

export interface LiveTarget {
  platform: LivePlatform;
  url: string;
  key: string;
}

const KEY = (p: LivePlatform) => `lance.live.${p}`;

export async function loadTarget(platform: LivePlatform): Promise<LiveTarget> {
  try {
    const raw = await SecureStore.getItemAsync(KEY(platform));
    if (raw) return { platform, ...(JSON.parse(raw) as { url: string; key: string }) };
  } catch {
    // sem nada salvo
  }
  return { platform, url: PLATFORMS[platform].defaultUrl, key: '' };
}

export async function saveTarget(t: LiveTarget): Promise<void> {
  // Instagram: a chave vale uma live só; guarda só o endereço
  const key = PLATFORMS[t.platform].keyPerLive ? '' : t.key.trim();
  await SecureStore.setItemAsync(KEY(t.platform), JSON.stringify({ url: t.url.trim(), key }));
}

/** Endereço final para o codificador: servidor + "/" + chave. */
export function streamUrl(t: LiveTarget): string {
  const base = t.url.trim().replace(/\/+$/, '');
  return `${base}/${t.key.trim()}`;
}

export function targetReady(t: LiveTarget): boolean {
  return /^rtmps?:\/\/\S+/i.test(t.url.trim()) && t.key.trim().length >= 4;
}
