import { Directory, File, Paths } from 'expo-file-system';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import { api, type Clip } from '../../api/client';
import { Button, Card, Field, Icon, Pill, Screen, Section, styles } from '../../components/ui';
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

  // Corte guardado no celular (modo sem servidor): o arquivo já está aqui.
  const local = clip.videoUrl?.startsWith('file:') ?? false;

  const saveToGallery = async () => {
    setBusy(true);
    try {
      const perm = await requestPermissionsAsync(true, ['video']);
      if (!perm.granted) throw new Error('Permita salvar vídeos na galeria.');
      const album = await Album.get('Lance');
      const asset = await Asset.create(clip.videoUrl!, album ?? undefined);
      if (!album) await Album.create('Lance', [asset], false);
      Alert.alert('Salvo', 'O corte está na galeria, no álbum "Lance".');
    } catch (e) {
      Alert.alert('Não deu para salvar', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (local) {
      await Sharing.shareAsync(clip.videoUrl!, { mimeType: 'video/mp4', dialogTitle: clip.title });
      return;
    }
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
    <Screen scroll>
      {clip.videoUrl ? (
        <VideoView player={player} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 16, backgroundColor: '#000' }} nativeControls contentFit="contain" />
      ) : (
        <Card style={{ alignItems: 'center', paddingVertical: 36 }}>
          <Icon name="hourglass-outline" size={28} color={colors.muted} />
          <Text style={[styles.muted, { marginTop: 8 }]}>{clip.status === 'failed' ? 'Não foi possível gerar este corte.' : 'Gerando o corte…'}</Text>
        </Card>
      )}
      <Text style={[styles.h2, { fontSize: 20, marginTop: 14 }]}>{clip.title}</Text>
      <View style={[styles.row, { marginBottom: 8 }]}>
        {clip.durationSec != null && <Pill label={`${Math.round(clip.durationSec)} s`} icon="time-outline" />}
        {local ? <Pill label="Neste celular" icon="phone-portrait-outline" /> : <Pill label={`${clip.downloads} downloads`} icon="download-outline" />}
      </View>
      <Button title={local ? 'Compartilhar (WhatsApp, Instagram…)' : 'Baixar e compartilhar'} icon={local ? 'share-social-outline' : 'download-outline'} onPress={download} loading={busy} disabled={clip.status !== 'ready'} />
      {local ? (
        <Button title="Salvar na galeria" icon="images-outline" variant="ghost" onPress={saveToGallery} loading={busy} />
      ) : (
        <Button title="Enviar link" icon="link-outline" variant="ghost" onPress={() => Share.share({ message: `${clip.title} ${clip.pageUrl}` })} />
      )}
      {channel && (
        <Section title="Editar">
          <Field label="Título" value={title} onChangeText={setTitle} />
          <Button title="Salvar título" icon="checkmark" variant="soft" onPress={save} disabled={title === clip.title} />
          <Button title="Apagar corte" icon="trash-outline" variant="danger" onPress={remove} />
        </Section>
      )}
    </Screen>
  );
}
