import { useVideoPlayer } from 'expo-video';
import { useEffect } from 'react';

/**
 * Toca a música da tela de espera/intervalo no celular de quem grava
 * (na live ela entra no lugar do som do microfone).
 */
export function useMusic(uri: string | null | undefined, playing: boolean, volume = 0.7) {
  const player = useVideoPlayer(uri ?? null, (p) => {
    p.loop = true;
  });
  useEffect(() => {
    if (!uri) return;
    try {
      player.volume = volume;
      if (playing) player.play();
      else player.pause();
    } catch {
      // arquivo removido ou formato não suportado
    }
  }, [player, uri, playing, volume]);
  return player;
}
