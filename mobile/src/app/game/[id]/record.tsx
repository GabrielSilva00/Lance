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
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, formatBRL, type DisplaySettings, type Game, type MyPlan } from '../../../api/client';
import { Icon, ToggleRow, type IconName } from '../../../components/ui';
import { addPoint, elapsedAt, formatClock, nextPeriod, toggleClock } from '../../../lib/scoreboard';
import { CameraPreview } from '../../../native/CameraPreview';
import { isSimulated, LanceCamera } from '../../../native/LanceCamera';
import { deleteRecording, saveFullRecording } from '../../../state/fullRecording';
import { offerUpgrade, startCheckout } from '../../../state/checkout';
import { useSession } from '../../../state/session';
import { useRecorder, type RecentClip } from '../../../state/useRecorder';
import { colors } from '../../../theme';

const TAGS: ReadonlyArray<{ tag: string; label: string; icon: IconName }> = [
  { tag: 'gol', label: 'Gol', icon: 'football' },
  { tag: 'defesa', label: 'Defesa', icon: 'hand-left' },
  { tag: 'falta', label: 'Falta', icon: 'alert-circle' },
  { tag: 'jogada', label: 'Jogada', icon: 'flash' },
];

const GLASS = 'rgba(8,11,16,0.74)';
const LINE = 'rgba(255,255,255,0.12)';

function formatElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function Record() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [game, setGame] = useState<Game | null>(null);
  const [oriented, setOriented] = useState(false);

  useEffect(() => {
    // /v1/me/games traz os dados de ingestão (só para o dono).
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
        <Icon name={game?.orientation === 'portrait' ? 'phone-portrait-outline' : 'phone-landscape-outline'} size={40} color={colors.muted} />
        <Text style={s.waitText}>{game?.orientation === 'portrait' ? 'Segure o celular em pé' : 'Deite o celular'}</Text>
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
  const [saving, setSaving] = useState<string | null>(null);
  const [, force] = useState(0);
  const seconds = channel?.defaultClipSeconds ?? 30;
  const streaming = game.mode === 'live';

  const r = useRecorder(game, { seconds, saverMode: saver, display });

  // Plano e "jogo avulso" (recarrega ao voltar da tela do Pix).
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [pass, setPass] = useState(game.pass);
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
  const toast = useToast();
  const flash = useRef(new Animated.Value(0)).current;

  // relógio da tela (REC e cronômetro do jogo)
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);

  // avisa quando um corte fica pronto ou falha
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

  // Salva a escolha no servidor (página de quem assiste e títulos dos cortes seguem).
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeDisplay = (d: DisplaySettings) => {
    setDisplay(d);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void api.updateGame(game.id, { display: d }).catch(() => {}), 500);
  };

  const cut = (tag?: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 450, useNativeDriver: true }).start();
    toast.show(tag ? `${TAGS.find((t) => t.tag === tag)?.label ?? 'Lance'} salvo · enviando` : 'Lance salvo · enviando', 'info');
    void r.tap(tag);
  };

  const end = async (keepVideo: boolean) => {
    setSaving(keepVideo ? 'Salvando o jogo inteiro na galeria…' : 'Encerrando…');
    try {
      await r.stop();
      if (keepVideo) {
        await saveFullRecording(game.id);
      } else {
        deleteRecording(game.id);
      }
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
    Alert.alert('Encerrar gravação?', 'Os cortes já feitos continuam no seu canal.', [
      { text: 'Continuar', style: 'cancel' },
      { text: 'Descartar vídeo', style: 'destructive', onPress: () => void end(false) },
      fullVideoAllowed
        ? { text: 'Salvar na galeria', onPress: () => void end(true) }
        : {
            text: 'Salvar na galeria (Pro)',
            onPress: () =>
              Alert.alert('Jogo inteiro na galeria', 'Salvar o vídeo completo do jogo é do Pro. Libere só este jogo ou assine.', [
                { text: 'Agora não', style: 'cancel' },
                { text: `Este jogo (${formatBRL(490)})`, onPress: () => void startCheckout('game_pass', game.id) },
                { text: 'Ver planos', onPress: () => router.push('/plans') },
              ]),
          },
    ]);

  const now = Date.now();
  const warnings = [...(r.cameraError ? [r.cameraError] : []), ...(r.rec?.warnings ?? [])];
  const live = r.liveState === 'live';

  const panel =
    display.scoreboard || display.clock ? (
      <ScorePanel
        game={game}
        display={display}
        score={r.score}
        now={now}
        compact={!landscape}
        onScore={(side, d) => r.setScore((x) => addPoint(x, side, d))}
        onClock={() => r.setScore((x) => toggleClock(x, Date.now()))}
        onPeriod={() => r.setScore((x) => nextPeriod(x, Date.now()))}
      />
    ) : null;

  const tags = (
    <View style={s.tagRow}>
      {TAGS.map((t) => (
        <Pressable
          key={t.tag}
          onPress={() => cut(t.tag)}
          style={({ pressed }) => [s.tag, { flex: 1, minWidth: 0 }, pressed && s.pressed]}
          accessibilityLabel={`Cortar: ${t.label}`}
        >
          <Icon name={t.icon} size={16} color="#fff" />
          <Text style={s.tagText}>{t.label}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <View style={s.root}>
      <CameraPreview style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.flash, { opacity: flash }]} />

      <View
        pointerEvents="box-none"
        style={[
          StyleSheet.absoluteFill,
          { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 },
        ]}
      >
        {/* topo */}
        <View style={s.row}>
          <RecPill live={live} streaming={streaming} since={r.recordingSince} now={now} connecting={r.liveState === 'connecting' || r.liveState === 'reconnecting'} />
          {streaming && r.rec && (
            <View style={s.chipInfo}>
              <Icon name={r.rec.connection === 'boa' ? 'wifi' : 'cellular-outline'} size={14} />
              <Text style={s.chipInfoText}>{r.rec.connection}</Text>
            </View>
          )}
          {isSimulated && (
            <View style={[s.chipInfo, { backgroundColor: colors.warn }]}>
              <Text style={s.chipInfoText}>simulador</Text>
            </View>
          )}
          <View style={{ flex: 1 }} />
          <RoundButton icon="options-outline" label="Ajustes" onPress={() => setSettingsOpen(true)} />
          <RoundButton icon="stop" label="Encerrar" danger onPress={finish} />
        </View>

        <Toast msg={toast.msg} y={toast.y} />

        {warnings.length > 0 && (
          <View style={s.warnings}>
            <Icon name="warning" size={16} color="#fde68a" />
            <View style={{ flex: 1 }}>
              {warnings.map((w) => (
                <Text key={w} style={s.warnText}>
                  {w}
                </Text>
              ))}
              {r.rec?.suggestSaver && !saver && (
                <Pressable onPress={() => setSaver(true)}>
                  <Text style={[s.warnText, { textDecorationLine: 'underline', fontWeight: '800' }]}>Ativar modo economia</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        <View style={{ flex: 1 }} pointerEvents="none" />

        {landscape ? (
          // Deitado: placar no canto esquerdo (polegar esquerdo), cortes recentes no meio;
          // o CORTAR fica na coluna da direita, centralizado (polegar direito).
          <View style={[s.row, { alignItems: 'flex-end', gap: 14, marginRight: 290 }]} pointerEvents="box-none">
            {panel && <View style={{ width: 290 }}>{panel}</View>}
            <View style={{ flex: 1, justifyContent: 'flex-end' }}>
              <RecentStrip items={r.recent} />
            </View>
          </View>
        ) : (
          <View style={{ gap: 12 }} pointerEvents="box-none">
            <RecentStrip items={r.recent} />
            <View style={[s.row, { alignItems: 'flex-end', gap: 12, justifyContent: panel ? 'flex-start' : 'center' }]}>
              {panel && <View style={{ flex: 1 }}>{panel}</View>}
              <CutButton seconds={seconds} onPress={() => cut()} size={panel ? 122 : 148} />
            </View>
            {tags}
            {streaming && <LiveButton live={live} onStart={r.startLive} onStop={r.stopLive} />}
          </View>
        )}
      </View>

      {landscape && (
        <View pointerEvents="box-none" style={[s.rightColumn, { right: insets.right + 12, top: insets.top + 64, bottom: insets.bottom + 10 }]}>
          <View style={{ gap: 8 }}>
            {TAGS.map((t) => (
              <Pressable key={t.tag} onPress={() => cut(t.tag)} style={({ pressed }) => [s.tag, pressed && s.pressed]} accessibilityLabel={`Cortar: ${t.label}`}>
                <Icon name={t.icon} size={16} color="#fff" />
                <Text style={s.tagText}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ alignItems: 'center', gap: 10 }}>
            <CutButton seconds={seconds} onPress={() => cut()} size={148} />
            {streaming && <LiveButton live={live} onStart={r.startLive} onStop={r.stopLive} />}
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
        game={game}
        seconds={seconds}
        bufferedMs={r.bufferedMs}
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

function RecPill(p: { live: boolean; streaming: boolean; connecting: boolean; since: number | null; now: number }) {
  const blink = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.2, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [blink]);
  const label = p.live ? 'AO VIVO' : p.connecting ? 'CONECTANDO' : 'REC';
  return (
    <View style={[s.recPill, p.live && { backgroundColor: colors.live }]}>
      <Animated.View style={[s.recDot, { opacity: blink }, p.live && { backgroundColor: '#fff' }]} />
      <Text style={s.recLabel}>{label}</Text>
      {p.since != null && <Text style={s.recTime}>{formatElapsed(p.now - p.since)}</Text>}
    </View>
  );
}

function RoundButton(p: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityLabel={p.label}
      style={({ pressed }) => [s.round, p.danger && { backgroundColor: 'rgba(239,68,68,0.9)', borderColor: 'transparent' }, pressed && s.pressed]}
    >
      <Icon name={p.icon} size={p.danger ? 18 : 22} color="#fff" />
    </Pressable>
  );
}

function CutButton(p: { seconds: number; onPress: () => void; size: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  const press = (to: number) => Animated.spring(scale, { toValue: to, useNativeDriver: true, speed: 40, bounciness: 8 }).start();
  return (
    <Pressable
      onPressIn={() => press(0.92)}
      onPressOut={() => press(1)}
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`Salvar os últimos ${p.seconds} segundos`}
    >
      <Animated.View style={[s.cutRing, { width: p.size, height: p.size, borderRadius: p.size / 2, transform: [{ scale }] }]}>
        <View style={[s.cutInner, { borderRadius: p.size / 2 }]}>
          <Icon name="cut" size={p.size > 130 ? 30 : 26} color="#fff" />
          <Text style={[s.cutText, p.size < 130 && { fontSize: 17 }]}>CORTAR</Text>
          <Text style={s.cutSub}>{p.seconds} s</Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

function ScorePanel(p: {
  game: Game;
  display: DisplaySettings;
  score: ReturnType<typeof useRecorder>['score'];
  now: number;
  compact: boolean;
  onScore: (side: 'home' | 'away', d: 1 | -1) => void;
  onClock: () => void;
  onPeriod: () => void;
}) {
  return (
    <View style={s.panel}>
      {p.display.scoreboard && (
        <>
          <TeamRow name={p.game.homeTeam.name} color={p.game.homeTeam.color} value={p.score.home} onMinus={() => p.onScore('home', -1)} onPlus={() => p.onScore('home', 1)} />
          <View style={s.divider} />
          <TeamRow name={p.game.awayTeam.name} color={p.game.awayTeam.color} value={p.score.away} onMinus={() => p.onScore('away', -1)} onPlus={() => p.onScore('away', 1)} />
        </>
      )}
      {p.display.clock && (
        <View style={[s.row, { gap: 8, marginTop: p.display.scoreboard ? 8 : 0 }]}>
          <Pressable onPress={p.onClock} style={({ pressed }) => [s.clockBtn, p.score.clockRunning && s.clockOn, pressed && s.pressed]}>
            <Icon name={p.score.clockRunning ? 'pause' : 'play'} size={16} color={p.score.clockRunning ? colors.accentFg : '#fff'} />
            <Text style={[s.clockText, p.score.clockRunning && { color: colors.accentFg }]}>{formatClock(elapsedAt(p.score, p.now))}</Text>
          </Pressable>
          <Pressable onPress={p.onPeriod} style={({ pressed }) => [s.periodBtn, pressed && s.pressed]} accessibilityLabel="Próximo tempo">
            <Text style={s.clockText}>{p.score.period}ºT</Text>
            <Icon name="play-skip-forward" size={14} color="#fff" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

function TeamRow(p: { name: string; color?: string; value: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={[s.row, { gap: 10 }]}>
      <View style={[s.teamBar, { backgroundColor: p.color ?? colors.muted }]} />
      <Text numberOfLines={1} style={s.teamName}>
        {p.name}
      </Text>
      <Pressable onPress={p.onMinus} style={({ pressed }) => [s.minus, pressed && s.pressed]} accessibilityLabel={`Tirar ponto de ${p.name}`}>
        <Icon name="remove" size={18} color="#fff" />
      </Pressable>
      <Text style={s.scoreNum}>{p.value}</Text>
      <Pressable onPress={p.onPlus} style={({ pressed }) => [s.plus, pressed && s.pressed]} accessibilityLabel={`Ponto para ${p.name}`}>
        <Icon name="add" size={24} color={colors.accentFg} />
      </Pressable>
    </View>
  );
}

function LiveButton(p: { live: boolean; onStart: () => void; onStop: () => void }) {
  if (!LanceCamera.supportsLive) {
    return (
      <View style={s.note}>
        <Icon name="radio-outline" size={14} color={colors.muted} />
        <Text style={s.noteText}>Transmissão em breve · gravando normalmente</Text>
      </View>
    );
  }
  return (
    <Pressable style={({ pressed }) => [s.liveBtn, p.live && { backgroundColor: '#374151' }, pressed && s.pressed]} onPress={() => (p.live ? p.onStop() : p.onStart())}>
      <Icon name="radio" size={18} color="#fff" />
      <Text style={s.liveText}>{p.live ? 'Parar live' : 'Iniciar live'}</Text>
    </Pressable>
  );
}

function RecentStrip({ items }: { items: RecentClip[] }) {
  if (items.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
      {items.map((c) => {
        const tone = c.state === 'pronto' ? colors.accent : c.state === 'erro' ? colors.live : '#fff';
        return (
          <Pressable
            key={c.tapId}
            disabled={c.state !== 'pronto' && !c.localUri && c.state !== 'erro'}
            onPress={() => {
              if (c.state === 'pronto' && c.clip) router.push(`/clip/${c.clip.id}`);
              // Ainda enviando (ou sem internet): o arquivo já está no celular.
              else if (c.localUri) void Sharing.shareAsync(c.localUri, { mimeType: 'video/mp4' });
              else if (c.error) Alert.alert('Corte não salvo', c.error);
            }}
            style={({ pressed }) => [s.clipCard, { borderColor: c.state === 'pronto' ? 'rgba(34,197,94,.6)' : LINE }, pressed && s.pressed]}
          >
            {c.state === 'salvando' || c.state === 'enviando' ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Icon name={c.state === 'pronto' ? 'checkmark-circle' : 'alert-circle'} size={18} color={tone} />
            )}
            <View style={{ flexShrink: 1 }}>
              <Text style={s.clipTitle} numberOfLines={1}>
                {c.clip?.title ?? (c.state === 'erro' ? 'Corte falhou' : 'Salvando corte')}
              </Text>
              <Text style={s.clipState}>{c.state === 'pronto' ? 'toque para ver' : c.state === 'erro' ? 'toque para detalhes' : c.state === 'enviando' ? 'enviando…' : 'preparando…'}</Text>
            </View>
          </Pressable>
        );
      })}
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
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.scrim} onPress={p.onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={s.grabber} />
        <ScrollView>
          <Text style={s.sheetTitle}>O que aparece no vídeo</Text>
          <Text style={s.sheetHint}>Vale para a gravação, a live e os cortes. Quem assiste só vê; não consegue mudar.</Text>
          <ToggleRow icon="football-outline" title="Placar" hint="Nomes dos times e gols" value={p.display.scoreboard} onChange={(v) => p.onDisplay({ ...p.display, scoreboard: v })} />
          <ToggleRow icon="timer-outline" title="Tempo de jogo" hint="Cronômetro e período" value={p.display.clock} onChange={(v) => p.onDisplay({ ...p.display, clock: v })} />
          <Text style={[s.sheetTitle, { fontSize: 16, marginTop: 12 }]}>Gravação</Text>
          <ToggleRow icon="battery-half-outline" title="Modo economia" hint="Menos resolução: esquenta e gasta menos bateria" value={p.saver} onChange={p.onSaver} />
          <InfoRow icon={p.game.mode === 'live' ? 'radio-outline' : 'videocam-outline'} text={p.game.mode === 'live' ? 'Gravar e transmitir' : 'Só gravar (vídeo completo vai para a galeria ao encerrar)'} />
          <InfoRow icon={p.game.orientation === 'portrait' ? 'phone-portrait-outline' : 'phone-landscape-outline'} text={`Formato ${p.game.orientation === 'portrait' ? 'em pé' : 'deitado'} · cortes de ${p.seconds} s`} />
          <InfoRow icon="save-outline" text={`${formatElapsed(p.bufferedMs)} gravados no celular`} />
        </ScrollView>
        <Pressable style={({ pressed }) => [s.sheetBtn, pressed && s.pressed]} onPress={p.onClose}>
          <Text style={s.sheetBtnText}>Pronto</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function InfoRow(p: { icon: IconName; text: string }) {
  return (
    <View style={s.infoRow}>
      <Icon name={p.icon} size={18} color={colors.muted} />
      <Text style={s.infoText}>{p.text}</Text>
    </View>
  );
}

type ToastMsg = { text: string; tone: 'ok' | 'info' | 'error' };

/** Aviso curto no topo ("Lance salvo", "Pronto: …"). */
function useToast() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const y = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (text: string, tone: ToastMsg['tone']) => {
    setMsg({ text, tone });
    y.setValue(0);
    Animated.spring(y, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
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
        tone === 'ok' && { borderColor: 'rgba(34,197,94,.7)' },
        tone === 'error' && { borderColor: 'rgba(239,68,68,.8)' },
        { opacity: p.y, transform: [{ translateY: p.y.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] },
      ]}
    >
      <Icon name={tone === 'ok' ? 'checkmark-circle' : tone === 'error' ? 'alert-circle' : 'cut'} size={18} color={tone === 'ok' ? colors.accent : tone === 'error' ? colors.live : '#fff'} />
      <Text style={s.toastText} numberOfLines={1}>
        {text}
      </Text>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  waitText: { color: colors.fg, fontSize: 18, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
  flash: { borderWidth: 6, borderColor: '#fff', backgroundColor: 'rgba(255,255,255,0.12)' },

  recPill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: GLASS, borderRadius: 999, paddingHorizontal: 14, height: 40, borderWidth: 1, borderColor: LINE },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.live },
  recLabel: { color: '#fff', fontWeight: '900', letterSpacing: 1, fontSize: 13 },
  recTime: { color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'], fontSize: 15 },
  chipInfo: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: GLASS, borderRadius: 999, paddingHorizontal: 12, height: 40, borderWidth: 1, borderColor: LINE },
  chipInfoText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: GLASS, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: LINE },

  toast: { alignSelf: 'center', marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(8,11,16,0.9)', borderRadius: 999, paddingHorizontal: 16, height: 40, borderWidth: 1, borderColor: LINE, maxWidth: '80%' },
  toastText: { color: '#fff', fontWeight: '800', flexShrink: 1 },

  warnings: { marginTop: 10, alignSelf: 'flex-start', maxWidth: '55%', flexDirection: 'row', gap: 8, backgroundColor: 'rgba(66,32,6,0.88)', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: 'rgba(245,158,11,.5)' },
  warnText: { color: '#fef3c7', fontWeight: '600', fontSize: 13, marginVertical: 1 },

  panel: { backgroundColor: GLASS, borderRadius: 20, padding: 12, borderWidth: 1, borderColor: LINE },
  divider: { height: 1, backgroundColor: LINE, marginVertical: 8 },
  teamBar: { width: 5, height: 30, borderRadius: 3 },
  teamName: { color: '#fff', flex: 1, fontWeight: '800', fontSize: 15 },
  scoreNum: { color: '#fff', fontSize: 28, fontWeight: '900', minWidth: 34, textAlign: 'center', fontVariant: ['tabular-nums'] },
  minus: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: 'rgba(255,255,255,.25)', alignItems: 'center', justifyContent: 'center' },
  plus: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  clockBtn: { flex: 1.5, flexDirection: 'row', gap: 8, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,.25)', alignItems: 'center', justifyContent: 'center' },
  clockOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  periodBtn: { flex: 1, flexDirection: 'row', gap: 6, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,.25)', alignItems: 'center', justifyContent: 'center' },
  clockText: { color: '#fff', fontWeight: '900', fontSize: 16, fontVariant: ['tabular-nums'] },

  cutRing: { padding: 5, backgroundColor: 'rgba(255,255,255,0.95)', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, elevation: 8 },
  cutInner: { flex: 1, backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center' },
  cutText: { color: '#fff', fontSize: 21, fontWeight: '900', letterSpacing: 0.5, marginTop: 2 },
  cutSub: { color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '800' },

  rightColumn: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 12 },
  tagRow: { flexDirection: 'row', gap: 6 },
  tag: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: GLASS, minWidth: 94, height: 44, borderRadius: 999, paddingHorizontal: 12, borderWidth: 1, borderColor: LINE },
  tagText: { color: '#fff', fontWeight: '800', fontSize: 14 },

  liveBtn: { flexDirection: 'row', gap: 8, backgroundColor: colors.live, height: 46, borderRadius: 999, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  liveText: { color: '#fff', fontWeight: '900' },
  note: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: GLASS, borderRadius: 999, paddingHorizontal: 12, height: 34, alignSelf: 'center' },
  noteText: { color: colors.muted, fontSize: 12, fontWeight: '600' },

  clipCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: GLASS, borderRadius: 14, paddingHorizontal: 12, height: 52, borderWidth: 1.5, maxWidth: 300 },
  clipTitle: { color: '#fff', fontWeight: '800', fontSize: 13 },
  clipState: { color: colors.muted, fontSize: 11, fontWeight: '600' },

  saving: { backgroundColor: 'rgba(0,0,0,0.82)', alignItems: 'center', justifyContent: 'center', gap: 12 },
  savingText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  savingHint: { color: colors.muted },

  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.5)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 10, maxHeight: '88%', borderWidth: 1, borderColor: colors.border },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 12 },
  sheetTitle: { color: colors.fg, fontSize: 20, fontWeight: '900', marginBottom: 4 },
  sheetHint: { color: colors.muted, fontSize: 14, marginBottom: 12 },
  infoRow: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8 },
  infoText: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  sheetBtn: { marginTop: 8, backgroundColor: colors.accent, borderRadius: 14, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  sheetBtnText: { color: colors.accentFg, fontWeight: '900', fontSize: 17 },
});
