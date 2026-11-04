import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, space, touch } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon(props: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={props.name} size={props.size ?? 20} color={props.color ?? colors.fg} />;
}

/** Marca: LANCE em condensada itálica com a barra amarela. */
export function Wordmark(props: { size?: number }) {
  const size = props.size ?? 28;
  return (
    <Text style={{ fontFamily: fonts.display, fontSize: size, color: colors.fg, letterSpacing: 0.5, includeFontPadding: false }}>
      LANCE<Text style={{ color: colors.accent }}>/</Text>
    </Text>
  );
}

export function Button(props: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'soft' | 'text';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  big?: boolean;
}) {
  const v = props.variant ?? 'primary';
  const fg = v === 'primary' ? colors.accentInk : v === 'danger' ? '#fff' : v === 'soft' ? colors.accent : colors.fg;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      disabled={props.disabled || props.loading}
      style={({ pressed }) => [
        styles.btn,
        props.big && { minHeight: 64 },
        v === 'primary' && { backgroundColor: colors.accent },
        v === 'soft' && { borderWidth: 1, borderColor: colors.accent },
        v === 'ghost' && { borderWidth: 1, borderColor: colors.line },
        v === 'danger' && { backgroundColor: colors.rec },
        v === 'text' && { minHeight: 44 },
        pressed && { opacity: 0.75 },
        props.disabled && { opacity: 0.4 },
        props.style,
      ]}
    >
      {props.loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {props.icon && <Icon name={props.icon} size={props.big ? 22 : 18} color={fg} />}
          <Text style={[styles.btnText, { color: fg }, props.big && { fontSize: 22 }]}>{props.title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput placeholderTextColor={colors.faint} {...props} style={[styles.input, props.style]} />
      {props.hint && <Text style={[styles.small, { marginTop: 4 }]}>{props.hint}</Text>}
    </View>
  );
}

export function Card(props: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, props.style]}>{props.children}</View>;
}

/** Título de seção: caixa alta condensada com um traço amarelo. */
export function Section(props: { title: string; hint?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: space.xl }, props.style]}>
      <View style={[styles.row, { marginBottom: space.sm }]}>
        <View style={styles.tick} />
        <Text style={styles.sectionTitle}>{props.title}</Text>
      </View>
      {props.hint && <Text style={[styles.small, { marginBottom: space.sm }]}>{props.hint}</Text>}
      {props.children}
    </View>
  );
}

/** Linha com chave liga/desliga. */
export function ToggleRow(props: {
  icon?: IconName;
  title: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  card?: boolean;
  /** Recurso do Pro sem o plano: mostra o selo PRO e chama onLocked. */
  locked?: boolean;
  onLocked?: () => void;
}) {
  if (props.card !== false) return <SelectCard {...props} />;
  return (
    <Pressable
      style={styles.toggleRow}
      onPress={() => props.onChange(!props.value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: props.value }}
    >
      {props.icon && <Icon name={props.icon} size={18} color={props.value ? colors.fg : colors.faint} />}
      <View style={{ flex: 1 }}>
        <Text style={styles.p}>{props.title}</Text>
        {props.hint && <Text style={styles.small}>{props.hint}</Text>}
      </View>
      <Toggle value={props.value} />
    </Pressable>
  );
}

/**
 * Opção como cartão: o cartão inteiro é o botão. Selecionado = destacado
 * (borda e fundo amarelos, com ✓), ou seja, aparece na tela.
 */
export function SelectCard(props: { icon?: IconName; title: string; hint?: string; value: boolean; onChange: (v: boolean) => void; locked?: boolean; onLocked?: () => void }) {
  const on = props.value && !props.locked;
  return (
    <Pressable
      onPress={() => (props.locked ? props.onLocked?.() : props.onChange(!on))}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [styles.selCard, on && styles.selCardOn, pressed && { opacity: 0.8 }]}
    >
      <View style={[styles.selCheck, on && styles.selCheckOn]}>{on && <Icon name="checkmark" size={16} color={colors.accentInk} />}</View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.selTitle, on && { color: colors.fg }]}>{props.title}</Text>
        {props.hint && <Text style={styles.small}>{props.hint}</Text>}
      </View>
      {props.locked && <ProBadge />}
    </Pressable>
  );
}

/** Selo dos recursos do Pro. */
export function ProBadge() {
  return (
    <View style={styles.proBadge}>
      <Icon name="lock-closed" size={11} color={colors.accentInk} />
      <Text style={styles.proBadgeText}>PRO</Text>
    </View>
  );
}

/** Chave liga/desliga grande e com texto, fácil de ver no sol. */
export function Toggle(props: { value: boolean }) {
  const on = props.value;
  return (
    <View style={[styles.toggle, on ? styles.toggleOn : styles.toggleOff]}>
      {on && <Text style={[styles.toggleText, { color: colors.accentInk, marginLeft: 8 }]}>LIGADO</Text>}
      <View style={[styles.knob, on ? { backgroundColor: colors.accentInk } : { backgroundColor: colors.muted }]} />
      {!on && <Text style={[styles.toggleText, { color: colors.muted, marginRight: 8 }]}>DESLIG.</Text>}
    </View>
  );
}

