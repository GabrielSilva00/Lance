import * as SecureStore from 'expo-secure-store';
import type { DisplaySettings, GameMode, Orientation } from '../api/client';

/** Últimas escolhas de quem grava, usadas no "Gravar agora". */
export interface RecorderPrefs {
  orientation: Orientation;
  display: DisplaySettings;
  sport: string;
  mode: GameMode;
}

const KEY = 'lance.prefs';

export const DEFAULT_PREFS: RecorderPrefs = {
  orientation: 'landscape',
  display: { scoreboard: true, clock: true },
  sport: 'futsal',
  mode: 'record',
};

export async function loadPrefs(): Promise<RecorderPrefs> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<RecorderPrefs>) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function savePrefs(p: RecorderPrefs): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(p)).catch(() => {});
}
