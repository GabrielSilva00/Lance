import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatTimestamp, markerTitle, type GameMarker } from '../lib/markers';
import { colors, fonts } from '../theme';
import { Icon, type IconName } from './ui';

const ICON: Record<string, IconName> = {
  gol: 'football',
  defesa: 'hand-left-outline',
  falta: 'alert-circle-outline',
  cartao: 'card-outline',
  replay: 'repeat',
  ponto: 'star-outline',
  cesta: 'basketball-outline',
  tres: 'basketball-outline',
};
const iconFor = (m: GameMarker): IconName => ICON[m.tag ?? ''] ?? (m.kind === 'replay' ? 'repeat' : 'flag-outline');

/**
 * Linha do tempo do jogo inteiro com os lances marcados (cortes e replays):
 * toque num marcador para pular direto à jogada.
 */
export function GameTimeline(p: { markers: GameMarker[]; durationMs: number; positionMs?: number; onSeek: (ms: number) => void }) {
  const marks = p.markers.filter((m) => m.videoMs != null).sort((a, b) => a.videoMs! - b.videoMs!);
  if (marks.length === 0) return null;
  const total = Math.max(p.durationMs, marks[marks.length - 1]!.videoMs! + 5000);
  // pula um pouco antes, para ver a jogada nascer
  const seek = (m: GameMarker) => p.onSeek(Math.max(0, m.videoMs! - 5000));
  return (
    <View style={{ marginTop: 12, gap: 10 }}>
      <View style={st.bar}>
        <View style={st.track} />
        {p.positionMs != null && <View style={[st.progress, { width: `${Math.min(100, (p.positionMs / total) * 100)}%` }]} />}
        {marks.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => seek(m)}
            hitSlop={8}
            accessibilityLabel={`Ir para ${markerTitle(m)}`}
            style={[st.dot, { left: `${(m.videoMs! / total) * 100}%` }, m.kind === 'replay' && { backgroundColor: colors.accent }]}
          />
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {marks.map((m) => (
          <Pressable key={m.id} onPress={() => seek(m)} style={({ pressed }) => [st.chip, pressed && { opacity: 0.7 }]}>
            <Icon name={iconFor(m)} size={15} color={m.kind === 'replay' ? colors.accent : colors.fg} />
            <Text style={st.chipText}>{markerTitle(m)}</Text>
            <Text style={st.chipTime}>{formatTimestamp(m.videoMs!)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { height: 18, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2, backgroundColor: colors.line },
  progress: { position: 'absolute', left: 0, height: 4, borderRadius: 2, backgroundColor: colors.muted },
  dot: { position: 'absolute', width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: colors.fg, borderWidth: 2, borderColor: colors.bg },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipText: { color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 13 },
  chipTime: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
});
