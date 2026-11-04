import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, type Clip, type PlayerMatch } from '../api/client';
import { Button, Field, Icon, Pill, Screen, Section, styles } from '../components/ui';
import { offerUpgrade } from '../state/checkout';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';

const CONF = { alta: 'CERTEZA ALTA', media: 'PROVÁVEL', baixa: 'TALVEZ' } as const;

/** IA: manda a foto do jogador e vê os cortes em que ele aparece. */
export default function FindPlayer() {
  const { offline } = useSession();
  const [photo, setPhoto] = useState<{ uri: string; base64: string; type: 'image/jpeg' | 'image/png' | 'image/webp' } | null>(null);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ checked: number; matches: Array<PlayerMatch & { clip?: Clip }> } | null>(null);

  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, base64: true, allowsEditing: true });
    const a = r.assets?.[0];
    if (r.canceled || !a?.base64) return;
    const type = a.mimeType === 'image/png' ? 'image/png' : a.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';
    setPhoto({ uri: a.uri, base64: a.base64, type });
    setResult(null);
  };

  const search = async () => {
    if (!photo) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await api.findPlayer({ photoBase64: photo.base64, photoType: photo.type, hint: hint.trim() || undefined });
      const clips = await Promise.all(r.matches.map((m) => api.clip(m.clipId).catch(() => undefined)));
      setResult({ checked: r.checked, matches: r.matches.map((m, i) => ({ ...m, clip: clips[i] })) });
    } catch (e) {
      if (!offerUpgrade(e)) Alert.alert('Não deu para buscar', (e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  if (offline) {
    return (
      <Screen>
        <Text style={styles.muted}>A busca por IA precisa do servidor do Lance: ela olha os cortes guardados no seu canal.</Text>
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Text style={styles.muted}>
        Mande uma foto do jogador com o uniforme do jogo. A IA olha seus cortes e separa os lances em que ele aparece, pela camisa, número e jeito, não pelo rosto.
      </Text>

      <Pressable onPress={pick} style={({ pressed }) => [s.photo, pressed && { opacity: 0.7 }]}>
        {photo ? (
          <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <Icon name="person-add-outline" size={30} color={colors.accent} />
            <Text style={s.photoText}>ESCOLHER FOTO</Text>
          </View>
        )}
      </Pressable>

      <Field label="Dica (opcional)" value={hint} onChangeText={setHint} placeholder='ex.: "camisa 10 azul", "goleiro de laranja"' maxLength={120} />
      <Text style={[styles.small, { marginBottom: 10 }]}>A foto não fica guardada. Com crianças, só com autorização dos responsáveis.</Text>
      <Button title="Achar os lances" icon="sparkles-outline" big onPress={search} disabled={!photo} loading={busy} />
      {busy && (
        <View style={[styles.row, { justifyContent: 'center', marginTop: 8 }]}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.small}>Olhando os cortes… pode levar até 1 minuto.</Text>
        </View>
      )}

      {result && (
        <Section title={result.matches.length ? `${result.matches.length} lances encontrados` : 'Nenhum lance encontrado'}>
          <Text style={[styles.small, { marginBottom: 8 }]}>A IA olhou {result.checked} cortes. Ela pode errar: confira antes de compartilhar.</Text>
          {result.matches.map((m) => (
            <Pressable key={m.clipId} onPress={() => router.push(`/clip/${m.clipId}`)} style={({ pressed }) => [s.match, pressed && { opacity: 0.7 }]}>
              {m.clip?.thumbUrl ? <Image source={{ uri: m.clip.thumbUrl }} style={s.thumb} /> : <View style={[s.thumb, { backgroundColor: '#000' }]} />}
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.title} numberOfLines={2}>
                  {m.clip?.title ?? 'Corte'}
                </Text>
                <Pill label={CONF[m.confidence]} tone={m.confidence === 'alta' ? 'accent' : 'muted'} />
                <Text style={styles.small} numberOfLines={2}>
                  {m.reason}
                </Text>
              </View>
            </Pressable>
          ))}
        </Section>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  photo: { height: 220, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginVertical: 16 },
  photoText: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 1 },
  match: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  thumb: { width: 112, aspectRatio: 16 / 9, borderRadius: 4 },
  title: { color: colors.fg, fontFamily: fonts.bodyBold, fontSize: 14 },
});
