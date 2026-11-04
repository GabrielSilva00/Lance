import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { TeamLogo } from './TeamLogo';

/**
 * "Gravar agora": antes de abrir a câmera, só o que muda a cada jogo:
 * nome e escudo dos times. O resto vem das configurações fixas.
 */
export function StartSheet(p: {
  open: boolean;
  busy: boolean;
  initial: { home: string; away: string };
  onClose: () => void;
  onStart: (home: string, away: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [home, setHome] = useState(p.initial.home);
  const [away, setAway] = useState(p.initial.away);
  useEffect(() => {
    if (p.open) {
      setHome(p.initial.home);
      setAway(p.initial.away);
    }
  }, [p.open]); // eslint-disable-line react-hooks/exhaustive-deps

  const row = (label: string, value: string, set: (v: string) => void, fallback: string) => (
    <View style={st.row}>
      <View style={{ flex: 1 }}>
        <Text style={st.label}>{label}</Text>
        <TextInput value={value} onChangeText={set} placeholder={fallback} placeholderTextColor={colors.faint} maxLength={40} style={st.input} />
      </View>
      <TeamLogo name={value.trim() || fallback} />
    </View>
  );

  return (
    <Modal visible={p.open} transparent animationType="slide" onRequestClose={p.onClose}>
      <Pressable style={st.scrim} onPress={p.onClose} />
      <View style={[st.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <Text style={st.title}>QUEM JOGA?</Text>
        <Text style={st.hint}>Toque no escudo para escolher a imagem. O Lance lembra pelo nome do time.</Text>
        {row('CASA', home, setHome, 'Casa')}
        {row('VISITANTE', away, setAway, 'Visitante')}
        <Pressable onPress={() => p.onStart(home.trim() || 'Casa', away.trim() || 'Visitante')} disabled={p.busy} style={({ pressed }) => [st.go, pressed && { opacity: 0.8 }]}>
          {p.busy ? <ActivityIndicator color="#fff" /> : <View style={st.dot} />}
          <Text style={st.goText}>ABRIR A CÂMERA</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            p.onClose();
            router.push('/game/new');
          }}
          style={{ paddingVertical: 12, alignItems: 'center' }}
        >
          <Text style={st.more}>LIVE, ESPORTE E CORES DOS TIMES →</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.6)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 10, borderTopRightRadius: 10, padding: 20, borderTopWidth: 3, borderTopColor: colors.accent },
  title: { color: colors.fg, fontFamily: fonts.display, fontSize: 30, includeFontPadding: false },
  hint: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, marginTop: 4, marginBottom: 6, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 8 },
  label: { color: colors.muted, fontFamily: fonts.label, fontSize: 13, letterSpacing: 1.2, marginBottom: 6 },
  input: { minHeight: 52, borderRadius: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 17, paddingHorizontal: 12 },
  go: { marginTop: 20, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.rec, minHeight: 60, borderRadius: 6 },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff' },
  goText: { color: '#fff', fontFamily: fonts.heading, fontSize: 22, letterSpacing: 1.4 },
  more: { color: colors.accent, fontFamily: fonts.heading, fontSize: 15, letterSpacing: 0.8 },
});
