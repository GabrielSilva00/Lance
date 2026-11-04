import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, formatBRL, type DisplaySettings, type Game, type MyPlan } from '../../../api/client';
import { Icon, ToggleRow, type IconName } from '../../../components/ui';
import { addPoint, elapsedAt, formatClock, nextPeriod, toggleClock } from '../../../lib/scoreboard';
import { CameraPreview } from '../../../native/CameraPreview';
import { isSimulated, LanceCamera } from '../../../native/LanceCamera';
import { offerUpgrade, startCheckout } from '../../../state/checkout';
import { deleteRecording, saveFullRecording } from '../../../state/fullRecording';
import { loadTarget, PLATFORMS, saveTarget, streamUrl, targetReady, type LivePlatform, type LiveTarget } from '../../../state/liveTargets';
import { loadPrefs, savePrefs } from '../../../state/prefs';
import { useSession } from '../../../state/session';
import { useRecorder, type RecentClip } from '../../../state/useRecorder';
import { colors, fonts } from '../../../theme';

const TAGS: ReadonlyArray<{ tag: string; label: string }> = [
  { tag: 'gol', label: 'Gol' },
  { tag: 'defesa', label: 'Defesa' },
  { tag: 'falta', label: 'Falta' },
  { tag: 'jogada', label: 'Jogada' },
];

const BAR = 'rgba(8,9,11,0.82)';
/** Segurar o CORTAR salva um lance mais longo. */
const LONG_SECONDS = 60;
/** "Perdi o lance": de quanto tempo atrás. */
const MISSED = [1, 2, 3, 5, 10];
const LINE = 'rgba(255,255,255,0.14)';

function formatElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const mm = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
  const ss = String(t % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function Record() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [game, setGame] = useState<Game | null>(null);
  const [oriented, setOriented] = useState(false);

  useEffect(() => {
    api
      .myGames()
      .then((r) => setGame(r.games.find((g) => g.id === id) ?? null))
      .catch(() => Alert.alert('Sem conexão', 'Não deu para carregar o jogo.'));
  }, [id]);

  // Trava a tela no formato do jogo antes de ligar a câmera: a rotação do vídeo vem dela.
  useEffect(() => {
    if (!game) return;
    let alive = true;
    const lock = game.orientation === 'portrait' ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.LANDSCAPE;
    ScreenOrientation.lockAsync(lock)
      .catch(() => {})
      .finally(() => alive && setTimeout(() => alive && setOriented(true), 350));
    return () => {
      alive = false;
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [game?.id, game?.orientation]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!game || !oriented) {
    return (
      <View style={[s.root, s.center]}>
        <Icon name={game?.orientation === 'portrait' ? 'phone-portrait-outline' : 'phone-landscape-outline'} size={36} color={colors.muted} />
        <Text style={s.waitText}>{game?.orientation === 'portrait' ? 'SEGURE EM PÉ' : 'DEITE O CELULAR'}</Text>
      </View>
    );
  }
  return <Recorder game={game} />;
}

function Recorder({ game }: { game: Game }) {
  const { channel } = useSession();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [saver, setSaver] = useState(false);
  const [display, setDisplay] = useState<DisplaySettings>(game.display);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [liveSheet, setLiveSheet] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [, force] = useState(0);
  const seconds = channel?.defaultClipSeconds ?? 30;
  const streaming = game.mode === 'live';

  const r = useRecorder(game, { seconds, saverMode: saver, display });
  const toast = useToast();
  const flash = useRef(new Animated.Value(0)).current;

  // destino da live (YouTube, Instagram…) e plano (jogo inteiro na galeria)
  const [platform, setPlatform] = useState<LivePlatform>('youtube');
  const [target, setTarget] = useState<LiveTarget | null>(null);
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [pass, setPass] = useState(game.pass);
  const [volumeCut, setVolumeCut] = useState(true);
  const [missedOpen, setMissedOpen] = useState(false);
  useEffect(() => {
    void loadPrefs().then(async (p) => {
      setVolumeCut(p.volumeCut);
      setPlatform(p.livePlatform);
      setTarget(await loadTarget(p.livePlatform));
    });
  }, []);
  useFocusEffect(
    useCallback(() => {
      api.myPlan().then(setPlan).catch(() => {});
      api
        .myGames()
        .then((res) => setPass(res.games.find((g) => g.id === game.id)?.pass ?? false))
        .catch(() => {});
    }, [game.id]),
  );
  const fullVideoAllowed = pass || (plan?.limits.fullVideo ?? false);

  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);

  // avisos de corte pronto/falho e da live
  const lastState = useRef<string | null>(null);
  useEffect(() => {
    const c = r.recent[0];
    if (!c) return;
    const key = `${c.tapId}:${c.state}`;
    if (key === lastState.current) return;
    lastState.current = key;
    if (c.state === 'pronto') toast.show(`Pronto: ${c.clip?.title ?? 'corte'}`, 'ok');
    if (c.state === 'erro') {
      toast.show(c.error ?? 'Não deu para salvar o corte', 'error');
      if (c.code?.startsWith('LIMIT_')) offerUpgrade(new ApiError(402, c.error ?? 'Limite do plano grátis', c.code, ['game_pass', 'pro_month']), game.id);
    }
  }, [r.recent]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (r.liveMessage) toast.show(r.liveMessage, r.liveState === 'reconnecting' ? 'info' : 'error');
  }, [r.liveMessage]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeDisplay = (d: DisplaySettings) => {
    setDisplay(d);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void api.updateGame(game.id, { display: d }).catch(() => {}), 500);
  };

  const cut = (tag?: string, o?: { seconds?: number; agoMs?: number; via?: string }) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 420, useNativeDriver: true }).start();
    const name = tag ? (TAGS.find((t) => t.tag === tag)?.label ?? 'Lance') : 'Lance';
    const extra = o?.agoMs ? ` (de ${Math.round(o.agoMs / 60_000)} min atrás)` : o?.seconds ? ` (${o.seconds}s)` : '';
    toast.show(`${name} salvo${extra}${o?.via ? ` · ${o.via}` : ''}`, 'info');
    void r.tap(tag, o);
  };

  // Botão de volume ou controle Bluetooth de selfie = CORTAR, com o celular longe da mão.
  const cutRef = useRef(cut);
  cutRef.current = cut;
  useEffect(() => {
    LanceCamera.setVolumeCut?.(volumeCut);
    const sub = volumeCut ? LanceCamera.addListener('onRemoteCut', () => cutRef.current(undefined, { via: 'controle' })) : null;
    return () => {
      sub?.remove();
      LanceCamera.setVolumeCut?.(false);
    };
  }, [volumeCut]);
  const changeVolumeCut = (v: boolean) => {
    setVolumeCut(v);
    void savePrefs({ volumeCut: v });
  };

  const live = r.liveState === 'live';
  const liveBusy = r.liveState === 'connecting' || r.liveState === 'reconnecting';

  const toggleLive = () => {
    if (live || liveBusy) {
      Alert.alert('Encerrar a live?', 'A gravação no celular continua.', [
        { text: 'Continuar ao vivo', style: 'cancel' },
        { text: 'Encerrar live', style: 'destructive', onPress: () => void r.stopLive() },
      ]);
      return;
    }
    // Instagram troca a chave a cada live; sem chave salva, pede antes.
    if (!target || PLATFORMS[platform].keyPerLive || !targetReady(target)) setLiveSheet(true);
    else void goLive(target);
  };

  const goLive = async (t: LiveTarget) => {
    setLiveSheet(false);
    await saveTarget(t);
    setTarget(t);
    try {
      await r.startLive(streamUrl(t));
    } catch (e) {
      toast.show((e as Error).message, 'error');
    }
  };

  const end = async (keepVideo: boolean) => {
    setSaving(keepVideo ? 'Salvando o jogo inteiro na galeria…' : 'Encerrando…');
    try {
      await r.stop();
      if (keepVideo) await saveFullRecording(game.id);
      else deleteRecording(game.id);
      await api.finishGame(game.id).catch(() => {});
      setSaving(null);
      if (keepVideo) Alert.alert('Vídeo salvo', 'O jogo completo está na galeria, no álbum "Lance".');
      router.replace('/channel');
    } catch (e) {
      setSaving(null);
      Alert.alert('Não deu para salvar o vídeo', `${(e as Error).message}\n\nOs pedaços continuam no celular.`);
    }
  };

  const finish = () =>
    Alert.alert('Encerrar gravação?', live ? 'A live também será encerrada.' : 'Os cortes continuam salvos.', [
      { text: 'Continuar', style: 'cancel' },
      { text: 'Descartar vídeo', style: 'destructive', onPress: () => void end(false) },
      fullVideoAllowed
        ? { text: 'Salvar na galeria', onPress: () => void end(true) }
        : {
            text: 'Salvar na galeria (Pro)',
            onPress: () =>
              Alert.alert('Jogo inteiro na galeria', 'Salvar o vídeo completo é do Pro.', [
                { text: 'Agora não', style: 'cancel' },
                { text: `Este jogo (${formatBRL(490)})`, onPress: () => void startCheckout('game_pass', game.id) },
                { text: 'Ver planos', onPress: () => router.push('/plans') },
              ]),
          },
    ]);

  const now = Date.now();
  const warnings = [...(r.cameraError ? [r.cameraError] : []), ...(r.rec?.warnings ?? [])];

  const panel =
    display.scoreboard || display.clock ? (
      <ScoreBug
        game={game}
        display={display}
        score={r.score}
        now={now}
        onScore={(side, d) => r.setScore((x) => addPoint(x, side, d))}
        onClock={() => r.setScore((x) => toggleClock(x, Date.now()))}
        onPeriod={() => r.setScore((x) => nextPeriod(x, Date.now()))}
      />
    ) : null;

  const tags = (vertical: boolean) => (
    <View style={vertical ? { gap: 6 } : s.tagRow}>
      {TAGS.map((t) => (
        <Pressable
          key={t.tag}
          onPress={() => cut(t.tag)}
          style={({ pressed }) => [s.tag, !vertical && { flex: 1 }, pressed && s.pressed]}
          accessibilityLabel={`Cortar: ${t.label}`}
        >
          <Text style={s.tagText}>{t.label}</Text>
        </Pressable>
      ))}
    </View>
  );

  const liveButton = streaming ? (
    LanceCamera.supportsLive ? (
      <Pressable onPress={toggleLive} style={({ pressed }) => [s.liveBtn, (live || liveBusy) && s.liveBtnOn, pressed && s.pressed]}>
        {liveBusy ? <ActivityIndicator size="small" color="#fff" /> : <View style={[s.liveDot, live && { backgroundColor: '#fff' }]} />}
        <Text style={s.liveText}>
          {live ? 'ENCERRAR LIVE' : r.liveState === 'connecting' ? 'CONECTANDO…' : r.liveState === 'reconnecting' ? 'RECONECTANDO…' : 'INICIAR LIVE'}
        </Text>
      </Pressable>
    ) : (
      <Text style={s.note}>Live indisponível neste aparelho</Text>
    )
  ) : null;

  return (
    <View style={s.root}>
      <CameraPreview style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.flash, { opacity: flash }]} />

      <View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}
      >
        {/* topo */}
        <View style={s.row}>
          <RecBadge since={r.recordingSince} now={now} />
          {streaming && (live || liveBusy) && (
            <View style={[s.badge, live && { backgroundColor: colors.rec }]}>
              <Text style={s.badgeText}>{live ? 'AO VIVO' : 'CONECTANDO'}</Text>
              <Text style={[s.badgeText, { opacity: 0.8 }]}>· {PLATFORMS[platform].name.toUpperCase()}</Text>
            </View>
          )}
          {isSimulated && (
            <View style={[s.badge, { backgroundColor: colors.warn }]}>
              <Text style={[s.badgeText, { color: '#111' }]}>SIMULADOR</Text>
            </View>
          )}
          <View style={{ flex: 1 }} />
          <SquareButton icon="play-back" label="Perdi o lance" onPress={() => setMissedOpen(true)} />
          <SquareButton icon="options-outline" label="Ajustes" onPress={() => setSettingsOpen(true)} />
          <SquareButton icon="stop" label="Encerrar" danger onPress={finish} />
        </View>

        <Toast msg={toast.msg} y={toast.y} />

        {warnings.length > 0 && (
          <View style={s.warnings}>
            {warnings.map((w) => (
              <Text key={w} style={s.warnText}>
                {w}
              </Text>
            ))}
            {r.rec?.suggestSaver && !saver && (
              <Pressable onPress={() => setSaver(true)}>
                <Text style={[s.warnText, { textDecorationLine: 'underline', fontFamily: fonts.bodyBold }]}>Ativar modo economia</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={{ flex: 1 }} pointerEvents="none" />

        {landscape ? (
          <View style={[s.row, { alignItems: 'flex-end', gap: 12, marginRight: 270 }]} pointerEvents="box-none">
            {panel && <View style={{ width: 300 }}>{panel}</View>}
            <View style={{ flex: 1, justifyContent: 'flex-end' }}>
              <RecentStrip items={r.recent} />
            </View>
          </View>
        ) : (
          <View style={{ gap: 10 }} pointerEvents="box-none">
            <RecentStrip items={r.recent} />
            <View style={[s.row, { alignItems: 'flex-end', gap: 12, justifyContent: panel ? 'flex-start' : 'center' }]}>
              {panel && <View style={{ flex: 1 }}>{panel}</View>}
              <CutButton seconds={seconds} onPress={() => cut()} onLongPress={() => cut(undefined, { seconds: LONG_SECONDS })} size={panel ? 120 : 148} />
            </View>
            {tags(false)}
            {liveButton}
          </View>
        )}
      </View>

      {landscape && (
        <View pointerEvents="box-none" style={[s.rightColumn, { right: insets.right + 12, top: insets.top + 62, bottom: insets.bottom + 10 }]}>
          {tags(true)}
          <View style={{ alignItems: 'center', gap: 10 }}>
            <CutButton seconds={seconds} onPress={() => cut()} onLongPress={() => cut(undefined, { seconds: LONG_SECONDS })} size={146} />
            {liveButton}
          </View>
        </View>
      )}

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        display={display}
        onDisplay={changeDisplay}
        saver={saver}
        onSaver={setSaver}
        volumeCut={volumeCut}
        onVolumeCut={changeVolumeCut}
        game={game}
        seconds={seconds}
        bufferedMs={r.bufferedMs}
        platform={platform}
        onEditLive={() => {
          setSettingsOpen(false);
          setLiveSheet(true);
        }}
      />

      <MissedSheet
        open={missedOpen}
        recordedMs={r.recordingSince ? now - r.recordingSince : 0}
        seconds={seconds}
        onClose={() => setMissedOpen(false)}
        onPick={(agoMs) => {
          setMissedOpen(false);
          cut(undefined, { agoMs });
        }}
      />

      <LiveSheet
        open={liveSheet}
        platform={platform}
        initial={target}
        onPlatform={async (p) => {
          setPlatform(p);
          setTarget(await loadTarget(p));
        }}
        onClose={() => setLiveSheet(false)}
        onStart={goLive}
      />

      {saving && (
        <View style={[StyleSheet.absoluteFill, s.saving]}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={s.savingText}>{saving}</Text>
          <Text style={s.savingHint}>Não feche o app.</Text>
        </View>
      )}
    </View>
  );
}

// ---------- peças da tela ----------

function RecBadge(p: { since: number | null; now: number }) {
  const blink = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.15, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [blink]);
  return (
    <View style={s.badge}>
      <Animated.View style={[s.recDot, { opacity: blink }]} />
      <Text style={s.badgeText}>REC</Text>
      {p.since != null && <Text style={[s.badgeText, { fontFamily: fonts.heading, letterSpacing: 0.5 }]}>{formatElapsed(p.now - p.since)}</Text>}
    </View>
  );
}

function SquareButton(p: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={p.onPress} accessibilityLabel={p.label} style={({ pressed }) => [s.square, p.danger && { backgroundColor: colors.rec, borderColor: colors.rec }, pressed && s.pressed]}>
      <Icon name={p.icon} size={p.danger ? 16 : 20} color="#fff" />
    </Pressable>
  );
}

