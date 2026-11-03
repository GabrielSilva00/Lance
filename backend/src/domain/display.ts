/**
 * O que aparece por cima do vídeo (gravação, live e cortes) e o formato da
 * gravação. Quem grava decide: nem todo mundo quer placar e cronômetro.
 */
export interface DisplaySettings {
  /** Nomes dos times e placar. */
  scoreboard: boolean;
  /** Tempo de jogo (cronômetro e período). */
  clock: boolean;
}

export type Orientation = 'landscape' | 'portrait';

/** Só gravar (vídeo no celular + cortes) ou gravar e transmitir ao vivo. */
export type GameMode = 'record' | 'live';
export const DEFAULT_MODE: GameMode = 'record';

export const DEFAULT_DISPLAY: DisplaySettings = { scoreboard: true, clock: true };
export const DEFAULT_ORIENTATION: Orientation = 'landscape';
