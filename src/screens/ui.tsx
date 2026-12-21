import React, { createContext, useContext } from 'react';
import { Alert, Pressable, Text, TextInput, View, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import type { Editor } from '../ledger/actions';
import { Data, Prefs, tabs } from '../ledger/model';
import { pesos } from '../ledger/money';

export const accents = {
  Rose: ['#FCE2E9', '#903A59', '#FFD1DD'],
  Lilac: ['#EBE2FC', '#65428C', '#E0C8FF'],
  Mint: ['#D3F2E6', '#22664F', '#9CE4CD'],
  Sky: ['#DCEEFF', '#275B88', '#AFD9FF'],
  Peach: ['#FFE6D6', '#924729', '#FFC8A4'],
} as const;
export function palette(p: Prefs, dark: boolean) {
  const [wash, ink, light] = accents[p.accent];
  return {
    ...(dark
      ? {
          page: '#19171D',
          card: '#27242C',
          text: '#FFF7FA',
          muted: '#C9BDC5',
          line: '#47424C',
          good: '#94E0CC',
          bad: '#FFBABB',
          tint: light + '22',
          accent: light,
          on: '#291828',
        }
      : {
          page: '#FCF8F9',
          card: '#FFFFFF',
          text: '#332830',
          muted: '#705F69',
          line: '#EADFE4',
          good: '#246C59',
          bad: '#A33944',
          tint: wash,
          accent: ink,
          on: '#FFFFFF',
        }),
    gap: p.compact ? 8 : 14,
    pad: p.compact ? 12 : 18,
    dark,
  };
}
export type Page =
  | (typeof tabs)[number]
  | 'Categories'
  | 'Manage Categories'
  | 'Parcels'
  | 'Parcel'
  | 'Shopping'
  | 'Cart'
  | 'Analytics'
  | 'Preferences'
  | 'Data'
  | 'Budgets'
  | 'Savings'
  | 'Loan'
  | 'PayLater'
  | 'Purchase'
  | 'Loans'
  | 'Recurring';
export type { Editor };
export type App = {
  d: Data;
  t: ReturnType<typeof palette>;
  today: string;
  busy: boolean;
  motion: boolean;
  go: (page: Page, account?: number) => void;
  edit: (e: Editor | null) => void;
  change: (fn: (data: Data) => void, replace?: Data) => Promise<boolean>;
  prefs: (patch: Partial<Prefs>) => void;
};
export const Context = createContext<App | null>(null);
export function useApp() {
  return useContext(Context)!;
}
export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  grow: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
type Kids = { children?: React.ReactNode };
export function Label({
  children,
  muted = false,
  size = 15,
  bold = false,
  color,
  style,
}: Kids & {
  muted?: boolean;
  size?: number;
  bold?: boolean;
  color?: string;
  style?: TextStyle;
}) {
  const { t } = useApp();
  return (
    <Text
      style={[
        { fontSize: size, color: color ?? (muted ? t.muted : t.text), fontWeight: bold ? '700' : '400' },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export type Glyph = React.ComponentProps<typeof Icon>['name'];
export function SymbolIcon({ name, color, size = 22 }: { name: Glyph; color?: string; size?: number }) {
  const { t } = useApp();
  return <Icon name={name} color={color ?? t.accent} size={size} accessible={false} />;
}
export function Tap({
  children,
  onPress,
  label,
  style,
  selected,
  disabled,
}: Kids & {
  onPress: () => void;
  label?: string;
  style?: ViewStyle;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        { minHeight: 46, justifyContent: 'center', opacity: disabled ? 0.45 : pressed ? 0.65 : 1 },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}
export function Card({ children, tinted, style }: Kids & { tinted?: boolean; style?: ViewStyle }) {
  const { t } = useApp();
  return (
    <View
      style={[
        {
          borderRadius: 22,
          gap: t.gap,
          backgroundColor: tinted ? t.tint : t.card,
          padding: t.pad,
          borderWidth: 1,
          borderColor: tinted ? t.tint : t.line,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Action({
  title,
  icon,
  onPress,
  primary,
  danger,
  disabled,
}: {
  title: string;
  icon?: Glyph;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  const { t } = useApp(),
    color = primary ? t.on : danger ? t.bad : t.accent;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      style={{
        ...s.row,
        borderRadius: 16,
        backgroundColor: primary ? t.accent : danger ? t.card : t.tint,
        paddingHorizontal: 14,
        paddingVertical: 9,
      }}
    >
      {icon && <SymbolIcon name={icon} color={color} size={20} />}
      <Label bold color={color} style={{ flexShrink: 1 }}>
        {title}
      </Label>
    </Tap>
  );
}
export function Money({
  value,
  size = 16,
  color,
  hidden,
}: {
  hidden?: boolean;
  value: number | null;
  size?: number;
  color?: string;
}) {
  const { d } = useApp();
  return (
    <Label bold size={size} color={color} style={{ fontVariant: ['tabular-nums'], flexShrink: 1 }}>
      {(hidden ?? d.prefs.hidden) ? '••••' : value === null ? 'Outside exact range' : pesos(value)}
    </Label>
  );
}
export function Heading({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  const { t } = useApp();
  return (
    <View style={s.between}>
      <Label size={19} bold style={s.grow}>
        {title}
      </Label>
      {action && onPress && (
        <Tap onPress={onPress}>
          <Label bold size={14} color={t.accent}>
            {action}
          </Label>
        </Tap>
      )}
    </View>
  );
}
export function Line({
  title,
  sub,
  icon,
  color,
  onPress,
  children,
}: Kids & {
  title: string;
  sub?: string;
  icon?: Glyph;
  color?: string;
  onPress?: () => void;
}) {
  const { t } = useApp();
  const content = (
    <View style={s.row}>
      {icon && (
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 15,
            backgroundColor: color ?? t.tint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <SymbolIcon name={icon} color={color ? 'white' : t.accent} size={21} />
        </View>
      )}
      <View style={[s.grow, { gap: 3 }]}>
        <Label bold>{title}</Label>
        {!!sub && (
          <Label size={13} muted>
            {sub}
          </Label>
        )}
      </View>
      {children ?? (onPress && <SymbolIcon name="chevron-right" color={t.muted} />)}
    </View>
  );
  return onPress ? <Tap onPress={onPress}>{content}</Tap> : content;
}
export function Meter({ value, max }: { value: number; max: number }) {
  const { t } = useApp();
  return (
    <View style={{ backgroundColor: t.line, height: 9, borderRadius: 7 }}>
      <View
        style={{
          height: 9,
          width: (Math.max(0, Math.min(100, (value / max) * 100)) + '%') as `${number}%`,
          borderRadius: 7,
          backgroundColor: t.accent,
        }}
      />
    </View>
  );
}
export function Field({
  title,
  value,
  set,
  number,
  placeholder,
  secret,
}: {
  title: string;
  value: string;
  set: (x: string) => void;
  number?: boolean;
  placeholder?: string;
  secret?: boolean;
}) {
  const { t } = useApp();
  return (
    <View style={{ gap: 6 }}>
      <Label bold size={14}>
        {title}
      </Label>
      <TextInput
        accessibilityLabel={title}
        value={value}
        onChangeText={set}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        keyboardType={number ? 'decimal-pad' : 'default'}
        secureTextEntry={secret}
        style={{
          minHeight: 49,
          borderWidth: 1,
          borderColor: t.muted,
          borderRadius: 14,
          paddingHorizontal: 14,
          fontSize: 16,
          color: t.text,
          backgroundColor: t.card,
        }}
      />
    </View>
  );
}
export type Option = readonly [string, string, Glyph?, string?];
export function Choices({
  title,
  value,
  set,
  options,
}: {
  title: string;
  value: string;
  set: (v: string) => void;
  options: readonly Option[];
}) {
  const { t } = useApp();
  return (
    <View style={{ gap: 7 }}>
      <Label bold size={14}>
        {title}
      </Label>
      <View style={s.wrap}>
        {options.map(([key, text, icon, color]) => {
          const active = value === key;
          return (
            <Tap
              key={key}
              label={text}
              selected={active}
              onPress={() => set(key)}
              style={{
                ...s.row,
                minWidth: 46,
                borderRadius: 15,
                paddingHorizontal: 12,
                borderWidth: active ? 2 : 1,
                borderColor: active ? t.accent : t.line,
                backgroundColor: active ? t.tint : t.card,
              }}
            >
              {icon && <SymbolIcon name={icon} color={color} size={22} />}
              {!icon && (
                <Label bold={active} color={active ? t.accent : t.text} style={{ flexShrink: 1 }}>
                  {text}
                </Label>
              )}
              {active && icon && <SymbolIcon name="check" size={15} />}
            </Tap>
          );
        })}
      </View>
    </View>
  );
}
export function options(list: readonly string[]): Option[] {
  return list.map((x) => [x, x.charAt(0).toUpperCase() + x.slice(1)]);
}
export function confirm(title: string, message: string, ok: () => void, button = 'Delete') {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: button, style: 'destructive', onPress: ok },
  ]);
}
