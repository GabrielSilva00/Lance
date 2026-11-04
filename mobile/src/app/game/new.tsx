import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { api, type DisplaySettings, type Game, type GameMode, type Orientation } from '../../api/client';
import { Button, Choice, Field, Icon, Screen, Section, styles, ToggleRow } from '../../components/ui';
import { offerUpgrade } from '../../state/checkout';
import { loadTarget, PLATFORMS, saveTarget, targetReady, type LivePlatform, type LiveTarget } from '../../state/liveTargets';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../../state/prefs';
import { useSession } from '../../state/session';
import { logoFor, pickLogo, removeLogo } from '../../state/teamLogos';
import { colors, fonts } from '../../theme';

const MODES = [
  { value: 'record', label: 'Só gravar', icon: 'videocam-outline', hint: 'Vídeo no celular + cortes' },
  { value: 'live', label: 'Gravar e transmitir', icon: 'radio-outline', hint: 'YouTube, Instagram, Facebook' },
] as const;

const SPORTS = [
  { value: 'futsal', label: 'Futsal' },
  { value: 'society', label: 'Society' },
  { value: 'futebol', label: 'Campo' },
  { value: 'volei', label: 'Vôlei' },
  { value: 'basquete', label: 'Basquete' },
  { value: 'handebol', label: 'Handebol' },
  { value: 'beach_tennis', label: 'Beach tennis' },
] as const;

const FORMATS = [
  { value: 'landscape', label: 'Deitado', icon: 'phone-landscape-outline', hint: 'Jogo inteiro, YouTube' },
  { value: 'portrait', label: 'Em pé', icon: 'phone-portrait-outline', hint: 'Instagram, Reels' },
] as const;

const PLATFORM_OPTIONS = (Object.keys(PLATFORMS) as LivePlatform[]).map((p) => ({ value: p, label: PLATFORMS[p].name }));

const VIS = [
  { value: 'public', label: 'Público' },
  { value: 'unlisted', label: 'Só com link' },
  { value: 'private', label: 'Privado (PIN)' },
] as const;

const TEAM_COLORS = ['#F5D000', '#E8322B', '#2F6FED', '#2BB673', '#F3F2EE', '#141414', '#8A3FFC'];

function ColorPicker(p: { value: string; onChange: (c: string) => void }) {
  return (
    <View style={[styles.row, { marginTop: -4, marginBottom: 14, gap: 6 }]}>
      {TEAM_COLORS.map((c) => (
        <Pressable
          key={c}
          onPress={() => p.onChange(c)}
          accessibilityLabel={`Cor ${c}`}
          style={{ width: 30, height: 30, borderRadius: 4, backgroundColor: c, borderWidth: p.value === c ? 3 : 1, borderColor: p.value === c ? colors.fg : colors.line }}
        />
      ))}
    </View>
  );
}

/** Escudo do time (lembrado pelo nome): aparece no placar da tela e do vídeo. */
function TeamLogo(p: { name: string }) {
  const name = p.name.trim();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => setUri(name ? logoFor(name) : null), [name]);
  const pick = async () => {
    if (!name) {
      Alert.alert('Nome do time', 'Escreva o nome do time antes de escolher o escudo.');
      return;
    }
    if (uri) {
      Alert.alert(`Escudo: ${name}`, undefined, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Remover', style: 'destructive', onPress: () => (removeLogo(name), setUri(null)) },
        { text: 'Trocar', onPress: () => void pickLogo(name).then((u) => u && setUri(u)) },
      ]);
      return;
    }
    const u = await pickLogo(name).catch((e: Error) => {
      Alert.alert('Não deu para abrir a galeria', e.message);
      return null;
    });
    if (u) setUri(u);
  };
  return (
    <Pressable
      onPress={pick}
      accessibilityLabel={`Escudo de ${name || 'time'}`}
      style={{ width: 52, height: 52, borderRadius: 6, borderWidth: 1, borderColor: uri ? colors.accent : colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginTop: 24 }}
    >
      {uri ? <Image source={{ uri }} style={{ width: 52, height: 52 }} /> : <Icon name="shield-outline" size={22} color={colors.muted} />}
    </Pressable>
  );
}

