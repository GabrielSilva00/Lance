import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, type Game } from '../../../api/client';
import { addPoint, elapsedAt, formatClock, nextPeriod, toggleClock } from '../../../lib/scoreboard';
import { CameraPreview } from '../../../native/CameraPreview';
import * as Sharing from 'expo-sharing';
import { isSimulated, LanceCamera } from '../../../native/LanceCamera';
import { useSession } from '../../../state/session';
import { useRecorder } from '../../../state/useRecorder';
import { colors, touch } from '../../../theme';

const TAGS = [
  ['gol', 'Gol'],
  ['defesa', 'Defesa'],
  ['falta', 'Falta'],
  ['jogada', 'Jogada'],
] as const;

const LIVE_LABEL = { idle: 'Fora do ar', connecting: 'Conectando…', live: '● AO VIVO', reconnecting: 'Reconectando…', stopped: 'Live parada' };

export default function Record() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { channel } = useSession();
  const insets = useSafeAreaInsets();
  const [game, setGame] = useState<Game | null>(null);
  const [saver, setSaver] = useState(false);
  const [, force] = useState(0);
  const seconds = channel?.defaultClipSeconds ?? 30;

  useEffect(() => {
    // /v1/me/games traz os dados de ingestão (só para o dono).
    api
      .myGames()
      .then((r) => setGame(r.games.find((g) => g.id === id) ?? null))
      .catch(() => Alert.alert('Sem conexão', 'Não deu para carregar o jogo.'));
  }, [id]);

  const r = useRecorder(game, { seconds, saverMode: saver });

  // atualiza o cronômetro na tela
  useEffect(() => {
    if (!r.score.clockRunning) return;
    const t = setInterval(() => force((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [r.score.clockRunning]);

  const finish = () =>
    Alert.alert('Encerrar jogo?', 'A gravação no celular é finalizada e a live sai do ar.', [
      { text: 'Continuar gravando', style: 'cancel' },
      {
        text: 'Encerrar',
        style: 'destructive',
        onPress: async () => {
          await r.stopLive();
          if (game) await api.finishGame(game.id).catch(() => {});
          router.replace('/channel');
        },
      },
    ]);

  const live = r.liveState === 'live' || r.liveState === 'connecting' || r.liveState === 'reconnecting';
  const now = Date.now();

  return (
    <View style={[s.root, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      <CameraPreview style={StyleSheet.absoluteFill} />

      {/* topo: status */}
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Text style={[s.badge, r.liveState === 'live' && { backgroundColor: colors.live }]}>{LIVE_LABEL[r.liveState]}</Text>
        {r.rec && <Text style={s.badge}>Internet {r.rec.connection}</Text>}
        <Text style={s.badge}>Buffer {Math.floor(r.bufferedMs / 1000)}s</Text>
        {isSimulated && <Text style={[s.badge, { backgroundColor: colors.warn }]}>simulador</Text>}
        <View style={{ flex: 1 }} />
        <Pressable onPress={finish} style={s.close} accessibilityLabel="Encerrar jogo">
          <Text style={s.closeText}>Encerrar</Text>
        </Pressable>
      </View>

      {/* avisos / checklist */}
      {(r.cameraError || (r.rec && r.rec.warnings.length > 0)) && (
        <View style={s.warnings}>
          {r.cameraError && <Text style={s.warnText}>⚠ {r.cameraError}</Text>}
          {r.rec?.warnings.map((w) => (
            <Text key={w} style={s.warnText}>
              ⚠ {w}
            </Text>
          ))}
          {r.rec?.suggestSaver && !saver && (
            <Pressable onPress={() => setSaver(true)}>
              <Text style={[s.warnText, { textDecorationLine: 'underline' }]}>Ativar modo economia</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* esquerda: placar */}
      {game && (
        <View style={s.scorePanel}>
          <ScoreRow name={game.homeTeam.name} value={r.score.home} onPlus={() => r.setScore((x) => addPoint(x, 'home', 1))} onMinus={() => r.setScore((x) => addPoint(x, 'home', -1))} />
          <ScoreRow name={game.awayTeam.name} value={r.score.away} onPlus={() => r.setScore((x) => addPoint(x, 'away', 1))} onMinus={() => r.setScore((x) => addPoint(x, 'away', -1))} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Pressable style={s.smallBtn} onPress={() => r.setScore((x) => toggleClock(x, Date.now()))}>
              <Text style={s.smallText}>
                {r.score.clockRunning ? '⏸' : '▶'} {formatClock(elapsedAt(r.score, now))}
              </Text>
            </Pressable>
            <Pressable style={s.smallBtn} onPress={() => r.setScore((x) => nextPeriod(x, Date.now()))}>
              <Text style={s.smallText}>{r.score.period}ºT ›</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* direita: o botão */}
      <View style={[s.right, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Salvar os últimos ${seconds} segundos`}
          onPress={() => r.tap()}
          style={({ pressed }) => [s.cut, pressed && { transform: [{ scale: 0.94 }] }]}
        >
          <Text style={s.cutText}>CORTAR</Text>
          <Text style={s.cutSub}>últimos {seconds}s</Text>
        </Pressable>
        <View style={s.tags}>
          {TAGS.map(([tag, label]) => (
            <Pressable key={tag} style={s.tag} onPress={() => r.tap(tag)}>
              <Text style={s.smallText}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {LanceCamera.supportsLive ? (
          <Pressable style={[s.liveBtn, live && { backgroundColor: '#374151' }]} onPress={() => (live ? r.stopLive() : r.startLive())}>
            <Text style={s.smallText}>{live ? 'Parar live' : 'Iniciar live'}</Text>
          </Pressable>
        ) : (
          <Text style={s.note}>Live em breve. Os cortes saem do celular.</Text>
        )}
      </View>

      {/* base: cortes recentes */}
      <ScrollView horizontal style={[s.recent, { bottom: insets.bottom + 8 }]} contentContainerStyle={{ gap: 8 }}>
        {r.recent.map((c) => (
          <Pressable
            key={c.tapId}
            disabled={c.state !== 'pronto' && !c.localUri && c.state !== 'erro'}
            onPress={() => {
              if (c.state === 'pronto' && c.clip) router.push(`/clip/${c.clip.id}`);
              // Ainda enviando (ou sem internet): o arquivo já está no celular.
              else if (c.localUri) void Sharing.shareAsync(c.localUri, { mimeType: 'video/mp4' });
              else if (c.error) Alert.alert('Corte não salvo', c.error);
            }}
            style={[s.chip, c.state === 'pronto' && { borderColor: colors.accent }, c.state === 'erro' && { borderColor: colors.live }]}
          >
            <Text style={s.chipText}>
              {c.state === 'pronto' ? '✓ ' : c.state === 'erro' ? '✕ ' : '… '}
              {c.clip?.title ?? 'salvando corte'}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function ScoreRow(p: { name: string; value: number; onPlus: () => void; onMinus: () => void }) {
  return (
    <View style={s.scoreRow}>
      <Pressable style={s.minus} onPress={p.onMinus} accessibilityLabel={`Tirar ponto de ${p.name}`}>
        <Text style={s.smallText}>−</Text>
      </Pressable>
      <Text numberOfLines={1} style={s.teamName}>
        {p.name}
      </Text>
      <Text style={s.scoreNum}>{p.value}</Text>
      <Pressable style={s.plus} onPress={p.onPlus} accessibilityLabel={`Ponto para ${p.name}`}>
        <Text style={[s.smallText, { color: colors.accentFg }]}>+</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, alignItems: 'center' },
  badge: { color: colors.fg, backgroundColor: 'rgba(0,0,0,.6)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, fontWeight: '700', overflow: 'hidden' },
  close: { backgroundColor: 'rgba(0,0,0,.6)', paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: 10 },
  closeText: { color: colors.fg, fontWeight: '700' },
  warnings: { position: 'absolute', top: 64, left: 12, right: 220, backgroundColor: 'rgba(120,53,15,.85)', borderRadius: 10, padding: 8 },
  warnText: { color: '#fff', fontWeight: '600', marginVertical: 2 },
  scorePanel: { position: 'absolute', left: 12, bottom: 64, backgroundColor: 'rgba(0,0,0,.65)', borderRadius: 14, padding: 8, gap: 6, width: 260 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teamName: { color: colors.fg, flex: 1, fontWeight: '700', fontSize: 16 },
  scoreNum: { color: colors.fg, fontSize: 28, fontWeight: '900', minWidth: 36, textAlign: 'center' },
  plus: { backgroundColor: colors.accent, width: touch.min, height: touch.min, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  minus: { borderWidth: 2, borderColor: colors.border, width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  smallBtn: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  smallText: { color: colors.fg, fontWeight: '800', fontSize: 18 },
  right: { position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', width: 196 },
  cut: { width: 168, height: 168, borderRadius: 84, backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: '#fff' },
  cutText: { color: '#fff', fontSize: 28, fontWeight: '900' },
  cutSub: { color: '#fff', fontSize: 14, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10, justifyContent: 'center' },
  tag: { backgroundColor: 'rgba(0,0,0,.65)', paddingHorizontal: 10, minHeight: 44, borderRadius: 10, justifyContent: 'center' },
  liveBtn: { marginTop: 10, backgroundColor: colors.live, minHeight: touch.min, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  recent: { position: 'absolute', left: 284, right: 220, maxHeight: 48 },
  chip: { borderWidth: 2, borderColor: colors.border, backgroundColor: 'rgba(0,0,0,.7)', borderRadius: 10, paddingHorizontal: 10, justifyContent: 'center', minHeight: 44 },
  chipText: { color: colors.fg, fontWeight: '600' },
  note: { color: '#fff', backgroundColor: 'rgba(0,0,0,.6)', marginTop: 10, padding: 8, borderRadius: 8, textAlign: 'center', fontSize: 12 },
});
