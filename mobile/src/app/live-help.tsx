import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Icon, Screen, Section, styles } from '../components/ui';
import { LIVE_GUIDES, type GuideLink } from '../state/liveGuides';
import { PLATFORMS, type LivePlatform } from '../state/liveTargets';
import { colors, fonts } from '../theme';

const ORDER: LivePlatform[] = ['youtube', 'instagram', 'facebook', 'custom'];

function LinkRow({ link }: { link: GuideLink }) {
  const open = () => Linking.openURL(link.url).catch(() => Alert.alert('Não deu para abrir', link.url));
  const copy = async () => {
    await Clipboard.setStringAsync(link.url);
    Alert.alert('Link copiado', 'Cole no navegador do computador, se preferir.');
  };
  return (
    <View style={[styles.row, { marginTop: 10 }]}>
      <Pressable onPress={open} style={({ pressed }) => [s.open, pressed && { opacity: 0.7 }]} accessibilityRole="link">
        <Text style={s.openText}>{link.label}</Text>
        <Icon name="open-outline" size={16} color={colors.accentInk} />
      </Pressable>
      <Pressable onPress={copy} style={({ pressed }) => [s.copy, pressed && { opacity: 0.7 }]} accessibilityLabel={`Copiar link: ${link.label}`}>
        <Icon name="copy-outline" size={18} color={colors.fg} />
      </Pressable>
    </View>
  );
}

export default function LiveHelp() {
  const params = useLocalSearchParams<{ platform?: string }>();
  const initial = ORDER.includes(params.platform as LivePlatform) ? (params.platform as LivePlatform) : 'youtube';
  const [platform, setPlatform] = useState<LivePlatform>(initial);
  const g = LIVE_GUIDES[platform];

  return (
    <Screen scroll>
      <View style={[styles.row, { flexWrap: 'wrap', marginTop: 4 }]}>
        {ORDER.map((p) => (
          <Pressable key={p} onPress={() => setPlatform(p)} style={[s.tab, p === platform && s.tabOn]}>
            <Text style={[s.tabText, p === platform && { color: colors.accentInk }]}>{PLATFORMS[p].name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={[styles.muted, { marginTop: 14 }]}>{g.intro}</Text>

      <Section title="Antes de começar">
        {g.needs.map((n) => (
          <View key={n} style={[styles.row, { marginVertical: 3, alignItems: 'flex-start' }]}>
            <Icon name="checkmark" size={16} color={colors.accent} />
            <Text style={[styles.p, { flex: 1, fontSize: 15 }]}>{n}</Text>
          </View>
        ))}
      </Section>

      <Section title="Passo a passo">
        {g.steps.map((step, i) => (
          <View key={step.title} style={s.step}>
            <Text style={s.num}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.stepTitle}>{step.title}</Text>
              <Text style={s.stepText}>{step.text}</Text>
              {step.link && <LinkRow link={step.link} />}
            </View>
          </View>
        ))}
      </Section>

      {g.tips.length > 0 && (
        <Section title="Dicas">
          {g.tips.map((t) => (
            <Text key={t} style={[styles.small, { marginVertical: 4, fontSize: 14, lineHeight: 20 }]}>
              — {t}
            </Text>
          ))}
        </Section>
      )}

      <Button title="Criar jogo com live" icon="radio-outline" big style={{ marginTop: 28 }} onPress={() => router.replace({ pathname: '/game/new', params: { live: platform } })} />
    </Screen>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 14, height: 40, borderRadius: 4, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { color: colors.muted, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.6 },
  step: { flexDirection: 'row', gap: 14, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  num: { fontFamily: fonts.display, color: colors.accent, fontSize: 34, width: 28, lineHeight: 36, includeFontPadding: false },
  stepTitle: { fontFamily: fonts.heading, color: colors.fg, fontSize: 19, textTransform: 'uppercase', letterSpacing: 0.4 },
  stepText: { fontFamily: fonts.body, color: colors.muted, fontSize: 15, lineHeight: 21, marginTop: 3 },
  open: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: 4, backgroundColor: colors.accent },
  openText: { fontFamily: fonts.heading, color: colors.accentInk, fontSize: 16, letterSpacing: 0.8, textTransform: 'uppercase' },
  copy: { width: 44, height: 44, borderRadius: 4, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
});