/** Opções lado a lado (segmentado). */
export function Choice<T extends string>(props: {
  options: ReadonlyArray<{ value: T; label: string; icon?: IconName; hint?: string }>;
  value: T;
  onChange: (v: T) => void;
  compact?: boolean;
}) {
  return (
    <View style={[styles.row, { flexWrap: 'wrap', gap: 6, alignItems: props.compact ? 'center' : 'stretch' }]}>
      {props.options.map((o) => {
        const on = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => props.onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[props.compact ? styles.chip : styles.choice, on && styles.choiceOn]}
          >
            {on && !props.compact && (
              <View style={styles.choiceCheck}>
                <Icon name="checkmark" size={12} color={colors.accentInk} />
              </View>
            )}
            {o.icon && !props.compact && <Icon name={o.icon} size={22} color={on ? colors.accent : colors.muted} />}
            <Text style={[styles.choiceText, on && { color: colors.fg }, props.compact && { fontSize: 15 }]}>{o.label}</Text>
            {o.hint && !props.compact && <Text style={[styles.small, { textAlign: 'center' }]}>{o.hint}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Etiqueta pequena (status). */
export function Pill(props: { label: string; tone?: 'live' | 'muted' | 'accent'; icon?: IconName }) {
  const tone = props.tone ?? 'muted';
  const bg = tone === 'live' ? colors.rec : tone === 'accent' ? colors.accent : 'transparent';
  const fg = tone === 'live' ? '#fff' : tone === 'accent' ? colors.accentInk : colors.muted;
  return (
    <View style={[styles.pill, { backgroundColor: bg }, tone === 'muted' && { borderWidth: 1, borderColor: colors.line }]}>
      {props.icon && <Icon name={props.icon} size={12} color={fg} />}
      <Text style={[styles.pillText, { color: fg }]}>{props.label}</Text>
    </View>
  );
}

export function Avatar(props: { name: string; size?: number; uri?: string | null }) {
  const size = props.size ?? 44;
  if (props.uri) return <Image source={{ uri: props.uri }} style={{ width: size, height: size, borderRadius: radius.md }} />;
  const initials = props.name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <View style={[styles.avatar, { width: size, height: size }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.42 }]}>{initials || 'L'}</Text>
    </View>
  );
}

export function Divider(props: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }, props.style]} />;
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

const display: TextStyle = { fontFamily: fonts.display, color: colors.fg, includeFontPadding: false };

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  h1: { ...display, fontSize: 40, lineHeight: 42, textTransform: 'uppercase', marginBottom: space.xs },
  h2: { fontFamily: fonts.heading, color: colors.fg, fontSize: 22, textTransform: 'uppercase', marginVertical: space.sm },
  sectionTitle: { fontFamily: fonts.heading, color: colors.fg, fontSize: 15, letterSpacing: 1.6, textTransform: 'uppercase' },
  tick: { width: 14, height: 3, backgroundColor: colors.accent },
  p: { fontFamily: fonts.bodyMedium, color: colors.fg, fontSize: 16 },
  muted: { fontFamily: fonts.body, color: colors.muted, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: fonts.body, color: colors.muted, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.label, color: colors.muted, fontSize: 13, letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 6 },
  input: {
    minHeight: touch.min,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    color: colors.fg,
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
  },
  btn: { minHeight: touch.min, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, marginVertical: 5 },
  btnText: { fontFamily: fonts.heading, fontSize: 18, letterSpacing: 1, textTransform: 'uppercase' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, marginVertical: 6 },
  proBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.accent, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3 },
  proBadgeText: { color: colors.accentInk, fontFamily: fonts.label, fontSize: 11, letterSpacing: 1 },
  selCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginBottom: 8, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  selCardOn: { borderColor: colors.accent, borderWidth: 2, backgroundColor: 'rgba(245,192,0,0.14)' },
  selCheck: { width: 26, height: 26, borderRadius: 4, borderWidth: 2, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  selCheckOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  selTitle: { fontFamily: fonts.heading, fontSize: 18, letterSpacing: 0.4, color: colors.muted, textTransform: 'uppercase' },
  toggle: { width: 100, height: 36, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  toggleOn: { backgroundColor: colors.accent },
  toggleOff: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line },
  knob: { width: 28, height: 28, borderRadius: 14 },
  toggleText: { fontFamily: fonts.heading, fontSize: 13, letterSpacing: 1 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  choice: {
    // mesma largura para todas as opções (o texto quebra em vez de esticar uma delas)
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 130,
    minHeight: 92,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: space.md,
  },
  choiceOn: { borderColor: colors.accent, borderWidth: 2, backgroundColor: 'rgba(245,192,0,0.14)' },
  choiceCheck: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 3, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  choiceText: { fontFamily: fonts.heading, color: colors.muted, fontSize: 18, letterSpacing: 0.6, textTransform: 'uppercase', textAlign: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.sm, alignSelf: 'flex-start' },
  pillText: { fontFamily: fonts.heading, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  avatar: { backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  avatarText: { fontFamily: fonts.display, color: colors.accentInk },
});
