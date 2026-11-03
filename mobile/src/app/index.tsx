import { Link, Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { api, type Game, type MyPlan } from '../api/client';
import { Avatar, Button, Card, Icon, Pill, Screen, styles } from '../components/ui';
import { loadPrefs } from '../state/prefs';
import { offerUpgrade } from '../state/checkout';
import { useSession } from '../state/session';
import { colors } from '../theme';

const SPORT_ICON: Record<string, 'football-outline' | 'basketball-outline' | 'tennisball-outline'> = {
  basquete: 'basketball-outline',
  volei: 'tennisball-outline',
  beach_tennis: 'tennisball-outline',
};

function GameCard({ game }: { game: Game }) {
  return (
    <Pressable onPress={() => router.push(`/game/${game.id}/record`)} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={SPORT_ICON[game.sport] ?? 'football-outline'} color={colors.muted} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.p} numberOfLines={1}>
            {game.title}
          </Text>
          <View style={[styles.row, { gap: 6 }]}>
            {game.status === 'live' ? <Pill label="AO VIVO" tone="live" /> : <Pill label={game.status === 'ended' ? 'Encerrado' : 'Agendado'} />}
            <Pill label={game.orientation === 'portrait' ? 'Em pé' : 'Deitado'} icon={game.orientation === 'portrait' ? 'phone-portrait-outline' : 'phone-landscape-outline'} />
          </View>
        </View>
        {game.display.scoreboard && (
          <Text style={{ color: colors.fg, fontWeight: '900', fontSize: 20, fontVariant: ['tabular-nums'] }}>
            {game.scoreboard.home} x {game.scoreboard.away}
          </Text>
        )}
        <Icon name="chevron-forward" color={colors.muted} />
      </Card>
    </Pressable>
  );
}

export default function Home() {
  const { ready, user, channel, offline } = useSession();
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

  if (!ready) return <Screen>{null}</Screen>;
  if (!user) return <Redirect href="/login" />;

  // Caminho mais curto até o primeiro corte: um toque e já está gravando,
  // com as últimas escolhas de formato e do que aparece no vídeo.
  const quickStart = async () => {
    setBusy(true);
    try {
      const p = await loadPrefs();
      const g = await api.createGame({
        sport: p.sport,
        homeTeam: { name: 'Casa' },
        awayTeam: { name: 'Visitante' },
        visibility: 'public',
        orientation: p.orientation,
        display: p.display,
        mode: p.mode,
      });
      router.push(`/game/${g.id}/record`);
    } catch (e) {
      if (!offerUpgrade(e)) Alert.alert('Sem conexão', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen top>
      <FlatList
        data={games}
        keyExtractor={(g) => g.id}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            <View style={[styles.row, { marginBottom: 20 }]}>
              <Avatar name={user.displayName} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={styles.small}>Olá,</Text>
                <Text style={[styles.p, { fontSize: 18 }]}>{user.displayName}</Text>
              </View>
              <Link href="/channel" asChild>
                <Pressable style={[styles.row, { padding: 8 }]} accessibilityLabel="Meu canal">
                  <Text style={{ color: colors.accent, fontWeight: '800' }}>{offline ? 'Meus cortes' : `@${channel?.handle}`}</Text>
                  <Icon name="chevron-forward" size={16} color={colors.accent} />
                </Pressable>
              </Link>
            </View>

            <Card style={{ padding: 20, backgroundColor: colors.card2 }}>
              <Text style={styles.h1}>Grave o jogo.{'\n'}Corte o lance.</Text>
              <Text style={[styles.muted, { marginBottom: 12 }]}>Um toque salva os últimos 30 segundos e publica no seu canal.</Text>
              <Button title="Gravar agora" icon="videocam" big onPress={quickStart} loading={busy} />
              <Button title="Novo jogo com times" icon="options-outline" variant="ghost" onPress={() => router.push('/game/new')} />
            </Card>

            {offline && (
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Icon name="phone-portrait-outline" color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.p}>Modo sem servidor</Text>
                  <Text style={styles.small}>Jogos e cortes ficam neste celular. Salve na galeria ou mande no WhatsApp.</Text>
                </View>
              </Card>
            )}
            {plan && !offline && (
              <Pressable onPress={() => router.push('/plans')} style={({ pressed }) => pressed && { opacity: 0.7 }}>
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Icon name={plan.plan === 'free' ? 'rocket-outline' : 'star'} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.p}>
                      {plan.plan === 'free' ? 'Plano grátis' : plan.plan === 'pro' ? 'Pro' : 'Time'}
                      {plan.plan !== 'free' && plan.planExpiresAt ? ` · até ${new Date(plan.planExpiresAt).toLocaleDateString('pt-BR')}` : ''}
                    </Text>
                    <Text style={styles.small}>
                      {plan.plan === 'free'
                        ? `${plan.usage.gamesThisMonth} de ${plan.limits.gamesPerMonth} jogos este mês${plan.gameCredits ? ` · ${plan.gameCredits} jogo avulso` : ''}`
                        : 'Jogos e cortes ilimitados'}
                    </Text>
                  </View>
                  <Text style={{ color: colors.accent, fontWeight: '800' }}>{plan.plan === 'free' ? 'Ver Pro' : 'Planos'}</Text>
                </Card>
              </Pressable>
            )}

            <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Seus jogos</Text>
          </View>
        }
        ListEmptyComponent={
          <Card style={{ alignItems: 'center', paddingVertical: 28, borderStyle: 'dashed' }}>
            <Icon name="film-outline" size={28} color={colors.muted} />
            <Text style={[styles.muted, { marginTop: 8 }]}>Nenhum jogo ainda.</Text>
          </Card>
        }
        renderItem={({ item }) => <GameCard game={item} />}
      />
    </Screen>
  );
}
