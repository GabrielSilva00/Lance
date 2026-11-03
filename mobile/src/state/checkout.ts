import { router } from 'expo-router';
import { Alert } from 'react-native';
import { api, ApiError, formatBRL, type ProductId } from '../api/client';

/** Gera o Pix e abre a tela de pagamento. */
export async function startCheckout(product: ProductId, gameId?: string) {
  try {
    const p = await api.createPayment(product, gameId);
    router.push(`/pix/${p.id}`);
  } catch (e) {
    Alert.alert('Não deu para gerar o Pix', (e as Error).message);
  }
}

/** Erro 402 do servidor = limite do grátis: oferece o Pro ou o jogo avulso. Retorna true se tratou. */
export function offerUpgrade(err: unknown, gameId?: string): boolean {
  if (!(err instanceof ApiError) || err.status !== 402) return false;
  const offer = err.offer ?? ['pro_month'];
  const buttons: Parameters<typeof Alert.alert>[2] = [{ text: 'Agora não', style: 'cancel' }];
  if (offer.includes('game_pass')) {
    buttons.push({ text: `Só este jogo (${formatBRL(490)})`, onPress: () => void startCheckout('game_pass', gameId) });
  }
  buttons.push({ text: 'Ver planos', onPress: () => router.push('/plans') });
  Alert.alert('Limite do plano grátis', err.message, buttons);
  return true;
}
