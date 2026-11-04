/**
 * Ajustes da gravação usados em dois lugares: na tela "Ajustes da gravação"
 * (antes de começar) e nas folhas da câmera (durante o jogo).
 */
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { pickPauseAudio, pickPauseImage, type PauseSettings } from '../state/pause';
import type { RecorderPrefs } from '../state/prefs';
import { colors, fonts } from '../theme';
import { proOnly } from '../lib/upsell';
import { Icon, ProBadge, ToggleRow } from './ui';
import { useMusic } from './useMusic';

export type ButtonPrefs = Pick<RecorderPrefs, 'showTags' | 'showMissed' | 'voiceCut' | 'volumeCut'>;

/** Botões opcionais da tela de gravação. */
export function ButtonsEditor(p: { value: ButtonPrefs; onChange: (b: Partial<ButtonPrefs>) => void; card?: boolean; pro?: boolean }) {
  const locked = p.pro === false;
  return (
    <View>
      <ToggleRow title="Marcações" hint="Gol, Defesa, Falta, Jogada: o corte já sai com o nome" value={p.value.showTags} card={p.card} onChange={(v) => p.onChange({ showTags: v })} />
      <ToggleRow title="Perdi o lance" hint="Corta um momento de 1 a 10 min atrás" value={p.value.showMissed} card={p.card} onChange={(v) => p.onChange({ showMissed: v })} />
      <ToggleRow title='Comando de voz "Corta!"' hint="Fale e o lance é salvo. Android 13 ou mais novo" value={p.value.voiceCut} card={p.card} locked={locked} onLocked={() => proOnly('voiceCut')} onChange={(v) => p.onChange({ voiceCut: v })} />
      <ToggleRow title="Botão de volume corta" hint="Também com controle Bluetooth de selfie" value={p.value.volumeCut} card={p.card} locked={locked} onLocked={() => proOnly('volumeCut')} onChange={(v) => p.onChange({ volumeCut: v })} />
    </View>
  );
}

