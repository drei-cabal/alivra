import type { SQLiteDatabase } from 'expo-sqlite';
import { backup, restore, toCsv } from '../src/ledger/exchange';
import { empty, entry } from '../src/ledger/model';
import { schema } from '../src/ledger/schema';
import { load, migration2, migration3, migration4, migration5, migration6, save } from '../src/ledger/storage';

it('preserves a v1.4-era ledger, masks and layout when saving and restoring new preferences', async () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')!;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema + migration2 + migration3 + migration4 + migration5 + migration6);
  const db = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    getFirstAsync: async (sql: string) => sqlite.prepare(sql).get(),
    getAllAsync: async (sql: string) => sqlite.prepare(sql).all(),
    runAsync: async (sql: string, params: string | (string | number | null)[]) =>
      sqlite.prepare(sql).run(...(Array.isArray(params) ? params : [params])),
    withTransactionAsync: async (write: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await write();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  const legacy = empty();
  legacy.accounts.push({ id: 1, name: 'Cash', type: 'Cash', icon: 'cash', color: '#327565', archived: 0 });
  legacy.ledger.push(
    entry({ id: 1, account_id: 1, kind: 'opening', day: '2024-02-29', centavos: 10001 }),
    entry({ id: 2, account_id: 1, kind: 'expense', day: '2024-03-01', centavos: 2010 }),
  );
  Object.assign(legacy.prefs, {
    theme: 'Dark',
    accent: 'Mint',
    hidden: true,
    libraryMasks: { '-1': false, '0': true },
    lock: true,
    tabs: ['Plans', 'Home', 'Accounts', 'History', 'More'],
    widgets: [...legacy.prefs.widgets].reverse(),
    disabled: ['Upcoming'],
  });
  const legacyBackup = backup(legacy);
  try {
    await save(db, restore(legacyBackup));
    const previous = await load(db);
    expect(previous).toEqual(legacy);
    expect(previous.prefs).not.toHaveProperty('launchPage');

    const draft = restore(backup(previous));
    Object.assign(draft.prefs, { font: 'Soft', dateFormat: 'DD/MM/YYYY', timeFormat: '24-hour', launchPage: 'History' });
    await save(db, draft, previous);
    const reopened = await load(db);
    expect(reopened).toEqual(draft);
    expect(restore(backup(reopened))).toEqual(draft);
    expect(JSON.parse(backup(reopened)).version).toBe(6);
    expect(toCsv(reopened)).toBe(toCsv(legacy));
    expect(reopened.ledger).toEqual(previous.ledger);
    expect(reopened.corrections).toEqual(previous.corrections);
    expect(reopened.savings_log).toEqual(previous.savings_log);

    const invalid = { ...draft, prefs: { ...draft.prefs, launchPage: 'Data' } };
    await expect(save(db, invalid, reopened)).rejects.toThrow('Invalid preferences');
    expect(() => restore(JSON.stringify({ ...JSON.parse(backup(reopened)), data: invalid }))).toThrow('Invalid preferences');
    expect(await load(db)).toEqual(reopened);
  } finally {
    sqlite.close();
  }
});
