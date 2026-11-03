import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, type DisplaySettings, type Game } from '../../../api/client';
import { Icon, ToggleRow } from '../../../components/ui';
import { addPoint, elapsedAt, formatClock, nextPeriod, toggleClock } from '../../../lib/scoreboard';
import { CameraPreview } from '../../../native/CameraPreview';
import { isSimulated, LanceCamera } from '../../../native/LanceCamera';
import { useSession } from '../../../state/session';
import { useRecorder, type RecentClip } from '../../../state/useRecorder';
import { colors, radius } from '../../../theme';

const TAGS = [
  ['gol', 'Gol'],
  ['defesa', 'Defesa'],
  ['falta', 'Falta'],
  ['jogada', 'Jogada'],
] as const;

const LIVE_LABEL = { idle: 'GRAVANDO', connecting: 'CONECTANDO', live: 'AO VIVO', reconnecting: 'RECONECTANDO', stopped: 'GRAVANDO' };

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
      <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={{ color: colors.muted }}>{game?.orientation === 'portrait' ? 'Segure o celular em pé…' : 'Deite o celular…'}</Text>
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
  const [, force] = useState(0);
  const seconds = channel?.defaultClipSeconds ?? 30;

  const r = useRecorder(game, { seconds, saverMode: saver, display });

  // atualiza o cronômetro na tela
  useEffect(() => {
    if (!r.score.clockRunning || !display.clock) return;
    const t = setInterval(() => force((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [r.score.clockRunning, display.clock]);

  // Salva a escolha no servidor (página de quem assiste e títulos dos cortes seguem).
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeDisplay = (d: DisplaySettings) => {
    setDisplay(d);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void api.updateGame(game.id, { display: d }).catch(() => {}), 500);
  };

  const cut = (tag?: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    void r.tap(tag);
  };

  const finish = () =>
    Alert.alert('Encerrar jogo?', 'A gravação no celular é finalizada e a live sai do ar.', [
      { text: 'Continuar gravando', style: 'cancel' },
      {
        text: 'Encerrar',
        style: 'destructive',
        onPress: async () => {
          await r.stopLive();
          await api.finishGame(game.id).catch(() => {});
          router.replace('/channel');
        },
      },
    ]);

  const live = r.liveState === 'live' || r.liveState === 'connecting' || r.liveState === 'reconnecting';
  const now = Date.now();
  const warnings = [...(r.cameraError ? [r.cameraError] : []), ...(r.rec?.warnings ?? [])];
  const showPanel = display.scoreboard || display.clock;

  const panel = showPanel ? (
    <View style={[s.panel, !landscape && { flex: 1 }]}>
      {display.scoreboard && (
        <>
          <ScoreRow
            name={game.homeTeam.name}
            color={game.homeTeam.color}
            value={r.score.home}
            onPlus={() => r.setScore((x) => addPoint(x, 'home', 1))}
            onMinus={() => r.setScore((x) => addPoint(x, 'home', -1))}
          />
          <ScoreRow
            name={game.awayTeam.name}
            color={game.awayTeam.color}
            value={r.score.away}
            onPlus={() => r.setScore((x) => addPoint(x, 'away', 1))}
            onMinus={() => r.setScore((x) => addPoint(x, 'away', -1))}
          />
        </>
      )}
      {display.clock && (
        <View style={s.row}>
          <Pressable style={[s.ctl, { flex: 1.4 }]} onPress={() => r.setScore((x) => toggleClock(x, Date.now()))}>
            <Icon name={r.score.clockRunning ? 'pause' : 'play'} size={16} />
            <Text style={s.ctlText}>{formatClock(elapsedAt(r.score, now))}</Text>
          </Pressable>
          <Pressable style={s.ctl} onPress={() => r.setScore((x) => nextPeriod(x, Date.now()))}>
            <Text style={s.ctlText}>{r.score.period}ºT</Text>
            <Icon name="chevron-forward" size={14} />
          </Pressable>
        </View>
      )}
    </View>
  ) : null;

  const cutButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Salvar os últimos ${seconds} segundos`}
      onPress={() => cut()}
      style={({ pressed }) => [s.cut, !landscape && s.cutPortrait, pressed && { transform: [{ scale: 0.93 }] }]}
    >
      <Icon name="cut" size={landscape ? 30 : 26} color="#fff" />
      <Text style={[s.cutText, !landscape && { fontSize: 18 }]}>CORTAR</Text>
      <Text style={s.cutSub}>últimos {seconds}s</Text>
    </Pressable>
  );

  const tags = (
    <View style={[s.tags, !landscape && s.tagsPortrait]}>
      {TAGS.map(([tag, label]) => (
        <Pressable key={tag} style={({ pressed }) => [s.tag, !landscape && { flex: 1 }, pressed && { opacity: 0.6 }]} onPress={() => cut(tag)}>
          <Text style={s.tagText}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );

  const strip = <RecentStrip items={r.recent} />;

  return (
    <View style={s.root}>
      <CameraPreview style={StyleSheet.absoluteFill} />

      <View style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8, paddingLeft: insets.left + 10, paddingRight: insets.right + 10 }]} pointerEvents="box-none">
        {/* topo */}
        <View style={s.row}>
          <View style={[s.badge, { backgroundColor: r.liveState === 'live' ? colors.live : 'rgba(239,68,68,.9)' }]}>
            <View style={s.recDot} />
            <Text style={s.badgeText}>{LIVE_LABEL[r.liveState]}</Text>
          </View>
          <View style={s.badge}>
            <Icon name="time-outline" size={14} />
            <Text style={s.badgeText}>{Math.floor(r.bufferedMs / 1000)}s</Text>
          </View>
          {r.rec && (
            <View style={s.badge}>
              <Icon name={r.rec.connection === 'boa' ? 'wifi' : 'cellular-outline'} size={14} />
              <Text style={s.badgeText}>{r.rec.connection}</Text>
            </View>
          )}
          {isSimulated && (
            <View style={[s.badge, { backgroundColor: colors.warn }]}>
              <Text style={s.badgeText}>simulador</Text>
            </View>
          )}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => setSettingsOpen(true)} style={s.iconBtn} accessibilityLabel="Ajustes da gravação">
            <Icon name="settings-outline" size={22} />
          </Pressable>
          <Pressable onPress={finish} style={s.iconBtn} accessibilityLabel="Encerrar jogo">
            <Icon name="close" size={24} />
          </Pressable>
        </View>

        {warnings.length > 0 && (
          <View style={s.warnings}>
            {warnings.map((w) => (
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

        <View style={{ flex: 1 }} pointerEvents="none" />

        {landscape ? (
          <View style={[s.row, { alignItems: 'flex-end', gap: 12 }]} pointerEvents="box-none">
            {panel && <View style={{ width: 280 }}>{panel}</View>}
            <View style={{ flex: 1, justifyContent: 'flex-end' }}>{strip}</View>
            <View style={{ alignItems: 'center', gap: 10 }}>
              {cutButton}
              {tags}
              <LiveButton live={live} onStart={r.startLive} onStop={r.stopLive} />
            </View>
          </View>
        ) : (
          <View style={{ gap: 10 }} pointerEvents="box-none">
            {strip}
            <View style={[s.row, { alignItems: 'flex-end', justifyContent: panel ? 'flex-start' : 'center' }]}>
              {panel}
              {cutButton}
            </View>
            {tags}
            <LiveButton live={live} onStart={r.startLive} onStop={r.stopLive} />
          </View>
        )}
      </View>

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        display={display}
        onDisplay={changeDisplay}
        saver={saver}
        onSaver={setSaver}
        game={game}
        seconds={seconds}
      />
    </View>
  );
}

function LiveButton(p: { live: boolean; onStart: () => void; onStop: () => void }) {
  if (!LanceCamera.supportsLive) return <Text style={s.note}>Live em breve · os cortes saem do celular</Text>;
  return (
    <Pressable style={[s.liveBtn, p.live && { backgroundColor: '#374151' }]} onPress={() => (p.live ? p.onStop() : p.onStart())}>
      <Icon name="radio-outline" size={18} color="#fff" />
      <Text style={s.ctlText}>{p.live ? 'Parar live' : 'Iniciar live'}</Text>
    </Pressable>
  );
}

function RecentStrip({ items }: { items: RecentClip[] }) {
  if (items.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ maxHeight: 48, flexGrow: 0 }}>
      {items.map((c) => (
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
          <Icon
            name={c.state === 'pronto' ? 'checkmark-circle' : c.state === 'erro' ? 'alert-circle' : 'cloud-upload-outline'}
            size={16}
            color={c.state === 'pronto' ? colors.accent : c.state === 'erro' ? colors.live : colors.fg}
          />
          <Text style={s.chipText} numberOfLines={1}>
            {c.clip?.title ?? (c.state === 'erro' ? 'Falhou' : 'Salvando corte…')}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function ScoreRow(p: { name: string; color?: string; value: number; onPlus: () => void; onMinus: () => void }) {
  return (
    <View style={s.row}>
      <Pressable style={s.minus} onPress={p.onMinus} accessibilityLabel={`Tirar ponto de ${p.name}`}>
        <Icon name="remove" size={18} />
      </Pressable>
      <View style={[s.teamDot, { backgroundColor: p.color ?? colors.muted }]} />
      <Text numberOfLines={1} style={s.teamName}>
        {p.name}
      </Text>
      <Text style={s.scoreNum}>{p.value}</Text>
      <Pressable style={s.plus} onPress={p.onPlus} accessibilityLabel={`Ponto para ${p.name}`}>
        <Icon name="add" size={24} color={colors.accentFg} />
      </Pressable>
    </View>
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
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.scrim} onPress={p.onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView>
          <Text style={s.sheetTitle}>O que aparece no vídeo</Text>
          <Text style={s.sheetHint}>Vale para a gravação, a live e os cortes. Quem assiste só vê; não consegue mudar.</Text>
          <ToggleRow
            icon="football-outline"
            title="Placar"
            hint="Nomes dos times e gols"
            value={p.display.scoreboard}
            onChange={(v) => p.onDisplay({ ...p.display, scoreboard: v })}
          />
          <ToggleRow
            icon="timer-outline"
            title="Tempo de jogo"
            hint="Cronômetro e período"
            value={p.display.clock}
            onChange={(v) => p.onDisplay({ ...p.display, clock: v })}
          />
          <ToggleRow
            icon="battery-half-outline"
            title="Modo economia"
            hint="Menos resolução para esquentar e gastar menos bateria"
            value={p.saver}
            onChange={p.onSaver}
          />
          <View style={s.infoRow}>
            <Icon name={p.game.orientation === 'portrait' ? 'phone-portrait-outline' : 'phone-landscape-outline'} color={colors.muted} />
            <Text style={s.sheetHint}>
              Formato: {p.game.orientation === 'portrait' ? 'em pé' : 'deitado'} (escolhido ao criar o jogo) · cortes de {p.seconds} s
            </Text>
          </View>
        </ScrollView>
        <Pressable style={s.sheetBtn} onPress={p.onClose}>
          <Text style={s.sheetBtnText}>Pronto</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const glass = 'rgba(10,13,18,0.72)';

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: glass, paddingHorizontal: 10, height: 34, borderRadius: 10 },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 13, letterSpacing: 0.3 },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  iconBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: glass, alignItems: 'center', justifyContent: 'center' },
  warnings: { marginTop: 8, alignSelf: 'flex-start', maxWidth: 520, backgroundColor: 'rgba(120,53,15,.9)', borderRadius: 12, padding: 10 },
  warnText: { color: '#fff', fontWeight: '600', marginVertical: 2 },
  panel: { backgroundColor: glass, borderRadius: radius.lg, padding: 10, gap: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,.08)' },
  teamDot: { width: 10, height: 10, borderRadius: 3 },
  teamName: { color: '#fff', flex: 1, fontWeight: '800', fontSize: 15 },
  scoreNum: { color: '#fff', fontSize: 26, fontWeight: '900', minWidth: 34, textAlign: 'center', fontVariant: ['tabular-nums'] },
  plus: { backgroundColor: colors.accent, width: 50, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  minus: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,.2)', width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  ctl: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' },
  ctlText: { color: '#fff', fontWeight: '800', fontSize: 16, fontVariant: ['tabular-nums'] },
  cut: { width: 150, height: 150, borderRadius: 75, backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: '#fff' },
  cutPortrait: { width: 120, height: 120, borderRadius: 60, borderWidth: 5, marginLeft: 'auto' },
  cutText: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },
  cutSub: { color: '#fff', fontSize: 12, fontWeight: '700', opacity: 0.9 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, width: 190, justifyContent: 'center' },
  tagsPortrait: { width: '100%', flexWrap: 'nowrap' },
  tag: { backgroundColor: glass, paddingHorizontal: 12, minHeight: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,.12)' },
  tagText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  liveBtn: { flexDirection: 'row', gap: 8, backgroundColor: colors.live, minHeight: 48, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: 'rgba(255,255,255,.15)', backgroundColor: glass, borderRadius: 12, paddingHorizontal: 10, minHeight: 44, maxWidth: 280 },
  chipText: { color: '#fff', fontWeight: '700', flexShrink: 1 },
  note: { color: '#fff', backgroundColor: glass, padding: 8, borderRadius: 10, textAlign: 'center', fontSize: 12, overflow: 'hidden' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.5)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '85%', borderWidth: 1, borderColor: colors.border },
  sheetTitle: { color: colors.fg, fontSize: 20, fontWeight: '900', marginBottom: 4 },
  sheetHint: { color: colors.muted, fontSize: 14, marginBottom: 12, flexShrink: 1 },
  infoRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 8 },
  sheetBtn: { marginTop: 8, backgroundColor: colors.accent, borderRadius: 14, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  sheetBtnText: { color: colors.accentFg, fontWeight: '900', fontSize: 17 },
});
