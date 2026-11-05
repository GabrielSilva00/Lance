import { reloadAppAsync } from 'expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Field, Screen, styles, ToggleRow } from '../components/ui';
import { SUPPORT_EMAIL } from '../lib/build';
import { useSession } from '../state/session';
import { wipeDeviceData } from '../state/wipe';
import { colors } from '../theme';

/** Excluir a conta (exigência da LGPD e do Google Play). */
export default function DeleteAccount() {
  const { account, deleteAccount } = useSession();
  const [password, setPassword] = useState('');
  const [wipe, setWipe] = useState(true);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      await deleteAccount(password);
      if (wipe) await wipeDeviceData();
      router.replace('/login');
      Alert.alert('Conta excluída', wipe ? 'A conta e os vídeos deste celular foram apagados.' : 'A conta foi apagada. Os vídeos continuam neste celular.');
      if (wipe) setTimeout(() => void reloadAppAsync().catch(() => {}), 600);
    } catch (e) {
      Alert.alert('Não deu para excluir', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const confirm = () =>
    Alert.alert('Excluir a conta?', 'Não dá para desfazer.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void run() },
    ]);

  if (!account)
    return (
      <Screen>
        <Text style={styles.p}>Você não está numa conta deste celular.{SUPPORT_EMAIL ? ` Para excluir dados do servidor, escreva para ${SUPPORT_EMAIL}.` : ''}</Text>
      </Screen>
    );

  return (
    <Screen scroll>
      <Text style={styles.h1}>Excluir conta</Text>
      <Text style={[styles.muted, { marginBottom: 18 }]}>
        Apaga nome, e-mail, CPF e senha de {account.email}. Assinatura do Google Play é cancelada na Play Store.
      </Text>
      <Field label="Sua senha" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
      <ToggleRow title="Apagar também jogos e vídeos" hint="Cortes, jogos inteiros, escudos, ajustes e chaves de live deste celular." value={wipe} onChange={setWipe} />
      <View style={{ height: 12 }} />
      <Button title="Excluir minha conta" variant="danger" big loading={busy} disabled={password.length < 1} onPress={confirm} />
      <Text style={[styles.small, { marginTop: 12, color: colors.faint }]}>Fica guardado só um código (hash) do e-mail e do CPF, para o teste grátis não ser usado de novo.</Text>
    </Screen>
  );
}
