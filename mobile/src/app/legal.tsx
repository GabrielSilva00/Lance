import { Stack, useLocalSearchParams } from 'expo-router';
import { Linking, Text, View } from 'react-native';
import { Button, Screen, styles } from '../components/ui';
import { SUPPORT_EMAIL } from '../lib/build';
import { LEGAL_UPDATED, PRIVACY, TERMS } from '../lib/legal';
import { colors, fonts } from '../theme';

/** Política de privacidade (?doc=privacidade) ou termos de uso (?doc=termos). */
export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const d = doc === 'termos' ? TERMS : PRIVACY;
  return (
    <Screen scroll>
      <Stack.Screen options={{ title: d.title.toUpperCase() }} />
      <Text style={styles.small}>Atualizado em {LEGAL_UPDATED}</Text>
      <Text style={[styles.p, { marginTop: 12 }]}>{d.intro}</Text>
      {d.sections.map((s) => (
        <View key={s.h} style={{ marginTop: 20 }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.heading, fontSize: 18, marginBottom: 6 }}>{s.h}</Text>
          {s.p.map((p) => (
            <Text key={p} style={[styles.p, { marginBottom: 8 }]}>
              {p}
            </Text>
          ))}
        </View>
      ))}
      {SUPPORT_EMAIL && (
        <Button title={`Falar com a gente: ${SUPPORT_EMAIL}`} variant="ghost" icon="mail-outline" style={{ marginTop: 20 }} onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
      )}
    </Screen>
  );
}
