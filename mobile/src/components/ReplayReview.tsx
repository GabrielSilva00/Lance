import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { Icon, type IconName } from './ui';

const SPEEDS = [1, 0.5, 0.25] as const;
type Speed = (typeof SPEEDS)[number];
/** Um quadro a 30 fps. */
const FRAME_S = 1 / 30;

/**
 * Revisão do replay, logo depois do toque (a gravação continua por trás):
 * prévia com câmera lenta, pausa e quadro a quadro; +5 s antes/depois para
 * acertar o lance; e salvar, descartar ou pôr no ar para quem assiste.
 */
export function ReplayReview(p: {
  /** Momento do toque (relógio do aparelho); null = fechado. */
  atMs: number | null;
  /** Quantos segundos para trás (10, 20 ou 30). */
  seconds: number;
  /** Velocidade do replay no ar (câmera lenta). */
  airSpeed: number;
  /** "1ºT 12'" do momento do toque. */
  when: string | null;
  onAir: boolean;
  /** Montagem já iniciada no toque (trecho padrão), para a prévia abrir rápido. */
  prefetch?: Promise<string> | null;
  capture: (fromMs: number, toMs: number) => Promise<string>;
  onShow: (uri: string, speed: number) => Promise<string | null>;
  onStopAir: () => void;
  onSave: (uri: string, atMs: number, seconds: number) => Promise<void>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [before, setBefore] = useState(p.seconds);
  const fmt = (sec: number) => (sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min${sec % 60 ? ` ${sec % 60} s` : ''}`);
  const [after, setAfter] = useState(0);
  const [uri, setUri] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>(1);
  const [playing, setPlaying] = useState(true);
  const [busy, setBusy] = useState<'save' | 'air' | null>(null);
  const [saved, setSaved] = useState(false);
  const player = useVideoPlayer(null, (pl) => {
    pl.loop = true;
    pl.muted = true; // replay sem áudio
  });
  const job = useRef(0);

  // novo toque: volta ao padrão
  useEffect(() => {
    if (p.atMs == null) return;
    setBefore(p.seconds);
    setAfter(0);
    setSpeed(1);
    setSaved(false);
    setError(null);
  }, [p.atMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // monta a prévia do trecho [toque - antes, toque + depois]
  useEffect(() => {
    if (p.atMs == null) return;
    const id = ++job.current;
    const at = p.atMs;
    (async () => {
      setError(null);
      const wait = at + after * 1000 - Date.now();
      if (wait > 0) {
        setStatus(`Gravando mais ${Math.ceil(wait / 1000)} s…`);
        await new Promise((r) => setTimeout(r, wait + 300));
      }
      if (id !== job.current) return;
      setStatus('Montando o replay…');
      try {
        const usePrefetch = p.prefetch && before === p.seconds && after === 0;
        const out = usePrefetch ? await p.prefetch! : await p.capture(at - before * 1000, at + after * 1000);
        if (id !== job.current) return;
        setUri(out);
        setSaved(false);
        await player.replaceAsync(out);
        player.playbackRate = speed;
        player.play();
        setPlaying(true);
        setStatus(null);
      } catch (e) {
        if (id !== job.current) return;
        setStatus(null);
        setError((e as Error).message);
      }
    })();
  }, [p.atMs, before, after]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    player.playbackRate = speed;
  }, [speed, player]);

  useEffect(() => {
    try {
      player.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 }; // quadro a quadro preciso
    } catch {
      // versões sem ajuste de precisão
    }
  }, [player]);

  if (p.atMs == null) return null;

  const togglePlay = () => {
    if (playing) player.pause();
    else player.play();
    setPlaying(!playing);
  };
  const step = (dir: 1 | -1) => {
    player.pause();
    setPlaying(false);
    player.currentTime = Math.max(0, player.currentTime + dir * FRAME_S);
  };
  const close = () => {
    job.current++;
    player.pause();
    p.onClose();
  };
  const save = async () => {
    if (!uri) return;
    setBusy('save');
    try {
      await p.onSave(uri, p.atMs!, before + after);
      setSaved(true);
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const show = async () => {
    if (!uri) return;
    if (p.onAir) return p.onStopAir();
    setBusy('air');
    const err = await p.onShow(uri, speed === 1 ? p.airSpeed : speed);
    setBusy(null);
    if (err) setError(err);
  };

  const video = (
    <View style={[st.video, landscape && { flex: 1, aspectRatio: undefined, height: '100%' }]}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
      {(status || error) && (
        <View style={[StyleSheet.absoluteFill, st.center]}>
          {status && <ActivityIndicator color="#fff" />}
          <Text style={[st.status, error && { color: colors.warn }]}>{error ?? status}</Text>
        </View>
      )}
      <View style={st.badge}>
        <Text style={st.badgeText}>REPLAY</Text>
      </View>
    </View>
  );

  const controls = (
    <View style={{ gap: 12 }}>
      <View style={st.row}>
        <Text style={st.title}>
          {fmt(before + after)}
          {p.when ? ` · ${p.when}` : ''}
        </Text>
        <Pressable onPress={close} hitSlop={10} accessibilityLabel="Fechar">
          <Icon name="close" size={24} color={colors.muted} />
        </Pressable>
      </View>

      {/* reprodução */}
      <View style={st.row}>
        <Ctrl icon="play-skip-back" label="Quadro anterior" onPress={() => step(-1)} />
        <Ctrl icon={playing ? 'pause' : 'play'} label={playing ? 'Pausar' : 'Tocar'} onPress={togglePlay} big />
        <Ctrl icon="play-skip-forward" label="Próximo quadro" onPress={() => step(1)} />
        <View style={{ flex: 1 }} />
        {SPEEDS.map((v) => (
          <Pressable key={v} onPress={() => setSpeed(v)} style={[st.chip, speed === v && st.chipOn]}>
            <Text style={[st.chipText, speed === v && { color: colors.accentInk }]}>{v === 1 ? '1x' : `${String(v).replace('.', ',')}x`}</Text>
          </Pressable>
        ))}
      </View>

      {/* ajuste do corte */}
      <View style={st.row}>
        <Adjust label="+5s antes" onPress={() => setBefore((b) => Math.min(b + 5, 600))} />
        <Adjust label="+5s depois" onPress={() => setAfter((a) => Math.min(a + 5, 30))} />
        {(before !== p.seconds || after !== 0) && (
          <Pressable
            onPress={() => {
              setBefore(p.seconds);
              setAfter(0);
            }}
            style={{ paddingHorizontal: 6 }}
          >
            <Text style={st.reset}>DESFAZER</Text>
          </Pressable>
        )}
      </View>

      {/* decisão */}
      <View style={st.row}>
        <Pressable onPress={close} style={({ pressed }) => [st.action, pressed && st.pressed]}>
          <Text style={st.actionText}>DESCARTAR</Text>
        </Pressable>
        <Pressable onPress={() => void show()} disabled={!uri || busy != null} style={({ pressed }) => [st.action, st.actionAir, p.onAir && st.actionOn, pressed && st.pressed, !uri && st.disabled]}>
          {busy === 'air' ? <ActivityIndicator size="small" color="#fff" /> : <Icon name={p.onAir ? 'videocam' : 'tv-outline'} size={16} color="#fff" />}
          <Text style={st.actionText}>{p.onAir ? 'VOLTAR AO VIVO' : 'NO AR'}</Text>
        </Pressable>
        <Pressable onPress={() => void save()} disabled={!uri || busy != null || saved} style={({ pressed }) => [st.action, st.actionSave, pressed && st.pressed, (!uri || saved) && st.disabled]}>
          {busy === 'save' ? <ActivityIndicator size="small" color={colors.accentInk} /> : <Icon name="checkmark" size={16} color={colors.accentInk} />}
          <Text style={[st.actionText, { color: colors.accentInk }]}>{saved ? 'SALVO' : 'SALVAR'}</Text>
        </Pressable>
      </View>
      <Text style={st.hint}>A gravação continua. Replay sem áudio; no ar, entra e sai com a vinheta do Lance.</Text>
    </View>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} supportedOrientations={['portrait', 'landscape']}>
      <View style={[st.backdrop, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}>
        {landscape ? (
          <View style={{ flex: 1, flexDirection: 'row', gap: 14 }}>
            {video}
            <ScrollView style={{ width: 340, flexGrow: 0 }} contentContainerStyle={{ justifyContent: 'center', flexGrow: 1 }}>
              {controls}
            </ScrollView>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ gap: 14, justifyContent: 'center', flexGrow: 1 }}>
            {video}
            {controls}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

function Ctrl(p: { icon: IconName; label: string; onPress: () => void; big?: boolean }) {
  return (
    <Pressable onPress={p.onPress} accessibilityLabel={p.label} hitSlop={6} style={({ pressed }) => [st.ctrl, p.big && st.ctrlBig, pressed && st.pressed]}>
      <Icon name={p.icon} size={p.big ? 24 : 18} color="#fff" />
    </Pressable>
  );
}

function Adjust(p: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={p.onPress} style={({ pressed }) => [st.adjust, pressed && st.pressed]}>
      <Text style={st.adjustText}>{p.label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(5,6,8,0.96)' },
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 8, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.45)', padding: 16 },
  status: { color: '#fff', fontFamily: fonts.bodyBold, fontSize: 14, textAlign: 'center' },
  badge: { position: 'absolute', left: 10, top: 10, backgroundColor: colors.accent, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: colors.accentInk, fontFamily: fonts.display, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, color: '#fff', fontFamily: fonts.heading, fontSize: 20, letterSpacing: 0.5 },
  ctrl: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  ctrlBig: { width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,255,255,0.18)' },
  chip: { height: 32, minWidth: 44, paddingHorizontal: 8, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: '#fff', fontFamily: fonts.heading, fontSize: 14 },
  adjust: { flex: 1, height: 40, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  adjustText: { color: '#fff', fontFamily: fonts.heading, fontSize: 15, letterSpacing: 0.5 },
  reset: { color: colors.accent, fontFamily: fonts.heading, fontSize: 13, letterSpacing: 0.8 },
  action: { flex: 1, height: 46, borderRadius: 8, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  actionAir: { backgroundColor: colors.rec },
  actionOn: { backgroundColor: '#444' },
  actionSave: { backgroundColor: colors.accent },
  actionText: { color: '#fff', fontFamily: fonts.heading, fontSize: 15, letterSpacing: 0.8 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  hint: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
});
