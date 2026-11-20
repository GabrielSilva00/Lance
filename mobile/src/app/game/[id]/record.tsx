import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, Easing, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, formatBRL, type DisplaySettings, type Game, type MyPlan } from '../../../api/client';
import { Icon, ToggleRow, type IconName } from '../../../components/ui';
import { addPoint, elapsedAt, formatClock, nextPeriod, prevPeriod, toggleClock } from '../../../lib/scoreboard';
import { CameraPreview } from '../../../native/CameraPreview';
import { isSimulated, LanceCamera } from '../../../native/LanceCamera';
import { offerUpgrade, startCheckout } from '../../../state/checkout';
import { buildFullVideo } from '../../../state/gameMedia';
import { loadTarget, PLATFORMS, saveTarget, streamUrl, targetReady, type LivePlatform, type LiveTarget } from '../../../state/liveTargets';
import { ButtonsEditor, PauseEditor, PausePreview } from '../../../components/RecordingSettings';
import { DEFAULT_INTRO, DEFAULT_PAUSE, limitPause, loadPause, savePause, type PauseSettings } from '../../../state/pause';
import { DEFAULT_PREFS, loadPrefs, savePrefs, type RecorderPrefs } from '../../../state/prefs';
import { useSession } from '../../../state/session';
import { FREE_CUTS_PER_GAME, FREE_MISSED_MAX_MIN } from '../../../state/plan';
import { proOnly } from '../../../lib/upsell';
import { ensureNotifyPermission, notifyInBackground } from '../../../lib/notify';
import { postStory } from '../../../lib/story';
import { logoFor, pickLogo, removeLogo } from '../../../state/teamLogos';
import { useRecorder, type RecentClip } from '../../../state/useRecorder';
import { tagsFor } from '../../../lib/sportTags';
import { useMusic } from '../../../components/useMusic';
import { ReplayReview } from '../../../components/ReplayReview';
import { colors, fonts } from '../../../theme';



const BAR = 'rgba(8,9,11,0.78)';
const LINE = 'rgba(255,255,255,0.14)';
/** Segurar o CORTAR salva um lance mais longo. */
const LONG_SECONDS = 60;
/** "Perdi o lance": de quanto tempo atrás. */
const MISSED = [1, 2, 3, 5, 10];

