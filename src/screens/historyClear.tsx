import React, { createContext, useContext, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { validDay } from '../ledger/calendar';
import { historyRows } from '../ledger/history';
import { eligibleHistoryKeys, protectedHistoryStart } from '../ledger/historyView';
import { DateField } from './dateField';
import { useConfirm } from './dialogs';
import { Action, Heading, Label, useApp } from './ui';

export const HistoryVisibilityContext = createContext<{
  hidden: ReadonlySet<string>;
  canUndo: boolean;
  clear: (from: string, through: string, preview: string[]) => void;
  undo: () => void;
} | null>(null);

export function HistoryClear({ close, showing, setShowing }: {
  close: () => void;
  showing: boolean;
  setShowing: (showing: boolean) => void;
}) {
  const { d, t, motion, busy, today } = useApp();
  const clearView = useContext(HistoryVisibilityContext)!;
  const confirm = useConfirm();
  const insets = useSafeAreaInsets();
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const records = useMemo(() => historyRows(d), [d]);
  const preview = useMemo(() => eligibleHistoryKeys(records, clearView.hidden, today, from, through),
    [records, clearView.hidden, today, from, through]);
  const cutoff = protectedHistoryStart(today);
  const error = (from && !validDay(from)) || (through && !validDay(through))
    ? 'Enter a valid calendar date in YYYY-MM-DD.'
    : through >= cutoff
      ? 'Choose an end date before ' + cutoff + '.'
      : from && through && from > through
        ? 'The end date must be on or after the start date.'
        : '';
  const count = preview.length + (preview.length === 1 ? ' record' : ' records');

  return (
    <Modal visible statusBarTranslucent animationType={motion ? 'slide' : 'none'} onRequestClose={close}>
      <KeyboardAvoidingView behavior="height" style={{ flex: 1, backgroundColor: t.page,
        paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
        <View style={{ paddingHorizontal: 16 }}>
          <Heading title="Clear Older History" action="Close" onPress={close} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{
          padding: 16, paddingBottom: insets.bottom + 16, gap: t.gap,
        }}>
          <Label muted>Choose an inclusive date range across all accounts. The most recent 30 calendar days, including today, are protected.</Label>
          <DateField title="Clear from" value={from} set={setFrom} />
          <DateField title="Clear through" value={through} set={setThrough} />
          {!!error && <Label color={t.bad}>{error}</Label>}
          {!!from && !!through && !error && <Label bold>{count} to hide from History</Label>}
          <Action title="Review clear" disabled={!preview.length || busy} onPress={() => {
            close();
            confirm('Clear older History?', count + ' will be hidden from History only. Balances, reports and backups keep all records. Undo is available until the app next starts.',
              () => clearView.clear(from, through, preview), 'Clear History', 'warning');
          }} />
          {clearView.canUndo && <Action title="Undo clear this session" icon="undo" disabled={busy} onPress={() => {
            clearView.undo();
            close();
          }} />}
          {clearView.hidden.size > 0 && (
            <Action title={showing ? 'Hide cleared records' : 'Show cleared records'}
              icon={showing ? 'eye-off-outline' : 'eye-outline'} onPress={() => {
                setShowing(!showing);
                close();
              }} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
