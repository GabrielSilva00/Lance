import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { api } from '../api/client';
import { Button, Field, styles } from '../components/ui';
import { colors } from '../theme';
import { useSession } from '../state/session';

export default function Login() {
  const { signIn, apiUrl, setServer } = useSession();
  const [server, setServerInput] = useState(apiUrl);
  const [destination, setDestination] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const testServer = async () => {
    setBusy(true);
    try {
      await setServer(server);
      await api.serverTime();
      Alert.alert('Conectado', 'O app encontrou o servidor.');
    } catch (e) {
      Alert.alert('Sem conexão', `${(e as Error).message}\n\nO celular e o PC precisam estar na mesma rede Wi-Fi, com o servidor rodando.`);
    } finally {
      setBusy(false);
    }
  };

  const request = async () => {
    setBusy(true);
    try {
      await setServer(server);
      const r = await api.requestCode(destination);
      setSent(true);
      if (r.devCode) setCode(r.devCode); // ambiente de desenvolvimento
    } catch (e) {
      Alert.alert('Ops', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    try {
      const r = await api.verifyCode(destination, code, name || undefined);
      await signIn(r.token, r.user, r.channel);
      router.replace('/');
    } catch (e) {
      Alert.alert('Ops', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.h1}>Grave o jogo. Corte o lance.</Text>
      <Text style={[styles.muted, { marginBottom: 16 }]}>Entre com seu celular ou e-mail. Sem senha.</Text>
      {!sent ? (
        <>
          <Field
            label="Servidor (endereço que o backend mostra ao iniciar)"
            value={server}
            onChangeText={setServerInput}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="http://192.168.0.10:8080"
          />
          <Button title="Testar conexão" variant="ghost" onPress={testServer} disabled={busy || !server} />
          <Field label="Seu nome (aparece no canal)" value={name} onChangeText={setName} autoComplete="name" />
          <Field
            label="Celular com DDD ou e-mail"
            value={destination}
            onChangeText={setDestination}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="tel"
          />
          <Button title="Receber código" onPress={request} loading={busy} disabled={!destination} />
        </>
      ) : (
        <>
          <Field label="Código de 6 dígitos" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="sms-otp" />
          <Button title="Entrar" onPress={verify} loading={busy} disabled={code.length !== 6} />
          <Button title="Trocar número" variant="ghost" onPress={() => setSent(false)} />
        </>
      )}
    </ScrollView>
  );
}