/** Como a tela de pausa aparece na live (prévia 16:9). */
export function PausePreview(p: { pause: PauseSettings; fallbackSubtitle?: string | null; width?: number }) {
  const sub = p.pause.subtitle || p.fallbackSubtitle;
  return (
    <View style={[st.preview, p.width ? { width: p.width } : null]}>
      {p.pause.imageUri ? <Image source={{ uri: p.pause.imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <View style={st.stripe} />}
      <View style={st.shade} />
      <Text style={st.title}>{(p.pause.title || 'Intervalo').toUpperCase()}</Text>
      {sub ? <Text style={st.sub}>{sub}</Text> : null}
    </View>
  );
}

/** Imagem, textos e som da pausa. Salva a cada mudança (onChange). */
export function PauseEditor(p: { pause: PauseSettings; onChange: (p: PauseSettings) => void; pro?: boolean }) {
  const locked = p.pro === false;
  const [listening, setListening] = useState(false);
  useMusic(p.pause.audio === 'file' ? p.pause.audioUri : null, listening);
  useEffect(() => () => setListening(false), []);
  const [title, setTitle] = useState(p.pause.title);
  const [subtitle, setSubtitle] = useState(p.pause.subtitle);
  useEffect(() => {
    setTitle(p.pause.title);
    setSubtitle(p.pause.subtitle);
  }, [p.pause.title, p.pause.subtitle]);
  const set = (patch: Partial<PauseSettings>) => p.onChange({ ...p.pause, title, subtitle, ...patch });

  const pickImage = async () => {
    if (locked) return proOnly('customScreens');
    const uri = await pickPauseImage().catch((e: Error) => {
      Alert.alert('Não deu para abrir a galeria', e.message);
      return null;
    });
    if (uri) set({ imageUri: uri });
  };
  const pickAudio = async () => {
    if (locked) return proOnly('customScreens');
    const a = await pickPauseAudio().catch((e: Error) => {
      Alert.alert('Não deu para abrir os arquivos', e.message);
      return null;
    });
    if (a) set({ audio: 'file', audioUri: a.uri, audioName: a.name });
  };
  const audioOpt = (value: PauseSettings['audio'], label: string) => {
    const on = p.pause.audio === value;
    return (
      <Pressable key={value} onPress={() => (value === 'file' && (locked || !p.pause.audioUri) ? void pickAudio() : set({ audio: value }))} style={[st.opt, on && st.optOn]}>
        <Text style={[st.optText, on && { color: colors.fg }]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <View>
      <Pressable onPress={pickImage} style={st.row}>
        <View style={[st.inline, { flex: 1 }]}>
          {p.pause.imageUri ? <Image source={{ uri: p.pause.imageUri }} style={st.thumb} /> : <Icon name="image-outline" size={22} color={colors.muted} />}
          <Text style={st.rowText}>{p.pause.imageUri ? 'Imagem escolhida' : 'Fundo do Lance'}</Text>
        </View>
        {locked ? <ProBadge /> : <Text style={[st.rowText, { color: colors.accent }]}>{p.pause.imageUri ? 'TROCAR' : 'ESCOLHER'}</Text>}
      </Pressable>
      {p.pause.imageUri && (
        <Pressable onPress={() => set({ imageUri: null })} style={{ paddingVertical: 8 }}>
          <Text style={[st.optText, { fontSize: 14 }]}>USAR O FUNDO DO LANCE</Text>
        </Pressable>
      )}
      <Text style={st.label}>TÍTULO</Text>
      <TextInput value={title} onChangeText={setTitle} onBlur={() => set({})} maxLength={30} placeholder="Intervalo" placeholderTextColor={colors.faint} style={st.input} />
      <Text style={st.label}>TEXTO MENOR</Text>
      <TextInput value={subtitle} onChangeText={setSubtitle} onBlur={() => set({})} maxLength={60} placeholder="vazio = placar do jogo" placeholderTextColor={colors.faint} style={st.input} />
      <Text style={[st.label, { marginTop: 18 }]}>SOM</Text>
      <View style={[st.inline, { flexWrap: 'wrap' }]}>
        {audioOpt('silence', 'Silêncio')}
        {audioOpt('mic', 'Som ambiente')}
        {audioOpt('file', locked ? 'Música do celular · PRO' : 'Música do celular')}
      </View>
      {p.pause.audio === 'file' && (
        <View style={st.row}>
          <Pressable
            onPress={() => setListening((v) => !v)}
            disabled={!p.pause.audioUri}
            style={[st.play, listening && { backgroundColor: colors.accent }]}
            accessibilityLabel={listening ? 'Parar a música' : 'Ouvir a música'}
          >
            <Icon name={listening ? 'stop' : 'play'} size={16} color={listening ? colors.accentInk : colors.fg} />
          </Pressable>
          <Text style={[st.rowText, { flex: 1 }]} numberOfLines={1}>
            {p.pause.audioName ?? 'Escolher música'}
          </Text>
          <Pressable onPress={pickAudio} hitSlop={8}>
            <Text style={[st.rowText, { color: colors.accent }]}>TROCAR</Text>
          </Pressable>
        </View>
      )}
      <Text style={st.note}>Música com direitos autorais pode derrubar a live no YouTube e no Instagram. Prefira músicas livres ou suas.</Text>
    </View>
  );
}

const st = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowText: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.6 },
  play: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 44, height: 26, borderRadius: 3 },
  label: { color: colors.muted, fontFamily: fonts.label, fontSize: 13, letterSpacing: 1.2, marginTop: 12, marginBottom: 6 },
  input: { minHeight: 52, borderRadius: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 16, paddingHorizontal: 12 },
  opt: { paddingHorizontal: 14, height: 42, borderRadius: 4, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', marginBottom: 6 },
  optOn: { borderColor: colors.accent, backgroundColor: colors.surface2 },
  optText: { color: colors.muted, fontFamily: fonts.heading, fontSize: 16, letterSpacing: 0.6 },
  note: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, paddingVertical: 12, lineHeight: 18 },
  preview: { aspectRatio: 16 / 9, width: '100%', alignSelf: 'center', borderRadius: 6, overflow: 'hidden', backgroundColor: '#0D0E10', justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 12, borderWidth: 1, borderColor: colors.line },
  stripe: { position: 'absolute', right: 40, top: -60, width: 46, height: 400, backgroundColor: colors.accent, transform: [{ rotate: '24deg' }] },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%', backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { color: '#fff', fontFamily: fonts.display, fontSize: 28, includeFontPadding: false },
  sub: { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.heading, fontSize: 14, letterSpacing: 0.5 },
});
