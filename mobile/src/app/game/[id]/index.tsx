import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, type Clip, type Game, type MyPlan } from '../../../api/client';
import { Button, Field, Icon, Screen, styles } from '../../../components/ui';
import { shareGame } from '../../../lib/share';
import { useSession } from '../../../state/session';
import { buildHighlights, deleteGameVideos, fullVideoFile, hasFullVideo, highlightsFile, namedCopy, saveToGallery } from '../../../state/gameMedia';
import { VideoThumb } from '../../../components/VideoThumb';
import { GameTimeline } from '../../../components/GameTimeline';
import { chaptersText } from '../../../lib/markers';
import * as Clipboard from 'expo-clipboard';
import { colors, fonts } from '../../../theme';

type Tab = 'full' | 'best';

/** Página do jogo: o jogo inteiro e os melhores momentos (só os cortes), mais a lista de cortes. */
export default function GamePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [game, setGame] = useState<Game | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [tab, setTab] = useState<Tab>('best');
  const [best, setBest] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasFull, setHasFull] = useState(() => hasFullVideo(id));
  const { offline } = useSession();
  const [editing, setEditing] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const saveTitle = async () => {
    const t = newTitle.trim();
    if (!game || !t) return;
    try {
      const g = await api.updateGame(game.id, { title: t });
      setGame({ ...game, ...g, title: t });
      setEditing(false);
    } catch (e) {
      Alert.alert('Não deu para renomear', (e as Error).message);
    }
  };

  useFocusEffect(
    useCallback(() => {
      api
        .myGames()
        .then((r) => setGame(r.games.find((g) => g.id === id) ?? null))
        .catch(() => {});
      api
        .gameClips(id)
        .then((r) => setClips(r.clips))
        .catch(() => {});
      api
        .myPlan()
        .then(setPlan)
        .catch(() => {});
      setHasFull(hasFullVideo(id));
      const h = highlightsFile(id);
      if (h.exists) setBest(h.uri);
    }, [id]),
  );

  // abre no jogo inteiro quando não há cortes
  useEffect(() => {
    if (clips.length === 0 && hasFull) setTab('full');
  }, [clips.length, hasFull]);

  const source = tab === 'full' ? (hasFull ? fullVideoFile(id).uri : null) : best;
  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
  });

  // linha do tempo: lances marcados (cortes e replays) no vídeo inteiro
  const markers = game?.markers ?? [];
  const chapters = chaptersText(markers);
  const [durationMs, setDurationMs] = useState(0);
  const [positionMs, setPositionMs] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (tab !== 'full' || markers.length === 0) return;
    const t = setInterval(() => {
      try {
        if (player.duration > 0) setDurationMs(player.duration * 1000);
        setPositionMs(player.currentTime * 1000);
      } catch {
        // player trocando de vídeo
      }
    }, 500);
    return () => clearInterval(t);
  }, [tab, markers.length, player]);

  const makeBest = async () => {
    setBuilding(true);
    try {
      setBest(await buildHighlights(id, clips));
    } catch (e) {
      Alert.alert('Não deu para montar os melhores momentos', (e as Error).message);
    } finally {
      setBuilding(false);
    }
  };

  const fullAllowed = (game?.pass ?? false) || (plan?.limits.fullVideo ?? false);
  const toGallery = async () => {
    if (!source) return;
    if (tab === 'full' && !fullAllowed) {
      Alert.alert('Jogo inteiro na galeria · Pro', 'No Grátis o vídeo inteiro fica guardado no app.', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Ver planos', onPress: () => router.push('/plans') },
      ]);
      return;
    }
    setBusy(true);
    try {
      await saveToGallery(namedCopy(source, videoTitle));
      Alert.alert('Salvo', 'O vídeo está na galeria, no álbum "Lance".');
    } catch (e) {
      Alert.alert('Não deu para salvar', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeVideos = () =>
    Alert.alert('Apagar o vídeo do jogo?', 'Libera espaço no celular. Os cortes continuam salvos.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: () => {
          deleteGameVideos(id);
          setHasFull(false);
          setBest(null);
        },
      },
    ]);

  const title = game ? game.title || `${game.homeTeam.name} x ${game.awayTeam.name}` : 'Jogo';
  const live = game?.status !== 'ended';
  const videoTitle = tab === 'full' ? title : `${title} - melhores momentos`;

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: title.toUpperCase() }} />
      {game &&
        (editing ? (
          <View style={{ marginBottom: 6 }}>
            <Field label="Nome do jogo e dos vídeos" value={newTitle} onChangeText={setNewTitle} maxLength={80} autoFocus onSubmitEditing={saveTitle} />
            <View style={[styles.row, { gap: 8 }]}>
              <Button title="Salvar" icon="checkmark" style={{ flex: 1 }} onPress={saveTitle} disabled={!newTitle.trim()} />
              <Button title="Cancelar" variant="ghost" style={{ flex: 1 }} onPress={() => setEditing(false)} />
            </View>
          </View>
        ) : (
          <Pressable
            onPress={() => {
              setNewTitle(title);
              setEditing(true);
            }}
            style={[styles.row, { marginBottom: 10 }]}
            accessibilityLabel="Renomear o jogo"
          >
            <Text style={[styles.h2, { flex: 1, marginVertical: 0, fontSize: 20 }]} numberOfLines={2}>
              {title}
            </Text>
            <Icon name="pencil" size={18} color={colors.accent} />
          </Pressable>
        ))}
      {game && (
        <View style={s.scoreRow}>
          <Text style={s.team} numberOfLines={1}>
            {game.homeTeam.name}
          </Text>
          <Text style={s.score}>
            {game.scoreboard.home}
            <Text style={{ color: colors.faint }}> x </Text>
            {game.scoreboard.away}
          </Text>
          <Text style={[s.team, { textAlign: 'right' }]} numberOfLines={1}>
            {game.awayTeam.name}
          </Text>
        </View>
      )}

      <View style={s.tabs}>
        {(
          [
            ['best', `Melhores momentos (${clips.length})`],
            ['full', 'Jogo inteiro'],
          ] as const
        ).map(([k, label]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]}>
            <Text style={[s.tabText, tab === k && { color: colors.accentInk }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={s.player}>
        {source ? (
          <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls contentFit="contain" />
        ) : tab === 'best' ? (
          <View style={s.empty}>
            {clips.length === 0 ? (
              <Text style={s.emptyText}>Sem cortes neste jogo.</Text>
            ) : building ? (
              <>
                <ActivityIndicator color={colors.accent} />
                <Text style={s.emptyText}>Juntando {clips.length} lances…</Text>
              </>
            ) : (
              <Button title={`Montar com ${clips.length} lances`} icon="film-outline" onPress={makeBest} />
            )}
          </View>
        ) : (
          <View style={s.empty}>
            <Icon name="videocam-off-outline" size={28} color={colors.muted} />
            <Text style={s.emptyText}>{live ? 'O vídeo do jogo inteiro fica pronto quando você encerrar a gravação.' : 'O vídeo inteiro deste jogo não está neste celular.'}</Text>
          </View>
        )}
      </View>

      {tab === 'full' && source && markers.length > 0 && (
        <>
          <GameTimeline
            markers={markers}
            durationMs={durationMs}
            positionMs={positionMs}
            onSeek={(ms) => {
              player.currentTime = ms / 1000;
              player.play();
            }}
          />
          {chapters && (
            <Button
              title="Copiar capítulos para o YouTube"
              icon="list-outline"
              variant="text"
              onPress={() =>
                void Clipboard.setStringAsync(chapters).then(() =>
                  Alert.alert('Capítulos copiados', 'Cole na descrição do vídeo da live no YouTube: quem assiste depois pula direto para cada lance.'),
                )
              }
            />
          )}
        </>
      )}

      {source && (
        <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
          <Button
            title="Compartilhar"
            icon="share-social-outline"
            style={{ flex: 1 }}
            onPress={() => void Sharing.shareAsync(namedCopy(source, videoTitle), { mimeType: 'video/mp4', dialogTitle: videoTitle })}
          />
          <Button
            title={tab === 'full' && !fullAllowed ? 'Galeria (Pro)' : 'Galeria'}
            icon="images-outline"
            variant="ghost"
            style={{ flex: 1 }}
            loading={busy}
            onPress={toGallery}
          />
        </View>
      )}
      {tab === 'best' && best && clips.length > 0 && <Button title="Montar de novo com todos os cortes" variant="text" onPress={makeBest} loading={building} />}
      {game && (
        <Button
          title={live ? 'Chamar a torcida (link ao vivo)' : 'Enviar link do jogo'}
          icon="link-outline"
          variant="ghost"
          onPress={() => void shareGame(game, { offline, live })}
          style={{ marginTop: 8 }}
        />
      )}
      {live && game && <Button title="Continuar gravando" icon="videocam" variant="soft" onPress={() => router.push(`/game/${id}/record`)} style={{ marginTop: 8 }} />}

      {clips.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 24, marginBottom: 8 }]}>Cortes</Text>
          {clips.map((c) => (
            <Pressable key={c.id} onPress={() => router.push(`/clip/${c.id}`)} style={({ pressed }) => [s.clip, pressed && { opacity: 0.7 }]}>
              <VideoThumb uri={c.thumbUrl} style={{ width: 96, borderRadius: 4 }} playIcon />
              <Text style={s.clipTitle} numberOfLines={2}>
                {c.title}
              </Text>
              <Icon name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </>
      )}

      {(hasFull || best) && <Button title="Apagar vídeo do jogo (libera espaço)" icon="trash-outline" variant="text" onPress={removeVideos} style={{ marginTop: 16 }} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  team: { flex: 1, color: colors.fg, fontFamily: fonts.heading, fontSize: 18, textTransform: 'uppercase' },
  score: { color: colors.fg, fontFamily: fonts.display, fontSize: 34, includeFontPadding: false },
  tabs: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  tab: { flex: 1, height: 42, borderRadius: 4, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { color: colors.muted, fontFamily: fonts.heading, fontSize: 15, letterSpacing: 0.5, textTransform: 'uppercase' },
  player: { width: '100%', aspectRatio: 16 / 9, borderRadius: 6, overflow: 'hidden', backgroundColor: '#000' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16 },
  emptyText: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, textAlign: 'center' },
  clip: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  clipTitle: { flex: 1, color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 14 },
});
