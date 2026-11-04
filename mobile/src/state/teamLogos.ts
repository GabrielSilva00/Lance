/**
 * Escudos dos times: a imagem escolhida é copiada para o celular e lembrada
 * pelo nome do time, então o próximo jogo do mesmo time já vem com escudo.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

const dir = () => {
  const d = new Directory(Paths.document, 'escudos');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};
const indexFile = () => new File(Paths.document, 'escudos.json');

/** nome do time (normalizado) -> escudo (formato antigo: só o uri). */
type Index = Record<string, string | { uri: string; name: string }>;

const uriOf = (v: Index[string] | undefined) => (typeof v === 'string' ? v : v?.uri);

function key(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase();
}

function load(): Index {
  try {
    const f = indexFile();
    return f.exists ? (JSON.parse(f.textSync()) as Index) : {};
  } catch {
    return {};
  }
}

function save(i: Index) {
  try {
    const f = indexFile();
    if (!f.exists) f.create();
    f.write(JSON.stringify(i));
  } catch {
    // sem escudo salvo não é grave
  }
}

/** Escudo salvo para este time, se houver e o arquivo ainda existir. */
export function logoFor(teamName: string): string | null {
  const uri = uriOf(load()[key(teamName)]);
  if (!uri) return null;
  return new File(uri).exists ? uri : null;
}

/** Abre a galeria; devolve o uri do escudo salvo ou null se cancelou. */
export async function pickLogo(teamName: string): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
  if (res.canceled || !res.assets[0]) return null;
  const src = new File(res.assets[0].uri);
  const out = new File(dir(), `${key(teamName).replace(/[^a-z0-9]+/g, '-') || 'time'}-${Date.now()}.jpg`);
  src.copy(out);
  const i = load();
  i[key(teamName)] = { uri: out.uri, name: teamName.trim() };
  save(i);
  return out.uri;
}

export function removeLogo(teamName: string) {
  const i = load();
  delete i[key(teamName)];
  save(i);
}

/** Todos os escudos salvos (para a tela de ajustes). */
export function listLogos(): Array<{ name: string; uri: string }> {
  return Object.entries(load())
    .map(([k, v]) => ({ name: typeof v === 'string' ? k : v.name, uri: uriOf(v)! }))
    .filter((x) => x.uri && new File(x.uri).exists)
    .sort((a, b) => a.name.localeCompare(b.name));
}
