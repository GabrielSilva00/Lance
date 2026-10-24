import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { api, type Game } from '../../api/client';
import { Button, Field, styles } from '../../components/ui';
import { colors } from '../../theme';

const SPORTS = [
  ['futsal', 'Futsal'],
  ['society', 'Society'],
  ['futebol', 'Campo'],
  ['volei', 'Vôlei'],
  ['basquete', 'Basquete'],
  ['handebol', 'Handebol'],
  ['beach_tennis', 'Beach tennis'],
] as const;

const VIS: Array<[Game['visibility'], string]> = [
  ['public', 'Público'],
  ['unlisted', 'Só com link'],
  ['private', 'Privado (PIN)'],
];

function Chips<T extends string>(p: { options: ReadonlyArray<readonly [T, string]>; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      {p.options.map(([v, label]) => (
        <Pressable
          key={v}
          onPress={() => p.onChange(v)}
          style={{
            paddingHorizontal: 14,
            minHeight: 44,
            justifyContent: 'center',
            borderRadius: 22,
            borderWidth: 2,
            borderColor: p.value === v ? colors.accent : colors.border,
          }}
        >
          <Text style={{ color: colors.fg, fontWeight: '700' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function NewGame() {
  const [sport, setSport] = useState<(typeof SPORTS)[number][0]>('futsal');
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [visibility, setVisibility] = useState<Game['visibility']>('public');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const g = await api.createGame({
        sport,
        homeTeam: { name: home || 'Casa' },
        awayTeam: { name: away || 'Visitante' },
        visibility,
        pin: visibility === 'private' ? pin : undefined,
      });
      router.replace(`/game/${g.id}/record`);
    } catch (e) {
      Alert.alert('Ops', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16 }}>
      <Text style={styles.label}>Esporte</Text>
      <Chips options={SPORTS} value={sport} onChange={setSport} />
      <Field label="Time da casa" value={home} onChangeText={setHome} placeholder="Casa" />
      <Field label="Visitante" value={away} onChangeText={setAway} placeholder="Visitante" />
      <Text style={styles.label}>Quem pode assistir</Text>
      <Chips options={VIS} value={visibility} onChange={setVisibility} />
      {visibility === 'private' && (
        <Field label="PIN para as famílias (4 a 8 números)" value={pin} onChangeText={setPin} keyboardType="number-pad" maxLength={8} />
      )}
      <Text style={[styles.muted, { marginBottom: 12 }]}>
        Jogos de menores: só transmita com autorização dos responsáveis. Prefira "Privado (PIN)".
      </Text>
      <Button title="Criar e ir para a câmera" onPress={create} loading={busy} disabled={visibility === 'private' && pin.length < 4} />
    </ScrollView>
  );
}