function CutButton(p: { seconds: number; onPress: () => void; onLongPress: () => void; size: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  const press = (to: number) => Animated.spring(scale, { toValue: to, useNativeDriver: true, speed: 40, bounciness: 8 }).start();
  return (
    <Pressable onPressIn={() => press(0.92)} onPressOut={() => press(1)} onPress={p.onPress}
      onLongPress={p.onLongPress}
      delayLongPress={450}
      accessibilityRole="button"
      accessibilityLabel={`Salvar os últimos ${p.seconds} segundos. Segure para ${LONG_SECONDS} segundos`}
    >
      <Animated.View style={[s.cutRing, { width: p.size, height: p.size, borderRadius: p.size / 2, transform: [{ scale }] }]}>
        <View style={[s.cutInner, { borderRadius: p.size / 2 }]}>
          <Text style={[s.cutText, p.size < 130 && { fontSize: 24 }]}>CORTAR</Text>
          <Text style={s.cutSub}>{p.seconds}s</Text>
          <Text style={s.cutHint}>SEGURE: {LONG_SECONDS}s</Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/** Placar no estilo de transmissão: faixa da cor do time, nome e número. */
function ScoreBug(p: {
  game: Game;
  display: DisplaySettings;
  score: ReturnType<typeof useRecorder>['score'];
  now: number;
  onScore: (side: 'home' | 'away', d: 1 | -1) => void;
  onClock: () => void;
  onPeriod: () => void;
}) {
  return (
    <View style={s.bug}>
      {p.display.scoreboard && (
        <>
          <TeamRow name={p.game.homeTeam.name} color={p.game.homeTeam.color} value={p.score.home} onMinus={() => p.onScore('home', -1)} onPlus={() => p.onScore('home', 1)} />
          <View style={s.bugLine} />
          <TeamRow name={p.game.awayTeam.name} color={p.game.awayTeam.color} value={p.score.away} onMinus={() => p.onScore('away', -1)} onPlus={() => p.onScore('away', 1)} />
        </>
      )}
      {p.display.clock && (
        <View style={[s.clockRow, p.display.scoreboard && { borderTopWidth: 1, borderTopColor: LINE }]}>
          <Pressable onPress={p.onClock} style={({ pressed }) => [s.clockBtn, p.score.clockRunning && { backgroundColor: colors.accent }, pressed && s.pressed]}>
            <Icon name={p.score.clockRunning ? 'pause' : 'play'} size={14} color={p.score.clockRunning ? colors.accentInk : '#fff'} />
            <Text style={[s.clockText, p.score.clockRunning && { color: colors.accentInk }]}>{formatClock(elapsedAt(p.score, p.now))}</Text>
          </Pressable>
          <Pressable onPress={p.onPeriod} style={({ pressed }) => [s.periodBtn, pressed && s.pressed]} accessibilityLabel="Próximo tempo">
            <Text style={s.clockText}>{p.score.period}ºT</Text>
            <Icon name="play-skip-forward" size={12} color="#fff" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

function TeamRow(p: { name: string; color?: string; value: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={s.teamRow}>
      <View style={[s.teamBar, { backgroundColor: p.color ?? colors.muted }]} />
      <Text numberOfLines={1} style={s.teamName}>
        {p.name}
      </Text>
      <Pressable onPress={p.onMinus} style={({ pressed }) => [s.minus, pressed && s.pressed]} accessibilityLabel={`Tirar ponto de ${p.name}`} hitSlop={6}>
        <Text style={s.minusText}>−</Text>
      </Pressable>
      <Text style={s.scoreNum}>{p.value}</Text>
      <Pressable onPress={p.onPlus} style={({ pressed }) => [s.plus, pressed && s.pressed]} accessibilityLabel={`Ponto para ${p.name}`}>
        <Text style={s.plusText}>+</Text>
      </Pressable>
    </View>
  );
}

function RecentStrip({ items }: { items: RecentClip[] }) {
  if (items.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flexGrow: 0 }}>
      {items.map((c) => (
        <Pressable
          key={c.tapId}
          disabled={c.state !== 'pronto' && !c.localUri && c.state !== 'erro'}
          onPress={() => {
            if (c.state === 'pronto' && c.clip) router.push(`/clip/${c.clip.id}`);
            else if (c.localUri) void Sharing.shareAsync(c.localUri, { mimeType: 'video/mp4' });
            else if (c.error) Alert.alert('Corte não salvo', c.error);
          }}
          style={({ pressed }) => [s.clipCard, c.state === 'pronto' && { borderLeftColor: colors.accent }, c.state === 'erro' && { borderLeftColor: colors.rec }, pressed && s.pressed]}
        >
          {(c.state === 'salvando' || c.state === 'enviando') && <ActivityIndicator size="small" color="#fff" />}
          <View style={{ flexShrink: 1 }}>
            <Text style={s.clipTitle} numberOfLines={1}>
              {c.clip?.title ?? (c.state === 'erro' ? 'Corte falhou' : 'Salvando…')}
            </Text>
            <Text style={s.clipState}>{c.state === 'pronto' ? 'TOQUE PARA VER' : c.state === 'erro' ? 'TOQUE PARA DETALHES' : c.state === 'enviando' ? 'ENVIANDO' : 'PREPARANDO'}</Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function SettingsSheet(p: {
  open: boolean;
  onClose: () => void;
  display: DisplaySettings;
  onDisplay: (d: DisplaySettings) => void;
  saver: boolean;
  onSaver: (v: boolean) => void;
  game: Game;
  seconds: number;
  bufferedMs: number;
  platform: LivePlatform;
  onEditLive: () => void;
  volumeCut: boolean;
  onVolumeCut: (v: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.scrim} onPress={p.onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView>
          <Text style={s.sheetTitle}>NO VÍDEO</Text>
          <Text style={s.sheetHint}>Vale para a gravação, a live e os cortes.</Text>
          <ToggleRow title="Placar" hint="Times e gols" value={p.display.scoreboard} onChange={(v) => p.onDisplay({ ...p.display, scoreboard: v })} />
          <ToggleRow title="Tempo de jogo" hint="Cronômetro e período" value={p.display.clock} onChange={(v) => p.onDisplay({ ...p.display, clock: v })} />
          <Text style={[s.sheetTitle, { marginTop: 18 }]}>GRAVAÇÃO</Text>
          <ToggleRow title="Modo economia" hint="Menos resolução: esquenta menos" value={p.saver} onChange={p.onSaver} />
          <ToggleRow
            title="Botão de volume corta"
            hint="Também funciona com controle Bluetooth de selfie: corte de longe, sem tocar na tela"
            value={p.volumeCut}
            onChange={p.onVolumeCut}
          />
          <Text style={s.infoText}>
            {p.game.orientation === 'portrait' ? 'Em pé' : 'Deitado'} · cortes de {p.seconds}s · {formatElapsed(p.bufferedMs)} no celular
          </Text>
          {p.game.mode === 'live' && (
            <>
              <Text style={[s.sheetTitle, { marginTop: 18 }]}>LIVE</Text>
              <Pressable onPress={p.onEditLive} style={s.liveRow}>
                <Text style={s.liveRowText}>Transmitir para {PLATFORMS[p.platform].name}</Text>
                <Text style={[s.liveRowText, { color: colors.accent }]}>TROCAR</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
        <Pressable style={({ pressed }) => [s.sheetBtn, pressed && s.pressed]} onPress={p.onClose}>
          <Text style={s.sheetBtnText}>PRONTO</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

/** Destino da live: plataforma, endereço e chave (Instagram: chave nova a cada live). */
function LiveSheet(p: {
  open: boolean;
  platform: LivePlatform;
  initial: LiveTarget | null;
  onPlatform: (p: LivePlatform) => void;
  onClose: () => void;
  onStart: (t: LiveTarget) => void;
}) {
  const insets = useSafeAreaInsets();
  const info = PLATFORMS[p.platform];
  const [url, setUrl] = useState(p.initial?.url ?? info.defaultUrl);
  const [key, setKey] = useState(p.initial?.key ?? '');
  useEffect(() => {
    setUrl(p.initial?.url || info.defaultUrl);
    setKey(info.keyPerLive ? '' : (p.initial?.key ?? ''));
  }, [p.initial, p.platform, p.open]); // eslint-disable-line react-hooks/exhaustive-deps
  const t: LiveTarget = { platform: p.platform, url, key };
  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.scrim} onPress={p.onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <Text style={s.sheetTitle}>TRANSMITIR PARA</Text>
          <View style={[s.row, { flexWrap: 'wrap', marginVertical: 10 }]}>
            {(Object.keys(PLATFORMS) as LivePlatform[]).map((id) => (
              <Pressable key={id} onPress={() => p.onPlatform(id)} style={[s.platform, id === p.platform && { borderColor: colors.accent, backgroundColor: colors.surface2 }]}>
                <Text style={[s.platformText, id === p.platform && { color: colors.fg }]}>{PLATFORMS[id].name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.sheetHint}>{info.help}</Text>
          <Pressable
            onPress={() => {
              p.onClose();
              router.push({ pathname: '/live-help', params: { platform: p.platform } });
            }}
            style={{ paddingVertical: 6 }}
          >
            <Text style={[s.platformText, { color: colors.accent }]}>VER PASSO A PASSO →</Text>
          </Pressable>
          {(info.urlRequired || p.platform === 'custom') && (
            <>
              <Text style={s.inputLabel}>ENDEREÇO DO SERVIDOR</Text>
              <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} placeholder="rtmps://…" placeholderTextColor={colors.faint} style={s.input} />
            </>
          )}
          <Text style={s.inputLabel}>CHAVE DE TRANSMISSÃO</Text>
          <TextInput value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="cole aqui" placeholderTextColor={colors.faint} style={s.input} />
        </ScrollView>
        <Pressable disabled={!targetReady(t)} style={({ pressed }) => [s.sheetBtn, { backgroundColor: colors.rec }, !targetReady(t) && { opacity: 0.4 }, pressed && s.pressed]} onPress={() => p.onStart(t)}>
          <Text style={[s.sheetBtnText, { color: '#fff' }]}>● INICIAR LIVE</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

/** Perdi o lance: corta um momento que já passou (a gravação inteira fica no celular). */
function MissedSheet(p: { open: boolean; recordedMs: number; seconds: number; onClose: () => void; onPick: (agoMs: number) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.scrim} onPress={p.onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <Text style={s.sheetTitle}>PERDI O LANCE</Text>
        <Text style={s.sheetHint}>Esqueceu de apertar? Diga há quanto tempo foi e o Lance corta {p.seconds}s daquele momento.</Text>
        <View style={[s.row, { flexWrap: 'wrap', marginTop: 4 }]}>
          {MISSED.map((min) => {
            const ok = p.recordedMs >= min * 60_000;
            return (
              <Pressable key={min} disabled={!ok} onPress={() => p.onPick(min * 60_000)} style={({ pressed }) => [s.missed, !ok && { opacity: 0.3 }, pressed && s.pressed]}>
                <Text style={s.missedNum}>{min}</Text>
                <Text style={s.missedUnit}>MIN ATRÁS</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

type ToastMsg = { text: string; tone: 'ok' | 'info' | 'error' };

function useToast() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const y = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (text: string, tone: ToastMsg['tone']) => {
    setMsg({ text, tone });
    y.setValue(0);
    Animated.spring(y, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 2600);
  };
  return { show, msg, y };
}

function Toast(p: { msg: ToastMsg | null; y: Animated.Value }) {
  if (!p.msg) return null;
  const { tone, text } = p.msg;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        s.toast,
        { borderLeftColor: tone === 'ok' ? colors.accent : tone === 'error' ? colors.rec : '#fff' },
        { opacity: p.y, transform: [{ translateY: p.y.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }] },
      ]}
    >
      <Text style={s.toastText} numberOfLines={2}>
        {text}
      </Text>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  waitText: { color: colors.fg, fontFamily: fonts.heading, fontSize: 22, letterSpacing: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pressed: { opacity: 0.7 },
  flash: { borderWidth: 6, borderColor: colors.accent },

  badge: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: BAR, height: 36, paddingHorizontal: 11, borderRadius: 4 },
  badgeText: { color: '#fff', fontFamily: fonts.heading, fontSize: 16, letterSpacing: 1.2 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.rec },
  square: { width: 44, height: 44, borderRadius: 4, backgroundColor: BAR, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: LINE },

  toast: { alignSelf: 'center', marginTop: 10, backgroundColor: 'rgba(8,9,11,0.92)', borderRadius: 4, paddingHorizontal: 14, paddingVertical: 10, borderLeftWidth: 4, maxWidth: '80%' },
  toastText: { color: '#fff', fontFamily: fonts.bodyBold, fontSize: 14 },

  warnings: { marginTop: 10, alignSelf: 'flex-start', maxWidth: '55%', backgroundColor: 'rgba(30,18,4,0.9)', borderRadius: 4, padding: 10, borderLeftWidth: 4, borderLeftColor: colors.warn },
  warnText: { color: '#fde68a', fontFamily: fonts.bodyMedium, fontSize: 13, marginVertical: 1 },

  bug: { backgroundColor: BAR, borderRadius: 4, overflow: 'hidden' },
  bugLine: { height: 1, backgroundColor: LINE },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 8, height: 54 },
  teamBar: { width: 6, alignSelf: 'stretch' },
  teamName: { color: '#fff', flex: 1, fontFamily: fonts.heading, fontSize: 19, letterSpacing: 0.4, textTransform: 'uppercase' },
  scoreNum: { color: '#fff', fontFamily: fonts.display, fontSize: 34, minWidth: 36, textAlign: 'center', includeFontPadding: false },
  minus: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  minusText: { color: colors.muted, fontFamily: fonts.heading, fontSize: 26 },
  plus: { width: 44, height: 40, borderRadius: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  plusText: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 28, lineHeight: 30 },
  clockRow: { flexDirection: 'row', gap: 6, padding: 6 },
  clockBtn: { flex: 1.4, flexDirection: 'row', gap: 6, height: 40, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  periodBtn: { flex: 1, flexDirection: 'row', gap: 6, height: 40, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  clockText: { color: '#fff', fontFamily: fonts.heading, fontSize: 19, letterSpacing: 0.6 },

  cutRing: { padding: 5, backgroundColor: '#fff' },
  cutInner: { flex: 1, backgroundColor: colors.rec, alignItems: 'center', justifyContent: 'center' },
  cutText: { color: '#fff', fontFamily: fonts.display, fontSize: 30, includeFontPadding: false },
  cutSub: { color: 'rgba(255,255,255,0.9)', fontFamily: fonts.heading, fontSize: 15, letterSpacing: 1 },

  cutHint: { color: 'rgba(255,255,255,0.75)', fontFamily: fonts.label, fontSize: 10, letterSpacing: 1, marginTop: 1 },
  rightColumn: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 12 },
  tagRow: { flexDirection: 'row', gap: 6 },
  tag: { backgroundColor: BAR, minWidth: 88, height: 42, borderRadius: 4, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: LINE },
  tagText: { color: '#fff', fontFamily: fonts.heading, fontSize: 17, letterSpacing: 1, textTransform: 'uppercase' },

  liveBtn: { flexDirection: 'row', gap: 8, backgroundColor: BAR, height: 42, borderRadius: 4, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.rec },
  liveBtnOn: { backgroundColor: colors.rec },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.rec },
  liveText: { color: '#fff', fontFamily: fonts.heading, fontSize: 16, letterSpacing: 1.2 },
  note: { color: colors.muted, backgroundColor: BAR, padding: 8, borderRadius: 4, textAlign: 'center', fontFamily: fonts.body, fontSize: 12, overflow: 'hidden' },

  clipCard: { justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: BAR, borderRadius: 4, paddingHorizontal: 12, height: 50, borderLeftWidth: 4, borderLeftColor: LINE, maxWidth: 300 },
  clipTitle: { color: '#fff', fontFamily: fonts.bodyBold, fontSize: 13 },
  clipState: { color: colors.muted, fontFamily: fonts.label, fontSize: 11, letterSpacing: 1 },

  saving: { backgroundColor: 'rgba(0,0,0,0.86)', alignItems: 'center', justifyContent: 'center', gap: 12 },
  savingText: { color: '#fff', fontFamily: fonts.heading, fontSize: 20 },
  savingHint: { color: colors.muted, fontFamily: fonts.body },

  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.55)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 10, borderTopRightRadius: 10, padding: 20, maxHeight: '88%', borderTopWidth: 3, borderTopColor: colors.accent },
  sheetTitle: { color: colors.fg, fontFamily: fonts.heading, fontSize: 18, letterSpacing: 1.6 },
  sheetHint: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, marginVertical: 8, lineHeight: 20 },
  infoText: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, paddingVertical: 12 },
  liveRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  liveRowText: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.8 },
  platform: { paddingHorizontal: 14, height: 42, borderRadius: 4, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', marginRight: 6, marginBottom: 6 },
  platformText: { color: colors.muted, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.6 },
  inputLabel: { color: colors.muted, fontFamily: fonts.label, fontSize: 13, letterSpacing: 1.2, marginTop: 12, marginBottom: 6 },
  input: { minHeight: 52, borderRadius: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 16, paddingHorizontal: 12 },
  missed: { width: 92, height: 78, borderRadius: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginRight: 8, marginBottom: 8 },
  missedNum: { color: colors.fg, fontFamily: fonts.display, fontSize: 32, includeFontPadding: false },
  missedUnit: { color: colors.muted, fontFamily: fonts.label, fontSize: 11, letterSpacing: 1 },
  sheetBtn: { marginTop: 12, backgroundColor: colors.accent, borderRadius: 4, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  sheetBtnText: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 20, letterSpacing: 1.4 },
});
