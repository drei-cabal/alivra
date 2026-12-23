import { render, screen, fireEvent, waitFor, within } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { confirmCredential } from '../modules/device-credential';
import { defaults } from '../src/ledger/model';
import Workspace from '../src/screens/workspace';
import { schema } from '../src/ledger/schema';
import { load, migration2, migration3, migration4, migration5, migration6 } from '../src/ledger/storage';
import type { SQLiteDatabase } from 'expo-sqlite';

let mockDb: SQLiteDatabase;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('../modules/device-credential', () => ({ confirmCredential: jest.fn(), isUnlocked: () => false }));
jest.mock('expo-file-system', () => ({}), { virtual: true });
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null, { virtual: true });
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

it('keeps the launch tab hidden on cancellation or native failure until a credential succeeds', async () => {
  const version = Object.getOwnPropertyDescriptor(Platform, 'Version')!;
  const confirm = jest.mocked(confirmCredential);
  confirm
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce(Error('Unavailable'))
    .mockResolvedValueOnce(true);
  mockDb = {
    getAllAsync: async () => [],
    getFirstAsync: async () => ({ value: JSON.stringify({ ...defaults, lock: true, launchPage: 'History' }) }),
  } as unknown as SQLiteDatabase;
  try {
    Object.defineProperty(Platform, 'Version', { configurable: true, value: 36 });
    await render(<Workspace />);
    const unlock = await screen.findByText('Unlock records');
    for (let i = 0; i < 2; i++) {
      await fireEvent.press(unlock);
      expect(await screen.findByText('Still locked')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'OK' }));
      expect(screen.queryByLabelText('Search')).toBeNull();
    }
    await fireEvent.press(unlock);
    expect(await screen.findByLabelText('Search')).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(3);
  } finally {
    Object.defineProperty(Platform, 'Version', version);
  }
});

it('preserves a locked ledger on older Android without requesting a mixed-mode fallback', async () => {
  const version = Object.getOwnPropertyDescriptor(Platform, 'Version')!;
  const confirm = jest.mocked(confirmCredential).mockClear();
  mockDb = {
    getAllAsync: async () => [],
    getFirstAsync: async () => ({ value: JSON.stringify({ ...defaults, lock: true }) }),
  } as unknown as SQLiteDatabase;
  try {
    Object.defineProperty(Platform, 'Version', { configurable: true, value: 29 });
    await render(<Workspace />);
    expect(await screen.findByText(/requires Android 11/)).toBeTruthy();
    expect(screen.queryByText('Total balance')).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(Platform, 'Version', version);
  }
});

it('opens the same backup tools from More and Settings', async () => {
  mockDb = {
    getAllAsync: async () => [],
    getFirstAsync: async () => ({ value: JSON.stringify(defaults) }),
  } as unknown as SQLiteDatabase;
  await render(<Workspace />);
  const press = async (label: string) => fireEvent.press(await screen.findByLabelText(label));
  const tap = async (title: string) => fireEvent.press(await screen.findByText(title));
  await press('More');
  await tap('Data');
  expect(await screen.findByText('Save backup')).toBeTruthy();
  await press('Back');
  await tap('Settings');
  await tap('Data & Backups');
  expect(await screen.findByText('Restore backup')).toBeTruthy();
  await press('Back');
  expect(await screen.findByText('Appearance')).toBeTruthy();
});

