import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { api, formatBRL, type MyPlan, type ProductId } from '../api/client';
import { Button, Card, Icon, Pill, Screen, styles } from '../components/ui';
import { startCheckout } from '../state/checkout';
import { COMPARISON, toMyPlan } from '../state/plan';
import { IS_RELEASE } from '../lib/build';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';

const PLAN_NAME = { free: 'Grátis', pro: 'Pro', team: 'Time' } as const;

function Cell({ v, pro }: { v: boolean | string; pro?: boolean }) {
  if (typeof v === 'string') return <Text style={[s.cellText, pro && { color: colors.fg }]}>{v}</Text>;
  return v ? <Icon name="checkmark-circle" size={20} color={pro ? colors.accent : colors.fg} /> : <Icon name="close" size={18} color={colors.faint} />;
}

export default function Plans() {
  const [server, setMe] = useState<MyPlan | null>(null);
  const [busy, setBusy] = useState<ProductId | null>(null);
  const { offline, account, plan: ent, updateAccount } = useSession();

  useFocusEffect(
    useCallback(() => {
      api
        .myPlan()
        .then(setMe)
        .catch(() => {});
    }, [ent.plan, ent.proUntil]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  // conta do celular: o plano vem da própria conta (sem esperar a API)
  const me = offline && account ? toMyPlan(ent) : server;
  if (!me) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  const price = (id: ProductId) => me.products.find((p) => p.id === id);
  const month = price('pro_month')?.priceCents ?? 1990;
  const year = price('pro_year')?.priceCents ?? 17900;
  const buy = async (product: ProductId) => {
    if (offline && account && IS_RELEASE) {
      // versão da loja: a cobrança é pelo Google Play (ver docs/15-lancamento.md)
      Alert.alert('Assinatura em breve', 'A assinatura pelo Google Play chega na próxima atualização. Enquanto isso, aproveite o plano Grátis.');
      return;
    }
    if (offline && account) {
      // APK de teste sem servidor: ativa o Pro de demonstração
      const days = product === 'pro_year' ? 365 : 30;
      Alert.alert('Pagamento de teste', `O Pix precisa do servidor. Ativar o Pro de teste por ${days} dias?`, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Ativar',
          onPress: () => {
            const base = Math.max(Date.now(), account.proUntil ?? 0);
            void updateAccount({ proUntil: base + days * 24 * 60 * 60 * 1000 });
          },
        },
      ]);
      return;
    }
    setBusy(product);
    await startCheckout(product);
    setBusy(null);
  };
  const until = me.planExpiresAt ? new Date(me.planExpiresAt).toLocaleDateString('pt-BR') : null;
  const status = ent.trial
    ? `Pro grátis · ${ent.trialDaysLeft} dia${ent.trialDaysLeft > 1 ? 's' : ''}`
    : until && me.plan !== 'free'
      ? `até ${until}`
      : ent.trialEnded
        ? 'teste acabou'
        : null;

  return (
    <Screen scroll>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View>
          <Text style={styles.small}>Seu plano</Text>
          <Text style={[styles.h1, { fontSize: 28, marginVertical: 0 }]}>{ent.trial ? 'Pro' : PLAN_NAME[me.plan]}</Text>
        </View>
        {status && <Pill label={status.toUpperCase()} tone={me.plan === 'free' ? 'muted' : 'accent'} />}
      </View>

      {/* Grátis x Pro */}
      <View style={s.table}>
        <View style={[s.tr, s.head]}>
          <Text style={[s.th, { flex: 1, textAlign: 'left' }]}>O QUE TEM</Text>
          <Text style={s.th}>GRÁTIS</Text>
          <Text style={[s.th, s.thPro]}>PRO</Text>
        </View>
        {COMPARISON.map((r, i) => (
          <View key={r.label} style={[s.tr, i % 2 === 1 && { backgroundColor: colors.surface }]}>
            <Text style={s.td}>{r.label}</Text>
            <View style={s.col}>
              <Cell v={r.free} />
            </View>
            <View style={[s.col, s.colPro]}>
              <Cell v={r.pro} pro />
            </View>
          </View>
        ))}
      </View>

      <Card style={{ marginTop: 18, padding: 18, borderColor: colors.accent, borderWidth: 2 }}>
        <Text style={[styles.h2, { marginVertical: 0, fontSize: 20 }]}>PRO</Text>
        <Text style={s.price}>
          {formatBRL(month)}
          <Text style={s.per}>/mês</Text>
        </Text>
        <Text style={styles.small}>ou {formatBRL(year)}/ano (3 meses grátis)</Text>
        <Button
          title={me.plan === 'pro' && !ent.trial ? 'Renovar 1 mês' : 'Assinar mensal'}
          icon="star"
          loading={busy === 'pro_month'}
          disabled={busy != null}
          onPress={() => void buy('pro_month')}
          style={{ marginTop: 12 }}
        />
        <Button
          title={`Assinar anual · ${formatBRL(year)}`}
          variant="ghost"
          loading={busy === 'pro_year'}
          disabled={busy != null}
          onPress={() => void buy('pro_year')}
          style={{ marginTop: 8 }}
        />
      </Card>

      {price('team_month') && (
        <Card style={{ marginTop: 12, padding: 16 }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.h2, { marginVertical: 0, fontSize: 18 }]}>TIME</Text>
              <Text style={styles.small}>Tudo do Pro para escolinhas e ligas</Text>
            </View>
            <Text style={[s.price, { fontSize: 24, marginTop: 0 }]}>{formatBRL(price('team_month')!.priceCents)}</Text>
          </View>
          <Button title="Assinar Time" variant="ghost" loading={busy === 'team_month'} disabled={busy != null} onPress={() => void buy('team_month')} style={{ marginTop: 10 }} />
        </Card>
      )}

      <Text style={[styles.small, { textAlign: 'center', marginTop: 12 }]}>Pix. Não renova sozinho. Sem fidelidade.</Text>
      <Button title="Voltar" variant="text" onPress={() => router.back()} />
    </Screen>
  );
}

const s = StyleSheet.create({
  table: { marginTop: 18, borderRadius: 8, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: 12 },
  head: { backgroundColor: colors.surface2, minHeight: 38 },
  th: { width: 76, textAlign: 'center', color: colors.muted, fontFamily: fonts.label, fontSize: 12, letterSpacing: 1.2 },
  thPro: { color: colors.accentInk, backgroundColor: colors.accent, alignSelf: 'stretch', textAlignVertical: 'center', paddingTop: 11 },
  td: { flex: 1, color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 14, paddingVertical: 8, paddingRight: 6 },
  col: { width: 76, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  colPro: { backgroundColor: 'rgba(245,192,0,0.10)' },
  cellText: { color: colors.muted, fontFamily: fonts.heading, fontSize: 14, textAlign: 'center' },
  price: { color: colors.fg, fontSize: 40, fontFamily: fonts.display, marginTop: 4 },
  per: { fontSize: 18, color: colors.muted },
});
