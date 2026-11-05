import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Choice, Field, Icon, Screen, styles } from '../components/ui';
import { formatCpf, isValidCpf, isValidEmail, TRIAL_DAYS, type AccountRole } from '../state/accounts';
import { ensureNotifyPermission, scheduleTrialReminder } from '../lib/notify';
import { useSession } from '../state/session';
import { colors } from '../theme';

const ROLES = [
  { value: 'creator', label: 'Vou gravar', icon: 'videocam-outline', hint: `Ganha ${TRIAL_DAYS} dias de Pro` },
  { value: 'viewer', label: 'Só assistir', icon: 'eye-outline', hint: 'Acompanhar e baixar lances' },
] as const;

/** Cadastro: nome, e-mail, CPF (para o teste grátis do Pro) e senha. */
export default function SignUp() {
  const { signUp } = useSession();
  const [role, setRole] = useState<AccountRole>('creator');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [cpf, setCpf] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);

  const cpfNeeded = role === 'creator';
  const cpfOk = cpf === '' ? !cpfNeeded : isValidCpf(cpf);
  const errors = {
    email: email !== '' && !isValidEmail(email) ? 'E-mail inválido' : undefined,
    cpf: cpf.replace(/\D/g, '').length === 11 && !isValidCpf(cpf) ? 'CPF inválido: confira os números' : undefined,
    password: password !== '' && password.length < 6 ? 'Pelo menos 6 caracteres' : undefined,
    confirm: confirm !== '' && confirm !== password ? 'As senhas não são iguais' : undefined,
  };
  const ready = name.trim().length >= 2 && isValidEmail(email) && cpfOk && password.length >= 6 && confirm === password;

  const submit = async () => {
    setBusy(true);
    try {
      const r = await signUp({ name, email, cpf, password, role });
      if (r.trial) void ensureNotifyPermission().then((ok) => (ok ? scheduleTrialReminder(r.account.trialEndsAt) : undefined));
      router.replace('/');
      if (role === 'creator')
        Alert.alert(
          r.trial ? `${TRIAL_DAYS} dias de Pro grátis` : 'Conta criada',
          r.trial
            ? 'Tudo liberado até ' + new Date(r.account.trialEndsAt!).toLocaleDateString('pt-BR') + '. Depois, a conta continua no Grátis, sem cobrar nada.'
            : 'Esse e-mail ou CPF já usou o teste grátis, então a conta começa no plano Grátis.',
        );
    } catch (e) {
      Alert.alert('Não deu para criar a conta', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <Text style={styles.h1}>Criar conta</Text>
      <Text style={[styles.muted, { marginBottom: 18 }]}>Leva 1 minuto.</Text>

      <Text style={styles.label}>Como você vai usar</Text>
      <Choice options={ROLES} value={role} onChange={setRole} />
      <View style={{ height: 16 }} />

      <Field label="Nome" value={name} onChangeText={setName} autoComplete="name" placeholder="Ex.: João Silva" maxLength={40} />
      <Field label="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} hint={errors.email} />
      <Field
        label={cpfNeeded ? 'CPF' : 'CPF (opcional)'}
        value={cpf}
        onChangeText={(t) => setCpf(formatCpf(t))}
        keyboardType="number-pad"
        maxLength={14}
        placeholder="000.000.000-00"
        hint={errors.cpf ?? (cpfNeeded ? `Só para o teste grátis.` : undefined)}
      />
      <View>
        <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry={!showPass} autoCapitalize="none" autoComplete="new-password" hint={errors.password} />
        <Pressable onPress={() => setShowPass((v) => !v)} style={s.eye} hitSlop={10} accessibilityLabel={showPass ? 'Esconder senha' : 'Mostrar senha'}>
          <Icon name={showPass ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
        </Pressable>
      </View>
      <Field label="Repita a senha" value={confirm} onChangeText={setConfirm} secureTextEntry={!showPass} autoCapitalize="none" hint={errors.confirm} />

      {role === 'creator' && (
        <View style={s.trial}>
          <Icon name="star" size={20} color={colors.accent} />
          <Text style={[styles.p, { flex: 1, fontSize: 14 }]}>
            {TRIAL_DAYS} dias de Pro grátis: voz, controle, escudos, cortes de 60 s, jogo inteiro na galeria e mais. Sem cartão e sem cobrança automática.
          </Text>
        </View>
      )}

      <Text style={[styles.small, { textAlign: 'center', marginBottom: 12 }]}>
        Ao criar a conta, você aceita os{' '}
        <Text style={{ color: colors.accent }} onPress={() => router.push({ pathname: '/legal', params: { doc: 'termos' } })}>
          Termos de uso
        </Text>{' '}
        e a{' '}
        <Text style={{ color: colors.accent }} onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacidade' } })}>
          Política de privacidade
        </Text>
        .
      </Text>
      <Button title="Criar conta" big onPress={submit} loading={busy} disabled={!ready} />
      <Button title="Já tenho conta" variant="text" onPress={() => router.back()} />
    </Screen>
  );
}

const s = StyleSheet.create({
  eye: { position: 'absolute', right: 14, top: 38 },
  trial: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
    marginBottom: 14,
  },
});
