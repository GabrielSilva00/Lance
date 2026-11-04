import { File, Paths } from 'expo-file-system';
/**
 * Identidade visual do Lance: transmissão esportiva.
 * Grafite + amarelo de placar, tipografia condensada (Barlow Condensed),
 * cantos retos, pouca decoração. Alto contraste para usar no sol.
 */
export type ThemeMode = 'dark' | 'light';

/** Tema escolhido no perfil; lido de forma síncrona ao abrir o app (os estilos são montados uma vez). */
function readTheme(): ThemeMode {
  try {
    const f = new File(Paths.document, 'tema.txt');
    return f.exists && f.textSync().trim() === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const themeMode: ThemeMode = readTheme();

/** Grava o tema; vale ao recarregar o app. */
export function saveTheme(mode: ThemeMode) {
  try {
    const f = new File(Paths.document, 'tema.txt');
    if (!f.exists) f.create();
    f.write(mode);
  } catch {
    // sem disco: fica o tema atual
  }
}

const dark = {
  bg: '#0D0E10',
  surface: '#16181C',
  surface2: '#1E2126',
  line: '#2B2E35',
  fg: '#F3F2EE',
  muted: '#8E929A',
  faint: '#5C6068',
  accent: '#F5D000', // amarelo placar
};

// Claro: papel e grafite; o amarelo escurece um pouco para ler em fundo claro.
const light = {
  bg: '#F4F3EF',
  surface: '#FFFFFF',
  surface2: '#ECEAE4',
  line: '#D6D3CB',
  fg: '#121316',
  muted: '#5B5F67',
  faint: '#8F939B',
  accent: '#F5C000', // amarelo vivo, um tom mais quente para ler no claro
};

const base = themeMode === 'light' ? light : dark;

export const colors = {
  ...base,
  accentInk: '#111111',
  rec: '#E8322B',
  ok: '#3DD68C',
  warn: '#F59E0B',
  scrim: 'rgba(0,0,0,0.6)',
  // nomes antigos, usados em telas ainda não migradas
  card: base.surface,
  card2: base.surface2,
  border: base.line,
  accentFg: '#111111',
  accentSoft: 'rgba(245,208,0,0.12)',
  live: '#E8322B',
};

export const fonts = {
  display: 'BarlowCondensed_800ExtraBold_Italic',
  heading: 'BarlowCondensed_700Bold',
  label: 'BarlowCondensed_600SemiBold',
  body: 'Barlow_400Regular',
  bodyMedium: 'Barlow_500Medium',
  bodyBold: 'Barlow_600SemiBold',
};

export const radius = { sm: 4, md: 6, lg: 10, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const touch = { min: 54, big: 96 };
