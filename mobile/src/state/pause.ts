/**
 * Tela de pausa da live/gravação: imagem, título e som escolhidos por quem
 * grava. Os arquivos são copiados para o app (continuam valendo nos próximos jogos).
 */
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';

export type PauseAudio = 'silence' | 'mic' | 'file';

export interface PauseSettings {
  title: string;
  subtitle: string;
  imageUri: string | null;
  audio: PauseAudio;
  audioUri: string | null;
  audioName: string | null;
}

export const DEFAULT_PAUSE: PauseSettings = {
  title: 'Intervalo',
  subtitle: 'Voltamos já',
  imageUri: null,
  // no intervalo o narrador conversa com quem assiste
  audio: 'mic',
  audioUri: null,
  audioName: null,
};

/** Tela de pausa (intervalo) ou de abertura ("Já vamos começar"). */
export type ScreenKind = 'pause' | 'intro';

export const DEFAULT_INTRO: PauseSettings = {
  title: 'Já vamos começar',
  subtitle: '',
  imageUri: null,
  audio: 'silence',
  audioUri: null,
  audioName: null,
};

const KEYS: Record<ScreenKind, string> = { pause: 'lance.pause', intro: 'lance.intro' };
const DEFAULTS: Record<ScreenKind, PauseSettings> = { pause: DEFAULT_PAUSE, intro: DEFAULT_INTRO };

const dir = () => {
  const d = new Directory(Paths.document, 'pausa');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

export async function loadPause(kind: ScreenKind = 'pause'): Promise<PauseSettings> {
  const def = DEFAULTS[kind];
  try {
    const raw = await SecureStore.getItemAsync(KEYS[kind]);
    const p = raw ? { ...def, ...(JSON.parse(raw) as Partial<PauseSettings>) } : { ...def };
    // arquivo apagado? volta ao padrão
    if (p.imageUri && !new File(p.imageUri).exists) p.imageUri = null;
    if (p.audioUri && !new File(p.audioUri).exists) Object.assign(p, { audioUri: null, audioName: null, audio: p.audio === 'file' ? 'silence' : p.audio });
    return p;
  } catch {
    return def;
  }
}

export async function savePause(p: PauseSettings, kind: ScreenKind = 'pause'): Promise<void> {
  await SecureStore.setItemAsync(KEYS[kind], JSON.stringify(p)).catch(() => {});
}

function copyIn(uri: string, name: string): string {
  const out = new File(dir(), `${Date.now()}-${name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-60)}`);
  new File(uri).copy(out);
  return out.uri;
}

/** Imagem da galeria para a tela de pausa (null se cancelou). */
export async function pickPauseImage(): Promise<string | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
  const a = r.assets?.[0];
  if (r.canceled || !a) return null;
  return copyIn(a.uri, 'imagem.jpg');
}

/** Música do celular (mp3, m4a…) para tocar na pausa. */
export async function pickPauseAudio(): Promise<{ uri: string; name: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true, multiple: false });
  const a = r.assets?.[0];
  if (r.canceled || !a) return null;
  return { uri: copyIn(a.uri, a.name ?? 'musica'), name: a.name ?? 'Música' };
}

/** No Grátis a tela é a do Lance: sem imagem nem música próprias (o texto continua). */
export function limitPause(p: PauseSettings, pro: boolean): PauseSettings {
  if (pro) return p;
  return { ...p, imageUri: null, audio: p.audio === 'file' ? 'silence' : p.audio };
}
