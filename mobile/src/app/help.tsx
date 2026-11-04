import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Divider, Icon, Pill, Screen, styles, type IconName } from '../components/ui';
import { TUTORIAL, type TutorialVisual } from '../lib/tutorial';
import { colors, fonts } from '../theme';

const ICONS: Record<TutorialVisual, IconName> = {
  cut: 'cut',
  hold: 'hand-left-outline',
  score: 'football-outline',
  logos: 'shield-outline',
  tags: 'pricetag-outline',
  missed: 'play-back',
  voice: 'mic-outline',
  volume: 'bluetooth',
  pause: 'pause',
  live: 'radio-outline',
  summary: 'film-outline',
  sell: 'cash-outline',
  ai: 'sparkles-outline',
  done: 'checkmark',
};

/** Como usar: rever a explicação de uma funcionalidade específica. */
export default function Help() {
  return (
    <Screen scroll>
      <Text style={[styles.muted, { marginBottom: 12 }]}>Toque em um recurso para ver como funciona. Os opcionais dá para ligar ou desligar ali mesmo.</Text>
      {TUTORIAL.map((t, n) => (
        <View key={t.id}>
          {n > 0 && <Divider />}
          <Pressable onPress={() => router.push({ pathname: '/welcome', params: { step: t.id } })} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
            <View style={s.icon}>
              <Icon name={ICONS[t.visual]} size={20} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{t.name}</Text>
              <Text style={styles.small} numberOfLines={1}>
                {t.title}
              </Text>
            </View>
            {t.essential ? <Pill label="ESSENCIAL" /> : t.pro ? <Pill label="PRO" tone="accent" /> : t.toggle ? <Pill label="OPCIONAL" /> : null}
            <Icon name="chevron-forward" size={18} color={colors.faint} />
          </Pressable>
        </View>
      ))}
      <Button title="Ver o passo a passo inteiro" variant="ghost" icon="play-outline" style={{ marginTop: 24 }} onPress={() => router.push('/welcome')} />
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  icon: { width: 40, height: 40, borderRadius: 4, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.fg, fontFamily: fonts.heading, fontSize: 18, textTransform: 'uppercase', letterSpacing: 0.4 },
});
