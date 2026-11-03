/**
 * "Gravação normal": junta todos os pedaços gravados do jogo em um único
 * MP4 (sem recodificar) e salva na galeria do celular, no álbum "Lance".
 */
import { Directory, File, Paths } from 'expo-file-system';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import { LanceCamera } from '../native/LanceCamera';

const ALBUM = 'Lance';

function recordingsDir(gameId: string): Directory {
  return new Directory(Paths.document, `recordings/${gameId}`);
}

/** Pedaços do jogo em ordem de gravação (o nome traz sessão + sequência). */
export function recordedSegments(gameId: string): File[] {
  const dir = recordingsDir(gameId);
  if (!dir.exists) return [];
  return dir
    .list()
    .filter((f): f is File => f instanceof File && /^seg-.*\.mp4$/.test(f.name) && (f.size ?? 0) > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveFullRecording(gameId: string): Promise<{ segments: number }> {
  const segments = recordedSegments(gameId);
  if (segments.length === 0) throw new Error('Nenhuma gravação encontrada para este jogo.');

  const perm = await requestPermissionsAsync(true, ['video']);
  if (!perm.granted) throw new Error('Permita salvar vídeos na galeria para guardar o jogo.');

  const out = new File(Paths.cache, `lance-jogo-${gameId}.mp4`);
  if (out.exists) out.delete();
  await LanceCamera.concatSegments(
    segments.map((f) => f.uri),
    out.uri,
    0,
  );

  const album = await Album.get(ALBUM);
  const asset = await Asset.create(out.uri, album ?? undefined);
  if (!album) await Album.create(ALBUM, [asset]);

  // Já está na galeria: libera o espaço dos pedaços e do arquivo temporário.
  out.delete();
  deleteRecording(gameId);
  return { segments: segments.length };
}

export function deleteRecording(gameId: string) {
  const dir = recordingsDir(gameId);
  if (dir.exists) dir.delete();
}
