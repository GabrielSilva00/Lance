/**
 * Início de quem só assiste: cola o link que recebeu de quem grava, acompanha
 * o jogo ao vivo e baixa os lances na página do jogo. Os links abertos ficam
 * guardados na conta.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';
import { Avatar, Icon, Wordmark } from './ui';

/** Aceita o link inteiro ou só o endereço; devolve null se não parecer um link. */
export function normalizeLink(input: string): string | null {
  const t = input.trim();
  const m = t.match(/https?:\/\/\S+/i);
  if (m) return m[0];
  if (/^[\w.-]+\.[a-z]{2,}(:\d+)?\/\S*/i.test(t) || /^\d+\.\d+\.\d+\.\d+(:\d+)?\/\S*/.test(t)) return `http://${t}`;
  return null;
}

function describe(url: string): { title: string; sub: string } {
  const path = url.replace(/^https?:\/\/[^/]+/i, '');
  if (path.startsWith('/j/')) return { title: 'Jogo', sub: 'Ao vivo e lances' };
  if (path.startsWith('/c/')) return { title: `Canal @${path.slice(3).split(/[/?#]/)[0]}`, sub: 'Todos os jogos e lances' };
  if (path.startsWith('/k/')) return { title: 'Lance', sub: 'Assistir e baixar' };
  return { title: url.replace(/^https?:\/\//i, ''), sub: 'Link' };
}

export function ViewerHome() {
  const insets = useSafeAreaInsets();
  const { user, account, updateAccount } = useSession();
  const [link, setLink] = useState('');
  const following = account?.following ?? [];

  const open = async (raw: string) => {
    const url = normalizeLink(raw);
    if (!url) {
      Alert.alert('Link inválido', 'Cole o link que você recebeu de quem está gravando (começa com http).');
      return;
    }
    if (!following.includes(url)) void updateAccount({ following: [url, ...following].slice(0, 20) });
    setLink('');
    await Linking.openURL(url).catch(() => Alert.alert('Não deu para abrir', 'Confira o link e a internet.'));
  };

  const remove = (url: string) =>
    Alert.alert('Tirar da lista?', describe(url).title, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Tirar', style: 'destructive', onPress: () => void updateAccount({ following: following.filter((f) => f !== url) }) },
    ]);

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Wordmark size={28} />
        <Pressable onPress={() => router.push('/profile')} accessibilityLabel="Meu perfil" hitSlop={8}>
          <Avatar name={user?.displayName ?? ''} size={40} />
        </Pressable>
      </View>

      <View style={s.hero}>
        <View style={s.stripe} />
        <Text style={s.kicker}>ACOMPANHE O JOGO</Text>
        <Text style={s.heroTitle}>ASSISTA AO VIVO.{'\n'}BAIXE O LANCE.</Text>
        <Text style={s.heroSub}>Cole o link que você recebeu de quem está gravando.</Text>
        <TextInput
          value={link}
          onChangeText={setLink}
          placeholder="https://…/j/…"
          placeholderTextColor="rgba(0,0,0,0.45)"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={s.input}
          onSubmitEditing={() => void open(link)}
        />
        <Pressable onPress={() => void open(link)} disabled={!link.trim()} style={({ pressed }) => [s.openBtn, !link.trim() && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}>
          <Icon name="play" size={18} color="#fff" />
          <Text style={s.openText}>ABRIR</Text>
        </Pressable>
      </View>

      <Text style={s.section}>SEUS JOGOS</Text>
      {following.length === 0 ? (
        <View style={s.empty}>
          <Icon name="link-outline" size={26} color={colors.faint} />
          <Text style={s.emptyText}>Os links que você abrir ficam aqui para voltar depois.</Text>
        </View>
      ) : (
        following.map((url) => {
          const d = describe(url);
          return (
            <Pressable key={url} onPress={() => void open(url)} onLongPress={() => remove(url)} style={({ pressed }) => [s.item, pressed && { opacity: 0.7 }]}>
              <View style={s.itemIcon}>
                <Icon name={d.title.startsWith('Canal') ? 'people-outline' : 'football-outline'} size={20} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle} numberOfLines={1}>
                  {d.title}
                </Text>
                <Text style={s.itemSub} numberOfLines={1}>
                  {d.sub} · {url.replace(/^https?:\/\//i, '')}
                </Text>
              </View>
              <Icon name="open-outline" size={18} color={colors.faint} />
            </Pressable>
          );
        })
      )}

      <Text style={s.section}>COMO FUNCIONA</Text>
      {[
        ['share-social-outline', 'Quem grava toca em "Chamar a torcida" e te manda o link.'],
        ['radio-outline', 'No link você assiste ao vivo e vê o placar.'],
        ['download-outline', 'Cada lance tem o botão Baixar para salvar no celular.'],
      ].map(([icon, text]) => (
        <View key={text} style={[s.row, { gap: 12, marginBottom: 12 }]}>
          <Icon name={icon as 'link-outline'} size={20} color={colors.accent} />
          <Text style={s.howText}>{text}</Text>
        </View>
      ))}

      <Pressable onPress={() => router.push('/profile')} style={s.creator}>
        <Text style={s.itemTitle}>Também quer gravar?</Text>
        <Text style={s.itemSub}>Crie uma conta de quem grava e ganhe 7 dias de Pro.</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center' },
  hero: { marginTop: 16, borderRadius: 10, padding: 18, backgroundColor: colors.accent, overflow: 'hidden' },
  stripe: { position: 'absolute', right: 30, top: -40, width: 40, height: 300, backgroundColor: 'rgba(255,255,255,0.18)', transform: [{ rotate: '24deg' }] },
  kicker: { color: colors.accentInk, fontFamily: fonts.label, fontSize: 12, letterSpacing: 1.5, opacity: 0.75 },
  heroTitle: { color: colors.accentInk, fontFamily: fonts.display, fontSize: 34, lineHeight: 36, marginTop: 6 },
  heroSub: { color: colors.accentInk, fontFamily: fonts.body, fontSize: 14, marginTop: 6, opacity: 0.85 },
  input: {
    marginTop: 14,
    height: 50,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.75)',
    color: '#111',
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    paddingHorizontal: 12,
  },
  openBtn: { marginTop: 10, height: 50, borderRadius: 6, backgroundColor: '#111', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  openText: { color: '#fff', fontFamily: fonts.heading, fontSize: 18, letterSpacing: 1 },
  section: { color: colors.fg, fontFamily: fonts.heading, fontSize: 16, letterSpacing: 1.2, marginTop: 28, marginBottom: 10 },
  empty: { alignItems: 'center', gap: 8, padding: 22, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line },
  emptyText: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, textAlign: 'center' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    marginBottom: 8,
  },
  itemIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.4, textTransform: 'uppercase' },
  itemSub: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  howText: { flex: 1, color: colors.fg, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  creator: { marginTop: 18, padding: 14, borderRadius: 8, borderWidth: 1.5, borderColor: colors.accent },
});
