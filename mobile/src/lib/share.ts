/**
 * Link do jogo para a torcida: quem abre acompanha ao vivo e baixa os lances.
 *
 * O link é a página do jogo no servidor do Lance (/j/:id). Sem servidor (contas
 * guardadas só no celular) ainda não existe página pública: nesse caso mandamos
 * os vídeos direto (melhores momentos ou cortes) pelo WhatsApp, Instagram…
 */
import * as Sharing from 'expo-sharing';
import { Alert, Share } from 'react-native';
import { getApiUrl, type Game } from '../api/client';
import { highlightsFile } from '../state/gameMedia';

export function gameLink(game: Pick<Game, 'id' | 'shareUrl'>): string | null {
  if (game.shareUrl) return game.shareUrl;
  return null;
}

export function channelLink(handle: string): string {
  return `${getApiUrl()}/c/${handle}`;
}

export async function shareGame(game: Game, o: { offline: boolean; live?: boolean }) {
  const name = game.title || `${game.homeTeam.name} x ${game.awayTeam.name}`;
  const link = o.offline ? null : gameLink(game);
  if (link) {
    await Share.share({
      message: o.live ? `🔴 Ao vivo agora: ${name}\nAssista e baixe os lances: ${link}` : `${name}\nAssista e baixe os lances: ${link}`,
    });
    return;
  }
  const best = highlightsFile(game.id);
  Alert.alert(
    'Link do jogo',
    'O link para acompanhar ao vivo e baixar os lances precisa do servidor do Lance online (Perfil → Entrar com servidor). Por enquanto, dá para mandar os vídeos direto.' +
      (game.mode === 'live' ? '\n\nNa live, mande o link do seu YouTube ou Instagram.' : ''),
    [
      { text: 'Fechar', style: 'cancel' },
      ...(best.exists ? [{ text: 'Enviar melhores momentos', onPress: () => void Sharing.shareAsync(best.uri, { mimeType: 'video/mp4', dialogTitle: name }) }] : []),
    ],
  );
}
