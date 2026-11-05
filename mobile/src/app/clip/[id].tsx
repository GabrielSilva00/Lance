import { Directory, File, Paths } from 'expo-file-system';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import { api, formatBRL, type Clip } from '../../api/client';
import { LanceCamera } from '../../native/LanceCamera';
import { localStore } from '../../state/localStore';
import { namedCopy } from '../../state/gameMedia';
import { Button, Card, Field, Icon, Pill, Screen, Section, styles } from '../../components/ui';
import { postStory } from '../../lib/story';
import { proOnly } from '../../lib/upsell';
import { useSession } from '../../state/session';
import { colors } from '../../theme';

export default function ClipScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { channel, plan } = useSession();
  const pro = plan.plan === 'pro';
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
      const asset = await Asset.create(namedCopy(clip.videoUrl!, clip.title), album ?? undefined);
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
      await Sharing.shareAsync(namedCopy(clip.videoUrl!, clip.title), { mimeType: 'video/mp4', dialogTitle: clip.title });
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

  // Resumo do jogo: todos os cortes deste jogo em um vídeo só, montado no celular.
  const summary = async () => {
    setBusy(true);
    try {
      const all = (await localStore.clips()).filter((c) => c.gameId === clip.gameId && c.videoUrl?.startsWith('file:')).sort((a, b) => a.tappedAtMs - b.tappedAtMs);
      if (all.length < 2) throw new Error('Faça pelo menos 2 cortes neste jogo para montar o resumo.');
      const dir = new Directory(Paths.document, 'resumos');
      if (!dir.exists) dir.create({ intermediates: true });
      const out = new File(dir, `resumo-${clip.gameId}.mp4`);
      if (out.exists) out.delete();
      const res = await LanceCamera.concatSegments(
        all.map((c) => c.videoUrl!),
        out.uri,
        0,
      );
      await Sharing.shareAsync(res.uri, { mimeType: 'video/mp4', dialogTitle: `Resumo: ${all.length} lances` });
    } catch (e) {
      Alert.alert('Não deu para montar o resumo', (e as Error).message);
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
        <VideoView player={player} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 6, backgroundColor: '#000' }} nativeControls contentFit="contain" />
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
        {clip.forSale && <Pill label={`À venda · ${formatBRL(clip.forSale.priceCents)}`} tone="accent" />}
      </View>
      <Button
        title={local ? 'Compartilhar (WhatsApp, Instagram…)' : 'Baixar e compartilhar'}
        icon={local ? 'share-social-outline' : 'download-outline'}
        onPress={download}
        loading={busy}
        disabled={clip.status !== 'ready'}
      />
      {local ? (
        <>
          <Button
            title={pro ? 'Postar no Story' : 'Postar no Story · Pro'}
            icon="logo-instagram"
            variant="ghost"
            onPress={() => (pro ? void postStory(clip.videoUrl!, clip.title).then((m) => m && Alert.alert('Não deu para abrir', m)) : proOnly('story'))}
          />
          <Button title="Salvar na galeria" icon="images-outline" variant="ghost" onPress={saveToGallery} loading={busy} />
          <Button title="Resumo do jogo (todos os lances)" icon="film-outline" variant="soft" onPress={summary} loading={busy} />
        </>
      ) : (
        <Button title="Enviar link" icon="link-outline" variant="ghost" onPress={() => Share.share({ message: `${clip.title} ${clip.pageUrl}` })} />
      )}
      {channel && (
        <Section title="Nome do vídeo" hint="Vale no app e no arquivo.">
          <Field label="Nome" value={title} onChangeText={setTitle} maxLength={100} />
          <Button title="Salvar nome" icon="checkmark" variant="soft" onPress={save} disabled={!title.trim() || title === clip.title} />
          <Button title="Apagar corte" icon="trash-outline" variant="danger" onPress={remove} />
        </Section>
      )}
    </Screen>
  );
}
