import { Link, Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { api, type Game } from '../api/client';
import { Button, Screen, styles } from '../components/ui';
import { useSession } from '../state/session';
import { colors } from '../theme';

export default function Home() {
  const { ready, user, channel } = useSession();
  const [games, setGames] = useState<Game[]>([]);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (user) api.myGames().then((r) => setGames(r.games)).catch(() => {});
    }, [user]),
  );

  if (!ready) return <Screen>{null}</Screen>;
  if (!user) return <Redirect href="/login" />;

  // Caminho mais curto até o primeiro corte: um toque e já está gravando.
  const quickStart = async () => {
    setBusy(true);
    try {
      const g = await api.createGame({ sport: 'futsal', homeTeam: { name: 'Casa' }, awayTeam: { name: 'Visitante' }, visibility: 'public' });
      router.push(`/game/${g.id}/record`);
    } catch (e) {
      Alert.alert('Sem conexão', 'Não foi possível criar o jogo agora. Verifique a internet.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Text style={styles.h1}>Olá, {user.displayName}</Text>
      <Button title="● Gravar agora" onPress={quickStart} loading={busy} style={{ minHeight: 80 }} />
      <Button title="Novo jogo com times" variant="ghost" onPress={() => router.push('/game/new')} />
      <Link href="/channel" asChild>
        <Pressable>
          <Text style={[styles.muted, { marginVertical: 8 }]}>Meu canal: @{channel?.handle} →</Text>
        </Pressable>
      </Link>
      <Text style={styles.h2}>Jogos</Text>
      <FlatList
        data={games}
        keyExtractor={(g) => g.id}
        ListEmptyComponent={<Text style={styles.muted}>Nenhum jogo ainda.</Text>}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => router.push(`/game/${item.id}/record`)}>
            <Text style={styles.p}>{item.title}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Text style={{ color: item.status === 'live' ? colors.live : colors.muted }}>
                {item.status === 'live' ? '● ao vivo' : item.status === 'ended' ? 'encerrado' : 'agendado'}
              </Text>
              <Text style={styles.muted}>
                {item.scoreboard.home} x {item.scoreboard.away}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </Screen>
  );
}
