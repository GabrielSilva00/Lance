import { requireNativeView } from 'expo';
import { StyleSheet, Text, View, type ViewProps } from 'react-native';
import { isSimulated } from './LanceCamera';

const NativePreview = isSimulated ? null : requireNativeView<ViewProps>('LanceCamera');

export function CameraPreview(props: ViewProps) {
  if (NativePreview) return <NativePreview {...props} />;
  return (
    <View {...props} style={[props.style, styles.sim]}>
      <Text style={styles.text}>Câmera simulada (Expo Go). Use um development build para gravar.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sim: { backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' },
  text: { color: '#9aa7b6', textAlign: 'center', padding: 24 },
});
