import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api } from '../api/client';
import { Button, Card, Field, Icon, Screen, Section, styles } from '../components/ui';
import { colors } from '../theme';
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
      <View style={[styles.row, { marginTop: 12, marginBottom: 20 }]}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="cut" size={24} color={colors.accentFg} />
        </View>
        <Text style={{ color: colors.fg, fontSize: 24, fontWeight: '900' }}>Lance</Text>
      </View>
      <Text style={styles.h1}>Grave o jogo.{'\n'}Corte o lance.</Text>
      <Text style={[styles.muted, { marginBottom: 8 }]}>Entre com seu celular ou e-mail. Sem senha.</Text>

      {!sent ? (
        <>
          <Field label="Seu nome" value={name} onChangeText={setName} autoComplete="name" placeholder="Ex.: Pai do João" />
          <Card style={{ borderColor: colors.accent, borderWidth: 1.5 }}>
            <Text style={[styles.p, { fontSize: 17 }]}>Usar só neste celular</Text>
            <Text style={[styles.small, { marginVertical: 6 }]}>
              Sem conta e sem servidor: grave, corte e salve os lances na galeria ou mande no WhatsApp. Ideal para testar agora.
            </Text>
            <Button
              title="Começar sem servidor"
              icon="phone-portrait-outline"
              onPress={async () => {
                await enterOffline(name);
                router.replace('/');
              }}
            />
          </Card>
          <Text style={[styles.small, { textAlign: 'center', marginTop: 16 }]}>ou entre com o servidor (canal público, Pix)</Text>
          <Section title="Seus dados">
            <Field
              label="Celular com DDD ou e-mail"
              value={destination}
              onChangeText={setDestination}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="tel"
            />
            <Button title="Receber código" icon="arrow-forward" onPress={request} loading={busy} disabled={!destination} />
          </Section>
          <Section title="Servidor" hint="O endereço que o backend mostra ao iniciar (PC na mesma rede Wi-Fi).">
            <Field
              label="Endereço"
              value={server}
              onChangeText={setServerInput}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="http://192.168.0.10:8080"
            />
            <Button title="Testar conexão" icon="wifi" variant="ghost" onPress={testServer} disabled={busy || !server} />
          </Section>
        </>
      ) : (
        <Section title="Código" hint={`Enviamos um código para ${destination}.`}>
          <Field
            label="Código de 6 dígitos"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="sms-otp"
            style={{ fontSize: 26, letterSpacing: 8, textAlign: 'center' }}
          />
          <Button title="Entrar" icon="log-in-outline" onPress={verify} loading={busy} disabled={code.length !== 6} />
          <Button title="Trocar número" variant="ghost" onPress={() => setSent(false)} />
        </Section>
      )}
    </Screen>
  );
}
