import { reloadAppAsync } from 'expo';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, type MyPlan } from '../api/client';
import { Avatar, Button, Choice, Divider, Field, Icon, Screen, Section, styles, type IconName } from '../components/ui';
import { loadProfilePhoto, pickProfilePhoto, removeProfilePhoto } from '../state/profile';
import { useSession } from '../state/session';
import { colors, fonts, saveTheme, themeMode, type ThemeMode } from '../theme';

const THEMES = [
  { value: 'dark', label: 'Escuro', icon: 'moon-outline', hint: 'Melhor à noite e em quadra' },
  { value: 'light', label: 'Claro', icon: 'sunny-outline', hint: 'Melhor no sol' },
] as const;

/** Perfil: foto, nome, conta, aparência (escuro/claro) e atalhos. */
export default function Profile() {
  const { user, channel, offline, rename, signOut } = useSession();
  const [photo, setPhoto] = useState<string | null>(() => loadProfilePhoto());
  const [name, setName] = useState(user?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [plan, setPlan] = useState<MyPlan | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!offline) api.myPlan().then(setPlan).catch(() => {});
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

  const planName = offline ? 'Sem servidor (tudo liberado neste celular)' : plan ? ({ free: 'Grátis', pro: 'Pro', team: 'Time' } as const)[plan.plan] : '…';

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
        <Text style={styles.muted}>{offline ? 'Modo sem servidor' : user.destination || `@${channel?.handle ?? ''}`}</Text>
      </View>

      <Section title="Conta">
        <Field label="Nome" value={name} onChangeText={setName} maxLength={40} />
        <Button title="Salvar nome" variant="soft" onPress={saveName} loading={saving} disabled={!name.trim() || name.trim() === user.displayName} />
        <Row icon="ribbon-outline" title="Plano" value={planName} onPress={offline ? undefined : () => router.push('/plans')} />
        {!offline && channel && <Row icon="at" title="Canal" value={`@${channel.handle}`} onPress={() => router.push('/channel')} />}
      </Section>

      <Section title="Aparência">
        <Choice options={THEMES} value={themeMode} onChange={changeTheme} />
      </Section>

      <Section title="Atalhos">
        <Row icon="cut-outline" title="Meus cortes" onPress={() => router.push('/channel')} />
        <Divider />
        <Row icon="options-outline" title="Ajustes da gravação" onPress={() => router.push('/settings')} />
        <Divider />
        <Row icon="school-outline" title="Como usar cada botão" onPress={() => router.push('/help')} />
      </Section>

      <Button
        title={offline ? 'Sair do modo sem servidor' : 'Sair da conta'}
        icon="log-out-outline"
        variant="ghost"
        style={{ marginTop: 28 }}
        onPress={() =>
          Alert.alert('Sair?', offline ? 'Os jogos e cortes continuam neste celular.' : undefined, [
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
  camera: { position: 'absolute', right: -6, bottom: -6, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.bg },
  name: { color: colors.fg, fontFamily: fonts.display, fontSize: 30, marginTop: 10, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowTitle: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.4, textTransform: 'uppercase' },
  rowValue: { flex: 1, textAlign: 'right', color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
});
