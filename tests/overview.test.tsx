import { render, screen } from '@testing-library/react-native';
import Overview from '../src/app/index';
jest.mock('expo-file-system', () => ({}));
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
import { pesos } from '../src/ledger/money';
import { initialize, readBalance } from '../src/ledger/database';
import type { SQLiteDatabase } from 'expo-sqlite';

const mockDb = { getFirstAsync: jest.fn(), getAllAsync: jest.fn() };
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 30, bottom: 20, left: 0, right: 0 }),
}));

it('shows the database total in pesos', async () => {
  mockDb.getFirstAsync.mockResolvedValueOnce({ balance: 120045 });
  expect(pesos(await readBalance(mockDb as unknown as SQLiteDatabase))).toBe('₱1,200.45');
  expect(mockDb.getFirstAsync).toHaveBeenCalledWith(
    expect.stringContaining('day <= ?'),
    expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
  );
});

it('does not show a false zero on read failure', async () => {
  mockDb.getAllAsync.mockRejectedValueOnce(new Error('read failed'));

  await render(<Overview />);
  expect(await screen.findByText(/Unable to read the ledger/)).toBeTruthy();
  expect(screen.queryByText('₱0.00')).toBeNull();
});

it('leaves existing schemas intact and refuses newer versions', async () => {
  const db = {
    execAsync: jest.fn(),
    withTransactionAsync: (run: () => Promise<void>) => run(),
    getFirstAsync: jest
      .fn()
      .mockResolvedValueOnce({ user_version: 6 })
      .mockResolvedValueOnce({ user_version: 7 }),
  };
  await initialize(db as unknown as SQLiteDatabase);
  await expect(initialize(db as unknown as SQLiteDatabase)).rejects.toThrow('Unsupported');
  expect(db.execAsync).toHaveBeenCalledTimes(3);
  const tableDefinitions = db.execAsync.mock.calls.flat().filter((sql) => String(sql).includes('CREATE TABLE'));
  expect(tableDefinitions).toEqual([expect.stringContaining('CREATE TABLE IF NOT EXISTS history_view')]);
});

it('runs first launch and restart against a real SQLite engine', async () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  const adapter = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    getFirstAsync: async (sql: string, ...params: string[]) => sqlite.prepare(sql).get(...params),
    withTransactionAsync: async (run: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await run();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  try {
    await initialize(adapter);
    sqlite.exec("INSERT INTO accounts(name) VALUES ('Cash')");
    sqlite.exec("INSERT INTO ledger(account_id,day,kind,centavos) VALUES(1,'2020-01-01','opening',808)");
    await initialize(adapter);
    expect(pesos(await readBalance(adapter))).toBe('₱8.08');
  } finally {
    sqlite.close();
  }
});
