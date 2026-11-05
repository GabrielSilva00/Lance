/**
 * Corte no Story do Instagram. O Instagram só publica depois que a pessoa
 * toca em "Seu story": o app abre o Instagram já com o vídeo pronto.
 */
import Constants from 'expo-constants';
import * as Sharing from 'expo-sharing';
import { LanceCamera } from '../native/LanceCamera';
import { namedCopy } from '../state/gameMedia';

const appId = (Constants.expoConfig?.extra as { facebookAppId?: string } | undefined)?.facebookAppId || null;

/** Devolve uma mensagem de erro, ou null se abriu. */
export async function postStory(videoUri: string, title: string): Promise<string | null> {
  const file = namedCopy(videoUri, title);
  try {
    if (LanceCamera.shareInstagramStory) {
      const r = await LanceCamera.shareInstagramStory(file, appId);
      if (r === 'opened') return null;
      // sem o app do Instagram (ou versão antiga): folha de compartilhar
      await Sharing.shareAsync(file, { mimeType: 'video/mp4', dialogTitle: 'Postar no Story' });
      return null;
    }
    await Sharing.shareAsync(file, { mimeType: 'video/mp4', dialogTitle: 'Postar no Story' });
    return null;
  } catch (e) {
    // plano B: folha de compartilhar (o Instagram aparece lá com a opção Stories)
    try {
      await Sharing.shareAsync(file, { mimeType: 'video/mp4', dialogTitle: 'Postar no Story' });
      return null;
    } catch {
      return (e as Error).message;
    }
  }
}
