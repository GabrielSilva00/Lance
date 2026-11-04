import { proOnly } from '../lib/upsell';
import { useSession } from '../state/session';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable } from 'react-native';
import { logoFor, pickLogo, removeLogo } from '../state/teamLogos';
import { colors } from '../theme';
import { Icon } from './ui';

/** Escudo do time (lembrado pelo nome): aparece no placar da tela e do vídeo. */
export function TeamLogo(p: { name: string; marginTop?: number }) {
  const name = p.name.trim();
  const pro = useSession().plan.plan === 'pro';
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => setUri(name && pro ? logoFor(name) : null), [name, pro]);
  const pick = async () => {
    if (!pro) return proOnly('logos');
    if (!name) {
      Alert.alert('Nome do time', 'Escreva o nome do time antes de escolher o escudo.');
      return;
    }
    if (uri) {
      Alert.alert(`Escudo: ${name}`, undefined, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Remover', style: 'destructive', onPress: () => (removeLogo(name), setUri(null)) },
        { text: 'Trocar', onPress: () => void pickLogo(name).then((u) => u && setUri(u)) },
      ]);
      return;
    }
    const u = await pickLogo(name).catch((e: Error) => {
      Alert.alert('Não deu para abrir a galeria', e.message);
      return null;
    });
    if (u) setUri(u);
  };
  return (
    <Pressable
      onPress={pick}
      accessibilityLabel={`Escudo de ${name || 'time'}`}
      style={{ width: 52, height: 52, borderRadius: 6, borderWidth: 1, borderColor: uri ? colors.accent : colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginTop: p.marginTop ?? 24 }}
    >
      {uri ? <Image source={{ uri }} style={{ width: 52, height: 52 }} /> : <Icon name="shield-outline" size={22} color={colors.muted} />}
    </Pressable>
  );
}

