import * as SecureStore from 'expo-secure-store';
import type { DisplaySettings, GameMode, Orientation } from '../api/client';
import type { LivePlatform } from './liveTargets';

/** Últimas escolhas de quem grava, usadas no "Gravar agora". */
export interface RecorderPrefs {
  orientation: Orientation;
  display: DisplaySettings;
  sport: string;
  mode: GameMode;
  /** Para onde a live vai (modo "Gravar e transmitir"). */
  livePlatform: LivePlatform;
  /** Botão de volume / controle Bluetooth corta. */
  volumeCut: boolean;
}

const KEY = 'lance.prefs';

export const DEFAULT_PREFS: RecorderPrefs = {
  orientation: 'landscape',
  display: { scoreboard: true, clock: true },
  sport: 'futsal',
  mode: 'record',
  livePlatform: 'youtube',
  volumeCut: true,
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
