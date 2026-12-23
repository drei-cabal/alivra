import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateFormats, defaults, fontPresets, type Prefs } from '../ledger/model';
import { useConfirm } from './dialogs';
import { displayDate, displayTime, effectiveTimeFormat } from './display';
import { fontNames, presetStyle } from './typography';
import { accents, Action, Card, Heading, Label, Line, s, SymbolIcon, Tap, useApp } from './ui';

const themes = ['Light', 'Dark', 'System'] as const;
const clocks = ['12-hour', '24-hour'] as const;
const exampleTime = new Date(2020, 0, 1, 15, 45);

function Segments<T extends string>({ title, values, value, select }: {
  title: string;
  values: readonly T[];
  value: T;
  select: (value: T) => void;
}) {
  const { t, busy } = useApp();
  return (
    <View style={{ gap: 6 }}>
      <Label bold size={14}>{title}</Label>
      <View style={[s.wrap, { gap: 3, backgroundColor: t.page, borderColor: t.line, borderWidth: 1,
        borderRadius: 15, padding: 3 }]}>
        {values.map((item) => (
          <Tap key={item} role="radio" selected={item === value} disabled={busy} label={item}
            onPress={() => select(item)}
            style={{ flexGrow: 1, flexBasis: 72, borderRadius: 11, alignItems: 'center',
              paddingHorizontal: 8, backgroundColor: item === value ? t.accent : t.page }}>
            <Label bold={item === value} color={item === value ? t.on : t.text}>{item}</Label>
          </Tap>
        ))}
      </View>
    </View>
  );
}

function Selector({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const { t, motion } = useApp();
  const inset = useSafeAreaInsets();
  return (
    <Modal transparent visible statusBarTranslucent animationType={motion ? 'fade' : 'none'} onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingTop: inset.top + 16 }}>
        <Pressable accessible={false} style={{ position: 'absolute', inset: 0, backgroundColor: '#1A10209C' }}
          onPress={close} />
        <View accessibilityViewIsModal style={{
          maxHeight: '100%', backgroundColor: t.card, borderTopLeftRadius: 22, borderTopRightRadius: 22,
          padding: 16, paddingLeft: 16 + inset.left, paddingRight: 16 + inset.right,
          paddingBottom: 16 + inset.bottom, gap: 8,
        }}>
          <Heading title={title} action="Close" onPress={close} />
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function Appearance() {
  const { d, prefs, t, today, busy } = useApp();
  const confirm = useConfirm();
  const [selector, setSelector] = useState<'Font' | 'Date format'>();
  const close = () => setSelector(undefined);
  const p = d.prefs;
  const currentFont = p.font ?? 'Default';
  const currentDate = p.dateFormat ?? 'System';
  const currentTime = effectiveTimeFormat(p.timeFormat);

  function choose(patch: Partial<Prefs>) {
    if (busy) return;
    prefs(patch);
    close();
  }

  return (
    <>
      <Card>
        <Heading title="Theme & Color" />
        <Segments title="Theme" values={themes} value={p.theme} select={(theme) => prefs({ theme })} />
        <Label bold size={14}>Accent</Label>
        <View style={[s.wrap, { gap: 4 }]}>
          {(Object.keys(accents) as Prefs['accent'][]).map((accent) => {
            const selected = accent === p.accent;
            const [wash, ink, light] = accents[accent];
            return (
              <Tap key={accent} label={accent} role="radio" selected={selected} disabled={busy}
                onPress={() => prefs({ accent })}
                style={{ flexGrow: 1, flexBasis: 52, alignItems: 'center', gap: 4, paddingVertical: 6,
                  paddingHorizontal: 3, borderRadius: 12, borderWidth: 1,
                  borderColor: selected ? t.accent : t.line, backgroundColor: selected ? t.tint : t.card }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.dark ? light : wash,
                  borderColor: ink, borderWidth: 1, alignItems: 'center', justifyContent: 'center' }}>
                  {selected && <SymbolIcon name="check" size={17} color={ink} />}
                </View>
                <Label size={12} bold={selected}>{accent}</Label>
              </Tap>
            );
          })}
        </View>
      </Card>
      <Card>
        <Heading title="Typography & Layout" />
        <Line title="Font" sub={currentFont === 'Formal' ? 'Formal · Based on Source Sans 3' : currentFont}
          onPress={() => setSelector('Font')} />
        <Label muted size={13}>Sample · ₱1,234.56</Label>
        <View style={[s.between, { minHeight: 48, borderTopWidth: 1, borderColor: t.line }]}>
          <Label style={s.grow} bold>Compact Mode</Label>
          <Switch accessibilityLabel="Compact Mode" value={p.compact} disabled={busy}
            onValueChange={(compact) => prefs({ compact })}
            trackColor={{ false: t.muted, true: t.accent }} thumbColor={p.compact ? t.on : t.card}
            style={{ minWidth: 48, minHeight: 48 }} />
        </View>
      </Card>
      <Card>
        <Heading title="Date & Time" />
        <Line title="Date format" sub={currentDate + ' · ' + displayDate(today, currentDate)}
          onPress={() => setSelector('Date format')} />
        <Segments title="Time format" values={clocks} value={currentTime}
          select={(timeFormat) => prefs({ timeFormat })} />
        <Label muted size={13}>Example · {displayTime(exampleTime, currentTime)}</Label>
      </Card>
      <Action title="Reset appearance" icon="restore" disabled={busy} onPress={() => confirm(
        'Reset appearance?', 'Restore the default theme, accent, font, density and date and time formats.',
        () => prefs({
          theme: defaults.theme, accent: defaults.accent, compact: defaults.compact,
          font: undefined, dateFormat: undefined, timeFormat: undefined,
        }), 'Reset', 'warning',
      )} />
      {selector && (
        <Selector title={selector} close={close}>
          {selector === 'Font' ? fontPresets.map((font) => (
            <Tap key={font} role="radio"
              label={font + ' font, ' + (font === 'Formal' ? 'based on ' : '') + fontNames[font]}
              selected={currentFont === font} disabled={busy}
              onPress={() => choose({ font: font === 'Default' ? undefined : font })}
              style={{ gap: 4, padding: 10, borderRadius: 14, borderWidth: 1,
                borderColor: currentFont === font ? t.accent : t.line,
                backgroundColor: currentFont === font ? t.tint : t.card }}>
              <View style={s.between}>
                <Text style={{ fontSize: 18, color: t.text, flexShrink: 1, ...presetStyle(font, true) }}>
                  {font === 'Formal' ? font : font + ' · ' + fontNames[font]}
                </Text>
                {currentFont === font && <SymbolIcon name="check" />}
              </View>
              {font === 'Formal' && <Label muted size={13}>Based on Source Sans 3</Label>}
              <Text style={{ fontSize: 15, color: t.text, ...presetStyle(font) }}>₱1,234.56 · Monthly activity</Text>
            </Tap>
          )) : dateFormats.map((dateFormat) => (
            <Tap key={dateFormat} role="radio" label={dateFormat + ', ' + displayDate(today, dateFormat)}
              selected={currentDate === dateFormat} disabled={busy}
              onPress={() => choose({ dateFormat: dateFormat === 'System' ? undefined : dateFormat })}
              style={{ ...s.row, borderBottomWidth: 1, borderColor: t.line, paddingVertical: 8 }}>
              <View style={s.grow}>
                <Label bold>{dateFormat}</Label>
                <Label muted>{displayDate(today, dateFormat)}</Label>
              </View>
              {currentDate === dateFormat && <SymbolIcon name="check" />}
            </Tap>
          ))}
        </Selector>
      )}
    </>
  );
}