it('creates a cash account, records an expense and persists appearance on restart', async () => {
  const sqlite = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  sqlite.exec(schema + migration2 + migration3 + migration4 + migration5 + migration6);
  mockDb = {
    execAsync: async (s: string) => sqlite.exec(s),
    getFirstAsync: async (s: string) => sqlite.prepare(s).get(),
    getAllAsync: async (s: string) => sqlite.prepare(s).all(),
    runAsync: async (s: string, p: any) => sqlite.prepare(s).run(...(Array.isArray(p) ? p : [p])),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await fn();
        sqlite.exec('COMMIT');
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as SQLiteDatabase;
  const tap = async (label: string) => fireEvent.press(await screen.findByText(label));
  const input = async (label: string, text: string) =>
    fireEvent.changeText(await screen.findByLabelText(label), text);
  try {
    const ui = await render(<Workspace />);
    await tap('Add your first account');
    await input('Name', 'Pocket');
    await input('Opening balance (optional) · PHP', '100.01');
    await tap('Save');
    expect(await screen.findAllByText('₱100.01')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('New transaction'));
    await input('Amount · PHP', '20.10');
    await tap('Dining');
    await tap('Save');
    expect(await screen.findByText('₱79.91')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Plans'));
    await tap('Budgets · 0');
    await tap('New budget');
    await input('Name', 'Eating out');
    await input('Spending limit · PHP', '15');
    await tap('Dining');
    await tap('Save');
    expect(await screen.findByText('Over')).toBeTruthy();
    expect(await screen.findByText('₱5.10')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Plans'));
    await tap('Savings · 0');
    await tap('New savings goal');
    await input('Name', 'Train ticket');
    await input('Target · PHP', '70');
    await tap('Save');
    await tap('Contribute');
    await input('Amount · PHP', '10');
    await tap('Save');
    expect(await screen.findByText('₱60.00')).toBeTruthy();
    await tap('Withdraw');
    await input('Amount · PHP', '4');
    await tap('Save');
    expect(await screen.findByText('₱64.00')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('History'));
    for (const label of ['Goal created', 'Contribution', 'Withdrawal'])
      expect(await screen.findByText(label + ' · Train ticket')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Home'));
    expect(await screen.findByText('₱73.91')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('New transaction'));
    await input('Amount · PHP', '73.92');
    await tap('Save');
    expect(await screen.findByText('Could not save')).toBeTruthy();
    expect(await screen.findByText(/Insufficient available balance/)).toBeTruthy();
    expect((await load(mockDb)).ledger).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'OK' }));
    await fireEvent.press(screen.getByLabelText('Close'));
    await tap('Discard');
    await fireEvent.press(screen.getByLabelText('Plans'));
    await tap('Loans · 0');
    await tap('New loan');
    await input('Person or organization', 'Sample');
    expect(screen.queryByText('No account')).toBeNull();
    await tap('Pocket');
    await input('Principal · PHP', '20');
    await tap('Save');
    await input('Search loans', 'no match');
    expect(screen.queryByText('Sample')).toBeNull();
    await input('Search loans', 'aMp');
    expect(screen.queryByText('Payment history')).toBeNull();
    await tap('Sample');
    expect(await screen.findByText('Payment history')).toBeTruthy();
    await tap('Record repayment');
    await tap('No account');
    await input('Amount · PHP', '20');
    await tap('Save');
    expect(await screen.findByText('Settled')).toBeTruthy();
    expect(screen.queryByLabelText('Settings')).toBeNull();
    await fireEvent.press(screen.getByLabelText('More'));
    await tap('Settings');
    await tap('Appearance');
    await tap('Mint');
    await waitFor(async () => expect((await load(mockDb)).prefs.accent).toBe('Mint'));
    await ui.unmount();
    await render(<Workspace />);
    expect(await screen.findByText('₱99.91')).toBeTruthy();
    expect(screen.getByText('₱93.91')).toBeTruthy();
    const data = await load(mockDb);
    expect(data.ledger.map((e) => e.centavos)).toEqual([10001, 2010, 2000, 2000]);
    expect(data.ledger[1]?.category_id).toBe(2);
    expect(data.ledger.slice(2).map((row) => row.account_id)).toEqual([1, null]);
    const press = async (label: string) => fireEvent.press(await screen.findByLabelText(label));
    await press('Plans');
    await tap('PayLater · 0');
    await tap('New purchase');
    await input('Product name', 'Kettle');
    await input('Provider', 'Flex');
    await input('Purchase amount · PHP', '80');
    await input('Due date', '2099-05-01');
    await tap('Save');
    await input('Search PayLater', 'absent');
    expect(screen.queryByText('Kettle · Flex')).toBeNull();
    await input('Search PayLater', 'flEx');
    await tap('Kettle · Flex');
    await tap('Record payment');
    expect(screen.queryByText('No account')).toBeNull();
    await input('Amount · PHP', '30');
    await tap('Pocket');
    await tap('Save');
    expect(await screen.findByText('₱50.00')).toBeTruthy();
    await press('Home');
    expect(await screen.findByText('₱69.91')).toBeTruthy();
    expect(screen.getByText('PayLater outstanding')).toBeTruthy();
    await press('History');
    expect(await screen.findAllByText('Kettle')).toHaveLength(2);
    const afterPurchase = await load(mockDb);
    await press('Accounts');
    await press('Manage account categories');
    expect(await screen.findByText('Manage Categories')).toBeTruthy();
    expect(screen.queryByLabelText('Delete category Uncategorized')).toBeNull();
    await input('New category', 'Group A');
    await tap('Add category');
    await press('Rename Group A');
    await input('Rename category', 'Daily');
    await tap('Save name');
    await input('New category', 'Group B');
    await tap('Add category');
    await press('Move Group B up');
    await waitFor(async () =>
      expect((await load(mockDb)).prefs.libraries.map((g) => g.name)).toEqual(['Group B', 'Daily']),
    );
    const handle = screen.getByTestId('drag-1');
    const touch = (pageY: number) => ({ nativeEvent: { pageY } });
    await fireEvent(handle, 'responderGrant', touch(180));
    await fireEvent(handle, 'responderMove', touch(60));
    await fireEvent(handle, 'responderTerminate', touch(60));
    expect((await load(mockDb)).prefs.libraries.map((g) => g.name)).toEqual(['Group B', 'Daily']);
    await fireEvent(handle, 'responderGrant', touch(180));
    await fireEvent(handle, 'responderMove', touch(60));
    await fireEvent(handle, 'responderRelease', touch(60));
    await waitFor(async () =>
      expect((await load(mockDb)).prefs.libraries.map((g) => g.name)).toEqual(['Daily', 'Group B']),
    );
    await press('Back');
    await tap('Pocket');
    await fireEvent.press(screen.getAllByText('Daily').at(-1)!);
    await tap('No');
    await tap('Save');
    await waitFor(async () => expect((await load(mockDb)).prefs.excluded).toEqual([1]));
    await press('Manage account categories');
    await press('Hide Daily');
    await waitFor(async () => expect((await load(mockDb)).prefs.libraries[0]?.hidden).toBe(true));
    await press('Back');
    expect(screen.queryByText('Daily')).toBeNull();
    expect(screen.getByText('Pocket')).toBeTruthy();
    const hidden = await load(mockDb);
    expect(hidden.ledger).toEqual(afterPurchase.ledger);
    expect(hidden.prefs.excluded).toEqual([1]);
    expect(hidden.prefs.libraries[0]?.members).toEqual([1]);
    await tap('Uncategorized');
    expect(screen.queryByText('Pocket')).toBeNull();
    await press('Search accounts');
    await input('Search all accounts', 'pOC');
    expect(screen.getByText('Pocket')).toBeTruthy();
    await input('Search all accounts', 'not found');
    expect(screen.queryByText('Pocket')).toBeNull();
    await press('Close search');
    await press('Manage account categories');
    await press('Show Daily');
    await waitFor(async () => expect((await load(mockDb)).prefs.libraries[0]?.hidden).toBe(false));
    await press('Back');
    await tap('Daily');
    expect(screen.getByText('Pocket')).toBeTruthy();
    await press('Hide account balances');
    await waitFor(async () => expect((await load(mockDb)).prefs.libraryMasks?.['1']).toBe(true));
    expect((await load(mockDb)).prefs.hidden).toBe(false);
    const dialogAction = async (name: string) =>
      fireEvent.press(within(await screen.findByTestId('alivra-dialog')).getByRole('button', { name }));
    await press('Actions for Pocket');
    await tap('Delete');
    expect(await screen.findByText('Are you sure you want to delete this account?')).toBeTruthy();
    await dialogAction('Cancel');
    expect((await load(mockDb)).accounts[0]?.archived).toBe(0);
    await press('Manage account categories');
    await press('Delete category Daily');
    await dialogAction('Delete');
    await waitFor(async () =>
      expect((await load(mockDb)).prefs.libraries.map((g) => g.name)).toEqual(['Group B']),
    );
    await press('Back');
    await tap('Uncategorized');
    expect(screen.getByText('Pocket')).toBeTruthy();
    await press('Actions for Pocket');
    await tap('Delete');
    await dialogAction('Delete');
    await waitFor(() => expect(screen.queryByText('Pocket')).toBeNull());
    const deleted = await load(mockDb);
    expect(deleted.accounts[0]?.archived).toBe(1);
    expect(deleted.ledger).toEqual(afterPurchase.ledger);
  } finally {
    sqlite.close();
  }
}, 45000);

it('masks immediately across Home widgets during a pending write and reports rollback', async () => {
  let rejectWrite!: (error: Error) => void;
  const pending = new Promise<void>((_, reject) => {
    rejectWrite = reject;
  });
  mockDb = {
    getAllAsync: async () => [],
    getFirstAsync: async () => ({ value: JSON.stringify(defaults) }),
    withTransactionAsync: () => pending,
  } as unknown as SQLiteDatabase;
  await render(<Workspace />);
  expect((await screen.findAllByText('₱0.00')).length).toBeGreaterThan(1);
  await fireEvent.press(screen.getByLabelText('Hide amounts'));
  expect(screen.queryByText(/₱/)).toBeNull();
  rejectWrite(Error('Test write failed'));
  expect(await screen.findByText('Could not save')).toBeTruthy();
  await fireEvent.press(screen.getByText('OK'));
  expect(screen.getByLabelText('Hide amounts')).toBeTruthy();
});
