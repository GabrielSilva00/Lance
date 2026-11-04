import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TutorialVisual } from '../components/TutorialVisual';
import { Button, Icon, Pill } from '../components/ui';
import { TUTORIAL, tutorialStep, type TutorialToggle } from '../lib/tutorial';
import { loadPrefs, savePrefs, setOnboarded } from '../state/prefs';
import { colors, fonts } from '../theme';

type Toggles = Record<TutorialToggle, boolean>;
const OFF: Toggles = { showTags: false, showMissed: false, voiceCut: false, volumeCut: false };

/**
 * Boas-vindas: passo a passo de cada funcionalidade, com a escolha dos
 * botões opcionais da gravação. Com ?step=<id>, mostra só aquele passo
 * (aberto pela página "Como usar").
 */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ step?: string }>();
  const single = params.step ? tutorialStep(params.step) : null;
  const steps = useMemo(() => (single ? [single] : TUTORIAL), [single]);
  const [i, setI] = useState(0);
  const [toggles, setToggles] = useState<Toggles>(OFF);
  const [done, setDone] = useState(false);

  // Revendo um passo: mostra a escolha atual. Primeiro acesso: tudo desligado.
  useEffect(() => {
    if (single) void loadPrefs().then((p) => setToggles({ showTags: p.showTags, showMissed: p.showMissed, voiceCut: p.voiceCut, volumeCut: p.volumeCut }));
  }, [single]);

  const step = steps[i]!;
  const last = i === steps.length - 1;

  const setToggle = (k: TutorialToggle, v: boolean) => {
    setToggles((t) => ({ ...t, [k]: v }));
    if (single) void savePrefs({ [k]: v }); // revendo: vale na hora
  };

  const finish = async () => {
    await savePrefs({ ...toggles, extrasHintSeen: false });
    await setOnboarded();
    setDone(true);
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (done) {
    const extras = TUTORIAL.filter((t) => t.toggle && toggles[t.toggle]);
    return (
      <View style={[st.root, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}>
          <Text style={st.kicker}>PRONTO</Text>
          <Text style={st.title}>Na gravação fica só o essencial.</Text>
          <View style={st.list}>
            {['CORTAR (toque: 30s · segure: 60s)', 'Placar e tempo', 'Pausar, Ajustes e Encerrar'].map((t) => (
              <View key={t} style={st.listRow}>
                <Icon name="checkmark" size={18} color={colors.accent} />
                <Text style={st.listText}>{t}</Text>
              </View>
            ))}
            {extras.map((t) => (
              <View key={t.id} style={st.listRow}>
                <Icon name="add" size={18} color={colors.accent} />
                <Text style={st.listText}>{t.name}</Text>
              </View>
            ))}
          </View>
          <View style={st.note}>
            <Icon name="options-outline" size={20} color={colors.accentInk} />
            <Text style={st.noteText}>
              Quer mais botões? Na gravação, toque em Ajustes → Botões na tela. Para rever qualquer explicação: tela inicial → Como usar.
            </Text>
          </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 20 }}>
          <Button title="Começar" big onPress={() => router.replace('/')} />
        </View>
      </View>
    );
  }

  return (
    <View style={[st.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={st.top}>
        {!single && (
          <View style={st.dots}>
            {steps.map((s, n) => (
              <View key={s.id} style={[st.dot, n <= i && { backgroundColor: colors.accent }]} />
            ))}
          </View>
        )}
        <Pressable onPress={single ? close : finish} hitSlop={12}>
          <Text style={st.skip}>{single ? 'FECHAR' : 'PULAR'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20, gap: 16 }}>
        <TutorialVisual kind={step.visual} />
        <View style={[st.row, { gap: 6 }]}>
          <Text style={st.kicker}>{single ? 'COMO FUNCIONA' : `${i + 1} DE ${steps.length}`} · {step.name.toUpperCase()}</Text>
          {step.essential && <Pill label="SEMPRE NA TELA" tone="accent" />}
          {step.pro && <Pill label="PRO" tone="accent" />}
        </View>
        <Text style={st.title}>{step.title}</Text>
        <Text style={st.text}>{step.text}</Text>
        {step.tips?.map((t) => (
          <View key={t} style={st.tipRow}>
            <View style={st.tipTick} />
            <Text style={st.tip}>{t}</Text>
          </View>
        ))}
        {step.toggle && (
          <View style={st.toggle}>
            <Text style={st.toggleText}>{step.toggleLabel}</Text>
            <Switch
              value={toggles[step.toggle]}
              onValueChange={(v) => setToggle(step.toggle!, v)}
              trackColor={{ true: colors.accent, false: colors.surface2 }}
              thumbColor={toggles[step.toggle] ? colors.accentInk : colors.muted}
            />
          </View>
        )}
      </ScrollView>

      <View style={[st.row, { paddingHorizontal: 20, gap: 10 }]}>
        {!single && i > 0 && <Button title="Voltar" variant="ghost" onPress={() => setI(i - 1)} style={{ flex: 1 }} />}
        {single ? (
          <Button title="Entendi" onPress={close} style={{ flex: 2 }} />
        ) : (
          <Button title={last ? 'Concluir' : 'Próximo'} onPress={() => (last ? void finish() : setI(i + 1))} style={{ flex: 2 }} />
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 14, minHeight: 24 },
  dots: { flexDirection: 'row', gap: 4, flex: 1, marginRight: 16 },
  dot: { flex: 1, height: 3, backgroundColor: colors.surface2 },
  skip: { color: colors.muted, fontFamily: fonts.heading, fontSize: 15, letterSpacing: 1.2 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  kicker: { color: colors.accent, fontFamily: fonts.label, fontSize: 13, letterSpacing: 1.4 },
  title: { color: colors.fg, fontFamily: fonts.display, fontSize: 34, lineHeight: 36, textTransform: 'uppercase', includeFontPadding: false },
  text: { color: colors.fg, fontFamily: fonts.body, fontSize: 17, lineHeight: 25 },
  tipRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  tipTick: { width: 10, height: 3, backgroundColor: colors.accent, marginTop: 10 },
  tip: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, flex: 1 },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderWidth: 1, borderColor: colors.accent, borderRadius: 6, padding: 14 },
  toggleText: { color: colors.fg, fontFamily: fonts.heading, fontSize: 18, letterSpacing: 0.4, flex: 1 },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  listText: { color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 16 },
  note: { flexDirection: 'row', gap: 10, backgroundColor: colors.accent, borderRadius: 6, padding: 14, alignItems: 'flex-start' },
  noteText: { color: colors.accentInk, fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 21, flex: 1 },
});
