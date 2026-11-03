import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, touch } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon(props: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={props.name} size={props.size ?? 20} color={props.color ?? colors.fg} />;
}

export function Button(props: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'soft';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  big?: boolean;
}) {
  const v = props.variant ?? 'primary';
  const fg = v === 'primary' ? colors.accentFg : v === 'soft' ? colors.accent : colors.fg;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      disabled={props.disabled || props.loading}
      style={({ pressed }) => [
        styles.btn,
        props.big && { minHeight: 72 },
        v === 'primary' && { backgroundColor: colors.accent },
        v === 'soft' && { backgroundColor: colors.accentSoft },
        v === 'ghost' && { borderWidth: 1.5, borderColor: colors.border },
        v === 'danger' && { backgroundColor: colors.live },
        (pressed || props.disabled) && { opacity: 0.6 },
        props.style,
      ]}
    >
      {props.loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {props.icon && <Icon name={props.icon} size={props.big ? 24 : 20} color={fg} />}
          <Text style={[styles.btnText, { color: fg }, props.big && { fontSize: 20 }]}>{props.title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />
    </View>
  );
}

export function Card(props: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, props.style]}>{props.children}</View>;
}

export function Section(props: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: space.xl }}>
      <Text style={styles.sectionTitle}>{props.title}</Text>
      {props.hint && <Text style={[styles.muted, { marginBottom: space.sm }]}>{props.hint}</Text>}
      {props.children}
    </View>
  );
}

/** Linha com chave liga/desliga (ex.: "Placar no vídeo"). */
export function ToggleRow(props: { icon: IconName; title: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable style={styles.toggleRow} onPress={() => props.onChange(!props.value)} accessibilityRole="switch" accessibilityState={{ checked: props.value }}>
      <View style={styles.toggleIcon}>
        <Icon name={props.icon} color={props.value ? colors.accent : colors.muted} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.p}>{props.title}</Text>
        {props.hint && <Text style={styles.small}>{props.hint}</Text>}
      </View>
      <Switch
        value={props.value}
        onValueChange={props.onChange}
        trackColor={{ true: colors.accent, false: colors.border }}
        thumbColor={colors.fg}
      />
    </Pressable>
  );
}

/** Escolha entre poucas opções grandes, com ícone (ex.: deitado / em pé). */
export function Choice<T extends string>(props: {
  options: ReadonlyArray<{ value: T; label: string; icon?: IconName; hint?: string }>;
  value: T;
  onChange: (v: T) => void;
  compact?: boolean;
}) {
  return (
    <View style={[styles.row, { flexWrap: 'wrap', gap: space.sm }]}>
      {props.options.map((o) => {
        const on = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => props.onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[
              props.compact ? styles.chip : styles.choice,
              on && { borderColor: colors.accent, backgroundColor: colors.accentSoft },
            ]}
          >
            {o.icon && <Icon name={o.icon} size={props.compact ? 16 : 28} color={on ? colors.accent : colors.muted} />}
            <Text style={[styles.choiceText, props.compact && { fontSize: 14 }]}>{o.label}</Text>
            {o.hint && !props.compact && <Text style={styles.small}>{o.hint}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Pill(props: { label: string; tone?: 'live' | 'muted' | 'accent'; icon?: IconName }) {
  const tone = props.tone ?? 'muted';
  const bg = tone === 'live' ? colors.live : tone === 'accent' ? colors.accentSoft : colors.card2;
  const fg = tone === 'live' ? '#fff' : tone === 'accent' ? colors.accent : colors.muted;
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {tone === 'live' && <View style={styles.liveDot} />}
      {props.icon && <Icon name={props.icon} size={13} color={fg} />}
      <Text style={[styles.pillText, { color: fg }]}>{props.label}</Text>
    </View>
  );
}

export function Avatar(props: { name: string; size?: number }) {
  const size = props.size ?? 48;
  const initials = props.name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size * 0.3 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.38 }]}>{initials || 'L'}</Text>
    </View>
  );
}

/** top: tela sem cabeçalho, respeita a barra de status. */
export function Screen(props: { children: ReactNode; scroll?: boolean; top?: boolean }) {
  const insets = useSafeAreaInsets();
  const paddingTop = props.top ? insets.top + space.md : space.lg;
  if (props.scroll) {
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ padding: space.lg, paddingTop, paddingBottom: insets.bottom + space.xl }}
        keyboardShouldPersistTaps="handled"
      >
        {props.children}
      </ScrollView>
    );
  }
  return <View style={[styles.screen, { padding: space.lg, paddingTop, paddingBottom: insets.bottom + space.sm }]}>{props.children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  h1: { color: colors.fg, fontSize: 28, fontWeight: '900', letterSpacing: -0.5, marginBottom: space.xs },
  h2: { color: colors.fg, fontSize: 18, fontWeight: '800', marginVertical: space.sm },
  sectionTitle: { color: colors.muted, fontSize: 13, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', marginBottom: space.sm },
  p: { color: colors.fg, fontSize: 16, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 15 },
  small: { color: colors.muted, fontSize: 13 },
  label: { color: colors.muted, fontSize: 14, marginBottom: 6, fontWeight: '600' },
  input: {
    minHeight: touch.min,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    color: colors.fg,
    fontSize: 17,
    paddingHorizontal: 14,
    backgroundColor: colors.card,
  },
  btn: { minHeight: touch.min, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, marginVertical: 6 },
  btnText: { fontSize: 17, fontWeight: '800' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colors.border, marginVertical: 6 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    marginBottom: space.sm,
  },
  toggleIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center' },
  choice: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: 96,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: space.md,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  choiceText: { color: colors.fg, fontWeight: '800', fontSize: 16 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
  avatar: { backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accentFg, fontWeight: '900' },
});
