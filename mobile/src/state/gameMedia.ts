/**
 * Vídeos de cada jogo guardados no app: o jogo inteiro (sempre salvo ao
 * encerrar), os "melhores momentos" (só os cortes, juntos) e miniaturas.
 * Ficam em Documentos/jogos/<id>/.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import type { Clip } from '../api/client';
import { LanceCamera } from '../native/LanceCamera';
import { recordedSegments, deleteRecording } from './fullRecording';

const gameDir = (gameId: string) => {
  const d = new Directory(Paths.document, `jogos/${gameId}`);
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

export const fullVideoFile = (gameId: string) => new File(gameDir(gameId), 'jogo.mp4');
export const highlightsFile = (gameId: string) => new File(gameDir(gameId), 'melhores.mp4');
const fullThumbFile = (gameId: string) => new File(gameDir(gameId), 'jogo.jpg');

export function hasFullVideo(gameId: string): boolean {
  try {
    const f = new File(Paths.document, `jogos/${gameId}/jogo.mp4`);
    return f.exists && (f.size ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Miniatura do jogo (do vídeo inteiro), se já existir. */
export function gameThumb(gameId: string): string | null {
  try {
    const f = new File(Paths.document, `jogos/${gameId}/jogo.jpg`);
    return f.exists ? f.uri : null;
  } catch {
    return null;
  }
}

/** Ao encerrar: junta todos os pedaços gravados no vídeo do jogo inteiro (sempre). */
export async function buildFullVideo(gameId: string): Promise<{ uri: string } | null> {
  const segs = recordedSegments(gameId);
  if (segs.length === 0) return null;
  const out = fullVideoFile(gameId);
  if (out.exists) out.delete();
  await LanceCamera.concatSegments(
    segs.map((f) => f.uri),
    out.uri,
    0,
  );
  // miniatura do começo do jogo (depois do primeiro minuto, se houver)
  await LanceCamera.thumbnail(out.uri, fullThumbFile(gameId).uri, 60_000).catch(() => null);
  deleteRecording(gameId); // os pedaços já estão no vídeo inteiro
  return { uri: out.uri };
}

/** Melhores momentos: só os cortes do jogo, em ordem, num vídeo. */
export async function buildHighlights(gameId: string, clips: Clip[]): Promise<string> {
  const ready = clips.filter((c) => c.gameId === gameId && c.status === 'ready' && c.videoUrl).sort((a, b) => a.tappedAtMs - b.tappedAtMs);
  if (ready.length === 0) throw new Error('Este jogo ainda não tem cortes.');
  const cache = new Directory(Paths.cache, `melhores-${gameId}`);
  if (!cache.exists) cache.create({ intermediates: true });
  const files: string[] = [];
  for (const c of ready) {
    if (c.videoUrl!.startsWith('file:')) files.push(c.videoUrl!);
    else {
      // corte no servidor: baixa uma vez para juntar no celular
      const f = new File(cache, `${c.id}.mp4`);
      if (!f.exists) await File.downloadFileAsync(c.videoUrl!, f);
      files.push(f.uri);
    }
  }
  const out = highlightsFile(gameId);
  if (out.exists) out.delete();
  await LanceCamera.concatSegments(files, out.uri, 0);
  if (cache.exists) cache.delete();
  return out.uri;
}

export async function saveToGallery(uri: string): Promise<void> {
  const perm = await requestPermissionsAsync(true, ['video']);
  if (!perm.granted) throw new Error('Permita salvar vídeos na galeria.');
  const album = await Album.get('Lance');
  const asset = await Asset.create(uri, album ?? undefined);
  if (!album) await Album.create('Lance', [asset]);
}

/** Libera espaço: apaga o vídeo inteiro e os melhores momentos (os cortes continuam). */
export function deleteGameVideos(gameId: string) {
  const d = new Directory(Paths.document, `jogos/${gameId}`);
  if (d.exists) d.delete();
}

/** Miniatura de um corte do celular (gera e guarda ao lado do vídeo). */
export async function clipThumb(videoUri: string): Promise<string | null> {
  if (!videoUri.startsWith('file:')) return null;
  const out = videoUri.replace(/\.mp4$/i, '.jpg');
  if (out === videoUri) return null;
  if (new File(out).exists) return out;
  return LanceCamera.thumbnail(videoUri, out, -1).catch(() => null);
}

/** Nome de arquivo a partir do nome do vídeo ("Gol aos 12 min" → "Gol aos 12 min.mp4"). */
export function videoFileName(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s.-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${base || 'lance'}.mp4`;
}

/**
 * Cópia do vídeo com o nome escolhido, para compartilhar e salvar na galeria
 * com o nome certo (o original continua com o nome interno).
 */
export function namedCopy(uri: string, title: string): string {
  try {
    const dir = new Directory(Paths.cache, 'compartilhar');
    if (dir.exists) dir.delete();
    dir.create({ intermediates: true });
    const target = new File(dir, videoFileName(title));
    new File(uri).copy(target);
    return target.uri;
  } catch {
    return uri;
  }
}
