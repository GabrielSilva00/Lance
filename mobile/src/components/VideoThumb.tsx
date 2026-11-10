import type { ReactNode } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '../theme';
import { Icon } from './ui';

/**
 * Miniatura de vídeo sempre no mesmo formato (16:9), venha o vídeo em pé ou
 * deitado: a imagem aparece inteira no meio e o fundo é ela mesma desfocada.
 * Assim a lista fica alinhada, sem cortes estranhos nem tamanhos diferentes.
 */
export function VideoThumb(p: { uri: string | null | undefined; style?: StyleProp<ViewStyle>; ratio?: number; children?: ReactNode; playIcon?: boolean }) {
  return (
    <View style={[st.box, { aspectRatio: p.ratio ?? 16 / 9 }, p.style]}>
      {p.uri ? (
        <>
          <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={18} />
          <View style={[StyleSheet.absoluteFill, st.dim]} />
          <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, st.empty]}>
          <Icon name="videocam-outline" size={20} color={colors.faint} />
        </View>
      )}
      {p.playIcon && (
        <View style={st.play}>
          <Icon name="play" size={12} color={colors.accentInk} />
        </View>
      )}
      {p.children}
    </View>
  );
}

const st = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: '#000', borderRadius: 6 },
  dim: { backgroundColor: 'rgba(0,0,0,0.35)' },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  play: { position: 'absolute', left: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
