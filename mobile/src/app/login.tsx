import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { Button, Field, Icon, Screen, Section, styles, Wordmark, type IconName } from '../components/ui';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../state/accounts';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';

const DEMO_ICON: Record<string, IconName> = { viewer: 'eye-outline', free: 'person-outline', pro: 'star' };

export default function Login() {
  const { logIn, signIn, apiUrl, setServer } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);

  // login pelo servidor (código por e-mail/SMS), para quem já tem o servidor rodando
  const [serverOpen, setServerOpen] = useState(false);
  const [server, setServerInput] = useState(apiUrl);
  const [destination, setDestination] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);

  const enter = async (e = email, p = password) => {
    setBusy(true);
    try {
      await logIn(e, p);
      router.replace('/');
    } catch (err) {
      Alert.alert('Não deu para entrar', (err as Error).message);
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
      const r = await api.verifyCode(destination, code);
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
      <View style={{ marginTop: 28, marginBottom: 20 }}>
        <Wordmark size={44} />
        <Text style={[styles.h1, { marginTop: 18 }]}>Grave o jogo.{'\n'}Corte o lance.</Text>
        <Text style={styles.muted}>Um toque salva os últimos 30 segundos.</Text>
      </View>

      <Field
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        placeholder="voce@email.com"
      />
      <View>
        <Field
          label="Senha"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPass}
          autoCapitalize="none"
          autoComplete="password"
          onSubmitEditing={() => void enter()}
        />
        <Pressable onPress={() => setShowPass((v) => !v)} style={s.eye} hitSlop={10} accessibilityLabel={showPass ? 'Esconder senha' : 'Mostrar senha'}>
          <Icon name={showPass ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
        </Pressable>
      </View>
      <Button title="Entrar" big onPress={() => void enter()} loading={busy} disabled={!email || !password} />
      <Button title="Criar conta grátis" variant="ghost" onPress={() => router.push('/signup')} style={{ marginTop: 8 }} />
      <Text style={[styles.small, { textAlign: 'center', marginTop: 6 }]}>Conta nova ganha 7 dias de Pro, sem cartão.</Text>

      <Section title="Contas de teste" hint={`Toque para entrar. Senha de todas: ${DEMO_PASSWORD}`}>
        {DEMO_ACCOUNTS.map((d) => {
          const kind = d.role === 'viewer' ? 'viewer' : d.email.startsWith('pro@') ? 'pro' : 'free';
          return (
            <Pressable
              key={d.email}
              onPress={() => void enter(d.email, DEMO_PASSWORD)}
              disabled={busy}
              style={({ pressed }) => [s.demo, kind === 'pro' && s.demoPro, pressed && { opacity: 0.7 }]}
            >
              <View style={[s.demoIcon, kind === 'pro' && { backgroundColor: colors.accent }]}>
                <Icon name={DEMO_ICON[kind]} size={20} color={kind === 'pro' ? colors.accentInk : colors.fg} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.demoTitle}>{d.label}</Text>
                <Text style={styles.small}>{d.hint}</Text>
                <Text style={[styles.small, { color: colors.faint }]}>{d.email}</Text>
              </View>
              <Icon name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          );
        })}
      </Section>

      <Pressable onPress={() => setServerOpen((v) => !v)} style={[styles.row, { marginTop: 28, paddingVertical: 8 }]}>
        <Icon name={serverOpen ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.muted} />
        <Text style={[styles.small, { fontFamily: fonts.label, letterSpacing: 1 }]}>ENTRAR COM SERVIDOR (AVANÇADO)</Text>
      </Pressable>
      {serverOpen &&
        (!sent ? (
          <View>
            <Text style={[styles.small, { marginBottom: 10 }]}>Para canal público, link dos jogos ao vivo e pagamentos. O servidor do Lance precisa estar rodando.</Text>
            <Field label="Celular ou e-mail" value={destination} onChangeText={setDestination} keyboardType="email-address" autoCapitalize="none" />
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
          </View>
        ) : (
          <View>
            <Field
              label="Código de 6 dígitos"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
              style={{ fontSize: 28, letterSpacing: 10, textAlign: 'center' }}
            />
            <Button title="Entrar" onPress={verify} loading={busy} disabled={code.length !== 6} />
            <Button title="Trocar número" variant="text" onPress={() => setSent(false)} />
          </View>
        ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  eye: { position: 'absolute', right: 14, top: 38 },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    marginBottom: 10,
  },
  demoPro: { borderColor: colors.accent, borderWidth: 2 },
  demoIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  demoTitle: { color: colors.fg, fontFamily: fonts.heading, fontSize: 18, letterSpacing: 0.5, textTransform: 'uppercase' },
});
