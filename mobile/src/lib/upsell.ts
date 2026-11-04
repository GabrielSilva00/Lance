import { router } from 'expo-router';
import { Alert } from 'react-native';
import { FEATURE_TEXT, type ProFeature } from '../state/plan';

/** Aviso amigável de recurso do Pro, com atalho para os planos. */
export function proOnly(f: ProFeature, extra?: string) {
  const t = FEATURE_TEXT[f];
  Alert.alert(`${t.title} · Pro`, `${t.text}${extra ? `\n\n${extra}` : ''}`, [
    { text: 'Agora não', style: 'cancel' },
    { text: 'Ver planos', onPress: () => router.push('/plans') },
  ]);
}
