import { Image } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Share, Text, View } from 'react-native';
import { api, getApiUrl, type Clip } from '../api/client';
import { Button, Screen, styles } from '../components/ui';
import { useSession } from '../state/session';

export default function ChannelScreen() {
  const { channel, signOut } = useSession();
  const [clips, setClips] = useState<Clip[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (channel) api.channel(channel.handle).then((r) => setClips(r.clips)).catch(() => {});
    }, [channel]),
  );

  if (!channel) return <Screen>{null}</Screen>;
  const url = `${getApiUrl()}/c/${channel.handle}`;

  return (
    <Screen>
      <Text style={styles.h1}>{channel.name}</Text>
      <Text style={styles.muted}>@{channel.handle}</Text>
      <Button title="Compartilhar canal" variant="ghost" onPress={() => Share.share({ message: `Cortes do ${channel.name}: ${url}` })} />
      <FlatList
        data={clips}
        numColumns={2}
        keyExtractor={(c) => c.id}
        columnWrapperStyle={{ gap: 8 }}
        ListEmptyComponent={<Text style={styles.muted}>Seus cortes aparecem aqui.</Text>}
        renderItem={({ item }) => (
          <Pressable style={{ flex: 1, marginVertical: 4 }} onPress={() => router.push(`/clip/${item.id}`)}>
            {item.thumbUrl ? (
              <Image source={{ uri: item.thumbUrl }} style={{ aspectRatio: 16 / 9, borderRadius: 10 }} />
            ) : (
              <View style={{ aspectRatio: 16 / 9, borderRadius: 10, backgroundColor: '#000' }} />
            )}
            <Text numberOfLines={2} style={[styles.p, { fontSize: 14 }]}>
              {item.title}
            </Text>
            <Text style={styles.muted}>{item.downloads} downloads</Text>
          </Pressable>
        )}
      />
      <Button title="Sair" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
