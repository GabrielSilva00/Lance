import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { api, formatBRL, type MyPlan, type ProductId } from '../api/client';
import { Button, Card, Icon, Pill, Screen, styles, type IconName } from '../components/ui';
import { startCheckout } from '../state/checkout';
import { colors, fonts } from '../theme';

const PLAN_NAME = { free: 'Grátis', pro: 'Pro', team: 'Time' } as const;

function Feature(p: { icon: IconName; text: string; on?: boolean }) {
  return (
    <View style={[styles.row, { marginVertical: 3 }]}>
      <Icon name={p.icon} size={16} color={p.on === false ? colors.muted : colors.accent} />
      <Text style={[styles.p, { fontSize: 14, fontFamily: fonts.bodyMedium, flex: 1 }, p.on === false && { color: colors.muted }]}>{p.text}</Text>
    </View>
  );
}

function PlanCard(p: {
  title: string;
  price: string;
  sub?: string;
  highlight?: boolean;
  current?: boolean;
  features: Array<{ icon: IconName; text: string; on?: boolean }>;
  actions?: Array<{ label: string; product: ProductId; primary?: boolean }>;
  busy: ProductId | null;
  onBuy: (p: ProductId) => void;
}) {
  return (
    <Card style={[{ padding: 18 }, p.highlight && { borderColor: colors.accent, borderWidth: 2 }]}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Text style={[styles.h2, { marginVertical: 0, fontSize: 20 }]}>{p.title}</Text>
        {p.current ? <Pill label="SEU PLANO" tone="accent" /> : p.highlight ? <Pill label="MAIS ESCOLHIDO" tone="accent" /> : null}
      </View>
      <Text style={{ color: colors.fg, fontSize: 38, fontFamily: fonts.display, marginTop: 6 }}>{p.price}</Text>
      {p.sub && <Text style={styles.small}>{p.sub}</Text>}
      <View style={{ marginTop: 10 }}>
        {p.features.map((f) => (
          <Feature key={f.text} {...f} />
        ))}
      </View>
      {p.actions?.map((a) => (
        <Button
          key={a.product}
          title={a.label}
          icon="qr-code-outline"
          variant={a.primary ? 'primary' : 'ghost'}
          loading={p.busy === a.product}
          disabled={p.busy != null}
          onPress={() => p.onBuy(a.product)}
          style={{ marginTop: 8 }}
        />
      ))}
    </Card>
  );
}

export default function Plans() {
  const [me, setMe] = useState<MyPlan | null>(null);
  const [busy, setBusy] = useState<ProductId | null>(null);

  useFocusEffect(
    useCallback(() => {
      api.myPlan().then(setMe).catch(() => {});
    }, []),
  );

  if (!me) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  const price = (id: ProductId) => me.products.find((p) => p.id === id)!;
  const proMonth = price('pro_month');
  const intro = proMonth.priceForYouCents < proMonth.priceCents;
  const buy = async (product: ProductId) => {
    setBusy(product);
    await startCheckout(product);
    setBusy(null);
  };
  const until = me.planExpiresAt ? new Date(me.planExpiresAt).toLocaleDateString('pt-BR') : null;

  return (
    <Screen scroll>
      <Card style={{ backgroundColor: colors.surface2 }}>
        <Text style={styles.small}>Seu plano</Text>
        <Text style={[styles.h1, { fontSize: 24 }]}>
          {PLAN_NAME[me.plan]}
          {until ? <Text style={styles.muted}>{`  até ${until}`}</Text> : null}
        </Text>
        {me.plan === 'free' && (
          <Text style={styles.muted}>
            {me.usage.gamesThisMonth} de {me.limits.gamesPerMonth} jogos este mês · {me.limits.clipsPerGame} cortes por jogo
          </Text>
        )}
        {me.gameCredits > 0 && <Text style={[styles.muted, { color: colors.accent }]}>{me.gameCredits} jogo(s) avulso(s) para usar</Text>}
      </Card>

      <PlanCard
        title="Pro"
        highlight
        current={me.plan === 'pro'}
        price={intro ? `${formatBRL(proMonth.priceForYouCents)} no 1º mês` : `${formatBRL(proMonth.priceCents)}/mês`}
        sub={intro ? `depois ${formatBRL(proMonth.priceCents)}/mês · ou ${formatBRL(price('pro_year').priceCents)}/ano` : `ou ${formatBRL(price('pro_year').priceCents)}/ano`}
        features={[
          { icon: 'infinite', text: 'Jogos e cortes ilimitados' },
          { icon: 'time-outline', text: 'Cortes de 15, 30, 45 ou 60 s' },
          { icon: 'water-outline', text: 'Sem marca d’água' },
          { icon: 'cloud-done-outline', text: 'Cortes guardados para sempre' },
          { icon: 'film-outline', text: 'Jogo inteiro salvo na galeria' },
        ]}
        actions={[
          { label: me.plan === 'pro' ? 'Renovar 1 mês' : 'Assinar mensal', product: 'pro_month', primary: true },
          { label: `Anual (${formatBRL(price('pro_year').priceCents)})`, product: 'pro_year' },
        ]}
        busy={busy}
        onBuy={buy}
      />

      <PlanCard
        title="Time"
        current={me.plan === 'team'}
        price={`${formatBRL(price('team_month').priceCents)}/mês`}
        sub="Escolinhas, times e ligas"
        features={[
          { icon: 'checkmark-circle-outline', text: 'Tudo do Pro' },
          { icon: 'shield-outline', text: 'Logo do time no vídeo (em breve)' },
          { icon: 'people-outline', text: 'Até 5 pessoas gravando (em breve)' },
          { icon: 'megaphone-outline', text: 'Logo de patrocinador (em breve)' },
        ]}
        actions={[{ label: 'Assinar Time', product: 'team_month' }]}
        busy={busy}
        onBuy={buy}
      />

      <PlanCard
        title="Jogo avulso"
        price={formatBRL(price('game_pass').priceCents)}
        sub="Para quem grava de vez em quando"
        features={[
          { icon: 'flash-outline', text: 'Tudo do Pro em um jogo' },
          { icon: 'add-circle-outline', text: 'Vale para o próximo jogo que você criar' },
        ]}
        actions={[{ label: 'Comprar 1 jogo', product: 'game_pass' }]}
        busy={busy}
        onBuy={buy}
      />

      <PlanCard
        title="Grátis"
        current={me.plan === 'free'}
        price="R$ 0"
        features={[
          { icon: 'checkmark', text: '2 jogos por mês, 5 cortes por jogo' },
          { icon: 'checkmark', text: 'Cortes de 30 s com marca d’água' },
          { icon: 'checkmark', text: 'Cortes guardados por 7 dias' },
          { icon: 'close', text: 'Jogo inteiro na galeria', on: false },
        ]}
        busy={busy}
        onBuy={buy}
      />

      <Text style={[styles.small, { textAlign: 'center', marginTop: 12 }]}>
        Pagamento por Pix. Não renova sozinho: avisamos antes de vencer. Sem fidelidade.
      </Text>
      <Button title="Voltar" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
