import * as SecureStore from 'expo-secure-store';
import type { DisplaySettings, GameMode, Orientation } from '../api/client';
import type { LivePlatform } from './liveTargets';

/** Últimas escolhas de quem grava, usadas no "Gravar agora". */
export interface RecorderPrefs {
  orientation: Orientation;
  display: DisplaySettings;
  sport: string;
  mode: GameMode;
  /** Para onde a live vai (modo "Ao vivo"). */
  livePlatform: LivePlatform;
  /** Botão de volume / controle Bluetooth corta. */
  volumeCut: boolean;
  /** Comando de voz "Corta!". */
  voiceCut: boolean;
  /** Botões opcionais na tela de gravação (o essencial sempre aparece). */
  showTags: boolean;
  showMissed: boolean;
  /** Ao abrir a câmera, a live mostra "Já vamos começar" até tocar em COMEÇAR. */
  showIntro: boolean;
  /** Pro: abre o Story do Instagram com cada corte pronto. */
  autoStory: boolean;
  /** Replay: quantos segundos para trás ele pega (10 s a 5 min). */
  replaySeconds: number;
  /** Replay no ar: câmera lenta. */
  replaySpeed: 0.5 | 0.25;
  /** Replay no ar por no máximo (ms); 0 = o replay inteiro. */
  replayAirMs: number;
  /** Últimos times usados no "Gravar agora". */
  lastHome?: string;
  lastAway?: string;
  /** Já viu o aviso "dá para ligar mais botões em Ajustes". */
  extrasHintSeen: boolean;
}

const KEY = 'lance.prefs';

export const DEFAULT_PREFS: RecorderPrefs = {
  orientation: 'landscape',
  display: { scoreboard: true, clock: true },
  sport: 'futsal',
  mode: 'record',
  livePlatform: 'youtube',
  volumeCut: false,
  voiceCut: false,
  showTags: false,
  showMissed: false,
  extrasHintSeen: false,
  showIntro: true,
  autoStory: false,
  replaySeconds: 10,
  replaySpeed: 0.5,
  replayAirMs: 15_000,
};

export async function loadPrefs(): Promise<RecorderPrefs> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<RecorderPrefs>) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Grava só o que mudou, mantendo o resto. */
export async function savePrefs(p: Partial<RecorderPrefs>): Promise<void> {
  const cur = await loadPrefs();
  await SecureStore.setItemAsync(KEY, JSON.stringify({ ...cur, ...p })).catch(() => {});
}

const ONBOARD_KEY = 'lance.onboarded';

/** Já passou pelo passo a passo de boas-vindas? */
export async function isOnboarded(): Promise<boolean> {
  return (await SecureStore.getItemAsync(ONBOARD_KEY).catch(() => null)) === '1';
}

export async function setOnboarded(): Promise<void> {
  await SecureStore.setItemAsync(ONBOARD_KEY, '1').catch(() => {});
}