type Buttons = Pick<RecorderPrefs, 'showTags' | 'showMissed' | 'voiceCut' | 'volumeCut'>;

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
  const { channel, plan: entitlements } = useSession();
  const pro = entitlements.plan === 'pro' || game.pass;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [saver, setSaver] = useState(false);
  const [display, setDisplay] = useState<DisplaySettings>(game.display);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [liveSheet, setLiveSheet] = useState(false);
  const [missedOpen, setMissedOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [, force] = useState(0);
  const seconds = channel?.defaultClipSeconds ?? 30;
  const streaming = game.mode === 'live';
  // marcações do esporte (vôlei: Ponto, Bloqueio…; basquete: Cesta, Toco…)
  const sportTags = tagsFor(game.sport);

  // escudos dos times (lembrados pelo nome do time)
  const [logos, setLogos] = useState(() => ({
    home: pro ? logoFor(game.homeTeam.name) : null,
    away: pro ? logoFor(game.awayTeam.name) : null,
  }));

  const r = useRecorder(game, { seconds, saverMode: saver, display, logos });
  const toast = useToast();
  const flash = useRef(new Animated.Value(0)).current;

  // botões opcionais escolhidos no passo a passo (ou em Ajustes)
  const [buttons, setButtons] = useState<Buttons>(DEFAULT_PREFS);
  const [hintSeen, setHintSeen] = useState(true);
  const [voiceState, setVoiceState] = useState<'listening' | 'off' | 'unavailable'>('off');

  // destino da live (YouTube, Instagram…) e plano (jogo inteiro na galeria)
  const [platform, setPlatform] = useState<LivePlatform>('youtube');
  const [target, setTarget] = useState<LiveTarget | null>(null);
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [pass, setPass] = useState(game.pass);
  useEffect(() => {
    void loadPrefs().then(async (p) => {
      setButtons({
        showTags: p.showTags,
        showMissed: p.showMissed,
        voiceCut: p.voiceCut && pro,
        volumeCut: p.volumeCut && pro,
      });
      setHintSeen(p.extrasHintSeen);
      setPhase(p.showIntro ? 'intro' : 'countdown');
      setPlatform(p.livePlatform);
      setTarget(await loadTarget(p.livePlatform));
    });
  }, []);
  useFocusEffect(
    useCallback(() => {
      api
        .myPlan()
        .then(setPlan)
        .catch(() => {});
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
    if (c.state === 'pronto') {
      toast.show(`Pronto: ${c.clip?.title ?? 'corte'}`, 'ok');
      void notifyInBackground('Lance salvo', c.clip?.title ?? 'Corte pronto');
      // Pro com "Story a cada corte" ligado: pergunta antes (não abre o Instagram sozinho)
      if (pro && autoStory.current && c.clip?.videoUrl) setStoryAsk({ uri: c.clip.videoUrl, title: c.clip.title });
    }
    if (c.state === 'erro') {
      toast.show(c.error ?? 'Não deu para salvar o corte', 'error');
      if (c.code?.startsWith('LIMIT_')) offerUpgrade(new ApiError(402, c.error ?? 'Limite do plano grátis', c.code, ['pro_month']), game.id);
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

  const changeButtons = (b: Partial<Buttons>) => {
    setButtons((cur) => ({ ...cur, ...b }));
    void savePrefs(b);
  };

  // Grátis: até FREE_CUTS_PER_GAME cortes por jogo (o jogo continua gravando)
  const cutsCount = useRef(0);
  useEffect(() => {
    api
      .gameClips(game.id)
      .then((res) => (cutsCount.current = Math.max(cutsCount.current, res.clips.length)))
      .catch(() => {});
  }, [game.id]);
  const limitWarned = useRef(false);

  const cut = (tag?: string, o?: { seconds?: number; agoMs?: number; via?: string }) => {
    if (!pro && cutsCount.current >= FREE_CUTS_PER_GAME) {
      toast.show(`Grátis: ${FREE_CUTS_PER_GAME} cortes por jogo. O jogo continua gravando.`, 'error');
      if (!limitWarned.current) {
        limitWarned.current = true;
        proOnly('unlimitedCuts', 'Os lances continuam no vídeo do jogo inteiro.');
      }
      return;
    }
    if (!pro && o?.seconds && o.seconds > 30) {
      toast.show('Corte de 60 s é do Pro: salvei os últimos 30 s', 'info');
      o = { ...o, seconds: undefined };
    }
    cutsCount.current += 1;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    flash.setValue(1);
    Animated.timing(flash, {
      toValue: 0,
      duration: 420,
      useNativeDriver: true,
    }).start();
    const name = tag ? (sportTags.find((t) => t.tag === tag)?.label ?? 'Lance') : 'Lance';
    const extra = o?.agoMs ? ` (de ${Math.round(o.agoMs / 60_000)} min atrás)` : o?.seconds ? ` (${o.seconds}s)` : '';
    toast.show(`${name} salvo${extra}${o?.via ? ` · ${o.via}` : ''}`, 'info');
    void r.tap(tag, o);
  };
  const cutRef = useRef(cut);
  cutRef.current = cut;

  // CORTAR pela notificação (app em segundo plano) e texto da notificação fixa.
  useEffect(() => {
    void ensureNotifyPermission();
    const sub = LanceCamera.addListener('onNotificationCut', () => cutRef.current(undefined, { via: 'notificação' }));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const title = r.liveState === 'live' ? '🔴 Ao vivo' : 'Gravando o jogo';
    const score = display.scoreboard ? `${game.homeTeam.name} ${r.score.home} x ${r.score.away} ${game.awayTeam.name} · ` : '';
    LanceCamera.setRecordingNotification?.(title, `${score}CORTAR salva o lance`);
  }, [r.liveState, r.score.home, r.score.away, r.recordingSince]); // eslint-disable-line react-hooks/exhaustive-deps

  // Story a cada corte (Pro): ligado em Ajustes; quando ligado, pergunta antes de abrir o Instagram
  const autoStory = useRef(false);
  const [storyOn, setStoryOn] = useState(false);
  useEffect(() => {
    void loadPrefs().then((p) => {
      autoStory.current = p.autoStory;
      setStoryOn(p.autoStory);
    });
  }, []);
  const changeStory = (v: boolean) => {
    autoStory.current = v;
    setStoryOn(v);
    void savePrefs({ autoStory: v });
    if (!v) setStoryAsk(null);
  };
  const [storyAsk, setStoryAsk] = useState<{ uri: string; title: string } | null>(null);
  // a pergunta some sozinha depois de 12 s (o jogo continua)
  useEffect(() => {
    if (!storyAsk) return;
    const t = setTimeout(() => setStoryAsk(null), 12_000);
    return () => clearTimeout(t);
  }, [storyAsk]);

  // Botão de volume ou controle Bluetooth de selfie = CORTAR, com o celular longe da mão.
  useEffect(() => {
    if (!buttons.volumeCut) return;
    LanceCamera.setVolumeCut?.(true);
    const sub = LanceCamera.addListener('onRemoteCut', () => cutRef.current(undefined, { via: 'controle' }));
    return () => {
      sub.remove();
      LanceCamera.setVolumeCut?.(false);
    };
  }, [buttons.volumeCut]);

  // Comando de voz "Corta!".
  useEffect(() => {
    if (!buttons.voiceCut) {
      setVoiceState('off');
      return;
    }
    const a = LanceCamera.addListener('onVoiceCut', () => cutRef.current(undefined, { via: 'voz' }));
    const c = LanceCamera.addListener('onVoiceReplay', () => void replayRef.current('voz'));
    const b = LanceCamera.addListener('onVoiceState', (e) => {
      setVoiceState(e.state);
      if (e.state === 'unavailable' && e.message) toast.show(e.message, 'error');
    });
    LanceCamera.setVoiceCut?.(true);
    return () => {
      a.remove();
      b.remove();
      c.remove();
      LanceCamera.setVoiceCut?.(false);
    };
  }, [buttons.voiceCut]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- pausa: a live e o vídeo do jogo mostram a tela de intervalo (com a narração) ----------
  const [pause, setPause] = useState<PauseSettings>(DEFAULT_PAUSE);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [pauseBusy, setPauseBusy] = useState(false);
  const [pauseEdit, setPauseEdit] = useState(false);
  useEffect(() => {
    void loadPause().then((x) => setPause(limitPause(x, pro)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const scoreLine = display.scoreboard ? `${game.homeTeam.name} ${r.score.home} x ${r.score.away} ${game.awayTeam.name}` : null;
  const applyPause = async (on: boolean, p: PauseSettings = pause) => {
    // a tela muda na hora; o vídeo acompanha em seguida (imagem e música já preparadas)
    const was = pausedAt;
    if (on && was == null) {
      setPausedAt(Date.now());
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (!on) setPausedAt(null);
    setPauseBusy(true);
    try {
      const warning = await LanceCamera.setPause({
        paused: on,
        imageUri: p.imageUri,
        title: p.title,
        subtitle: p.subtitle || scoreLine,
        audio: p.audio,
        audioUri: p.audioUri,
        record: true, // o intervalo fica no vídeo do jogo
      });
      if (warning) toast.show(warning, 'error');
      if (on && was == null) toast.show(r.liveState === 'live' ? 'Intervalo: quem assiste vê a tela de intervalo' : 'Intervalo: o vídeo grava esta tela', 'info');
    } catch (e) {
      setPausedAt(was); // não deu: volta como estava
      toast.show((e as Error).message, 'error');
    } finally {
      setPauseBusy(false);
    }
  };
  // imagem e música da pausa prontas desde já: o Pausar sai na hora
  useEffect(() => {
    if (r.recordingSince == null) return;
    LanceCamera.preparePause?.({ imageUri: pause.imageUri, audio: pause.audio, audioUri: pause.audioUri });
  }, [r.recordingSince, pause.imageUri, pause.audio, pause.audioUri]);
  const changePause = (p: PauseSettings) => {
    setPause(p);
    void savePause(p);
    if (pausedAt != null) void applyPause(true, p); // já pausado: atualiza a tela na hora
  };

  // ---------- abertura: "Já vamos começar" até tocar em COMEÇAR ----------
  const [phase, setPhase] = useState<'loading' | 'intro' | 'countdown' | 'game'>('loading');
  // Estado atual (não o da renderização antiga): um toque ou "perdeu o foco" atrasado
  // não pode trazer a tela de abertura de volta com o jogo já rolando.
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const pausedRef = useRef(pausedAt);
  pausedRef.current = pausedAt;
  /** Garante que o nativo mostra o que o jogo pede agora (câmera ou tela de intervalo). */
  const syncNativePause = () => {
    if (phaseRef.current !== 'game' || pausedRef.current != null) return;
    void LanceCamera.setPause({ paused: false, audio: 'silence' }).catch(() => {});
  };
  const [count, setCount] = useState<number | null>(null);
  const [intro, setIntro] = useState<PauseSettings>(DEFAULT_INTRO);
  const [introBusy, setIntroBusy] = useState(false);
  const introShown = useRef(false);
  useEffect(() => {
    void loadPause('intro').then((x) => setIntro(limitPause(x, pro)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const matchLine = `${game.homeTeam.name} x ${game.awayTeam.name}`;
  const showIntro = async (p: PauseSettings) => {
    if (phaseRef.current !== 'intro' && phaseRef.current !== 'countdown') return;
    const warning = await LanceCamera.setPause({ paused: true, imageUri: p.imageUri, title: p.title, subtitle: p.subtitle || matchLine, audio: p.audio, audioUri: p.audioUri }).catch(
      (e: Error) => e.message,
    );
    if (warning) toast.show(warning, 'error');
    syncNativePause(); // o jogo começou enquanto a abertura carregava: volta para a câmera
  };
  // assim que a câmera começa, quem assiste já vê a abertura (e o vídeo do jogo ainda não grava)
  useEffect(() => {
    if ((phase !== 'intro' && phase !== 'countdown') || r.recordingSince == null || introShown.current) return;
    introShown.current = true;
    void showIntro(intro);
  }, [phase, r.recordingSince]); // eslint-disable-line react-hooks/exhaustive-deps
  const changeIntro = (p: PauseSettings) => {
    setIntro(p);
    void savePause(p, 'intro');
    if (phaseRef.current === 'intro' && introShown.current) void showIntro(p);
  };
  // Voltou ao app (ex.: depois do WhatsApp): confere se o vídeo está na câmera.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && syncNativePause());
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // COMEÇAR: contagem 3, 2, 1 na tela de quem grava (quem assiste segue vendo a abertura) e começa.
  const startMatch = () => setPhase('countdown');
  useEffect(() => {
    if (phase !== 'countdown') return;
    let n = 3;
    setCount(n);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const t = setInterval(async () => {
      n -= 1;
      if (n > 0) {
        setCount(n);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        return;
      }
      clearInterval(t);
      setIntroBusy(true);
      try {
        if (introShown.current) await LanceCamera.setPause({ paused: false, audio: 'silence' });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        toast.show('Começou! Quem assiste já vê a câmera.', 'ok');
      } catch (e) {
        toast.show((e as Error).message, 'error');
      } finally {
        setIntroBusy(false);
        setCount(null);
        phaseRef.current = 'game';
        setPhase('game');
        syncNativePause();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Microfone: um toque bloqueia o som do jogo (a live e o vídeo ficam mudos); outro toque libera.
  const [micMuted, setMicMuted] = useState(false);
  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    LanceCamera.setMicMuted?.(next);
    toast.show(next ? 'Microfone bloqueado: sem som no vídeo e na live' : 'Microfone ligado', next ? 'error' : 'ok');
  };

  // Inverter a câmera (traseira <-> frontal): a gravação e a live continuam.
  const [flipping, setFlipping] = useState(false);
  const flipCamera = async () => {
    if (flipping || !LanceCamera.switchCamera) return;
    setFlipping(true);
    try {
      const facing = await LanceCamera.switchCamera();
      void Haptics.selectionAsync().catch(() => {});
      toast.show(facing === 'front' ? 'Câmera da frente' : 'Câmera de trás', 'info');
    } catch (e) {
      toast.show((e as Error).message, 'error');
    } finally {
      setFlipping(false);
    }
  };

  // Replay: os últimos segundos de novo, em câmera lenta, para quem assiste (Pro).
  const replaying = r.replayState === 'playing';
  // Replay = marcador na gravação principal (ela não para): pega os últimos X s.
  const [review, setReview] = useState<{ atMs: number; prefetch: Promise<string> } | null>(null);
  const reviewAt = review?.atMs ?? null;
  const [replayCfg, setReplayCfg] = useState<Pick<RecorderPrefs, 'replaySeconds' | 'replaySpeed' | 'replayAirMs'>>({ replaySeconds: 10, replaySpeed: 0.5, replayAirMs: 15_000 });
  useEffect(() => {
    void loadPrefs().then((pr) => setReplayCfg({ replaySeconds: pr.replaySeconds, replaySpeed: pr.replaySpeed, replayAirMs: pr.replayAirMs }));
  }, []);
  const changeReplay = (c: Partial<typeof replayCfg>) => {
    setReplayCfg((cur) => ({ ...cur, ...c }));
    void savePrefs(c);
  };
  const whenLabel = (atMs: number) => {
    const el = elapsedAt(r.score, atMs);
    return display.clock && (r.score.clockRunning || el > 0) ? `${r.score.period}ºT ${Math.floor(el / 60_000) + 1}'` : null;
  };
  const doReplay = async (via?: string) => {
    if (!pro) return proOnly('replay', 'O CORTAR continua salvando os lances.');
    if (replaying) return r.stopReplay();
    if (pausedRef.current != null) return toast.show('Volte do intervalo para o replay', 'info');
    const atMs = Date.now();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // a montagem começa no toque, junto com a abertura da prévia
    const prefetch = r.captureRange(atMs - replayCfg.replaySeconds * 1000, atMs);
    prefetch.catch(() => {});
    if (via !== 'voz') {
      setReview({ atMs, prefetch }); // revisão: prévia, ajuste, salvar, descartar ou no ar
      return;
    }
    // por voz (celular longe): põe no ar primeiro e salva por trás
    toast.show('Replay · voz', 'info');
    try {
      const uri = await prefetch;
      const err = await r.airReplay(uri, replayCfg.replaySpeed, replayCfg.replayAirMs);
      if (err) toast.show(err, 'error');
      await r.saveReplay(uri, atMs, replayCfg.replaySeconds);
    } catch (e) {
      toast.show((e as Error).message, 'error');
    }
  };
  const replayRef = useRef(doReplay);
  replayRef.current = doReplay;

  // Música da abertura/intervalo também toca no celular de quem grava (para saber o que a live está ouvindo).
  const screenMusic = phase === 'intro' || phase === 'countdown' ? intro : pausedAt != null ? pause : null;
  useMusic(screenMusic?.audio === 'file' ? screenMusic.audioUri : null, screenMusic != null && r.recordingSince != null, 0.5);

  const live = r.liveState === 'live';
  const liveBusy = r.liveState === 'connecting' || r.liveState === 'reconnecting';

  const toggleLive = () => {
    if (live || liveBusy) {
      Alert.alert('Encerrar a live?', 'A gravação no celular continua.', [
        { text: 'Continuar ao vivo', style: 'cancel' },
        {
          text: 'Encerrar live',
          style: 'destructive',
          onPress: () => void r.stopLive(),
        },
      ]);
      return;
    }
    if (!pro) return proOnly('live', 'No Grátis o jogo é gravado e cortado normalmente.');
    // Instagram troca a chave a cada live; sem chave salva, pede antes.
    if (!target || PLATFORMS[platform].keyPerLive || !targetReady(target)) setLiveSheet(true);
    else void goLive(target);
  };

  const goLive = async (t: LiveTarget) => {
    setLiveSheet(false);
    if (!pro) return proOnly('live');
    await saveTarget(t);
    setTarget(t);
    try {
      await r.startLive(streamUrl(t));
    } catch (e) {
      toast.show((e as Error).message, 'error');
    }
  };

  // Encerrar: o jogo inteiro sempre fica salvo no app (galeria é opcional, na página do jogo).
  const end = async () => {
    setSaving('Salvando o jogo inteiro…');
    try {
      await r.stop();
      await r.finalizeMarkers().catch(() => {}); // posição de cada lance no vídeo inteiro
      await buildFullVideo(game.id);
      await api.finishGame(game.id).catch(() => {});
      setSaving(null);
      router.replace({ pathname: '/game/[id]', params: { id: game.id } });
    } catch (e) {
      setSaving(null);
      Alert.alert('Não deu para juntar o vídeo do jogo', `${(e as Error).message}\n\nOs cortes estão salvos.`, [
        { text: 'OK', onPress: () => router.replace({ pathname: '/game/[id]', params: { id: game.id } }) },
      ]);
    }
  };

  const finish = () =>
    Alert.alert('Encerrar o jogo?', `${live ? 'A live também será encerrada. ' : ''}O jogo inteiro e os cortes ficam salvos no app.`, [
      { text: 'Continuar gravando', style: 'cancel' },
      { text: 'Encerrar', style: 'destructive', onPress: () => void end() },
    ]);

  const changeLogo = async (side: 'home' | 'away') => {
    if (!pro) return proOnly('logos');
    const name = side === 'home' ? game.homeTeam.name : game.awayTeam.name;
    if (logos[side]) {
      Alert.alert(`Escudo: ${name}`, undefined, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: () => {
            removeLogo(name);
            setLogos((l) => ({ ...l, [side]: null }));
          },
        },
        {
          text: 'Trocar',
          onPress: () => void pickLogo(name).then((uri) => uri && setLogos((l) => ({ ...l, [side]: uri }))),
        },
      ]);
      return;
    }
    const uri = await pickLogo(name).catch((e: Error) => {
      Alert.alert('Não deu para abrir a galeria', e.message);
      return null;
    });
    if (uri) setLogos((l) => ({ ...l, [side]: uri }));
  };

  const score = (side: 'home' | 'away', d: 1 | -1) => {
    void Haptics.selectionAsync().catch(() => {});
    r.setScore((x) => addPoint(x, side, d));
  };

  const now = Date.now();
  const warnings = [...(r.cameraError ? [r.cameraError] : []), ...(r.rec?.warnings ?? [])];
  const showBug = display.scoreboard || display.clock;
  // Controles do placar ficam embaixo: no topo do vídeo já aparece o placar que quem assiste vê.
  const bug = showBug ? (
    <View style={{ alignSelf: 'flex-start' }} pointerEvents="box-none">
      <ScoreBug
              game={game}
              display={display}
              score={r.score}
              now={now}
              logos={logos}
              onScore={score}
              onClock={() => r.setScore((x) => toggleClock(x, Date.now()))}
              onPeriod={() =>
                Alert.alert(`Começar o ${r.score.period + 1}º tempo?`, 'O cronômetro volta a zero.', [
                  { text: 'Cancelar', style: 'cancel' },
                  {
                    text: 'Próximo tempo',
                    onPress: () => r.setScore((x) => nextPeriod(x, Date.now())),
                  },
                ])
              }
              stacked={!landscape}
              onPeriodBack={() => {
                if (r.score.period <= 1) return;
                void Haptics.selectionAsync().catch(() => {});
                r.setScore((x) => prevPeriod(x, Date.now()));
                toast.show(`Voltou para o ${r.score.period - 1}º tempo`, 'info');
              }}
            />
    </View>
  ) : null;
  const cutSize = landscape ? 78 : 82;
  const statusRow = (
      <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]} pointerEvents="box-none">
        <RecBadge since={r.recordingSince} now={now} />
        {buttons.voiceCut && voiceState === 'listening' && (
          <View style={[s.badge, { paddingHorizontal: 8 }]} accessibilityLabel='Ouvindo "Corta!" e "Replay"'>
            <Icon name="mic" size={13} color={colors.accent} />
          </View>
        )}
        {streaming && <LivePill state={r.liveState} platform={PLATFORMS[platform].name} supported={LanceCamera.supportsLive} onPress={toggleLive} />}
        {replaying && (
          <View style={[s.badge, { backgroundColor: colors.accent }]}>
            <Text style={[s.badgeText, { color: colors.accentInk }]}>REPLAY NO AR</Text>
          </View>
        )}
        {isSimulated && (
          <View style={[s.badge, { backgroundColor: colors.warn }]}>
            <Text style={[s.badgeText, { color: '#111' }]}>SIMULADOR</Text>
          </View>
        )}
      </View>
  );
  const replayButton = (
    <RoundAction
      icon={replaying ? 'videocam' : 'repeat'}
      label={replaying ? 'Ao vivo' : 'Replay'}
      active={replaying}
      busy={r.replayState === 'preparing'}
      locked={!pro}
      onPress={() => void doReplay()}
    />
  );

  const tags = (vertical: boolean) =>
    buttons.showTags ? (
      <View style={vertical ? { gap: 6 } : s.tagRow}>
        {sportTags.map((t) => (
          <Pressable
            key={t.tag}
            onPress={() => cut(t.tag)}
            style={({ pressed }) => [s.tag, !vertical && { flex: 1 }, pressed && s.pressed]}
            accessibilityLabel={`Cortar: ${t.label}`}
          >
            <Text style={s.tagText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : null;

  return (
    <View style={s.root}>
      <CameraPreview style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.flash, { opacity: flash }]} />

      <View
        pointerEvents="box-none"
        style={[
          StyleSheet.absoluteFill,
          {
            paddingTop: insets.top + 10,
            paddingBottom: insets.bottom + 12,
            paddingLeft: insets.left + 12,
            paddingRight: insets.right + 12,
          },
        ]}
      >
        {/* topo: estado à esquerda, ferramentas discretas à direita */}
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          <View style={{ flex: 1, paddingTop: landscape ? 44 : 52, gap: 8 }} pointerEvents="box-none">
            {/* fica abaixo do placar que aparece no vídeo */}
            {warnings.length > 0 && (
              <Pressable
                onPress={() =>
                  Alert.alert('Avisos', warnings.join('\n\n'), [
                    ...(r.cameraError ? [{ text: 'Abrir configurações', onPress: () => void Linking.openSettings() }] : []),
                    ...(r.rec?.suggestSaver && !saver
                      ? [
                          {
                            text: 'Ativar modo economia',
                            onPress: () => setSaver(true),
                          },
                        ]
                      : []),
                    { text: 'OK' },
                  ])
                }
                style={s.warnChip}
              >
                <Icon name="warning" size={14} color="#111" />
                <Text style={s.warnText} numberOfLines={1}>
                  {warnings[0]}
                  {warnings.length > 1 ? ` (+${warnings.length - 1})` : ''}
                </Text>
              </Pressable>
            )}

            {!hintSeen && (
              <Pressable
                style={s.hint}
                onPress={() => {
                  setHintSeen(true);
                  void savePrefs({ extrasHintSeen: true });
                }}
              >
                <Text style={s.hintText}>Só o essencial na tela. Marcações, "Perdi o lance", voz e controle: ligue em</Text>
                <Icon name="options-outline" size={15} color={colors.accentInk} />
                <Icon name="close" size={16} color={colors.accentInk} />
              </Pressable>
            )}
          </View>
          <View style={[s.toolbar, landscape ? null : { flexDirection: 'column' }]}>
            <ToolButton icon="camera-reverse-outline" label="Inverter a câmera" onPress={() => void flipCamera()} />
            <ToolButton icon={micMuted ? 'mic-off' : 'mic-outline'} label={micMuted ? 'Ligar o microfone' : 'Desligar o microfone'} active={micMuted} onPress={toggleMic} />
            <ToolButton icon="pause" label="Intervalo" onPress={() => void applyPause(true)} />
            <ToolButton icon="options-outline" label="Ajustes" onPress={() => setSettingsOpen(true)} />
            <ToolButton icon="stop" label="Encerrar" danger onPress={finish} />
          </View>
        </View>

        <Toast msg={toast.msg} y={toast.y} />

        {storyAsk && (
          <View style={s.storyAsk}>
            <Icon name="logo-instagram" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={s.storyAskTitle}>Postar no Story?</Text>
              <Text style={s.storyAskText} numberOfLines={1}>
                {storyAsk.title}
              </Text>
            </View>
            <Pressable onPress={() => setStoryAsk(null)} style={({ pressed }) => [s.storyAskBtn, pressed && s.pressed]}>
              <Text style={s.storyAskBtnText}>AGORA NÃO</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const a = storyAsk;
                setStoryAsk(null);
                void postStory(a.uri, a.title).then((m) => m && toast.show(m, 'error'));
              }}
              style={({ pressed }) => [s.storyAskBtn, s.storyAskYes, pressed && s.pressed]}
            >
              <Text style={[s.storyAskBtnText, { color: colors.accentInk }]}>POSTAR</Text>
            </Pressable>
          </View>
        )}

        <View style={{ flex: 1 }} pointerEvents="none" />

        {landscape ? (
          <View style={{ marginRight: cutSize + 90 + (buttons.showTags ? 96 : 0), gap: 8 }} pointerEvents="box-none">
            {statusRow}
            <RecentStrip items={r.recent} />
            {bug}
          </View>
        ) : (
          <View style={{ gap: 10 }} pointerEvents="box-none">
            {statusRow}
            <RecentStrip items={r.recent} />
            {bug}
            <View style={s.shutterRow} pointerEvents="box-none">
              <View style={s.sideSlot}>{buttons.showMissed && <RoundAction icon="play-back" label="Perdi" onPress={() => setMissedOpen(true)} />}</View>
              <CutButton seconds={seconds} size={cutSize} onPress={() => cut()} onLongPress={() => cut(undefined, { seconds: LONG_SECONDS })} />
              <View style={s.sideSlot}>{replayButton}</View>
            </View>
            {tags(false)}
          </View>
        )}
      </View>

      {landscape && (
        <View
          pointerEvents="box-none"
          style={[
            s.rightColumn,
            {
              right: insets.right + 14,
              top: insets.top + 60,
              bottom: insets.bottom + 12,
            },
          ]}
        >
          {tags(true)}
          <View style={{ alignItems: 'center', gap: 12 }} pointerEvents="box-none">
            {replayButton}
            <CutButton seconds={seconds} size={cutSize} onPress={() => cut()} onLongPress={() => cut(undefined, { seconds: LONG_SECONDS })} />
            {buttons.showMissed && <RoundAction icon="play-back" label="Perdi" onPress={() => setMissedOpen(true)} />}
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
        buttons={buttons}
        onButtons={changeButtons}
        logos={logos}
        onLogo={(side) => {
          setSettingsOpen(false);
          void changeLogo(side);
        }}
        game={game}
        seconds={seconds}
        bufferedMs={r.bufferedMs}
        platform={platform}
        replay={replayCfg}
        story={storyOn}
        onStory={changeStory}
        onReplay={changeReplay}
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

      {phase === 'intro' && (
        <IntroOverlay
          intro={intro}
          onIntro={changeIntro}
          pause={pause}
          onPause={changePause}
          buttons={buttons}
          onButtons={changeButtons}
          matchLine={matchLine}
          ready={r.recordingSince != null}
          cameraError={r.cameraError}
          busy={introBusy}
          onStart={() => void startMatch()}
          live={streaming && LanceCamera.supportsLive ? <LivePill state={r.liveState} platform={PLATFORMS[platform].name} supported onPress={toggleLive} /> : null}
          logos={logos}
          homeName={game.homeTeam.name}
          awayName={game.awayTeam.name}
          onLogo={(side) => void changeLogo(side)}
        />
      )}

      {phase === 'countdown' && (
        <View style={[StyleSheet.absoluteFill, s.countdown]} pointerEvents="none">
          <Text style={s.countNum}>{count ?? '…'}</Text>
          <Text style={s.countText}>{count == null ? 'ABRINDO A CÂMERA' : 'PREPARE-SE'}</Text>
        </View>
      )}

      {pausedAt != null && (
        <PausedOverlay
          pause={pause}
          since={pausedAt}
          now={now}
          live={live}
          busy={pauseBusy}
          scoreLine={scoreLine}
          onResume={() => void applyPause(false)}
          onEdit={() => setPauseEdit(true)}
        />
      )}

      <ReplayReview
        atMs={reviewAt}
        seconds={replayCfg.replaySeconds}
        airSpeed={replayCfg.replaySpeed}
        when={reviewAt != null ? whenLabel(reviewAt) : null}
        onAir={replaying}
        prefetch={review?.prefetch ?? null}
        capture={(from, to) => r.captureRange(from, to)}
        onShow={(uri, speed) => r.airReplay(uri, speed, replayCfg.replayAirMs)}
        onStopAir={r.stopReplay}
        onSave={async (uri, atMs, secs) => {
          await r.saveReplay(uri, atMs, secs);
          toast.show('Replay salvo nos lances do jogo', 'ok');
        }}
        onClose={() => setReview(null)}
      />

      <PauseSheet open={pauseEdit} pause={pause} onChange={changePause} onClose={() => setPauseEdit(false)} />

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
        Animated.timing(blink, {
          toValue: 0.15,
          duration: 650,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(blink, {
          toValue: 1,
          duration: 650,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [blink]);
  return (
    <View style={s.badge}>
      <Animated.View style={[s.recDot, { opacity: blink }]} />
      <Text style={s.badgeText}>{p.since != null ? formatElapsed(p.now - p.since) : 'REC'}</Text>
    </View>
  );
}

function LivePill(p: { state: string; platform: string; supported: boolean; onPress: () => void }) {
  if (!p.supported) return null;
  const on = p.state === 'live';
  const busy = p.state === 'connecting' || p.state === 'reconnecting';
  return (
    <Pressable onPress={p.onPress} style={({ pressed }) => [s.badge, on && { backgroundColor: colors.rec }, !on && !busy && s.liveIdle, pressed && s.pressed]}>
      {busy ? <ActivityIndicator size="small" color="#fff" /> : <View style={[s.liveDot, on && { backgroundColor: '#fff' }]} />}
      <Text style={s.badgeText}>{on ? `AO VIVO · ${p.platform.toUpperCase()}` : busy ? (p.state === 'connecting' ? 'CONECTANDO' : 'RECONECTANDO') : 'INICIAR LIVE'}</Text>
    </Pressable>
  );
}

/** Botão de ferramenta discreto (barra de cima). */
function ToolButton(p: { icon: IconName; label: string; onPress: () => void; danger?: boolean; active?: boolean }) {
  return (
    <Pressable onPress={p.onPress} accessibilityLabel={p.label} hitSlop={4} style={({ pressed }) => [s.tool, p.active && s.toolActive, pressed && s.pressed]}>
      {p.danger ? <View style={s.stopSquare} /> : <Icon name={p.icon} size={19} color={p.active ? colors.rec : '#fff'} />}
    </Pressable>
  );
}

/** Ação ao lado do CORTAR (Replay, Perdi o lance): círculo com rótulo. */
function RoundAction(p: { icon: IconName; label: string; onPress: () => void; active?: boolean; busy?: boolean; locked?: boolean }) {
  return (
    <Pressable onPress={p.onPress} accessibilityLabel={p.label} style={({ pressed }) => [{ alignItems: 'center', gap: 3 }, pressed && s.pressed]}>
      <View style={[s.round, p.active && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
        {p.busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name={p.icon} size={20} color={p.active ? colors.accentInk : '#fff'} />}
        {p.locked && (
          <View style={s.roundLock}>
            <Text style={s.roundLockText}>PRO</Text>
          </View>
        )}
      </View>
      <Text style={s.roundLabel}>{p.label}</Text>
    </Pressable>
  );
}

function CutButton(p: { seconds: number; onPress: () => void; onLongPress: () => void; size: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  const press = (to: number) =>
    Animated.spring(scale, {
      toValue: to,
      useNativeDriver: true,
      speed: 40,
      bounciness: 8,
    }).start();
  return (
    <Pressable
      onPressIn={() => press(0.92)}
      onPressOut={() => press(1)}
      onPress={p.onPress}
      onLongPress={p.onLongPress}
      delayLongPress={450}
      accessibilityRole="button"
      accessibilityLabel={`Salvar os últimos ${p.seconds} segundos. Segure para ${LONG_SECONDS} segundos`}
    >
      <Animated.View style={[s.cutRing, { width: p.size, height: p.size, borderRadius: p.size / 2, transform: [{ scale }] }]}>
        <View style={[s.cutInner, { borderRadius: p.size / 2 }]}>
          <Text style={s.cutText}>CORTAR</Text>
          <Text style={s.cutSub}>{p.seconds}s</Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Placar compacto no estilo de transmissão. Toque no número = gol,
 * segure = tira um. Toque no relógio = inicia/pausa; no período = próximo tempo.
 */
function ScoreBug(p: {
  game: Game;
  display: DisplaySettings;
  score: ReturnType<typeof useRecorder>['score'];
  now: number;
  logos: { home: string | null; away: string | null };
  onScore: (side: 'home' | 'away', d: 1 | -1) => void;
  onClock: () => void;
  onPeriod: () => void;
  onPeriodBack: () => void;
  stacked?: boolean;
}) {
  const team = (side: 'home' | 'away') => {
    const t = side === 'home' ? p.game.homeTeam : p.game.awayTeam;
    const logo = p.logos[side];
    return (
      <Pressable
        onPress={() => p.onScore(side, 1)}
        onLongPress={() => p.onScore(side, -1)}
        delayLongPress={500}
        style={({ pressed }) => [s.bugTeam, pressed && { backgroundColor: 'rgba(245,208,0,0.25)' }]}
        accessibilityLabel={`Gol de ${t.name}. Segure para tirar`}
      >
        {logo ? <Image source={{ uri: logo }} style={s.bugLogo} /> : <View style={[s.bugBar, { backgroundColor: t.color ?? colors.muted }]} />}
        <Text style={s.bugName} numberOfLines={1}>
          {(t.shortName ?? t.name).slice(0, p.stacked ? 7 : 10)}
        </Text>
        <Text style={s.bugNum}>{side === 'home' ? p.score.home : p.score.away}</Text>
      </Pressable>
    );
  };
  const clock = p.display.clock ? (
        <>
          <Pressable
            onPress={p.onClock}
            style={({ pressed }) => [s.bugClock, p.score.clockRunning ? null : s.bugClockPaused, pressed && s.pressed]}
            accessibilityLabel={p.score.clockRunning ? 'Pausar o tempo' : 'Iniciar o tempo'}
          >
            {!p.score.clockRunning && <Icon name="play" size={12} color={colors.accentInk} />}
            <Text style={[s.bugClockText, !p.score.clockRunning && { color: colors.accentInk }]}>{formatClock(elapsedAt(p.score, p.now))}</Text>
          </Pressable>
          <Pressable
            onPress={p.onPeriod}
            onLongPress={p.onPeriodBack}
            delayLongPress={500}
            style={({ pressed }) => [s.bugPeriod, pressed && s.pressed]}
            accessibilityLabel="Próximo tempo. Segure para voltar um tempo"
          >
            <Text style={s.bugClockText}>{p.score.period}ºT</Text>
          </Pressable>
        </>
      ) : null;
  const teams = p.display.scoreboard ? (
    <>
      {team('home')}
      <View style={s.bugSep} />
      {team('away')}
    </>
  ) : null;
  return (
    <View style={s.bug}>
      {teams}
      {clock}
    </View>
  );
}

function RecentStrip({ items }: { items: RecentClip[] }) {
  if (items.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flexGrow: 0 }}>
      {items.slice(0, 3).map((c) => (
        <Pressable
          key={c.tapId}
          disabled={c.state !== 'pronto' && !c.localUri && c.state !== 'erro'}
          onPress={() => {
            if (c.state === 'pronto' && c.clip) router.push(`/clip/${c.clip.id}`);
            else if (c.localUri) void Sharing.shareAsync(c.localUri, { mimeType: 'video/mp4' });
            else if (c.error) Alert.alert('Corte não salvo', c.error);
          }}
          style={({ pressed }) => [
            s.clipCard,
            c.state === 'pronto' && { borderLeftColor: colors.accent },
            c.state === 'erro' && { borderLeftColor: colors.rec },
            pressed && s.pressed,
          ]}
        >
          {(c.state === 'salvando' || c.state === 'enviando') && <ActivityIndicator size="small" color="#fff" />}
          <Text style={s.clipTitle} numberOfLines={1}>
            {c.clip?.title ?? (c.state === 'erro' ? 'Corte falhou' : 'Salvando…')}
          </Text>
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
  buttons: Buttons;
  onButtons: (b: Partial<Buttons>) => void;
  logos: { home: string | null; away: string | null };
  onLogo: (side: 'home' | 'away') => void;
  game: Game;
  seconds: number;
  bufferedMs: number;
  platform: LivePlatform;
  onEditLive: () => void;
  replay: Pick<RecorderPrefs, 'replaySeconds' | 'replaySpeed' | 'replayAirMs'>;
  story: boolean;
  onStory: (v: boolean) => void;
  onReplay: (c: Partial<Pick<RecorderPrefs, 'replaySeconds' | 'replaySpeed' | 'replayAirMs'>>) => void;
}) {
  const pro = useSession().plan.plan === 'pro';
  const pick = <T,>(values: readonly T[], value: T, label: (v: T) => string, on: (v: T) => void) => (
    <View style={[s.row, { marginVertical: 6 }]}>
      {values.map((v) => (
        <Pressable key={String(v)} onPress={() => (pro ? on(v) : proOnly('replay'))} style={[s.optChip, v === value && s.optChipOn]}>
          <Text style={[s.optChipText, v === value && { color: colors.accentInk }]}>{label(v)}</Text>
        </Pressable>
      ))}
    </View>
  );
  const insets = useSafeAreaInsets();
  const logoRow = (side: 'home' | 'away') => {
    const name = side === 'home' ? p.game.homeTeam.name : p.game.awayTeam.name;
    const uri = p.logos[side];
    return (
      <Pressable key={side} onPress={() => p.onLogo(side)} style={s.liveRow}>
        <View style={[s.row, { flex: 1 }]}>
          {uri ? <Image source={{ uri }} style={s.bugLogo} /> : <Icon name="shield-outline" size={22} color={colors.muted} />}
          <Text style={s.liveRowText} numberOfLines={1}>
            {name}
          </Text>
        </View>
        <Text style={[s.liveRowText, { color: colors.accent }]}>{uri ? 'TROCAR' : 'ESCUDO'}</Text>
      </Pressable>
    );
  };
  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.scrim} onPress={p.onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView>
          <Text style={s.sheetTitle}>BOTÕES NA TELA</Text>
          <Text style={s.sheetHint}>CORTAR, placar e encerrar ficam sempre.</Text>
          <ToggleRow title="Marcações" hint="Corte já sai com o nome" value={p.buttons.showTags} onChange={(v) => p.onButtons({ showTags: v })} />
          <ToggleRow title="Perdi o lance" hint="Corta um lance que já passou" value={p.buttons.showMissed} onChange={(v) => p.onButtons({ showMissed: v })} />
          <ToggleRow
            title='Comando de voz "Corta!"'
            hint="Fale e o lance é salvo"
            value={p.buttons.voiceCut}
            locked={!pro}
            onLocked={() => proOnly('voiceCut')}
            onChange={(v) => p.onButtons({ voiceCut: v })}
          />
          <ToggleRow
            title="Botão de volume corta"
            hint="Ou controle Bluetooth"
            value={p.buttons.volumeCut}
            locked={!pro}
            onLocked={() => proOnly('volumeCut')}
            onChange={(v) => p.onButtons({ volumeCut: v })}
          />

          <Text style={[s.sheetTitle, { marginTop: 18 }]}>REPLAY{pro ? '' : ' · PRO'}</Text>
          <Text style={s.optLabel}>Quanto pega para trás</Text>
          {pick([10, 20, 30, 60, 120, 300] as const, p.replay.replaySeconds, (v) => (v < 60 ? `${v} s` : `${v / 60} min`), (v) => p.onReplay({ replaySeconds: v }))}
          <Text style={s.optLabel}>Câmera lenta no ar</Text>
          {pick([0.5, 0.25] as const, p.replay.replaySpeed, (v) => `${String(v).replace('.', ',')}x`, (v) => p.onReplay({ replaySpeed: v }))}
          <Text style={s.optLabel}>Tempo no ar (depois volta ao vivo)</Text>
          {pick([15_000, 30_000, 60_000, 0] as const, p.replay.replayAirMs, (v) => (v === 0 ? 'Inteiro' : v < 60_000 ? `${v / 1000} s` : '1 min'), (v) => p.onReplay({ replayAirMs: v }))}

          <Text style={[s.sheetTitle, { marginTop: 18 }]}>INSTAGRAM</Text>
          <ToggleRow
            title="Story a cada corte"
            hint="Pergunta antes de abrir o Instagram"
            value={p.story}
            locked={!pro}
            onLocked={() => proOnly('story')}
            onChange={p.onStory}
          />

          <Text style={[s.sheetTitle, { marginTop: 18 }]}>NO VÍDEO</Text>
          <ToggleRow title="Placar" hint="Times e gols" value={p.display.scoreboard} onChange={(v) => p.onDisplay({ ...p.display, scoreboard: v })} />
          <ToggleRow title="Tempo de jogo" hint="Cronômetro e período" value={p.display.clock} onChange={(v) => p.onDisplay({ ...p.display, clock: v })} />
          {p.display.scoreboard && [logoRow('home'), logoRow('away')]}

          <Text style={[s.sheetTitle, { marginTop: 18 }]}>GRAVAÇÃO</Text>
          <ToggleRow title="Modo economia" hint="Esquenta menos" value={p.saver} onChange={p.onSaver} />
          <Text style={s.infoText}>
            {p.game.orientation === 'portrait' ? 'Em pé' : 'Deitado'} · cortes de {p.seconds}s (segure: {LONG_SECONDS}s) · {formatElapsed(p.bufferedMs)} no celular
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
          <Pressable
            onPress={() => {
              p.onClose();
              router.push('/help');
            }}
            style={s.liveRow}
          >
            <Text style={s.liveRowText}>Como funciona cada botão</Text>
            <Text style={[s.liveRowText, { color: colors.accent }]}>VER →</Text>
          </Pressable>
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
              <Pressable
                key={id}
                onPress={() => p.onPlatform(id)}
                style={[
                  s.platform,
                  id === p.platform && {
                    borderColor: colors.accent,
                    backgroundColor: colors.surface2,
                  },
                ]}
              >
                <Text style={[s.platformText, id === p.platform && { color: colors.fg }]}>{PLATFORMS[id].name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.sheetHint}>{info.help}</Text>
          <Pressable
            onPress={() => {
              p.onClose();
              router.push({
                pathname: '/live-help',
                params: { platform: p.platform },
              });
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
          <TextInput
            value={key}
            onChangeText={setKey}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            placeholder="cole aqui"
            placeholderTextColor={colors.faint}
            style={s.input}
          />
        </ScrollView>
        <Pressable
          disabled={!targetReady(t)}
          style={({ pressed }) => [s.sheetBtn, { backgroundColor: colors.rec }, !targetReady(t) && { opacity: 0.4 }, pressed && s.pressed]}
          onPress={() => p.onStart(t)}
        >
          <Text style={[s.sheetBtnText, { color: '#fff' }]}>● INICIAR LIVE</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

/** Perdi o lance: corta um momento que já passou (a gravação inteira fica no celular). */
function MissedSheet(p: { open: boolean; recordedMs: number; seconds: number; onClose: () => void; onPick: (agoMs: number) => void }) {
  const pro = useSession().plan.plan === 'pro';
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
            const locked = !pro && min > FREE_MISSED_MAX_MIN;
            return (
              <Pressable
                key={min}
                disabled={!ok && !locked}
                onPress={() => (locked ? proOnly('missedLong') : p.onPick(min * 60_000))}
                style={({ pressed }) => [s.missed, (!ok || locked) && { opacity: 0.35 }, pressed && s.pressed]}
              >
                <Text style={s.missedNum}>{min}</Text>
                <Text style={s.missedUnit}>{locked ? 'PRO' : 'MIN ATRÁS'}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

/**
 * Abertura: enquanto quem assiste vê "Já vamos começar", quem grava ajusta
 * a abertura, os botões, a pausa e os escudos, e toca em COMEÇAR O JOGO.
 */
function IntroOverlay(p: {
  intro: PauseSettings;
  onIntro: (p: PauseSettings) => void;
  pause: PauseSettings;
  onPause: (p: PauseSettings) => void;
  buttons: Buttons;
  onButtons: (b: Partial<Buttons>) => void;
  matchLine: string;
  ready: boolean;
  cameraError: string | null;
  busy: boolean;
  onStart: () => void;
  live: React.ReactNode;
  logos: { home: string | null; away: string | null };
  homeName: string;
  awayName: string;
  onLogo: (side: 'home' | 'away') => void;
}) {
  const pro = useSession().plan.plan === 'pro';
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const [open, setOpen] = useState<'intro' | 'buttons' | 'pause' | 'logos' | null>('intro');
  const previewW = Math.min(win.width - 40, win.height * 0.32 * (16 / 9));
  const section = (key: NonNullable<typeof open>, title: string, body: React.ReactNode) => (
    <View style={s.introSection}>
      <Pressable onPress={() => setOpen(open === key ? null : key)} style={s.introHead}>
        <Text style={s.sheetTitle}>{title}</Text>
        <Icon name={open === key ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
      </Pressable>
      {open === key && body}
    </View>
  );
  const logoBtn = (side: 'home' | 'away', name: string) => (
    <Pressable key={side} onPress={() => p.onLogo(side)} style={s.liveRow}>
      <View style={[s.row, { flex: 1 }]}>
        {p.logos[side] ? <Image source={{ uri: p.logos[side]! }} style={s.bugLogo} /> : <Icon name="shield-outline" size={22} color={colors.muted} />}
        <Text style={s.liveRowText} numberOfLines={1}>
          {name}
        </Text>
      </View>
      <Text style={[s.liveRowText, { color: colors.accent }]}>{p.logos[side] ? 'TROCAR' : 'ESCUDO'}</Text>
    </Pressable>
  );
  return (
    <View style={[StyleSheet.absoluteFill, s.paused, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 10 }]}>
          <View style={[s.badge, { backgroundColor: colors.accent }]}>
            <Text style={[s.badgeText, { color: colors.accentInk }]}>ANTES DO JOGO</Text>
          </View>
          {p.live}
        </View>
        <PausePreview pause={p.intro} fallbackSubtitle={p.matchLine} width={previewW} />
        <Text style={s.pausedHint}>
          {p.cameraError ? p.cameraError : p.ready ? 'Quem assiste vê esta tela. O vídeo do jogo começa quando você tocar em COMEÇAR.' : 'Abrindo a câmera…'}
        </Text>
        {section('intro', 'TELA DE ABERTURA', <PauseEditor pro={pro} pause={p.intro} onChange={p.onIntro} />)}
        {section('buttons', 'BOTÕES NA TELA', <ButtonsEditor card pro={pro} value={p.buttons} onChange={p.onButtons} />)}
        {section('pause', 'TELA DE PAUSA', <PauseEditor pro={pro} pause={p.pause} onChange={p.onPause} />)}
        {section('logos', 'ESCUDOS', [logoBtn('home', p.homeName), logoBtn('away', p.awayName)])}
      </ScrollView>
      <Pressable onPress={p.onStart} disabled={p.busy} style={({ pressed }) => [s.resume, pressed && s.pressed]}>
        {p.busy ? <ActivityIndicator color={colors.accentInk} /> : <Icon name="play" size={22} color={colors.accentInk} />}
        <Text style={s.resumeText}>COMEÇAR O JOGO</Text>
      </Pressable>
    </View>
  );
}

/** Tela de quem grava durante a pausa: prévia do que a live mostra + continuar. */
function PausedOverlay(p: {
  pause: PauseSettings;
  since: number;
  now: number;
  live: boolean;
  busy: boolean;
  scoreLine: string | null;
  onResume: () => void;
  onEdit: () => void;
}) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  // prévia 16:9 que cabe em pé e deitado
  const previewW = Math.min(win.width - 40, win.height * 0.36 * (16 / 9));
  const audio = p.pause.audio === 'file' ? `♪ ${p.pause.audioName ?? 'Música'}` : p.pause.audio === 'mic' ? 'Microfone ligado' : 'Sem som';
  return (
    <View style={[StyleSheet.absoluteFill, s.paused, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      <View style={[s.pausedPreview, { width: previewW }]}>
        {p.pause.imageUri ? <Image source={{ uri: p.pause.imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <View style={s.pausedStripe} />}
        <View style={s.pausedShade} />
        <Text style={s.pausedTitle}>{p.pause.title.toUpperCase()}</Text>
        {(p.pause.subtitle || p.scoreLine) && <Text style={s.pausedSub}>{p.pause.subtitle || p.scoreLine}</Text>}
      </View>
      <View style={[s.row, { justifyContent: 'center', marginTop: 12 }]}>
        <View style={[s.badge, { backgroundColor: colors.warn }]}>
          <Icon name="pause" size={14} color="#111" />
          <Text style={[s.badgeText, { color: '#111' }]}>PAUSADO {formatElapsed(p.now - p.since)}</Text>
        </View>
        <View style={s.badge}>
          <Icon name="musical-notes" size={14} color={colors.accent} />
          <Text style={s.badgeText} numberOfLines={1}>
            {audio}
          </Text>
        </View>
      </View>
      <Text style={s.pausedHint}>{p.live ? 'Quem assiste a live vê esta tela. O intervalo também fica no vídeo do jogo.' : 'O intervalo fica no vídeo do jogo.'}</Text>
      <View style={{ flex: 1 }} />
      <Pressable onPress={p.onResume} disabled={p.busy} style={({ pressed }) => [s.resume, pressed && s.pressed]}>
        {p.busy ? <ActivityIndicator color={colors.accentInk} /> : <Icon name="play" size={22} color={colors.accentInk} />}
        <Text style={s.resumeText}>CONTINUAR</Text>
      </Pressable>
      <Pressable onPress={p.onEdit} style={({ pressed }) => [s.pauseEditBtn, pressed && s.pressed]}>
        <Text style={s.pauseEditText}>TROCAR IMAGEM, TEXTO OU SOM</Text>
      </Pressable>
    </View>
  );
}

/** O que aparece e toca na pausa. */
function PauseSheet(p: { open: boolean; pause: PauseSettings; onChange: (p: PauseSettings) => void; onClose: () => void }) {
  const pro = useSession().plan.plan === 'pro';
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.scrim} onPress={p.onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <Text style={s.sheetTitle}>TELA DE PAUSA</Text>
          <Text style={s.sheetHint}>O que a live mostra na pausa.</Text>
          <PauseEditor pro={pro} pause={p.pause} onChange={p.onChange} />
        </ScrollView>
        <Pressable style={({ pressed }) => [s.sheetBtn, pressed && s.pressed]} onPress={p.onClose}>
          <Text style={s.sheetBtnText}>PRONTO</Text>
        </Pressable>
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
    Animated.spring(y, {
      toValue: 1,
      useNativeDriver: true,
      speed: 18,
      bounciness: 4,
    }).start();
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
        {
          borderLeftColor: tone === 'ok' ? colors.accent : tone === 'error' ? colors.rec : '#fff',
        },
        {
          opacity: p.y,
          transform: [
            {
              translateY: p.y.interpolate({
                inputRange: [0, 1],
                outputRange: [-10, 0],
              }),
            },
          ],
        },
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
  waitText: {
    color: colors.fg,
    fontFamily: fonts.heading,
    fontSize: 22,
    letterSpacing: 1.5,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pressed: { opacity: 0.7 },
  flash: { borderWidth: 6, borderColor: colors.accent },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BAR,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
  },
  badgeText: {
    color: '#fff',
    fontFamily: fonts.heading,
    fontSize: 14,
    letterSpacing: 0.8,
  },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.rec },
  liveIdle: { borderWidth: 1, borderColor: colors.rec },
  liveDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.rec,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(8,9,11,0.5)',
    borderRadius: 22,
    padding: 3,
    gap: 2,
  },
  tool: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  toolActive: { backgroundColor: 'rgba(229,57,53,0.22)' },
  stopSquare: { width: 13, height: 13, borderRadius: 2, backgroundColor: colors.rec },
  round: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(8,9,11,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundLock: { position: 'absolute', top: -5, right: -8, backgroundColor: colors.accent, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  roundLockText: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 9, letterSpacing: 0.5 },
  roundLabel: { color: '#fff', fontFamily: fonts.heading, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 },
  shutterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 },
  sideSlot: { width: 64, alignItems: 'center' },

  toast: {
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: 'rgba(8,9,11,0.92)',
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderLeftWidth: 4,
    maxWidth: '80%',
  },
  storyAsk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'center',
    marginTop: 10,
    maxWidth: 460,
    width: '100%',
    backgroundColor: 'rgba(8,9,11,0.92)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  storyAskTitle: { color: '#fff', fontFamily: fonts.heading, fontSize: 15, letterSpacing: 0.4 },
  storyAskText: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  storyAskBtn: { height: 34, paddingHorizontal: 10, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  storyAskYes: { backgroundColor: colors.accent, borderColor: colors.accent },
  storyAskBtnText: { color: '#fff', fontFamily: fonts.heading, fontSize: 13, letterSpacing: 0.6 },
  toastText: { color: '#fff', fontFamily: fonts.bodyBold, fontSize: 14 },

  warnChip: {
    marginTop: 8,
    alignSelf: 'flex-start',
    maxWidth: '70%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.warn,
    borderRadius: 4,
    paddingHorizontal: 10,
    height: 30,
  },
  warnText: {
    color: '#111',
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    flexShrink: 1,
  },
  hint: {
    marginTop: 8,
    alignSelf: 'flex-start',
    maxWidth: 330,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  hintText: {
    color: colors.accentInk,
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    flexShrink: 1,
  },

  bug: {
    flexDirection: 'row',
    alignItems: 'stretch',
    alignSelf: 'flex-start',
    backgroundColor: BAR,
    borderRadius: 6,
    overflow: 'hidden',
    height: 34,
  },
  bugTeam: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  bugBar: { width: 4, alignSelf: 'stretch' },
  bugLogo: { width: 20, height: 20, marginLeft: 6, borderRadius: 2 },
  bugName: {
    color: '#fff',
    fontFamily: fonts.heading,
    fontSize: 13,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    maxWidth: 78,
  },
  bugNum: {
    color: '#fff',
    fontFamily: fonts.display,
    fontSize: 20,
    minWidth: 14,
    textAlign: 'center',
    includeFontPadding: false,
  },
  bugSep: { width: 1, backgroundColor: LINE },
  bugClock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    borderLeftWidth: 1,
    borderLeftColor: LINE,
  },
  bugClockPaused: { backgroundColor: colors.accent },
  bugClockText: {
    color: '#fff',
    fontFamily: fonts.heading,
    fontSize: 14,
    letterSpacing: 0.4,
  },
  bugPeriod: {
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderLeftWidth: 1,
    borderLeftColor: LINE,
  },

  cutRing: { padding: 4, backgroundColor: 'rgba(255,255,255,0.92)' },
  cutInner: {
    flex: 1,
    backgroundColor: colors.rec,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cutText: {
    color: '#fff',
    fontFamily: fonts.display,
    fontSize: 17,
    includeFontPadding: false,
  },
  cutSub: {
    color: 'rgba(255,255,255,0.85)',
    fontFamily: fonts.heading,
    fontSize: 11,
    letterSpacing: 0.8,
  },

  rightColumn: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tagRow: { flexDirection: 'row', gap: 6 },
  optLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, marginTop: 6 },
  optChip: { height: 34, minWidth: 56, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  optChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  optChipText: { color: colors.fg, fontFamily: fonts.heading, fontSize: 15 },
  tag: {
    backgroundColor: 'rgba(8,9,11,0.55)',
    minWidth: 64,
    height: 32,
    borderRadius: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  tagText: {
    color: '#fff',
    fontFamily: fonts.heading,
    fontSize: 13,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },

  clipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BAR,
    borderRadius: 15,
    paddingHorizontal: 10,
    height: 30,
    borderLeftWidth: 3,
    borderLeftColor: LINE,
    maxWidth: 220,
  },
  clipTitle: {
    color: '#fff',
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    flexShrink: 1,
  },

  saving: {
    backgroundColor: 'rgba(0,0,0,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  savingText: { color: '#fff', fontFamily: fonts.heading, fontSize: 20 },
  savingHint: { color: colors.muted, fontFamily: fonts.body },

  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.55)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    padding: 20,
    maxHeight: '88%',
    borderTopWidth: 3,
    borderTopColor: colors.accent,
  },
  sheetTitle: {
    color: colors.fg,
    fontFamily: fonts.heading,
    fontSize: 18,
    letterSpacing: 1.6,
  },
  sheetHint: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 14,
    marginVertical: 8,
    lineHeight: 20,
  },
  infoText: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 13,
    paddingVertical: 12,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  liveRowText: {
    color: colors.fg,
    fontFamily: fonts.heading,
    fontSize: 17,
    letterSpacing: 0.8,
    flexShrink: 1,
  },
  platform: {
    paddingHorizontal: 14,
    height: 42,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
    marginRight: 6,
    marginBottom: 6,
  },
  platformText: {
    color: colors.muted,
    fontFamily: fonts.heading,
    fontSize: 17,
    letterSpacing: 0.6,
  },
  inputLabel: {
    color: colors.muted,
    fontFamily: fonts.label,
    fontSize: 13,
    letterSpacing: 1.2,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    minHeight: 52,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    color: colors.fg,
    fontFamily: fonts.bodyMedium,
    fontSize: 16,
    paddingHorizontal: 12,
  },
  missed: {
    width: 92,
    height: 78,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginBottom: 8,
  },
  missedNum: {
    color: colors.fg,
    fontFamily: fonts.display,
    fontSize: 32,
    includeFontPadding: false,
  },
  missedUnit: {
    color: colors.muted,
    fontFamily: fonts.label,
    fontSize: 11,
    letterSpacing: 1,
  },
  paused: { backgroundColor: colors.bg, paddingHorizontal: 20 },
  pausedPreview: { aspectRatio: 16 / 9, alignSelf: 'center', borderRadius: 6, overflow: 'hidden', backgroundColor: '#0D0E10', justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 14, borderWidth: 1, borderColor: LINE },
  pausedStripe: { position: 'absolute', right: 40, top: -60, width: 46, height: 400, backgroundColor: colors.accent, transform: [{ rotate: '24deg' }] },
  pausedShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%', backgroundColor: 'rgba(0,0,0,0.45)' },
  pausedTitle: { color: '#fff', fontFamily: fonts.display, fontSize: 30, includeFontPadding: false },
  pausedSub: { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.heading, fontSize: 15, letterSpacing: 0.5 },
  countdown: { backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  countNum: { color: colors.accent, fontFamily: fonts.display, fontSize: 160, includeFontPadding: false },
  countText: { color: '#fff', fontFamily: fonts.heading, fontSize: 20, letterSpacing: 2 },
  introSection: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  introHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16 },
  pausedHint: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, textAlign: 'center', marginTop: 10 },
  resume: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, borderRadius: 6, minHeight: 64 },
  resumeText: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 24, letterSpacing: 1.6 },
  pauseEditBtn: { alignItems: 'center', paddingVertical: 14 },
  pauseEditText: { color: colors.fg, fontFamily: fonts.heading, fontSize: 15, letterSpacing: 1 },
  pauseThumb: { width: 44, height: 26, borderRadius: 3 },
  sheetBtn: {
    marginTop: 12,
    backgroundColor: colors.accent,
    borderRadius: 4,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBtnText: {
    color: colors.accentInk,
    fontFamily: fonts.heading,
    fontSize: 20,
    letterSpacing: 1.4,
  },
});
