import { render, screen, fireEvent } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initialize } from '../src/ledger/database';
import { localDay } from '../src/ledger/calendar';
import { load, save } from '../src/ledger/storage';
import { entry } from '../src/ledger/model';
import Workspace from '../src/screens/workspace';

let mockDb: SQLiteDatabase;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('../modules/device-credential', () => ({ confirmCredential: jest.fn(), isUnlocked: () => false }));
jest.mock('expo-file-system', () => ({}), { virtual: true });
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null, { virtual: true });
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

let sql: import('node:sqlite').DatabaseSync;
beforeEach(async () => {
  sql = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  mockDb = {
    execAsync: async (q: string) => sql.exec(q),
    getFirstAsync: async (q: string) => sql.prepare(q).get(),
    getAllAsync: async (q: string) => sql.prepare(q).all(),
    runAsync: async (q: string, p: any) => sql.prepare(q).run(...(Array.isArray(p) ? p : [p])),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      sql.exec('BEGIN');
      try {
        await fn();
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as SQLiteDatabase;
  await initialize(mockDb);
  const data = await load(mockDb);
  data.accounts.push({ id: 1, name: 'Pocket', type: 'Cash', color: '#327565', icon: 'cash', archived: 0 });
  data.ledger.push(entry({ id: 1, day: localDay(), kind: 'opening', account_id: 1, centavos: 10000 }));
  await save(mockDb, data);
});
afterEach(() => sql.close());

const tap = async (label: string) => fireEvent.press(await screen.findByText(label));
const press = async (label: string) => fireEvent.press(await screen.findByLabelText(label));
const input = async (label: string, text: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), text);

it('persists a cart and undo across restart and closes checkout after exactly one expense', async () => {
  const ui = await render(<Workspace />);
  await press('Plans');
  await tap('Shopping · 0');
  await tap('Start Shopping');
  await tap('Add item');
  await input('Item name', 'Tea');
  await input('Unit price · PHP', '25.25');
  await tap('Save item');
  await tap('Tea');
  await input('Quantity', '2');
  await tap('Save item');
  expect(await screen.findByText('Running total')).toBeTruthy();
  await tap('Tea');
  await tap('Remove item');
  expect((await load(mockDb)).ledger).toHaveLength(1);
  await ui.unmount();
  await render(<Workspace />);
  await press('Plans');
  await tap('Shopping · 1');
  await tap('Empty cart');
  await tap('Undo removal');
  expect(screen.getAllByText('₱50.50')).toHaveLength(2);
  await tap('Checkout');
  await tap('Pocket');
  await tap('Groceries');
  await tap('Record expense');
  expect(await screen.findByText('Checked out')).toBeTruthy();
  expect(screen.queryByText('Checkout')).toBeNull();
  const saved = await load(mockDb);
  expect(saved.ledger).toHaveLength(2);
  expect(saved.ledger[1]).toMatchObject({ centavos: 5050, kind: 'expense', category_id: 1 });
  expect(saved.carts[0]?.ledger_id).toBe(saved.ledger[1]?.id);
  await press('History');
  await tap('Shopping · #1');
  expect(await screen.findByText(/Tea/)).toBeTruthy();
});

async function newParcel() {
  await press('Plans');
  await tap('Parcels · 0');
  await tap('New parcel');
  await input('Product name', 'Lamp');
  await input('Platform', 'Market');
  await input('Expected delivery', localDay());
}

it('keeps delivery independent of payments, searches by platform and prevents repeat payments', async () => {
  await render(<Workspace />);
  await newParcel();
  await input('Amount · PHP', '50');
  await tap('Save parcel');
  expect(await screen.findByText('Expected today')).toBeTruthy();
  await tap('Edit');
  await tap('Delivered');
  await tap('Save parcel');
  expect(screen.queryByText('Expected today')).toBeNull();
  await tap('Record payment');
  await input('Payment · PHP', '50');
  await tap('Pocket');
  await tap('Groceries');
  await tap('Save payment');
  expect(await screen.findByText('Paid')).toBeTruthy();
  expect(screen.queryByText('Record payment')).toBeNull();
  await press('Back');
  await input('Search parcels', 'absent');
  expect(screen.queryByText('Lamp')).toBeNull();
  await input('Search parcels', 'MaRk');
  await tap('Lamp');
  expect(screen.getByText('Delivered')).toBeTruthy();
  const saved = await load(mockDb);
  expect(saved.ledger).toHaveLength(2);
  expect(saved.ledger[1]).toMatchObject({ kind: 'expense', centavos: 5000, parcel_id: 1 });
});

it('links a PayLater purchase and settles through the parcel without duplicate spending', async () => {
  const d = await load(mockDb);
  d.debts.push({ id: 1, name: 'Lamp', provider: 'Flex', side: 'borrow', due: localDay() });
  d.ledger.push(
    entry({ id: 2, day: localDay(), centavos: 2000, account_id: null, kind: 'purchase', debt_id: 1 }),
  );
  await save(mockDb, d);
  await render(<Workspace />);
  await newParcel();
  await tap('Link PayLater');
  await tap('Lamp · Flex · #1');
  await tap('Save parcel');
  await tap('Record payment');
  await input('Payment · PHP', '20');
  await tap('Pocket');
  expect(screen.queryByText('Expense category')).toBeNull();
  await tap('Save payment');
  expect(await screen.findByText('Paid')).toBeTruthy();
  expect((await load(mockDb)).ledger.map((e) => e.kind)).toEqual(['opening', 'purchase', 'repay']);
});

it('keeps prepaid amounts masked in dark compact mode and allows delivery updates without a deduction', async () => {
  const d = await load(mockDb);
  Object.assign(d.prefs, { hidden: true, theme: 'Dark', compact: true });
  await save(mockDb, d);
  await render(<Workspace />);
  await newParcel();
  await tap('Already paid');
  await input('Amount · PHP', '90');
  await tap('Save parcel');
  expect(await screen.findByText('Paid elsewhere')).toBeTruthy();
  expect(screen.queryByText(/₱/)).toBeNull();
  expect(screen.queryByText('Record payment')).toBeNull();
  await tap('Edit');
  expect(screen.queryByLabelText('Amount · PHP')).toBeNull();
  await tap('Delivered');
  await tap('Save parcel');
  expect(await screen.findByText('Delivered')).toBeTruthy();
  expect((await load(mockDb)).ledger).toEqual(d.ledger);
});

it('shows scheduled payments without offering to pay the same amount twice', async () => {
  const d = await load(mockDb);
  d.debts.push({ id: 1, name: 'Lamp', provider: 'Flex', side: 'borrow', due: '2099-12-30' });
  d.ledger.push(
    entry({ id: 2, day: localDay(), centavos: 2000, account_id: null, kind: 'purchase', debt_id: 1 }),
  );
  d.ledger.push(
    entry({ id: 3, day: '2099-12-30', centavos: 2000, account_id: 1, kind: 'repay', debt_id: 1 }),
  );
  await save(mockDb, d);
  await render(<Workspace />);
  await newParcel();
  await tap('Link PayLater');
  await tap('Lamp · Flex · #1');
  await tap('Save parcel');
  expect(await screen.findByText('Unpaid')).toBeTruthy();
  expect(screen.getByText(/Scheduled payments/)).toBeTruthy();
  expect(screen.queryByText('Record payment')).toBeNull();
});
