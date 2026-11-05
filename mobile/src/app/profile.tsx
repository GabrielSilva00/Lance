import { reloadAppAsync } from 'expo';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { api, type MyPlan } from '../api/client';
import { Avatar, Button, Choice, Divider, Field, Icon, Screen, Section, styles, type IconName } from '../components/ui';
import { APP_VERSION, SHOW_TEST_TOOLS, SUPPORT_EMAIL } from '../lib/build';
import { channelLink } from '../lib/share';
import { resetDemoAccounts } from '../state/accounts';
import { loadProfilePhoto, pickProfilePhoto, removeProfilePhoto } from '../state/profile';
import { useSession } from '../state/session';
import { colors, fonts, saveTheme, themeMode, type ThemeMode } from '../theme';

const THEMES = [
  { value: 'dark', label: 'Escuro', icon: 'moon-outline', hint: 'Melhor à noite e em quadra' },
  { value: 'light', label: 'Claro', icon: 'sunny-outline', hint: 'Melhor no sol' },
] as const;

/** Perfil: foto, nome, conta, aparência (escuro/claro) e atalhos. */
export default function Profile() {
  const { user, channel, offline, rename, signOut, account, plan: ent, updateAccount } = useSession();
  const viewer = account?.role === 'viewer';
  const [photo, setPhoto] = useState<string | null>(() => loadProfilePhoto());
  const [name, setName] = useState(user?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [plan, setPlan] = useState<MyPlan | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!offline)
        api
          .myPlan()
          .then(setPlan)
          .catch(() => {});
    }, [offline]),
  );

  if (!user) return <Screen>{null}</Screen>;

  const changePhoto = () =>
    Alert.alert('Foto do perfil', undefined, [
      { text: 'Cancelar', style: 'cancel' },
      ...(photo
        ? [
            {
              text: 'Remover',
              style: 'destructive' as const,
              onPress: () => {
                removeProfilePhoto();
                setPhoto(null);
              },
            },
          ]
        : []),
      {
        text: 'Escolher da galeria',
        onPress: () =>
          void pickProfilePhoto()
            .then((u) => u && setPhoto(u))
            .catch((e: Error) => Alert.alert('Não deu para abrir a galeria', e.message)),
      },
    ]);

  const saveName = async () => {
    setSaving(true);
    try {
      await rename(name);
      Alert.alert('Pronto', 'Nome atualizado.');
    } catch (e) {
      Alert.alert('Não deu para salvar', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const changeTheme = (mode: ThemeMode) => {
    if (mode === themeMode) return;
    saveTheme(mode);
    Alert.alert(mode === 'light' ? 'Modo claro' : 'Modo escuro', 'O app vai recarregar para aplicar.', [
      { text: 'Depois', style: 'cancel' },
      { text: 'Recarregar agora', onPress: () => void reloadAppAsync().catch(() => Alert.alert('Feche e abra o app para aplicar.')) },
    ]);
  };

  const fmt = (ms: number) => new Date(ms).toLocaleDateString('pt-BR');
  const planName = account
    ? ent.trial
      ? `Pro grátis · falta${ent.trialDaysLeft > 1 ? 'm' : ''} ${ent.trialDaysLeft} dia${ent.trialDaysLeft > 1 ? 's' : ''}`
      : ent.plan === 'pro'
        ? `Pro até ${fmt(ent.proUntil!)}`
        : ent.trialEnded
          ? 'Grátis (teste acabou)'
          : 'Grátis'
    : offline
      ? 'Sem conta'
      : plan
        ? ({ free: 'Grátis', pro: 'Pro', team: 'Time' } as const)[plan.plan]
        : '…';

  const shareMine = () => {
    if (offline || !channel) {
      Alert.alert(
        'Link do seu Lance',
        'Para a torcida acompanhar ao vivo e baixar os lances pelo link, o servidor do Lance precisa estar online (Sair → Entrar com servidor). Sem servidor, envie os vídeos pela página de cada jogo.',
      );
      return;
    }
    void Share.share({ message: `Acompanhe meus jogos ao vivo e baixe os lances: ${channelLink(channel.handle)}` });
  };
  const DAY = 24 * 60 * 60 * 1000;
  const demoAction = (label: string, patch: Parameters<typeof updateAccount>[0]) => () => void updateAccount(patch).then(() => Alert.alert('Pronto', label));

  return (
    <Screen scroll>
      <View style={s.head}>
        <Pressable onPress={changePhoto} accessibilityLabel="Trocar foto do perfil">
          <Avatar name={user.displayName} size={96} uri={photo} />
          <View style={s.camera}>
            <Icon name="camera" size={16} color={colors.accentInk} />
          </View>
        </Pressable>
        <Text style={s.name}>{user.displayName}</Text>
        <Text style={styles.muted}>
          {account ? `${account.email} · ${viewer ? 'só assiste' : 'grava'}` : offline ? 'Modo sem servidor' : user.destination || `@${channel?.handle ?? ''}`}
        </Text>
      </View>

      <Section title="Conta">
        <Field label="Nome" value={name} onChangeText={setName} maxLength={40} />
        <Button title="Salvar nome" variant="soft" onPress={saveName} loading={saving} disabled={!name.trim() || name.trim() === user.displayName} />
        {!viewer && <Row icon="ribbon-outline" title="Plano" value={planName} onPress={offline && !account ? undefined : () => router.push('/plans')} />}
        {!offline && channel && <Row icon="at" title="Canal" value={`@${channel.handle}`} onPress={() => router.push('/channel')} />}
        {!viewer && <Row icon="link-outline" title="Link do meu Lance" value="Torcida ao vivo" onPress={shareMine} />}
        {viewer && (
          <Row
            icon="videocam-outline"
            title="Quero gravar"
            value="7 dias de Pro"
            onPress={() =>
              Alert.alert('Conta para gravar', 'Crie uma conta de quem grava (com CPF) e ganhe 7 dias de Pro grátis.', [
                { text: 'Cancelar', style: 'cancel' },
                {
                  text: 'Criar conta',
                  onPress: () => {
                    void signOut();
                    router.replace('/login');
                    setTimeout(() => router.push('/signup'), 50);
                  },
                },
              ])
            }
          />
        )}
      </Section>

      {SHOW_TEST_TOOLS && account?.demo && !viewer && (
        <Section title="Testes do plano" hint="Só nas contas de teste.">
          <Row icon="star-outline" title="Virar Pro (30 dias)" onPress={demoAction('Conta no Pro.', { proUntil: Date.now() + 30 * DAY })} />
          <Divider />
          <Row icon="hourglass-outline" title="Teste de 7 dias" onPress={demoAction('Teste grátis ligado.', { proUntil: null, trialEndsAt: Date.now() + 7 * DAY })} />
          <Divider />
          <Row icon="person-outline" title="Virar Grátis" onPress={demoAction('Conta no Grátis.', { proUntil: null, trialEndsAt: Date.now() - DAY })} />
          <Divider />
          <Row
            icon="refresh-outline"
            title="Restaurar contas de teste"
            onPress={() => void resetDemoAccounts().then(() => Alert.alert('Pronto', 'Saia e entre de novo para ver o estado inicial.'))}
          />
        </Section>
      )}

      <Section title="Aparência">
        <Choice options={THEMES} value={themeMode} onChange={changeTheme} />
      </Section>

      {!viewer && (
        <Section title="Atalhos">
          <Row icon="cut-outline" title="Meus cortes" onPress={() => router.push('/channel')} />
          <Divider />
          <Row icon="options-outline" title="Ajustes da gravação" onPress={() => router.push('/settings')} />
          <Divider />
          <Row icon="school-outline" title="Como usar cada botão" onPress={() => router.push('/help')} />
        </Section>
      )}

      <Section title="Privacidade e ajuda">
        <Row icon="shield-checkmark-outline" title="Política de privacidade" onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacidade' } })} />
        <Divider />
        <Row icon="document-text-outline" title="Termos de uso" onPress={() => router.push({ pathname: '/legal', params: { doc: 'termos' } })} />
        {SUPPORT_EMAIL && (
          <>
            <Divider />
            <Row icon="mail-outline" title="Falar com a gente" value={SUPPORT_EMAIL} onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Lance`)} />
          </>
        )}
        {account && (
          <>
            <Divider />
            <Row icon="trash-outline" title="Excluir minha conta" onPress={() => router.push('/delete-account')} />
          </>
        )}
      </Section>

      <Button
        title={offline && !account ? 'Sair do modo sem servidor' : 'Sair da conta'}
        icon="log-out-outline"
        variant="ghost"
        style={{ marginTop: 28 }}
        onPress={() =>
          Alert.alert('Sair?', offline ? 'Os jogos e cortes continuam neste celular. Para entrar de novo, use seu e-mail e senha.' : undefined, [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Sair',
              style: 'destructive',
              onPress: () => {
                void signOut();
                router.replace('/login');
              },
            },
          ])
        }
      />
      <Text style={[styles.small, { textAlign: 'center', marginTop: 16 }]}>Lance {APP_VERSION}</Text>
    </Screen>
  );
}

function Row(p: { icon: IconName; title: string; value?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={p.onPress} disabled={!p.onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      <Icon name={p.icon} size={20} color={colors.accent} />
      <Text style={s.rowTitle}>{p.title}</Text>
      {p.value ? (
        <Text style={s.rowValue} numberOfLines={1}>
          {p.value}
        </Text>
      ) : null}
      {p.onPress && <Icon name="chevron-forward" size={18} color={colors.faint} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { alignItems: 'center', gap: 6, marginTop: 8 },
  camera: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.bg,
  },
  name: { color: colors.fg, fontFamily: fonts.display, fontSize: 30, marginTop: 10, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowTitle: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.4, textTransform: 'uppercase' },
  rowValue: { flex: 1, textAlign: 'right', color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
});
