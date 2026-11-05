import { router } from 'expo-router';
import { Alert } from 'react-native';
import { api, ApiError, type ProductId } from '../api/client';

/** Gera o Pix e abre a tela de pagamento. */
export async function startCheckout(product: ProductId, gameId?: string) {
  try {
    const p = await api.createPayment(product, gameId);
    router.push(`/pix/${p.id}`);
  } catch (e) {
    Alert.alert('Não deu para gerar o Pix', (e as Error).message);
  }
}

/** Erro 402 do servidor = limite do grátis: oferece o Pro. Retorna true se tratou. */
export function offerUpgrade(err: unknown, gameId?: string): boolean {
  if (!(err instanceof ApiError) || err.status !== 402) return false;
  const buttons: Parameters<typeof Alert.alert>[2] = [{ text: 'Agora não', style: 'cancel' }];
  buttons.push({ text: 'Ver planos', onPress: () => router.push('/plans') });
  Alert.alert('Limite do plano grátis', err.message, buttons);
  return true;
}
