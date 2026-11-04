import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ButtonsEditor, PauseEditor, PausePreview, type ButtonPrefs } from '../components/RecordingSettings';
import { Icon, Screen, Section, styles, ToggleRow } from '../components/ui';
import { DEFAULT_INTRO, DEFAULT_PAUSE, loadPause, savePause, type PauseSettings } from '../state/pause';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../state/prefs';
import { listLogos, pickLogo, removeLogo } from '../state/teamLogos';
import { colors, fonts } from '../theme';

/**
 * Ajustes da gravação, antes de começar: botões na tela, tela de pausa
 * (imagem, texto e som) e escudos dos times. Vale para os próximos jogos.
 */
export default function RecordingSettingsScreen() {
  const [buttons, setButtons] = useState<ButtonPrefs>(DEFAULT_PREFS);
  const [pause, setPause] = useState<PauseSettings>(DEFAULT_PAUSE);
  const [intro, setIntro] = useState<PauseSettings>(DEFAULT_INTRO);
  const [showIntro, setShowIntro] = useState(true);
  const [logos, setLogos] = useState(() => listLogos());
  const [team, setTeam] = useState('');

  useEffect(() => {
    void loadPrefs().then((p) => {
      setButtons({ showTags: p.showTags, showMissed: p.showMissed, voiceCut: p.voiceCut, volumeCut: p.volumeCut });
      setShowIntro(p.showIntro);
    });
    void loadPause().then(setPause);
    void loadPause('intro').then(setIntro);
  }, []);

  const changeButtons = (b: Partial<ButtonPrefs>) => {
    setButtons((cur) => ({ ...cur, ...b }));
    void savePrefs(b);
  };
  const changePause = (p: PauseSettings) => {
    setPause(p);
    void savePause(p);
  };
  const refreshLogos = useCallback(() => setLogos(listLogos()), []);

  const addLogo = async () => {
    const name = team.trim();
    if (!name) {
      Alert.alert('Nome do time', 'Escreva o nome do time como você usa nos jogos.');
      return;
    }
    const uri = await pickLogo(name).catch((e: Error) => {
      Alert.alert('Não deu para abrir a galeria', e.message);
      return null;
    });
    if (uri) {
      setTeam('');
      refreshLogos();
    }
  };

  return (
    <Screen scroll>
      <Text style={styles.muted}>Ajuste antes de começar. Tudo fica salvo para os próximos jogos e dá para mudar durante a gravação em Ajustes.</Text>

      <Section title="Antes de começar" hint="Ao abrir a câmera, quem assiste a live vê esta tela até você tocar em COMEÇAR O JOGO. Enquanto isso você ajusta tudo.">
        <ToggleRow
          title='Mostrar "Já vamos começar"'
          hint="O vídeo do jogo só começa a gravar no COMEÇAR"
          value={showIntro}
          onChange={(v) => {
            setShowIntro(v);
            void savePrefs({ showIntro: v });
          }}
        />
        {showIntro && (
          <>
            <View style={{ height: 12 }} />
            <PausePreview pause={intro} fallbackSubtitle="Casa x Visitante" />
            <PauseEditor
              pause={intro}
              onChange={(p) => {
                setIntro(p);
                void savePause(p, 'intro');
              }}
            />
          </>
        )}
      </Section>

      <Section title="Botões na tela de gravação" hint="CORTAR, placar, pausar e encerrar ficam sempre.">
        <ButtonsEditor value={buttons} onChange={changeButtons} />
      </Section>

      <Section title="Tela de pausa (intervalo)" hint="O que quem assiste a live vê e ouve quando você toca em ⏸.">
        <PausePreview pause={pause} fallbackSubtitle="Casa 2 x 1 Visitante" />
        <PauseEditor pause={pause} onChange={changePause} />
      </Section>

      <Section title="Escudos dos times" hint="Aparecem no placar da tela e do vídeo. O Lance acha o escudo pelo nome do time.">
        {logos.map((l) => (
          <View key={l.name} style={s.logoRow}>
            <Image source={{ uri: l.uri }} style={s.logo} />
            <Text style={s.logoName} numberOfLines={1}>
              {l.name}
            </Text>
            <Pressable onPress={() => void pickLogo(l.name).then((u) => u && refreshLogos())} hitSlop={8}>
              <Text style={s.action}>TROCAR</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                removeLogo(l.name);
                refreshLogos();
              }}
              hitSlop={8}
              accessibilityLabel={`Remover escudo de ${l.name}`}
            >
              <Icon name="trash-outline" size={18} color={colors.muted} />
            </Pressable>
          </View>
        ))}
        <View style={[styles.row, { marginTop: 10 }]}>
          <TextInput value={team} onChangeText={setTeam} placeholder="Nome do time" placeholderTextColor={colors.faint} maxLength={40} style={[styles.input, { flex: 1 }]} />
          <Pressable onPress={addLogo} style={({ pressed }) => [s.add, pressed && { opacity: 0.7 }]}>
            <Icon name="shield" size={18} color={colors.accentInk} />
            <Text style={s.addText}>ESCUDO</Text>
          </Pressable>
        </View>
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  logo: { width: 36, height: 36, borderRadius: 4 },
  logoName: { flex: 1, color: colors.fg, fontFamily: fonts.heading, fontSize: 17, textTransform: 'uppercase' },
  action: { color: colors.accent, fontFamily: fonts.heading, fontSize: 15, letterSpacing: 0.8 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.accent, height: 52, paddingHorizontal: 14, borderRadius: 6 },
  addText: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 16, letterSpacing: 1 },
});
