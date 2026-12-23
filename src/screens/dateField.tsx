import React, { useState } from 'react';
import { Keyboard, Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { advance, validDay } from '../ledger/calendar';
import { useConfirm } from './dialogs';
import { Action, Field, Label, s, SymbolIcon, Tap, useApp } from './ui';

export function useGuardedClose(dirty: boolean, close: () => void) {
  const confirm = useConfirm();
  const { busy } = useApp();
  return () => {
    if (busy) return;
    if (dirty) confirm('Discard changes?', 'Your unsaved changes will be lost.', close, 'Discard');
    else close();
  };
}

type Props = { title: string; value: string; set: (value: string) => void };

// Keep direct ISO entry for dates years apart. Only the chosen calendar day commits.
export function DateField({ title, value, set }: Props) {
  const { t, today, motion } = useApp();
  const insets = useSafeAreaInsets();
  const [month, show] = useState('');
  function select(day: string) {
    show('');
    set(day);
  }
  const step = (direction: number) => {
    const first = advance(month, 'month', direction);
    return (
      <Tap
        label={direction < 0 ? 'Previous month' : 'Next month'}
        disabled={!validDay(first)}
        onPress={() => show(first)}
        style={{ alignItems: 'center', width: 48 }}
      >
        <SymbolIcon name={direction < 0 ? 'chevron-left' : 'chevron-right'} />
      </Tap>
    );
  };
  return (
    <View style={{ ...s.row, alignItems: 'flex-end' }}>
      <View style={s.grow}>
        <Field title={title} value={value} set={set} placeholder="YYYY-MM-DD" />
      </View>
      <Tap
        label={'Pick ' + title}
        style={{ alignItems: 'center', width: 48, borderRadius: 12, backgroundColor: t.tint }}
        onPress={() => {
          Keyboard.dismiss();
          show((validDay(value) ? value : today).slice(0, 8) + '01');
        }}
      >
        <SymbolIcon name="calendar-month-outline" />
      </Tap>
      {!!month && (
        <Modal transparent visible animationType={motion ? 'fade' : 'none'} onRequestClose={() => show('')}>
          <View
            style={{
              flex: 1,
              justifyContent: 'flex-end',
              alignItems: 'center',
              backgroundColor: '#1A10209C',
              paddingTop: insets.top + 12,
            }}
          >
            <View
              style={{
                backgroundColor: t.card,
                width: '100%',
                maxWidth: 500,
                maxHeight: '100%',
                padding: 16,
                paddingBottom: 16 + insets.bottom,
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
              }}
            >
              <ScrollView keyboardShouldPersistTaps="handled">
                <Label muted>{title}</Label>
                <View style={s.between}>
                  {step(-1)}
                  <Label bold size={18} style={{ flexShrink: 1 }}>
                    {new Date(month).toLocaleDateString('en-PH', {
                      timeZone: 'UTC',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </Label>
                  {step(1)}
                </View>
                <View style={{ ...s.wrap, gap: 4, paddingVertical: 12 }}>
                  {Array.from({ length: 31 }, (_, i) => {
                    const day = month.slice(0, 8) + String(i + 1).padStart(2, '0');
                    if (!validDay(day)) return null;
                    const active = day === value;
                    return (
                      <Tap
                        key={day}
                        label={day}
                        selected={active}
                        onPress={() => select(day)}
                        style={{
                          minWidth: 48,
                          paddingHorizontal: 4,
                          alignItems: 'center',
                          borderRadius: 12,
                          backgroundColor: active ? t.accent : t.page,
                        }}
                      >
                        <Label bold={active} color={active ? t.on : t.text}>
                          {i + 1}
                        </Label>
                      </Tap>
                    );
                  })}
                </View>
                <View style={s.wrap}>
                  <Action title="Today" onPress={() => select(today)} />
                  <Action title="Cancel" onPress={() => show('')} />
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
