import type { SQLiteDatabase } from 'expo-sqlite';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Categories } from '../src/screens/activity';
import { DialogHost, DialogProvider } from '../src/screens/dialogs';
import { Context, palette } from '../src/screens/ui';
import { balance, hasDue, post, report, spent } from '../src/ledger/finance';
import { deleteCategory, validateChange } from '../src/ledger/balances';
import { decode, empty, entry } from '../src/ledger/model';
import { backup, restore } from '../src/ledger/exchange';
import { initialize } from '../src/ledger/database';
import { load, save } from '../src/ledger/storage';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null, { virtual: true });
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const day = '2026-01-31';

function fixture() {
  const d = empty();
  const appearance = { color: '#AC4866', icon: 'wallet', archived: 0 } as const;
  d.accounts.push(
    { ...appearance, id: 1, name: 'Cash', type: 'Cash' },
    { ...appearance, id: 2, name: 'Closed bank', type: 'Bank', archived: 1 },
  );
  d.categories.push(
    { ...appearance, id: 1, name: 'Home', type: 'expense', parent_id: null, position: 1 },
    { ...appearance, id: 2, name: 'Power', type: 'expense', parent_id: 1, position: 2 },
    { ...appearance, id: 3, name: 'Historic', type: 'expense', parent_id: null, position: 3, archived: 1 },
  );
  d.ledger.push(
    entry({ id: 1, kind: 'opening', account_id: 1, day, centavos: 2000 }),
    entry({ id: 2, kind: 'expense', account_id: 1, category_id: 2, day, centavos: 300 }),
    entry({ id: 3, kind: 'opening', account_id: 2, day, centavos: 500 }),
    entry({ id: 4, kind: 'expense', account_id: 2, category_id: 3, day, centavos: 100 }),
  );
  d.budgets.push({
    id: 1, name: 'Utilities', category_id: 1, limit_amount: 1000, period: 'month', start: null, end: null,
  });
  d.rules.push({
    id: 1, account_id: 1, category_id: 2, kind: 'expense', centavos: 300, start: day,
    unit: 'month', step: 1, paused: 0, note: '', tags: '',
  });
  d.prefs.auto = true;
  return d;
}

it('deletes a category and subcategories while keeping database links, figures, and legacy records', async () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  const db = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    getFirstAsync: async (sql: string) => sqlite.prepare(sql).get(),
    getAllAsync: async (sql: string) => sqlite.prepare(sql).all(),
    runAsync: async (sql: string, params: string | (string | number | null)[]) =>
      sqlite.prepare(sql).run(...(Array.isArray(params) ? params : [params])),
    withTransactionAsync: async (execute: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await execute();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  try {
    await initialize(db);
    const old = fixture();
    await save(db, old);
    expect(await load(db)).toEqual(old);
    expect(hasDue(old, day)).toBe(true);
    const draft = decode(old);
    deleteCategory(draft, 1);
    expect(() => post(draft, old.rules[0]!, day)).toThrow('Schedule has changed.');
    const saved = await save(db, draft, old);
    const reopened = await load(db);
    expect(reopened).toEqual(saved);
    expect(restore(backup(reopened))).toEqual(reopened);
    expect(reopened.categories.map((c) => c.archived)).toEqual([1, 1, 1]);
    expect(reopened.ledger).toEqual(old.ledger);
    expect(reopened.accounts).toEqual(old.accounts);
    expect(reopened.budgets).toEqual(old.budgets);
    expect(reopened.corrections.map((c) => c.label)).toEqual(['Category deleted · Home', 'Category deleted · Power']);
    expect(hasDue(reopened, day)).toBe(false);
    expect(report(reopened, day, day)).toEqual(report(old, day, day));
    expect(spent(reopened, reopened.budgets[0]!, day)).toBe(300);
    expect(balance(reopened, day)).toBe(2100);
  } finally {
    sqlite.close();
  }
});

it('allows legacy corrections and rejects new references to deleted accounts or categories', () => {
  const old = fixture();
  const corrected = decode(old);
  corrected.ledger[3]!.centavos = 99;
  expect(() => validateChange(old, corrected)).not.toThrow();
  const newEntry = { ...old.ledger[3]!, id: 5 };
  corrected.ledger.push(newEntry);
  expect(() => validateChange(old, corrected)).toThrow('Select an active account.');
  newEntry.account_id = 1;
  expect(() => validateChange(old, corrected)).toThrow('Select an active category.');
  newEntry.category_id = null;
  newEntry.kind = 'transfer';
  newEntry.destination_id = 2;
  expect(() => validateChange(old, corrected)).toThrow('Select an active destination account.');
});

it('uses the themed confirmation for category deletion and hides legacy archive controls', async () => {
  const d = fixture();
  const t = palette(d.prefs, false);
  const change = jest.fn(async () => true);
  await render(
    <DialogProvider>
      <Context.Provider value={{
        d, t, today: day, busy: false, motion: false,
        go: jest.fn(), edit: jest.fn(), change, prefs: jest.fn(),
      }}>
        <Categories />
      </Context.Provider>
      <DialogHost t={t} motion={false} />
    </DialogProvider>,
  );
  expect(screen.queryByText(/^Archiv/)).toBeNull();
  expect(screen.queryByText('Historic')).toBeNull();
  await fireEvent.press(screen.getAllByText('Delete')[0]!);
  let dialog = within(screen.getByTestId('alivra-dialog'));
  expect(dialog.getByText('Delete Home and its subcategories?')).toBeTruthy();
  await fireEvent.press(dialog.getByText('Cancel'));
  expect(change).not.toHaveBeenCalled();
  await fireEvent.press(screen.getAllByText('Delete')[0]!);
  dialog = within(screen.getByTestId('alivra-dialog'));
  await fireEvent.press(dialog.getByText('Delete'));
  await waitFor(() => expect(change).toHaveBeenCalledTimes(1));
});
