import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { DisplaySettings, Orientation } from '../api/client';
import { ButtonsEditor, PauseEditor, PausePreview, type ButtonPrefs } from '../components/RecordingSettings';
import { Choice, Screen, Section, styles, ToggleRow } from '../components/ui';
import { DEFAULT_INTRO, DEFAULT_PAUSE, limitPause, loadPause, savePause, type PauseSettings } from '../state/pause';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../state/prefs';
import { proOnly } from '../lib/upsell';
import { useSession } from '../state/session';

const FORMATS = [
  { value: 'landscape', label: 'Deitado', icon: 'phone-landscape-outline', hint: 'Jogo inteiro, YouTube' },
  { value: 'portrait', label: 'Em pé', icon: 'phone-portrait-outline', hint: 'Instagram, Reels' },
] as const;

/**
 * Configurações fixas: valem para todos os jogos. Tela de espera, tela de
 * intervalo, botões e o que aparece no visor/vídeo. O que muda a cada jogo
 * (times e escudos) é escolhido na hora de gravar.
 */
export default function RecordingSettingsScreen() {
  const [buttons, setButtons] = useState<ButtonPrefs>(DEFAULT_PREFS);
  const [display, setDisplay] = useState<DisplaySettings>(DEFAULT_PREFS.display);
  const [orientation, setOrientation] = useState<Orientation>(DEFAULT_PREFS.orientation);
  const [pause, setPause] = useState<PauseSettings>(DEFAULT_PAUSE);
  const [intro, setIntro] = useState<PauseSettings>(DEFAULT_INTRO);
  const [showIntro, setShowIntro] = useState(true);
  const [autoStory, setAutoStory] = useState(false);
  const pro = useSession().plan.plan === 'pro';

  useEffect(() => {
    void loadPrefs().then((p) => {
      setButtons({ showTags: p.showTags, showMissed: p.showMissed, voiceCut: p.voiceCut, volumeCut: p.volumeCut });
      setShowIntro(p.showIntro);
      setAutoStory(p.autoStory);
      setDisplay(p.display);
      setOrientation(p.orientation);
    });
    void loadPause().then(setPause);
    void loadPause('intro').then(setIntro);
  }, []);

  const changeButtons = (b: Partial<ButtonPrefs>) => {
    setButtons((cur) => ({ ...cur, ...b }));
    void savePrefs(b);
  };
  const changeDisplay = (d: DisplaySettings) => {
    setDisplay(d);
    void savePrefs({ display: d });
  };

  return (
    <Screen scroll>
      <Text style={styles.muted}>Destacado = ligado. Vale para todos os jogos.</Text>

      <Section title="No visor e no vídeo" hint="Por cima do vídeo.">
        <ToggleRow card title="Placar" hint="Times, escudos e gols" value={display.scoreboard} onChange={(v) => changeDisplay({ ...display, scoreboard: v })} />
        <ToggleRow card title="Tempo de jogo" hint="Cronômetro e período" value={display.clock} onChange={(v) => changeDisplay({ ...display, clock: v })} />
        <Text style={[styles.label, { marginTop: 14 }]}>Formato do vídeo</Text>
        <Choice
          options={FORMATS}
          value={orientation}
          onChange={(o) => {
            setOrientation(o);
            void savePrefs({ orientation: o });
          }}
        />
      </Section>

      <Section title="Botões na tela de gravação" hint="CORTAR, placar, pausar e encerrar ficam sempre.">
        <ButtonsEditor card pro={pro} value={buttons} onChange={changeButtons} />
      </Section>

      <Section title="Instagram">
        <ToggleRow
          title="Story a cada corte"
          hint="Pergunta se quer postar; só abre o Instagram se você tocar em Postar"
          value={autoStory}
          locked={!pro}
          onLocked={() => proOnly('story')}
          onChange={(v) => {
            setAutoStory(v);
            void savePrefs({ autoStory: v });
          }}
        />
      </Section>

      <Section title="Tela de espera" hint="Aparece até você tocar em COMEÇAR.">
        <ToggleRow
          card
          title='Mostrar "Já vamos começar"'
          hint="Antes do jogo começar"
          value={showIntro}
          onChange={(v) => {
            setShowIntro(v);
            void savePrefs({ showIntro: v });
          }}
        />
        {showIntro && (
          <>
            <View style={{ height: 12 }} />
            <PausePreview pause={limitPause(intro, pro)} fallbackSubtitle="Casa x Visitante" />
            <PauseEditor
              pro={pro}
              pause={limitPause(intro, pro)}
              onChange={(p) => {
                setIntro(p);
                void savePause(p, 'intro');
              }}
            />
          </>
        )}
      </Section>

      <Section title="Tela de intervalo" hint="Aparece quando você toca em ⏸.">
        <PausePreview pause={limitPause(pause, pro)} fallbackSubtitle="Casa 2 x 1 Visitante" />
        <PauseEditor
          pro={pro}
          pause={limitPause(pause, pro)}
          onChange={(p) => {
            setPause(p);
            void savePause(p);
          }}
        />
      </Section>
    </Screen>
  );
}
