/**
 * Ponte para o módulo nativo de câmera (modules/lance-camera).
 *
 * O nativo cuida de: captura, composição do placar no vídeo (o placar aparece
 * na live E nos cortes), gravação local em segmentos curtos, envio RTMP/SRT
 * com bitrate adaptativo e estado térmico. O JS decide o resto.
 *
 * Sem o módulo (Expo Go, web) usamos um simulador para o app ser navegável.
 */
import { requireOptionalNativeModule } from 'expo';
import type { LocalSegment } from '../lib/segmentRing';
import type { ThermalState } from '../lib/health';

export type LiveState = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'stopped';

export interface SessionOptions {
  width: number;
  height: number;
  fps: number;
  /** Duração de cada segmento local (ms). */
  segmentMs: number;
  /** Pasta onde os segmentos são gravados. */
  directoryUri: string;
  orientation: 'landscape' | 'portrait';
}

export interface Overlay {
  homeName: string;
  awayName: string;
  homeColor?: string;
  awayColor?: string;
  home: number;
  away: number;
  clockText: string;
  period: number;
  sponsorText?: string;
  /** Escudos (arquivo no celular). */
  homeLogo?: string | null;
  awayLogo?: string | null;
  /** Desligar os dois = vídeo limpo, sem nada por cima. */
  showScore: boolean;
  showClock: boolean;
}

export interface PauseOptions {
  paused: boolean;
  imageUri?: string | null;
  title?: string;
  subtitle?: string | null;
  audio: 'silence' | 'mic' | 'file';
  audioUri?: string | null;
  /** true = o vídeo do jogo grava a tela de pausa (intervalo); false = pula (abertura). */
  record?: boolean;
}

export interface LanceCameraEvents {
  onSegment: (seg: LocalSegment) => void;
  onLiveState: (e: { state: LiveState; uplinkKbps: number | null; message?: string }) => void;
  onThermal: (e: { state: ThermalState }) => void;
  onError: (e: { message: string }) => void;
  /** Botão de volume ou controle Bluetooth de selfie apertado. */
  onRemoteCut: (e: { button: 'up' | 'down' }) => void;
  /** Ouviu "Corta!" (ou "corta aí", "cortar"). */
  onVoiceCut: (e: { text: string }) => void;
  onVoiceState: (e: { state: 'listening' | 'off' | 'unavailable'; message?: string | null }) => void;
  /** Botão CORTAR da notificação (app em segundo plano). */
  onNotificationCut: (e: Record<string, never>) => void;
  /** Ouviu "Replay". */
  onVoiceReplay: (e: { text: string }) => void;
  /** Replay no ar (playing) ou terminou (ended). */
  onReplayState: (e: { state: 'playing' | 'ended'; durationMs?: number }) => void;
}

export interface LanceCameraModule {
  /** false enquanto a live RTMP/SRT não estiver implementada nesta plataforma. */
  readonly supportsLive: boolean;
  startSession(opts: SessionOptions): Promise<void>;
  stopSession(): Promise<void>;
  /** Fecha o pedaço em gravação agora (toque do CORTAR) e devolve seus dados. */
  flushSegment(): Promise<LocalSegment | null>;
  startLive(url: string, bitrateKbps: number): Promise<void>;
  stopLive(): Promise<void>;
  setLiveBitrate(kbps: number): void;
  setOverlay(overlay: Overlay): void;
  /** Junta segmentos locais (MP4) em um único MP4, sem recodificar. */
  /** trimStartMs: onde o corte começa dentro do primeiro pedaço (0 = desde o início). */
  concatSegments(uris: string[], outputUri: string, trimStartMs: number): Promise<{ uri: string; bytes: number }>;
  /** Como concatSegments, mas também corta o fim: durationMs a partir do início do corte. */
  concatRange?(uris: string[], outputUri: string, trimStartMs: number, durationMs: number, videoOnly: boolean): Promise<{ uri: string; bytes: number }>;
  /** Deixa imagem e música da pausa prontas, para o Pausar ser instantâneo. */
  preparePause?(opts: { imageUri?: string | null; audio: PauseOptions['audio']; audioUri?: string | null }): void;
  deleteFiles(uris: string[]): Promise<void>;
  /** Miniatura JPEG de um vídeo do celular; atMs < 0 = perto do fim. Devolve o uri ou null. */
  thumbnail(videoUri: string, outputUri: string, atMs: number): Promise<string | null>;
  getThermalState(): ThermalState;
  /** Liga/desliga o botão de volume (e controle Bluetooth) como CORTAR. */
  setVolumeCut(enabled: boolean): void;
  /** Comando de voz "Corta!" (Android 13+), ouvindo o microfone da gravação. */
  setVoiceCut(enabled: boolean): void;
  /** Bloqueia o microfone: o vídeo e a live ficam sem som (o comando de voz continua ouvindo). */
  setMicMuted(muted: boolean): void;
  /**
   * Pausa a live e a gravação: a live mostra a imagem (com título) e toca a
   * música, o microfone (narração) ou silêncio. Com record, o vídeo do jogo grava o intervalo.
   * Devolve um aviso (ex.: música que não deu para tocar) ou null.
   */
  setPause(opts: PauseOptions): Promise<string | null>;
  /**
   * Replay: toca o vídeo por cima da câmera (live e gravação), com o selo
   * REPLAY e o placar. speed < 1 = câmera lenta. false se não deu para tocar.
   */
  playReplay?(videoUri: string, speed: number, maxMs: number): Promise<boolean>;
  /** Encerra o replay e volta para a câmera. */
  stopReplay?(): void;
  /** Troca a câmera (traseira <-> frontal) sem parar a gravação nem a live. */
  switchCamera?(): Promise<'front' | 'back'>;
  /** Texto da notificação fixa que mantém a gravação/live em segundo plano. */
  setRecordingNotification?(title: string, text: string): void;
  /** Abre o Story do Instagram com o vídeo. "opened" ou "no_instagram". */
  shareInstagramStory?(videoUri: string, facebookAppId: string | null): Promise<'opened' | 'no_instagram'>;
  addListener<K extends keyof LanceCameraEvents>(event: K, cb: LanceCameraEvents[K]): { remove(): void };
}

