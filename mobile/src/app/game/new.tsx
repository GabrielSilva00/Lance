import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api, type DisplaySettings, type Game, type GameMode, type Orientation } from '../../api/client';
import { LanceCamera } from '../../native/LanceCamera';
import { Button, Choice, Field, Screen, Section, styles, ToggleRow } from '../../components/ui';
import { offerUpgrade } from '../../state/checkout';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../../state/prefs';
import { colors } from '../../theme';

const SPORTS = [
  { value: 'futsal', label: 'Futsal' },
  { value: 'society', label: 'Society' },
  { value: 'futebol', label: 'Campo' },
  { value: 'volei', label: 'Vôlei' },
  { value: 'basquete', label: 'Basquete' },
  { value: 'handebol', label: 'Handebol' },
  { value: 'beach_tennis', label: 'Beach tennis' },
] as const;

const MODES = [
  { value: 'record', label: 'Só gravar', icon: 'videocam-outline', hint: 'Vídeo no celular + cortes' },
  { value: 'live', label: 'Gravar e transmitir', icon: 'radio-outline', hint: 'Live no YouTube, Instagram…' },
] as const;

const FORMATS = [
  { value: 'landscape', label: 'Deitado', icon: 'phone-landscape-outline', hint: 'Jogo inteiro, TV e YouTube' },
  { value: 'portrait', label: 'Em pé', icon: 'phone-portrait-outline', hint: 'Stories, Reels, TikTok' },
] as const;

const VIS = [
  { value: 'public', label: 'Público', icon: 'globe-outline' },
  { value: 'unlisted', label: 'Só com link', icon: 'link-outline' },
  { value: 'private', label: 'Privado (PIN)', icon: 'lock-closed-outline' },
] as const;

const TEAM_COLORS = ['#22c55e', '#3b82f6', '#ef4444', '#f59e0b', '#a855f7', '#ffffff', '#111827'];

function ColorPicker(p: { value: string; onChange: (c: string) => void }) {
  return (
    <View style={[styles.row, { marginTop: -4, marginBottom: 12 }]}>
      {TEAM_COLORS.map((c) => (
        <Pressable
          key={c}
          onPress={() => p.onChange(c)}
          accessibilityLabel={`Cor ${c}`}
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            backgroundColor: c,
            borderWidth: p.value === c ? 3 : 1,
            borderColor: p.value === c ? colors.accent : colors.border,
          }}
        />
      ))}
    </View>
  );
}

export default function NewGame() {
  const [sport, setSport] = useState<string>(DEFAULT_PREFS.sport);
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [homeColor, setHomeColor] = useState(TEAM_COLORS[0]!);
  const [awayColor, setAwayColor] = useState(TEAM_COLORS[1]!);
  const [mode, setMode] = useState<GameMode>(DEFAULT_PREFS.mode);
  const [orientation, setOrientation] = useState<Orientation>(DEFAULT_PREFS.orientation);
  const [display, setDisplay] = useState<DisplaySettings>(DEFAULT_PREFS.display);
  const [visibility, setVisibility] = useState<Game['visibility']>('public');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadPrefs().then((p) => {
      setSport(p.sport);
      setMode(p.mode);
      setOrientation(p.orientation);
      setDisplay(p.display);
    });
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      await savePrefs({ sport, orientation, display, mode });
      const g = await api.createGame({
        sport,
        homeTeam: { name: home.trim() || 'Casa', color: homeColor },
        awayTeam: { name: away.trim() || 'Visitante', color: awayColor },
        visibility,
        pin: visibility === 'private' ? pin : undefined,
        orientation,
        display,
        mode,
      });
      router.replace(`/game/${g.id}/record`);
    } catch (e) {
      if (!offerUpgrade(e)) Alert.alert('Ops', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const nothingOnScreen = !display.scoreboard && !display.clock;

  return (
    <Screen scroll>
      <Section title="Tipo">
        <Choice options={MODES} value={mode} onChange={setMode} />
        <Text style={[styles.small, { marginTop: 8 }]}>
          {mode === 'record'
            ? 'Grava o jogo inteiro no celular. Ao encerrar, o vídeo completo vai para a galeria. Os cortes saem na hora.'
            : LanceCamera.supportsLive
              ? 'Grava no celular e transmite ao vivo. Os cortes continuam funcionando.'
              : 'A transmissão chega na próxima versão. Por enquanto o jogo é gravado normalmente.'}
        </Text>
      </Section>

      <Section title="Times">
        <Field label="Time da casa" value={home} onChangeText={setHome} placeholder="Casa" maxLength={40} />
        <ColorPicker value={homeColor} onChange={setHomeColor} />
        <Field label="Visitante" value={away} onChangeText={setAway} placeholder="Visitante" maxLength={40} />
        <ColorPicker value={awayColor} onChange={setAwayColor} />
      </Section>

      <Section title="Esporte">
        <Choice compact options={SPORTS} value={sport as (typeof SPORTS)[number]['value']} onChange={setSport} />
      </Section>

      <Section title="Formato do vídeo" hint="Não muda depois que a gravação começa.">
        <Choice options={FORMATS} value={orientation} onChange={setOrientation} />
      </Section>

      <Section title="O que aparece no vídeo" hint="Você pode mudar durante a gravação, no botão de ajustes.">
        <ToggleRow
          icon="football-outline"
          title="Placar"
          hint="Nomes dos times e gols"
          value={display.scoreboard}
          onChange={(v) => setDisplay({ ...display, scoreboard: v })}
        />
        <ToggleRow
          icon="timer-outline"
          title="Tempo de jogo"
          hint="Cronômetro e período"
          value={display.clock}
          onChange={(v) => setDisplay({ ...display, clock: v })}
        />
        {nothingOnScreen && <Text style={styles.small}>Vídeo limpo: só a live e os melhores momentos, sem nada por cima.</Text>}
      </Section>

      <Section title="Quem pode assistir">
        <Choice compact options={VIS} value={visibility} onChange={setVisibility} />
        {visibility === 'private' && (
          <View style={{ marginTop: 12 }}>
            <Field label="PIN para as famílias (4 a 8 números)" value={pin} onChangeText={setPin} keyboardType="number-pad" maxLength={8} />
          </View>
        )}
        <Text style={[styles.small, { marginTop: 8 }]}>Jogos de menores: só transmita com autorização dos responsáveis. Prefira "Privado (PIN)".</Text>
      </Section>

      <Button
        title="Ir para a câmera"
        icon="videocam"
        big
        onPress={create}
        loading={busy}
        disabled={visibility === 'private' && pin.length < 4}
        style={{ marginTop: 24 }}
      />
    </Screen>
  );
}
