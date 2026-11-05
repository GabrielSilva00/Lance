/**
 * Apaga tudo o que o Lance guardou neste celular (jogos, vídeos, escudos,
 * telas de pausa, ajustes e chaves de transmissão), menos o arquivo de contas.
 * Usado ao excluir a conta com "apagar também os vídeos".
 */
import { Directory, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { PLATFORMS } from './liveTargets';

const KEEP = new Set(['contas.json']);
const KEYS = ['lance.pause', 'lance.intro', 'lance.prefs', 'lance.onboarded', ...Object.keys(PLATFORMS).map((p) => `lance.live.${p}`)];

export async function wipeDeviceData(): Promise<void> {
  for (const root of [Paths.document, Paths.cache]) {
    for (const item of new Directory(root).list()) {
      if (KEEP.has(item.name)) continue;
      try {
        item.delete();
      } catch {
        // arquivo em uso: fica para a próxima
      }
    }
  }
  await Promise.all(KEYS.map((k) => SecureStore.deleteItemAsync(k).catch(() => {})));
}
