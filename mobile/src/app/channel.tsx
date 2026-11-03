import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, Share, Text, View } from 'react-native';
import { api, getApiUrl, type Clip } from '../api/client';
import { Avatar, Button, Card, Icon, Screen, styles } from '../components/ui';
import { useSession } from '../state/session';
import { colors } from '../theme';

function Stat(p: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ color: colors.fg, fontSize: 22, fontWeight: '900' }}>{p.value}</Text>
      <Text style={styles.small}>{p.label}</Text>
    </View>
  );
}

function ClipTile({ clip }: { clip: Clip }) {
  return (
    <Pressable style={({ pressed }) => [{ flex: 1, marginVertical: 6 }, pressed && { opacity: 0.7 }]} onPress={() => router.push(`/clip/${clip.id}`)}>
      <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
        <View>
          {clip.thumbUrl ? (
            <Image source={{ uri: clip.thumbUrl }} style={{ aspectRatio: 16 / 9 }} />
          ) : (
            <View style={{ aspectRatio: 16 / 9, backgroundColor: '#000' }} />
          )}
          <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="play" size={18} color="#fff" />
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
  const { channel, signOut, offline } = useSession();
  const [clips, setClips] = useState<Clip[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (channel) api.channel(channel.handle).then((r) => setClips(r.clips)).catch(() => {});
    }, [channel]),
  );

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
