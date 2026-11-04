/** Foto do perfil: fica só neste celular (Documentos/perfil.jpg). */
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

const photoFile = () => new File(Paths.document, 'perfil.jpg');

export function loadProfilePhoto(): string | null {
  try {
    const f = photoFile();
    // ?v= força recarregar a imagem depois de trocar
    return f.exists ? `${f.uri}?v=${f.modificationTime ?? 0}` : null;
  } catch {
    return null;
  }
}

export async function pickProfilePhoto(): Promise<string | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
  const a = r.assets?.[0];
  if (r.canceled || !a) return null;
  const f = photoFile();
  if (f.exists) f.delete();
  new File(a.uri).copy(f);
  return loadProfilePhoto();
}

export function removeProfilePhoto() {
  const f = photoFile();
  if (f.exists) f.delete();
}