type Listener = (...args: never[]) => void;

/** Simulador: emite segmentos falsos e simula a live, para testar a UI. */
class SimulatedCamera implements LanceCameraModule {
  readonly supportsLive = true;
  private listeners = new Map<string, Set<Listener>>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private seq = 0;

  private emit<K extends keyof LanceCameraEvents>(event: K, payload: Parameters<LanceCameraEvents[K]>[0]) {
    this.listeners.get(event)?.forEach((cb) => (cb as (p: typeof payload) => void)(payload));
  }

  async startSession(opts: SessionOptions) {
    this.timer = setInterval(() => {
      this.emit('onSegment', {
        uri: `${opts.directoryUri}/sim-${this.seq++}.mp4`,
        startMs: Date.now() - opts.segmentMs,
        durationMs: opts.segmentMs,
        bytes: 1_000_000,
      });
    }, opts.segmentMs);
  }
  async stopSession() {
    if (this.timer) clearInterval(this.timer);
  }
  async flushSegment() {
    return null;
  }
  async startLive() {
    this.emit('onLiveState', { state: 'connecting', uplinkKbps: null });
    setTimeout(() => this.emit('onLiveState', { state: 'live', uplinkKbps: 3500 }), 800);
  }
  async stopLive() {
    this.emit('onLiveState', { state: 'stopped', uplinkKbps: null });
  }
  setLiveBitrate() {}
  setOverlay() {}
  async concatSegments(): Promise<{ uri: string; bytes: number }> {
    throw new Error('Simulador não grava vídeo: use um development build.');
  }
  async deleteFiles() {}
  async thumbnail() {
    return null;
  }
  getThermalState(): ThermalState {
    return 'nominal';
  }
  setVolumeCut() {}
  setMicMuted() {}
  private facing: 'front' | 'back' = 'back';
  private replayTimer: ReturnType<typeof setTimeout> | null = null;
  async playReplay() {
    this.emit('onReplayState', { state: 'playing', durationMs: 4000 });
    this.replayTimer = setTimeout(() => this.emit('onReplayState', { state: 'ended' }), 4000);
    return true;
  }
  stopReplay() {
    if (this.replayTimer) clearTimeout(this.replayTimer);
    this.emit('onReplayState', { state: 'ended' });
  }
  async switchCamera() {
    this.facing = this.facing === 'back' ? 'front' : 'back';
    return this.facing;
  }
  async setPause() {
    return null;
  }
  setVoiceCut(enabled: boolean) {
    this.emit('onVoiceState', { state: enabled ? 'listening' : 'off' });
  }
  addListener<K extends keyof LanceCameraEvents>(event: K, cb: LanceCameraEvents[K]) {
    const set = this.listeners.get(event) ?? new Set();
    set.add(cb as Listener);
    this.listeners.set(event, set);
    return { remove: () => set.delete(cb as Listener) };
  }
}

const native = requireOptionalNativeModule<LanceCameraModule>('LanceCamera');

export const isSimulated = native == null;
export const LanceCamera: LanceCameraModule = native ?? new SimulatedCamera();
