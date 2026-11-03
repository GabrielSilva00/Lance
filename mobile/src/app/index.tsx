import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, type Game, type MyPlan } from '../api/client';
import { Avatar, Divider, Icon, Screen, styles, Wordmark } from '../components/ui';
import { offerUpgrade } from '../state/checkout';
import { loadPrefs } from '../state/prefs';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';

const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

function GameRow({ game }: { game: Game & { createdAt?: number } }) {
  const d = new Date(game.createdAt ?? Date.now());
  const status = game.status === 'live' ? (game.mode === 'live' ? 'AO VIVO' : 'GRAVANDO') : game.status === 'ended' ? 'ENCERRADO' : 'NOVO';
  return (
    <Pressable onPress={() => router.push(`/game/${game.id}/record`)} style={({ pressed }) => [s.gameRow, pressed && { opacity: 0.6 }]}>
      <View style={s.date}>
        <Text style={s.dateDay}>{String(d.getDate()).padStart(2, '0')}</Text>
        <Text style={s.dateMonth}>{MONTHS[d.getMonth()]}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.gameTitle} numberOfLines={1}>
          {game.title}
        </Text>
        <Text style={[s.gameMeta, game.status === 'live' && { color: colors.rec }]}>
          {status} · {game.orientation === 'portrait' ? 'EM PÉ' : 'DEITADO'}
          {game.mode === 'live' ? ' · LIVE' : ''}
        </Text>
      </View>
      {game.display.scoreboard && (
        <Text style={s.score}>
          {game.scoreboard.home}-{game.scoreboard.away}
        </Text>
      )}
    </Pressable>
  );
}

export default function Home() {
  const { ready, user, offline } = useSession();
  const [games, setGames] = useState<Game[]>([]);
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (user) {
        api.myGames().then((r) => setGames(r.games)).catch(() => {});
        api.myPlan().then(setPlan).catch(() => {});
      }
    }, [user]),
  );

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  if (!user) return <Redirect href="/login" />;

  // Um toque e já está gravando, com as últimas escolhas.
  const quickStart = async () => {
    setBusy(true);
    try {
      const p = await loadPrefs();
      const g = await api.createGame({
        sport: p.sport,
        homeTeam: { name: 'Casa' },
        awayTeam: { name: 'Visitante' },
        visibility: offline ? 'private' : 'public',
        orientation: p.orientation,
        display: p.display,
        mode: 'record',
      });
      router.push(`/game/${g.id}/record`);
    } catch (e) {
      if (!offerUpgrade(e)) Alert.alert('Sem conexão', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const freeLine =
    !offline && plan?.plan === 'free' ? `GRÁTIS · ${plan.usage.gamesThisMonth}/${plan.limits.gamesPerMonth} JOGOS NO MÊS` : null;

  return (
    <Screen top>
      <FlatList
        data={games}
        keyExtractor={(g) => g.id}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          <View>
            <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 22 }]}>
              <Wordmark size={30} />
              <Pressable onPress={() => router.push('/channel')} accessibilityLabel="Meus cortes">
                <Avatar name={user.displayName} size={38} />
              </Pressable>
            </View>

            <Pressable onPress={quickStart} disabled={busy} style={({ pressed }) => [s.hero, pressed && { opacity: 0.85 }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.heroTitle}>GRAVAR{'\n'}AGORA</Text>
                <Text style={s.heroSub}>Toque em CORTAR quando sair o lance.</Text>
              </View>
              {busy ? <ActivityIndicator color={colors.accentInk} /> : <View style={s.recDot} />}
            </Pressable>

            <View style={[styles.row, { marginTop: 8, gap: 8 }]}>
              <Pressable onPress={() => router.push('/game/new')} style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}>
                <Icon name="add" size={20} color={colors.accent} />
                <Text style={s.tileText}>Novo jogo</Text>
                <Text style={styles.small}>times, live, formato</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/channel')} style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}>
                <Icon name="cut" size={20} color={colors.accent} />
                <Text style={s.tileText}>Cortes</Text>
                <Text style={styles.small}>{offline ? 'neste celular' : 'seu canal'}</Text>
              </Pressable>
            </View>

            <Pressable onPress={() => router.push('/live-help')} style={s.planLine}>
              <Text style={s.planText}>LIVE NO YOUTUBE E INSTAGRAM</Text>
              <Text style={[s.planText, { color: colors.accent }]}>PASSO A PASSO →</Text>
            </Pressable>

            {freeLine && (
              <Pressable onPress={() => router.push('/plans')} style={s.planLine}>
                <Text style={s.planText}>{freeLine}</Text>
                <Text style={[s.planText, { color: colors.accent }]}>VER PRO →</Text>
              </Pressable>
            )}
            {offline && (
              <View style={s.planLine}>
                <Text style={s.planText}>SEM SERVIDOR · TUDO FICA NESTE CELULAR</Text>
              </View>
            )}

            <View style={[styles.row, { marginTop: 26, marginBottom: 6 }]}>
              <View style={styles.tick} />
              <Text style={styles.sectionTitle}>Jogos</Text>
            </View>
          </View>
        }
        ListEmptyComponent={<Text style={[styles.muted, { paddingVertical: 20 }]}>Nenhum jogo ainda. Toque em GRAVAR AGORA.</Text>}
        renderItem={({ item }) => <GameRow game={item} />}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.accent, borderRadius: 10, padding: 20, minHeight: 150, flexDirection: 'row', alignItems: 'flex-end' },
  heroTitle: { fontFamily: fonts.display, fontSize: 54, lineHeight: 50, color: colors.accentInk, includeFontPadding: false },
  heroSub: { fontFamily: fonts.bodyMedium, color: colors.accentInk, fontSize: 14, marginTop: 8, opacity: 0.8 },
  recDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.rec, borderWidth: 4, borderColor: colors.accentInk, marginBottom: 6 },
  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: 10, padding: 14, gap: 4 },
  tileText: { fontFamily: fonts.heading, color: colors.fg, fontSize: 20, textTransform: 'uppercase' },
  planLine: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  planText: { fontFamily: fonts.label, color: colors.muted, fontSize: 13, letterSpacing: 1.2 },
  gameRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  date: { width: 42, alignItems: 'center' },
  dateDay: { fontFamily: fonts.display, color: colors.fg, fontSize: 26, lineHeight: 26, includeFontPadding: false },
  dateMonth: { fontFamily: fonts.label, color: colors.muted, fontSize: 12, letterSpacing: 1 },
  gameTitle: { fontFamily: fonts.bodyBold, color: colors.fg, fontSize: 16 },
  gameMeta: { fontFamily: fonts.label, color: colors.muted, fontSize: 12, letterSpacing: 1.1, marginTop: 2 },
  score: { fontFamily: fonts.display, color: colors.fg, fontSize: 26, includeFontPadding: false },
});
