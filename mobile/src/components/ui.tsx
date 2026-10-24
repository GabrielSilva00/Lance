import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { colors, touch } from '../theme';

export function Button(props: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const v = props.variant ?? 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      disabled={props.disabled || props.loading}
      style={({ pressed }) => [
        styles.btn,
        v === 'primary' && { backgroundColor: colors.accent },
        v === 'ghost' && { borderWidth: 2, borderColor: colors.border },
        v === 'danger' && { backgroundColor: colors.live },
        (pressed || props.disabled) && { opacity: 0.6 },
        props.style,
      ]}
    >
      {props.loading ? (
        <ActivityIndicator color={v === 'primary' ? colors.accentFg : colors.fg} />
      ) : (
        <Text style={[styles.btnText, v === 'primary' && { color: colors.accentFg }]}>{props.title}</Text>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />
    </View>
  );
}

export function Screen({ children }: { children: React.ReactNode }) {
  return <View style={styles.screen}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 16 },
  h1: { color: colors.fg, fontSize: 26, fontWeight: '800', marginBottom: 8 },
  h2: { color: colors.fg, fontSize: 18, fontWeight: '700', marginVertical: 8 },
  p: { color: colors.fg, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 15 },
  label: { color: colors.muted, fontSize: 14, marginBottom: 4 },
  input: {
    minHeight: touch.min,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    color: colors.fg,
    fontSize: 18,
    paddingHorizontal: 12,
    backgroundColor: '#0f141b',
  },
  btn: { minHeight: touch.min, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginVertical: 6 },
  btnText: { color: colors.fg, fontSize: 18, fontWeight: '800' },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 12, marginVertical: 6 },
});
