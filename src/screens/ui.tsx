import React, { createContext, useContext } from 'react';
import {
  Animated,
  FlatList,
  Modal,
  Pressable,
  Text,
  TextInput,
  View,
  StyleSheet,
  TextStyle,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import type { Editor } from '../ledger/actions';
import { Data, Prefs, tabs } from '../ledger/model';
import { pesos } from '../ledger/money';
import { presetStyle } from './typography';

export type TabName = (typeof tabs)[number];
export const typeSize = {
  body: 15,
  caption: 13,
  section: 17,
  screen: 24,
  balance: 30,
} as const;

export const nav: Record<TabName, Glyph> = {
  Home: 'home-variant-outline',
  History: 'format-list-bulleted',
  Accounts: 'wallet-outline',
  Plans: 'target',
  More: 'dots-horizontal',
};

export const accents = {
  Rose: ['#FBE1E8', '#8C3657', '#FFD1DD'],
  Lilac: ['#EBE2FC', '#65428C', '#E0C8FF'],
  Mint: ['#D3F2E6', '#22664F', '#9CE4CD'],
  Sky: ['#DCEEFF', '#275B88', '#AFD9FF'],
  Peach: ['#FFE6D6', '#924729', '#FFC8A4'],
} as const;
export function palette(p: Prefs, dark: boolean, width = 384, fontScale = 1) {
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
          warning: '#FFD588',
          tint: light + '22',
          accent: light,
          on: '#291828',
        }
      : {
          page: '#FAF7F8',
          card: '#FFFFFF',
          text: '#30272D',
          muted: '#67555E',
          line: '#EADFE4',
          good: '#20684F',
          bad: '#96343E',
          warning: '#77500D',
          tint: wash,
          accent: ink,
          on: '#FFFFFF',
        }),
    gap: p.compact ? 6 : 10,
    pad: p.compact ? 10 : 14,
    width,
    fontScale,
    dark,
    regular: presetStyle(p.font),
    strong: presetStyle(p.font, true),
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
  | 'Settings'
  | 'Appearance'
  | 'Dashboard'
  | 'Navigation'
  | 'Privacy & Security'
  | 'Financial Automation'
  | 'Data & Backups'
  | 'About Alivra'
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
  saved?: () => void;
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
type Kids = { children?: React.ReactNode };
export function Label({
  children,
  lines,
  header,
  muted = false,
  size = typeSize.body,
  bold = false,
  color,
  style,
}: Kids & {
  lines?: number;
  header?: boolean;
  muted?: boolean;
  size?: number;
  bold?: boolean;
  color?: string;
  style?: TextStyle;
}) {
  const { t } = useApp();
  return (
    <Text
      numberOfLines={lines}
      accessibilityRole={header ? 'header' : undefined}
      style={[
        { fontSize: size, color: color ?? (muted ? t.muted : t.text), ...(bold ? t.strong : t.regular) },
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
  role = 'button',
}: Kids & {
  onPress: () => void;
  label?: string;
  style?: ViewStyle;
  selected?: boolean;
  disabled?: boolean;
  role?: 'button' | 'radio' | 'tab';
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'radio' ? { checked: selected, disabled } : { selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        { minWidth: 48, minHeight: 48, justifyContent: 'center', opacity: pressed ? 0.72 : 1 },
        disabled && { opacity: 0.65 },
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
          borderRadius: 14,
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
    color = disabled ? t.muted : primary ? t.on : danger ? t.bad : t.accent;
  return (
    <Tap
      label={title}
      onPress={onPress}
      disabled={disabled}
      style={{
        ...s.row,
        borderRadius: 12,
        ...(disabled ? { opacity: 1, borderWidth: 1, borderColor: t.muted } : {}),
        backgroundColor: disabled ? t.card : primary ? t.accent : danger ? t.card : t.tint,
        paddingHorizontal: 12,
        paddingVertical: 8,
      }}
    >
      {icon && <SymbolIcon name={icon} color={color} size={20} />}
      <Label bold={primary} color={color} style={{ flexShrink: 1 }}>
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
  const { d, t } = useApp();
  const display = (hidden ?? d.prefs.hidden) ? '••••' : value === null ? 'Outside exact range' : pesos(value);
  // Keep long summary amounts together when possible. Never clamp system text scaling or ellipsize.
  const fit = Math.floor((t.width - 68) / (display.length * 0.56 * t.fontScale));
  return (
    <Label
      bold={size >= 19}
      size={size >= 26 ? Math.min(size, Math.max(18, fit)) : size}
      color={(hidden ?? d.prefs.hidden) ? t.muted : color}
      style={{ textAlign: size >= 26 ? 'left' : 'right', fontVariant: ['tabular-nums'], flexShrink: 1 }}
    >
      {display}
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
      <Label header size={typeSize.section} bold style={s.grow}>
        {title}
      </Label>
      {action && onPress && (
        <Tap onPress={onPress}>
          <Label size={14} color={t.accent}>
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
  const { width, fontScale } = t;
  const stack = !!children && width / fontScale < 310;
  const content = (
    <View style={{ gap: 3 }}>
      <View style={[s.row, { minHeight: onPress ? 48 : undefined }]}>
        {icon && (
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              backgroundColor: color ?? t.tint,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SymbolIcon name={icon} color={color ? 'white' : t.accent} size={20} />
          </View>
        )}
        <View style={[s.grow, { gap: 2 }]}>
          <Label>
            {title}
          </Label>
          {!!sub && (
            <Label size={typeSize.caption} muted>
              {sub}
            </Label>
          )}
        </View>
        {!stack &&
          (children ? (
            <View style={{ maxWidth: '50%', alignItems: 'flex-end' }}>{children}</View>
          ) : (
            onPress && <SymbolIcon name="chevron-right" color={t.muted} size={18} />
          ))}
      </View>
      {stack && <View style={{ alignItems: 'flex-end' }}>{children}</View>}
    </View>
  );
  return onPress ? <Tap onPress={onPress}>{content}</Tap> : content;
}
export function Meter({ value, max }: { value: number; max: number }) {
  const { t, motion, d } = useApp();
  const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const progress = React.useRef(new Animated.Value(percent)).current;
  React.useEffect(() => {
    if (!motion || d.prefs.hidden) {
      progress.setValue(percent);
      return;
    }
    const animation = Animated.timing(progress, { toValue: percent, duration: 280, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [percent, progress, motion, d.prefs.hidden]);
  if (d.prefs.hidden) return null;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Progress"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
      style={{ backgroundColor: t.line, height: 8, borderRadius: 4 }}
    >
      <Animated.View
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: value > max ? t.bad : t.accent,
          width: progress.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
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
  inline,
}: {
  title: string;
  value: string;
  set: (x: string) => void;
  number?: boolean;
  placeholder?: string;
  secret?: boolean;
  inline?: boolean;
}) {
  const { t } = useApp();
  return (
    <View style={inline ? s.grow : { gap: 6 }}>
      {!inline && (
        <Label bold size={14}>
          {title}
        </Label>
      )}
      <TextInput
        accessibilityLabel={title}
        value={value}
        onChangeText={set}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        keyboardType={number ? 'decimal-pad' : 'default'}
        secureTextEntry={secret}
        style={{
          minHeight: 48,
          borderWidth: 1,
          borderColor: t.muted,
          borderRadius: 12,
          paddingHorizontal: 12,
          fontSize: 16,
          ...t.regular,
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
  if (options.length > 6 && !options.some((x) => x[2]))
    return <Picker title={title} options={options} set={set} value={value} />;
  return (
    <View style={{ gap: 8 }}>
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
                minWidth: 48,
                borderRadius: 15,
                paddingHorizontal: 12,
                borderWidth: active ? 2 : 1,
                borderColor: active ? t.accent : t.muted,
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

function Picker({ title, options, set, value }: React.ComponentProps<typeof Choices>) {
  const { t, motion } = useApp(),
    inset = useSafeAreaInsets();
  const [query, search] = React.useState<string | null>(null);
  const close = () => search(null);
  const selected = options.find(([key]) => key === value);
  return (
    <View style={{ gap: 8 }}>
      <Label bold size={14}>
        {title}
      </Label>
      <Tap
        label={title + ', ' + (selected?.[1] ?? 'Choose')}
        style={{ ...s.row, borderWidth: 1, borderColor: t.muted, borderRadius: 12, padding: 12 }}
        onPress={() => search('')}
      >
        <Label style={s.grow}>{selected?.[1] ?? 'Choose…'}</Label>
        <SymbolIcon name="chevron-down" />
      </Tap>
      {query !== null && (
        <Modal
          visible
          statusBarTranslucent
          transparent
          animationType={motion ? 'fade' : 'none'}
          onRequestClose={close}
        >
          <View
            style={{
              flex: 1,
              justifyContent: 'flex-end',
              backgroundColor: '#1A10209C',
              paddingTop: inset.top + 16,
            }}
          >
            <View
              accessibilityViewIsModal
              style={{
                height: '86%',
                backgroundColor: t.card,
                padding: 16,
                paddingBottom: 16 + inset.bottom,
                gap: 12,
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
              }}
            >
              <Heading title={title} action="Close" onPress={close} />
              <Field title={'Search ' + title.toLowerCase()} value={query} set={search} />
              <FlatList
                keyboardShouldPersistTaps="handled"
                data={options.filter(([, text]) => text.toLowerCase().includes(query.trim().toLowerCase()))}
                keyExtractor={(x) => x[0]}
                ListEmptyComponent={<Label muted>No matches</Label>}
                renderItem={({ item: [key, text] }) => (
                  <Tap
                    selected={key === value}
                    style={{ ...s.row, borderBottomWidth: 1, borderColor: t.line }}
                    onPress={() => {
                      set(key);
                      close();
                    }}
                  >
                    <Label style={s.grow}>{text}</Label>
                    {key === value && <SymbolIcon name="check" />}
                  </Tap>
                )}
              />
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
