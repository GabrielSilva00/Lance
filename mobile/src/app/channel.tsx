import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Image, Pressable, Share, Switch, Text, View } from 'react-native';
import { api, formatBRL, getApiUrl, type Clip, type Sales } from '../api/client';
import { Avatar, Button, Card, Icon, Screen, styles } from '../components/ui';
import { offerUpgrade } from '../state/checkout';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';

function Stat(p: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ color: colors.fg, fontSize: 28, fontFamily: fonts.display }}>{p.value}</Text>
      <Text style={styles.small}>{p.label}</Text>
    </View>
  );
}

function ClipTile({ clip }: { clip: Clip }) {
  return (
    <Pressable style={({ pressed }) => [{ flex: 1, marginVertical: 6 }, pressed && { opacity: 0.7 }]} onPress={() => router.push(`/clip/${clip.id}`)}>
      <View style={{ borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface }}>
        <View>
          {clip.forSale && (
            <View style={{ position: 'absolute', left: 6, top: 6, zIndex: 2, backgroundColor: colors.accent, borderRadius: 3, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Text style={{ color: colors.accentInk, fontFamily: fonts.heading, fontSize: 12 }}>{formatBRL(clip.forSale.priceCents)}</Text>
            </View>
          )}
          {clip.thumbUrl ? (
            <Image source={{ uri: clip.thumbUrl }} style={{ aspectRatio: 16 / 9 }} />
          ) : (
            <View style={{ aspectRatio: 16 / 9, backgroundColor: '#000' }} />
          )}
          <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 36, height: 36, borderRadius: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="play" size={18} color={colors.accentInk} />
            </View>
          </View>
        </View>
        <View style={{ padding: 10, gap: 2 }}>
          <Text numberOfLines={2} style={[styles.p, { fontSize: 14 }]}>
            {clip.title}
          </Text>
          <View style={styles.row}>
            <Icon name="download-outline" size={13} color={colors.muted} />
            <Text style={styles.small}>{clip.downloads}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export default function ChannelScreen() {
  const { channel, signOut, offline, setChannel } = useSession();
  const [clips, setClips] = useState<Clip[]>([]);
  const [sales, setSales] = useState<Sales | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!channel) return;
      api.channel(channel.handle).then((r) => setClips(r.clips)).catch(() => {});
      if (!offline) api.mySales().then(setSales).catch(() => {});
    }, [channel, offline]),
  );

  const setSelling = async (patch: { sellClips?: boolean; clipPriceCents?: number }) => {
    try {
      const c = await api.updateChannel(patch);
      setChannel({ ...channel!, ...c });
      setSales((s) => (s ? { ...s, selling: c.sellClips ?? false, priceCents: c.clipPriceCents ?? s.priceCents } : s));
    } catch (e) {
      if (!offerUpgrade(e)) Alert.alert('Não deu para salvar', (e as Error).message);
    }
  };

  if (!channel) return <Screen>{null}</Screen>;
  const url = `${getApiUrl()}/c/${channel.handle}`;
  const downloads = clips.reduce((n, c) => n + c.downloads, 0);

  return (
    <Screen>
      <FlatList
        data={clips}
        numColumns={2}
        keyExtractor={(c) => c.id}
        columnWrapperStyle={{ gap: 10 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ marginBottom: 12 }}>
            <View style={[styles.row, { gap: 14 }]}>
              <Avatar name={channel.name} size={64} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.h1, { fontSize: 24 }]}>{channel.name}</Text>
                <Text style={styles.muted}>{offline ? 'Cortes guardados neste celular' : `@${channel.handle}`}</Text>
              </View>
            </View>
            <Card style={{ flexDirection: 'row', marginTop: 16 }}>
              <Stat value={clips.length} label="cortes" />
              {!offline && <Stat value={downloads} label="downloads" />}
            </Card>
            {!offline && (
              <Button title="Compartilhar canal" icon="share-social-outline" variant="soft" onPress={() => Share.share({ message: `Melhores momentos do ${channel.name}: ${url}` })} />
            )}
            {!offline && (
              <Button title="Achar jogador (IA)" icon="sparkles-outline" variant="ghost" onPress={() => router.push('/find-player')} />
            )}
            {!offline && sales && (
              <Card style={{ marginTop: 10 }}>
                <View style={[styles.row, { justifyContent: 'space-between' }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sectionTitle, { fontSize: 16 }]}>Vender cortes · Pro</Text>
                    <Text style={styles.small}>Quem abre o link vê a prévia com marca d’água e paga no Pix para baixar.</Text>
                  </View>
                  <Switch
                    value={sales.selling}
                    onValueChange={(v) => void setSelling({ sellClips: v })}
                    trackColor={{ true: colors.accent, false: colors.surface2 }}
                    thumbColor={sales.selling ? colors.accentInk : colors.muted}
                  />
                </View>
                {sales.selling && (
                  <>
                    <View style={[styles.row, { marginTop: 10, flexWrap: 'wrap' }]}>
                      {[300, 500, 800, 1000].map((p) => (
                        <Pressable
                          key={p}
                          onPress={() => void setSelling({ clipPriceCents: p })}
                          style={{ paddingHorizontal: 12, height: 36, borderRadius: 4, justifyContent: 'center', borderWidth: 1, borderColor: p === sales.priceCents ? colors.accent : colors.line }}
                        >
                          <Text style={{ color: p === sales.priceCents ? colors.accent : colors.fg, fontFamily: fonts.heading, fontSize: 16 }}>{formatBRL(p)}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={[styles.small, { marginTop: 10 }]}>
                      {sales.count} vendas · {formatBRL(sales.netCents)} para você (o Lance fica com {sales.feePct}%). Repasse por Pix.
                    </Text>
                  </>
                )}
              </Card>
            )}
            <Text style={[styles.sectionTitle, { marginTop: 16 }]}>Melhores momentos</Text>
          </View>
        }
        ListEmptyComponent={
          <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
            <Icon name="cut-outline" size={28} color={colors.muted} />
            <Text style={[styles.muted, { marginTop: 8, textAlign: 'center' }]}>Seus cortes aparecem aqui. Toque em CORTAR durante a gravação.</Text>
          </Card>
        }
        renderItem={({ item }) => <ClipTile clip={item} />}
        ListFooterComponent={
          <Button title={offline ? 'Sair do modo sem servidor' : 'Sair'} icon="log-out-outline" variant="ghost" onPress={signOut} style={{ marginTop: 24 }} />
        }
      />
    </Screen>
  );
}