export default function NewGame() {
  const { offline } = useSession();
  const params = useLocalSearchParams<{ live?: string }>();
  const [mode, setMode] = useState<GameMode>(DEFAULT_PREFS.mode);
  const [platform, setPlatform] = useState<LivePlatform>(DEFAULT_PREFS.livePlatform);
  const [target, setTarget] = useState<LiveTarget>({ platform: 'youtube', url: PLATFORMS.youtube.defaultUrl, key: '' });
  const [sport, setSport] = useState<string>(DEFAULT_PREFS.sport);
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [homeColor, setHomeColor] = useState(TEAM_COLORS[0]!);
  const [awayColor, setAwayColor] = useState(TEAM_COLORS[2]!);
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
      setPlatform(p.livePlatform);
      // veio do passo a passo: já abre em "Gravar e transmitir" na plataforma escolhida
      if (params.live && params.live in PLATFORMS) {
        setMode('live');
        pickPlatform(params.live as LivePlatform);
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void loadTarget(platform).then(setTarget);
  }, [platform]);

  const pickPlatform = (p: LivePlatform) => {
    setPlatform(p);
    if (p === 'instagram') setOrientation('portrait'); // Instagram é vertical
  };

  const info = PLATFORMS[platform];
  // Instagram: a chave é colada na hora de começar a live.
  const liveOk = mode !== 'live' || info.keyPerLive || targetReady(target);

  const create = async () => {
    setBusy(true);
    try {
      await savePrefs({ sport, orientation, display, mode, livePlatform: platform });
      if (mode === 'live') await saveTarget(target);
      const g = await api.createGame({
        sport,
        homeTeam: { name: home.trim() || 'Casa', color: homeColor },
        awayTeam: { name: away.trim() || 'Visitante', color: awayColor },
        visibility: offline ? 'private' : visibility,
        pin: !offline && visibility === 'private' ? pin : undefined,
        orientation,
        display,
        mode,
      });
      router.replace(`/game/${g.id}/record`);
    } catch (e) {
      if (!offerUpgrade(e)) Alert.alert('Não deu para criar o jogo', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <Section title="Tipo" style={{ marginTop: 4 }}>
        <Choice options={MODES} value={mode} onChange={setMode} />
      </Section>

      {mode === 'live' && (
        <Section title="Onde transmitir">
          <Choice compact options={PLATFORM_OPTIONS} value={platform} onChange={pickPlatform} />
          <Text style={[styles.small, { marginTop: 10 }]}>{info.help}</Text>
          <Pressable onPress={() => router.push({ pathname: '/live-help', params: { platform } })} style={{ paddingVertical: 10, marginBottom: 4 }}>
            <Text style={{ color: colors.accent, fontFamily: fonts.heading, fontSize: 16, letterSpacing: 0.8 }}>PASSO A PASSO DO {PLATFORMS[platform].name.toUpperCase()} →</Text>
          </Pressable>
          {(info.urlRequired || platform === 'custom') && (
            <Field
              label="Endereço do servidor"
              value={target.url}
              onChangeText={(url) => setTarget({ ...target, url })}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="rtmps://…"
            />
          )}
          {info.keyPerLive ? (
            <Text style={[styles.small, { color: colors.accent }]}>A chave do Instagram muda a cada live: você cola na hora de começar.</Text>
          ) : (
            <Field
              label="Chave de transmissão"
              value={target.key}
              onChangeText={(key) => setTarget({ ...target, key })}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="xxxx-xxxx-xxxx-xxxx"
              hint="Fica guardada só neste celular."
            />
          )}
        </Section>
      )}

      <Section title="Times">
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <Field label="Casa" value={home} onChangeText={setHome} placeholder="Casa" maxLength={40} />
          </View>
          <TeamLogo name={home || 'Casa'} />
        </View>
        <ColorPicker value={homeColor} onChange={setHomeColor} />
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <Field label="Visitante" value={away} onChangeText={setAway} placeholder="Visitante" maxLength={40} />
          </View>
          <TeamLogo name={away || 'Visitante'} />
        </View>
        <ColorPicker value={awayColor} onChange={setAwayColor} />
      </Section>

      <Section title="Esporte">
        <Choice compact options={SPORTS} value={sport as (typeof SPORTS)[number]['value']} onChange={setSport} />
      </Section>

      <Section title="Formato">
        <Choice options={FORMATS} value={orientation} onChange={setOrientation} />
      </Section>

      <Section title="No vídeo">
        <ToggleRow title="Placar" hint="Times e gols" value={display.scoreboard} onChange={(v) => setDisplay({ ...display, scoreboard: v })} />
        <ToggleRow title="Tempo de jogo" hint="Cronômetro e período" value={display.clock} onChange={(v) => setDisplay({ ...display, clock: v })} />
      </Section>

      {!offline && (
        <Section title="Quem assiste no Lance">
          <Choice compact options={VIS} value={visibility} onChange={setVisibility} />
          {visibility === 'private' && (
            <View style={{ marginTop: 12 }}>
              <Field label="PIN (4 a 8 números)" value={pin} onChangeText={setPin} keyboardType="number-pad" maxLength={8} />
            </View>
          )}
          <Text style={[styles.small, { marginTop: 8 }]}>Jogo com crianças: só com autorização dos responsáveis.</Text>
        </Section>
      )}

      <Pressable onPress={() => router.push('/settings')} style={{ paddingVertical: 14, marginTop: 18, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.fg, fontFamily: fonts.heading, fontSize: 16, letterSpacing: 0.8 }}>BOTÕES NA TELA E TELA DE PAUSA</Text>
        <Text style={{ color: colors.accent, fontFamily: fonts.heading, fontSize: 16 }}>AJUSTAR →</Text>
      </Pressable>

      <Button
        title="Ir para a câmera"
        big
        onPress={create}
        loading={busy}
        disabled={!liveOk || (!offline && visibility === 'private' && pin.length < 4)}
        style={{ marginTop: 28 }}
      />
      {!liveOk && <Text style={[styles.small, { textAlign: 'center', fontFamily: fonts.body }]}>Cole a chave de transmissão para continuar.</Text>}
    </Screen>
  );
}
