/**
 * Orquestra a tela de gravação: câmera nativa, buffer local, live, placar,
 * saúde do aparelho e o botão de corte.
 */
import * as Battery from 'expo-battery';
import { Directory, File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { api, ApiError, isOffline, type Clip, type DisplaySettings, type Game } from '../api/client';
import { autoClipTitle } from '../lib/titles';
import { clipThumb } from './gameMedia';
import { localStore } from './localStore';
import { syncClock } from '../lib/clock';
import { PROFILES, recommend, type Recommendation, type ThermalState } from '../lib/health';
import { newTapId } from '../lib/ids';
import { elapsedAt, formatClock, initialScore, type ScoreState } from '../lib/scoreboard';
import { SegmentRing } from '../lib/segmentRing';
import { TapQueue, type PendingTap, type SendResult } from '../lib/tapQueue';
import { LanceCamera, type LiveState } from '../native/LanceCamera';

/** Pedaços de 4 s: cada troca de arquivo no CameraX custa alguns quadros. */
const SEGMENT_MS = 4000;
/** Replay: os últimos 8 segundos, em câmera lenta (0,6x ≈ 13 s no ar). */
export const REPLAY_SECONDS = 8;
export const REPLAY_SPEED = 0.6;

/** Câmera é obrigatória; sem microfone grava só vídeo. */
async function ensurePermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.CAMERA,
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  ]);
  return r[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED;
}

