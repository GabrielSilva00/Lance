import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { Button, Field, Icon, Screen, styles, Wordmark, type IconName } from '../components/ui';
import { SHOW_TEST_TOOLS } from '../lib/build';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../state/accounts';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';

const DEMO_ICON: Record<string, IconName> = {
  viewer: 'eye-outline',
  free: 'person-outline',
  pro: 'star',
};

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
      <View style={{ alignItems: 'center', marginTop: 56, marginBottom: 40 }}>
        <Wordmark size={52} />
        <Text style={[styles.muted, { marginTop: 8 }]}>Grave o jogo. Corte o lance.</Text>
      </View>

      <Field label="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} />
      <View>
        <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry={!showPass} autoCapitalize="none" autoComplete="password" onSubmitEditing={() => void enter()} />
        <Pressable onPress={() => setShowPass((v) => !v)} style={s.eye} hitSlop={10} accessibilityLabel={showPass ? 'Esconder senha' : 'Mostrar senha'}>
          <Icon name={showPass ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
        </Pressable>
      </View>
      <Button title="Entrar" big onPress={() => void enter()} loading={busy} disabled={!email || !password} />
      <Pressable onPress={() => router.push('/signup')} style={{ paddingVertical: 16, alignItems: 'center' }}>
        <Text style={styles.muted}>
          Novo aqui? <Text style={{ color: colors.accent, fontFamily: fonts.heading }}>CRIAR CONTA · 7 DIAS DE PRO</Text>
        </Text>
      </Pressable>

      {SHOW_TEST_TOOLS && (
        <>
          <Text style={[s.demoLabel, { marginTop: 32 }]}>ENTRAR COMO TESTE</Text>
          <View style={[styles.row, { gap: 8 }]}>
            {DEMO_ACCOUNTS.map((d) => {
              const kind = d.role === 'viewer' ? 'viewer' : d.email.startsWith('pro@') ? 'pro' : 'free';
              return (
                <Pressable
                  key={d.email}
                  onPress={() => void enter(d.email, DEMO_PASSWORD)}
                  disabled={busy}
                  accessibilityLabel={`Entrar como ${d.label}`}
                  style={({ pressed }) => [s.demo, kind === 'pro' && s.demoPro, pressed && { opacity: 0.7 }]}
                >
                  <Icon name={DEMO_ICON[kind]} size={18} color={kind === 'pro' ? colors.accent : colors.muted} />
                  <Text style={s.demoTitle}>{kind === 'viewer' ? 'Torcida' : kind === 'pro' ? 'Pro' : 'Grátis'}</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable onPress={() => setServerOpen((v) => !v)} style={[styles.row, { marginTop: 36, paddingVertical: 8, justifyContent: 'center' }]}>
            <Icon name={serverOpen ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.muted} />
            <Text style={[styles.small, { fontFamily: fonts.label, letterSpacing: 1 }]}>USAR SERVIDOR</Text>
          </Pressable>
          {serverOpen &&
            (!sent ? (
              <View>
                <Field label="Celular ou e-mail" value={destination} onChangeText={setDestination} keyboardType="email-address" autoCapitalize="none" />
                <Field label="Endereço do servidor" value={server} onChangeText={setServerInput} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.0.10:8080" />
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
                  style={{
                    fontSize: 28,
                    letterSpacing: 10,
                    textAlign: 'center',
                  }}
                />
                <Button title="Entrar" onPress={verify} loading={busy} disabled={code.length !== 6} />
                <Button title="Trocar número" variant="text" onPress={() => setSent(false)} />
              </View>
            ))}
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  eye: { position: 'absolute', right: 14, top: 38 },
  demoLabel: {
    color: colors.faint,
    fontFamily: fonts.label,
    fontSize: 12,
    letterSpacing: 1.4,
    textAlign: 'center',
    marginBottom: 10,
  },
  demo: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  demoPro: { borderColor: colors.accent },
  demoTitle: {
    color: colors.fg,
    fontFamily: fonts.heading,
    fontSize: 15,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
});
