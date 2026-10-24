import { Directory, File, Paths } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Share, Text } from 'react-native';
import { api, type Clip } from '../../api/client';
import { Button, Field, styles } from '../../components/ui';
import { useSession } from '../../state/session';
import { colors } from '../../theme';

export default function ClipScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { channel } = useSession();
  const [clip, setClip] = useState<Clip | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const player = useVideoPlayer(clip?.videoUrl ?? null, (p) => {
    p.loop = true;
  });

  useEffect(() => {
    api.clip(id).then((c) => {
      setClip(c);
      setTitle(c.title);
    });
  }, [id]);

  if (!clip) return null;

  const download = async () => {
    setBusy(true);
    try {
      const dir = new Directory(Paths.cache, 'downloads');
      if (!dir.exists) dir.create({ intermediates: true });
      const target = new File(dir, `lance-${clip.id}.mp4`);
      if (target.exists) target.delete();
      const file = await File.downloadFileAsync(clip.downloadUrl, target);
      // Abre a folha do sistema: salvar no rolo, WhatsApp, Instagram, TikTok.
      await Sharing.shareAsync(file.uri, { mimeType: 'video/mp4', dialogTitle: clip.title });
    } catch (e) {
      Alert.alert('Não deu para baixar', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const c = await api.updateClip(clip.id, { title });
    setClip(c);
  };

  const remove = () =>
    Alert.alert('Apagar corte?', 'Ele sai do canal e do link.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          await api.deleteClip(clip.id);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16 }}>
      {clip.videoUrl && <VideoView player={player} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12 }} nativeControls />}
      <Text style={[styles.h2, { marginTop: 12 }]}>{clip.title}</Text>
      <Button title="⬇ Baixar e compartilhar" onPress={download} loading={busy} disabled={clip.status !== 'ready'} />
      <Button title="Enviar link" variant="ghost" onPress={() => Share.share({ message: `${clip.title} ${clip.pageUrl}` })} />
      {channel && (
        <>
          <Field label="Título" value={title} onChangeText={setTitle} />
          <Button title="Salvar título" variant="ghost" onPress={save} disabled={title === clip.title} />
          <Button title="Apagar corte" variant="danger" onPress={remove} />
        </>
      )}
    </ScrollView>
  );
}
