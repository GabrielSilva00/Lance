import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { api, formatBRL, type Payment } from '../../api/client';
import { Button, Card, Icon, Screen, styles } from '../../components/ui';
import { startCheckout } from '../../state/checkout';
import { colors } from '../../theme';

function remaining(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

export default function PixScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Payment | null>(null);
  const [copied, setCopied] = useState(false);
  const [, tick] = useState(0);

  // Consulta a cada 3 s até o banco confirmar (não depende de webhook).
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .payment(id)
        .then((x) => {
          if (!alive) return;
          setP(x);
          if (x.status === 'approved') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        })
        .catch(() => {});
    void load();
    const t = setInterval(() => {
      tick((n) => n + 1);
      if (p?.status === 'pending' || !p) void load();
    }, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [id, p?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  if (p.status === 'approved') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Icon name="checkmark-circle" size={72} color={colors.accent} />
          <Text style={styles.h1}>Pagamento confirmado!</Text>
          <Text style={[styles.muted, { textAlign: 'center' }]}>
            {p.product === 'game_pass'
              ? p.gameId
                ? 'Este jogo está liberado: cortes ilimitados, sem marca d’água e jogo inteiro na galeria.'
                : 'Seu próximo jogo já vem liberado com tudo do Pro.'
              : `${p.title} ativo. Bons jogos!`}
          </Text>
        </View>
        <Button title="Continuar" icon="arrow-forward" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (p.status !== 'pending' || !p.pix) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Icon name="time-outline" size={60} color={colors.muted} />
          <Text style={styles.h2}>Este Pix {p.status === 'expired' ? 'venceu' : 'não foi concluído'}</Text>
        </View>
        <Button title="Gerar um novo Pix" icon="refresh" onPress={() => void startCheckout(p.product, p.gameId ?? undefined)} />
        <Button title="Voltar" variant="ghost" onPress={() => router.back()} />
      </Screen>
    );
  }

  const copy = async () => {
    await Clipboard.setStringAsync(p.pix!.copyPaste);
    setCopied(true);
    void Haptics.selectionAsync().catch(() => {});
  };

  return (
    <Screen scroll>
      <Text style={styles.small}>{p.title}</Text>
      <Text style={[styles.h1, { fontSize: 32 }]}>{formatBRL(p.amountCents)}</Text>
      <Card style={{ alignItems: 'center', backgroundColor: '#fff', padding: 16 }}>
        <Image source={{ uri: `data:image/png;base64,${p.pix.qrBase64}` }} style={{ width: 240, height: 240 }} accessibilityLabel="QR Code do Pix" />
      </Card>
      <Button title={copied ? 'Código copiado!' : 'Copiar código Pix'} icon={copied ? 'checkmark' : 'copy-outline'} onPress={copy} />
      <Card>
        <View style={[styles.row, { marginBottom: 6 }]}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={styles.p}>Esperando o pagamento…</Text>
        </View>
        <Text style={styles.small}>
          Abra o app do seu banco, escolha Pix → "Pix copia e cola" (ou leia o QR Code em outro celular). A confirmação aparece aqui sozinha.
        </Text>
        <Text style={[styles.small, { marginTop: 6 }]}>Vence em {remaining(p.pix.expiresAt - Date.now())}</Text>
      </Card>
      {p.provider === 'fake' && (
        <Button
          title="Simular pagamento (teste)"
          icon="flask-outline"
          variant="soft"
          onPress={() => void api.devApprovePayment(p.id).then(setP).catch(() => {})}
        />
      )}
      <Button title="Cancelar" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