function dir(name: string): Directory {
  const d = new Directory(Paths.document, name);
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

const tapFile = () => new File(Paths.document, 'pending-taps.json');
const queue = new TapQueue({
  async load() {
    const f = tapFile();
    return f.exists ? (JSON.parse(await f.text()) as PendingTap[]) : [];
  },
  async save(taps) {
    await tapFile().write(JSON.stringify(taps));
  },
});

export interface RecentClip {
  tapId: string;
  clip: Clip | null;
  state: 'salvando' | 'enviando' | 'pronto' | 'erro';
  /** Arquivo do corte no celular (antes de terminar o envio). */
  localUri?: string;
  error?: string;
  /** Ex.: LIMIT_CLIPS quando o plano grátis bateu o limite de cortes. */
  code?: string;
}

export function useRecorder(
  game: Game | null,
  opts: { seconds: number; saverMode: boolean; display: DisplaySettings; logos?: { home: string | null; away: string | null } },
) {
  const [liveState, setLiveState] = useState<LiveState>('idle');
  const [uplinkKbps, setUplinkKbps] = useState<number | null>(null);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [score, setScore] = useState<ScoreState>(() => initialScore(Date.now()));
  const [recent, setRecent] = useState<RecentClip[]>([]);
  const [bufferedMs, setBufferedMs] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  /** Aviso da live (ex.: chave recusada, reconectando). */
  const [liveMessage, setLiveMessage] = useState<string | null>(null);
  /** Quando a câmera começou a gravar (para o cronômetro de REC). */
  const [recordingSince, setRecordingSince] = useState<number | null>(null);

  const ring = useRef(new SegmentRing({ keepSeconds: Infinity, maxBytes: Infinity }));
  const offset = useRef(0);
  const thermal = useRef<ThermalState>('nominal');
  const liveRef = useRef<LiveState>('idle');
  liveRef.current = liveState;

  const patchRecent = useCallback((tapId: string, patch: Partial<RecentClip>) => {
    setRecent((list) => list.map((r) => (r.tapId === tapId ? { ...r, ...patch } : r)));
  }, []);

  // ---------- envio dos toques ----------
  const send = useCallback(
    async (tap: PendingTap): Promise<SendResult> => {
      try {
        const { clip, upload } = await api.createClip(tap.gameId, tap);
        if (upload && tap.localUri) {
          patchRecent(tap.clientTapId, { state: 'enviando', clip });
          const r = await new File(tap.localUri).upload(upload.url, { httpMethod: 'PUT', headers: upload.headers });
          if (r.status < 200 || r.status >= 300) return 'retry';
          await api.clipUploaded(clip.id);
          new File(tap.localUri).delete();
          patchRecent(tap.clientTapId, { localUri: undefined });
        }
        patchRecent(tap.clientTapId, { clip, state: clip.status === 'ready' ? 'pronto' : 'enviando' });
        return 'done';
      } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) {
          patchRecent(tap.clientTapId, { state: 'erro', error: e.message, code: e.code });
          return 'drop';
        }
        return 'retry';
      }
    },
    [patchRecent],
  );

  // ---------- sessão de câmera ----------
  useEffect(() => {
    if (!game) return;
    const subs = [
      LanceCamera.addListener('onSegment', (seg) => {
        const evicted = ring.current.add(seg);
        if (evicted.length) void LanceCamera.deleteFiles(evicted.map((s) => s.uri));
        setBufferedMs(ring.current.bufferedMs);
      }),
      LanceCamera.addListener('onLiveState', (e) => {
        setLiveState(e.state);
        setUplinkKbps(e.uplinkKbps);
        setLiveMessage(e.message ?? null);
        if (e.state === 'live') void queue.flush(send);
      }),
      LanceCamera.addListener('onThermal', (e) => (thermal.current = e.state)),
      LanceCamera.addListener('onError', (e) => setCameraError(e.message)),
    ];
    const profile = PROFILES[opts.saverMode ? '720p30' : '1080p30'];
    void (async () => {
      if (!(await ensurePermissions())) {
        setCameraError('Permita o uso da câmera nas configurações do Android para gravar.');
        return;
      }
      try {
        await LanceCamera.startSession({
          ...profile,
          segmentMs: SEGMENT_MS,
          directoryUri: dir(`recordings/${game.id}`).uri,
          orientation: game.orientation,
        });
        setCameraError(null);
        setRecordingSince(Date.now());
        // Marca o jogo como em andamento (a página de quem assiste mostra "gravando agora").
        void api.startGame(game.id).catch(() => {});
      } catch (e) {
        setCameraError(`Não foi possível abrir a câmera: ${(e as Error).message}`);
      }
    })();
    void syncClock(api.serverTime).then((r) => {
      if (r) offset.current = r.offsetMs;
    });
    void queue.flush(send);
    return () => {
      subs.forEach((s) => s.remove());
      void LanceCamera.stopLive();
      void LanceCamera.stopSession();
    };
  }, [game?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- saúde: bateria, rede, calor, disco (a cada 5 s) ----------
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const [level, state, lowPower, net] = await Promise.all([
        Battery.getBatteryLevelAsync().catch(() => -1),
        Battery.getBatteryStateAsync().catch(() => Battery.BatteryState.UNKNOWN),
        Battery.isLowPowerModeEnabledAsync().catch(() => false),
        Network.getNetworkStateAsync().catch(() => ({ isInternetReachable: false }) as Network.NetworkState),
      ]);
      if (!alive) return;
      thermal.current = LanceCamera.getThermalState();
      const r = recommend(
        {
          thermal: thermal.current,
          batteryLevel: level,
          charging: state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL,
          lowPowerMode: lowPower,
          uplinkKbps,
          online: net.isInternetReachable !== false,
          freeDiskBytes: Paths.availableDiskSpace,
        },
        '1080p30',
        opts.saverMode,
      );
      setRec(r);
      // Teto do bitrate da live pelo calor/bateria; a adaptação à internet é feita no nativo.
      if (liveRef.current === 'live') LanceCamera.setLiveBitrate(PROFILES[r.recordProfile].liveKbps);
      void queue.flush(send);
    };
    void tick();
    const id = setInterval(tick, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [uplinkKbps, opts.saverMode, send]);

  // ---------- placar: overlay no vídeo + servidor ----------
  useEffect(() => {
    if (!game) return;
    const draw = () =>
      LanceCamera.setOverlay({
        homeName: game.homeTeam.shortName ?? game.homeTeam.name,
        awayName: game.awayTeam.shortName ?? game.awayTeam.name,
        homeColor: game.homeTeam.color,
        awayColor: game.awayTeam.color,
        home: score.home,
        away: score.away,
        period: score.period,
        clockText: formatClock(elapsedAt(score, Date.now())),
        showScore: opts.display.scoreboard,
        showClock: opts.display.clock,
        homeLogo: opts.logos?.home ?? null,
        awayLogo: opts.logos?.away ?? null,
      });
    draw();
    const id = score.clockRunning ? setInterval(draw, 1000) : null;
    const t = setTimeout(() => {
      api
        .putScoreboard(game.id, {
          home: score.home,
          away: score.away,
          period: score.period,
          clockRunning: score.clockRunning,
          clockElapsedMs: elapsedAt(score, Date.now()),
        })
        .catch(() => {}); // sem rede: a próxima mudança reenvia o estado completo
    }, 400);
    return () => {
      if (id) clearInterval(id);
      clearTimeout(t);
    };
  }, [game, score, opts.display.scoreboard, opts.display.clock, opts.logos?.home, opts.logos?.away]);

  // ---------- live ----------
  /** url = servidor + chave do destino (YouTube, Instagram, Facebook…). */
  const startLive = useCallback(
    async (url: string) => {
      if (!game) return;
      setLiveState('connecting');
      await api.startGame(game.id).catch(() => {});
      const cap = PROFILES[rec?.recordProfile ?? (opts.saverMode ? '720p30' : '1080p30')].liveKbps;
      await LanceCamera.startLive(url, cap);
    },
    [game, rec, opts.saverMode],
  );

  const stopLive = useCallback(() => LanceCamera.stopLive(), []);

  // ---------- o botão ----------
  const tap = useCallback(
    /**
     * seconds: tamanho do corte (segurar o CORTAR = 60 s).
     * agoMs: "perdi o lance" — o corte termina agoMs atrás, não agora.
     */
    async (tag?: string, o?: { seconds?: number; agoMs?: number }) => {
      if (!game) return;
      const seconds = o?.seconds ?? opts.seconds;
      const tapAtDeviceMs = Date.now() - (o?.agoMs ?? 0);
      const clientTapId = newTapId();
      setRecent((l) => [{ tapId: clientTapId, clip: null, state: 'salvando' as const }, ...l].slice(0, 10));

      // A live vai para YouTube/Instagram (não para o servidor do Lance): o corte
      // sempre sai da gravação do próprio celular.
      const live = false;
      let localUri: string | undefined;
      if (!live) {
        // Sem live: o corte sai do buffer do próprio aparelho. Primeiro fecha o
        // pedaço em gravação, que contém o lance que acabou de acontecer.
        // Fecha o pedaço atual; se a câmera não estiver mandando imagem, não espera para sempre.
        const flushed = await Promise.race([
          LanceCamera.flushSegment().catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 3000)),
        ]);
        if (flushed) ring.current.add(flushed);
        const cover = ring.current.coverLast(seconds, tapAtDeviceMs + 1000);
        if (!cover) {
          patchRecent(clientTapId, { state: 'erro', error: o?.agoMs
              ? 'A gravação ainda não chegava nesse momento.'
              : ring.current.bufferedMs === 0
                ? 'Nada gravado ainda: a câmera não está gravando. Confira o aviso no topo da tela.'
                : 'Ainda não há gravação suficiente. Espere alguns segundos.',
          });
          return;
        }
        const release = ring.current.pin(cover.segments);
        try {
          const out = new File(dir('clips'), `${clientTapId}.mp4`);
          // corta no começo da janela (no quadro-chave anterior; ~1 s de precisão)
          localUri = (await LanceCamera.concatSegments(cover.segments.map((s) => s.uri), out.uri, Math.max(0, cover.offsetMs))).uri;
        } catch (e) {
          patchRecent(clientTapId, { state: 'erro', error: (e as Error).message });
          return;
        } finally {
          const freed = release();
          if (freed.length) void LanceCamera.deleteFiles(freed.map((s) => s.uri));
        }
      }
      if (localUri) patchRecent(clientTapId, { localUri });

      // Sem servidor: o corte já está pronto no celular.
      if (isOffline() && localUri) {
        const elapsed = elapsedAt(score, tapAtDeviceMs);
        const minute = opts.display.clock && (score.clockRunning || elapsed > 0) ? Math.floor(elapsed / 60_000) + 1 : null;
        const thumbUri = await clipThumb(localUri);
        const clip = await localStore.addClip({
          thumbUri,
          gameId: game.id,
          uri: localUri,
          title: autoClipTitle({
            home: game.homeTeam.name,
            away: game.awayTeam.name,
            score: opts.display.scoreboard ? { home: score.home, away: score.away } : null,
            period: score.period,
            minute,
            tag,
          }),
          tag,
          seconds,
          tappedAtMs: tapAtDeviceMs,
        });
        patchRecent(clientTapId, { clip, state: 'pronto' });
        return;
      }

      await queue.enqueue({
        clientTapId,
        gameId: game.id,
        tapAtDeviceMs,
        clockOffsetMs: offset.current,
        seconds,
        source: live ? 'live' : 'device',
        tag,
        localUri,
      });
      void queue.flush(send);
    },
    [game, opts.seconds, opts.display.scoreboard, opts.display.clock, score, send, patchRecent],
  );

  // Acompanha os cortes até ficarem prontos.
  useEffect(() => {
    const waiting = recent.filter((r) => r.clip && r.state === 'enviando');
    if (waiting.length === 0) return;
    const id = setTimeout(async () => {
      for (const r of waiting) {
        const c = await api.clip(r.clip!.id).catch(() => null);
        if (c?.status === 'ready') patchRecent(r.tapId, { clip: c, state: 'pronto' });
        else if (c?.status === 'failed') patchRecent(r.tapId, { clip: c, state: 'erro' });
      }
    }, 1500);
    return () => clearTimeout(id);
  }, [recent, patchRecent]);

  // ---------- replay ----------
  const [replayState, setReplayState] = useState<'idle' | 'preparing' | 'playing'>('idle');
  const replayFile = useRef<File | null>(null);
  useEffect(() => {
    const sub = LanceCamera.addListener('onReplayState', (e) => {
      setReplayState(e.state === 'playing' ? 'playing' : 'idle');
      if (e.state === 'ended' && replayFile.current) {
        const f = replayFile.current;
        replayFile.current = null;
        setTimeout(() => f.exists && f.delete(), 1000);
      }
    });
    return () => sub.remove();
  }, []);
  /**
   * Mostra os últimos `seconds` segundos de novo, em câmera lenta, para quem
   * assiste (live e gravação). Devolve uma mensagem de erro ou null.
   */
  const replay = useCallback(async (seconds = REPLAY_SECONDS, speed = REPLAY_SPEED): Promise<string | null> => {
    if (!LanceCamera.playReplay) return 'Replay não disponível neste celular.';
    if (replayState !== 'idle') {
      LanceCamera.stopReplay?.();
      return null;
    }
    setReplayState('preparing');
    try {
      const flushed = await Promise.race([
        LanceCamera.flushSegment().catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), 3000)),
      ]);
      if (flushed) ring.current.add(flushed);
      const cover = ring.current.coverLast(seconds, Date.now() + 1000);
      if (!cover) {
        setReplayState('idle');
        return 'Ainda não há gravação suficiente para o replay.';
      }
      const release = ring.current.pin(cover.segments);
      const out = new File(Paths.cache, `replay-${Date.now()}.mp4`);
      try {
        await LanceCamera.concatSegments(cover.segments.map((s) => s.uri), out.uri, Math.max(0, cover.offsetMs));
      } finally {
        const freed = release();
        if (freed.length) void LanceCamera.deleteFiles(freed.map((s) => s.uri));
      }
      replayFile.current = out;
      const ok = await LanceCamera.playReplay(out.uri, speed);
      if (!ok) {
        setReplayState('idle');
        return 'Não deu para mostrar o replay agora.';
      }
      return null;
    } catch (e) {
      setReplayState('idle');
      return (e as Error).message;
    }
  }, [replayState]);

  /** Para a câmera e espera o último pedaço ser salvo (para o vídeo completo). */
  const stop = useCallback(async () => {
    await LanceCamera.stopLive().catch(() => {});
    await LanceCamera.stopSession();
    setRecordingSince(null);
  }, []);

  return { liveState, rec, score, setScore, recent, tap, startLive, stopLive, stop, bufferedMs, cameraError, recordingSince, liveMessage, replay, replayState };
}
