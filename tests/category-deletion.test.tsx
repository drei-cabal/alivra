import type { SQLiteDatabase } from 'expo-sqlite';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Categories } from '../src/screens/activity';
import { DialogHost, DialogProvider } from '../src/screens/dialogs';
import { Context, palette } from '../src/screens/ui';
import { balance, hasDue, post, report, spent } from '../src/ledger/finance';
import { deleteCategory, validateChange } from '../src/ledger/balances';
import { decode, empty, entry, type Data } from '../src/ledger/model';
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
  expect(screen.queryByText('Delete')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Actions for Home'));
  await fireEvent.press(screen.getByText('Delete'));
  let dialog = within(screen.getByTestId('alivra-dialog'));
  expect(dialog.getByText('Delete Home and its subcategories?')).toBeTruthy();
  await fireEvent.press(dialog.getByText('Cancel'));
  expect(change).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Delete'));
  dialog = within(screen.getByTestId('alivra-dialog'));
  await fireEvent.press(dialog.getByText('Delete'));
  await waitFor(() => expect(change).toHaveBeenCalledTimes(1));
});

it('keeps controls outside the list, filters categories, and reorders only the filtered slots', async () => {
  const d = fixture();
  const historic = d.categories[2]!;
  d.categories.push(
    { ...historic, id: 4, name: 'Salary', type: 'income', position: 2, archived: 0 },
    { ...historic, id: 5, name: 'Refund', type: 'income', position: 4, archived: 0 },
  );
  d.categories[1]!.position = 3;
  const t = palette(d.prefs, false, 320, 1.3);
  const edit = jest.fn();
  const change = jest.fn(async (update: (draft: Data) => void) => {
    update(d);
    return true;
  });
  await render(
    <DialogProvider>
      <Context.Provider value={{
        d, t, today: day, busy: false, motion: false, go: jest.fn(), edit, change, prefs: jest.fn(),
      }}>
        <Categories />
      </Context.Provider>
    </DialogProvider>,
  );
  const toolbar = within(screen.getByTestId('category-toolbar'));
  expect(within(screen.getByTestId('category-list')).queryByLabelText('Search categories')).toBeNull();
  await fireEvent.press(toolbar.getByLabelText('Add Category'));
  expect(edit).toHaveBeenCalledWith({ table: 'categories' });
  await fireEvent.press(screen.getByLabelText('Income'));
  expect(screen.queryByText('Power')).toBeNull();
  expect(screen.getByText('Salary')).toBeTruthy();
  await fireEvent.changeText(toolbar.getByLabelText('Search categories'), ' sal ');
  expect(screen.queryByText('Refund')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Actions for Salary'));
  expect(screen.getByText('Clear search to reorder categories.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Move Salary down'));
  expect(change).not.toHaveBeenCalled();
  await fireEvent.changeText(toolbar.getByLabelText('Search categories'), '');
  await fireEvent.press(screen.getByLabelText('Actions for Salary'));
  await fireEvent.press(screen.getByText('Edit'));
  expect(edit).toHaveBeenLastCalledWith({ table: 'categories', id: 4 });
  await fireEvent.press(screen.getByLabelText('Move Salary down'));
  expect(change).toHaveBeenCalledTimes(1);
  expect(d.categories.filter((row) => !row.archived).sort((a, b) => a.position - b.position).map((row) => row.id))
    .toEqual([1, 5, 2, 4]);
  expect(historic.position).toBe(3);
});
