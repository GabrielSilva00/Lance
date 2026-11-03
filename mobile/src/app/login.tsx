import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api } from '../api/client';
import { Button, Field, Screen, Section, styles, Wordmark } from '../components/ui';
import { useSession } from '../state/session';

export default function Login() {
  const { signIn, apiUrl, setServer, enterOffline } = useSession();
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
    <Screen scroll top>
      <View style={{ marginTop: 28, marginBottom: 28 }}>
        <Wordmark size={44} />
        <Text style={[styles.h1, { marginTop: 18 }]}>Grave o jogo.{'\n'}Corte o lance.</Text>
        <Text style={styles.muted}>Um toque salva os últimos 30 segundos.</Text>
      </View>

      {!sent ? (
        <>
          <Field label="Seu nome" value={name} onChangeText={setName} autoComplete="name" placeholder="Ex.: Pai do João" />
          <Button
            title="Começar"
            big
            onPress={async () => {
              await enterOffline(name);
              router.replace('/');
            }}
          />
          <Text style={[styles.small, { marginTop: 6 }]}>Sem conta: os jogos e cortes ficam neste celular.</Text>

          <Section title="Entrar com servidor" hint="Para canal público, links dos cortes e planos.">
            <Field
              label="Celular ou e-mail"
              value={destination}
              onChangeText={setDestination}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="tel"
            />
            <Field
              label="Endereço do servidor"
              value={server}
              onChangeText={setServerInput}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="http://192.168.0.10:8080"
            />
            <Button title="Receber código" variant="ghost" onPress={request} loading={busy} disabled={!destination} />
            <Button title="Testar conexão" variant="text" onPress={testServer} disabled={busy || !server} />
          </Section>
        </>
      ) : (
        <Section title="Código" hint={`Enviamos para ${destination}.`}>
          <Field
            label="6 dígitos"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="sms-otp"
            style={{ fontSize: 28, letterSpacing: 10, textAlign: 'center' }}
          />
          <Button title="Entrar" onPress={verify} loading={busy} disabled={code.length !== 6} />
          <Button title="Trocar número" variant="text" onPress={() => setSent(false)} />
        </Section>
      )}
    </Screen>
  );
}
