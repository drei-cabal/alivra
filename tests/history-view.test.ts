import type { SQLiteDatabase } from 'expo-sqlite';
import { empty, entry } from '../src/ledger/model';
import { historyRows } from '../src/ledger/history';
import { eligibleHistoryKeys, historyKey, loadHistoryKeys, protectedHistoryStart, saveHistoryKeys } from '../src/ledger/historyView';
import { initialize } from '../src/ledger/database';
import { load, save } from '../src/ledger/storage';
import { backup } from '../src/ledger/exchange';

const today = '2024-03-15';
function ledger() {
  const d = empty();
  d.accounts.push({ id: 1, name: 'Test cash', type: 'Cash', icon: 'cash', color: '#327565', archived: 0 });
  d.ledger.push(
    entry({ id: 1, day: '2024-02-14', kind: 'opening', account_id: 1, centavos: 10000 }),
    entry({ id: 2, day: '2024-02-15', kind: 'expense', account_id: 1, centavos: 2000, note: 'Old' }),
    entry({ id: 3, day: '2024-02-16', kind: 'expense', account_id: 1, centavos: 100, note: 'Protected' }),
    entry({ id: 4, day: '2024-03-16', kind: 'income', account_id: 1, centavos: 1200, note: 'Future' }),
  );
  return d;
}

it('previews an inclusive date range and protects the current day and prior 29 days across leap day', () => {
  expect(protectedHistoryStart(today)).toBe('2024-02-15');
  const rows = historyRows(ledger());
  const opening = historyKey(rows[0]!);
  const hidden = new Set<string>();
  expect(eligibleHistoryKeys(rows, hidden, today, '2024-02-14', '2024-02-14')).toEqual([opening]);
  expect(eligibleHistoryKeys(rows, hidden, today, '2024-02-14', '2024-02-15')).toEqual([]);
  expect(eligibleHistoryKeys(rows, hidden, today, '2024-02-30', '2024-03-01')).toEqual([]);
  expect(eligibleHistoryKeys(rows, hidden, today, '2024-02-14', '2024-02-13')).toEqual([]);
  expect(eligibleHistoryKeys(rows, new Set([opening]), today, '2024-02-14', '2024-02-14')).toEqual([]);
});

it('persists local visibility without changing full exports and forgets marks for corrected rows or a restored ledger', async () => {
  const sqlite = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  const db = {
    execAsync: async (s: string) => sqlite.exec(s),
    getFirstAsync: async (s: string) => sqlite.prepare(s).get(),
    getAllAsync: async (s: string) => sqlite.prepare(s).all(),
    runAsync: async (s: string, p: string | never[]) => sqlite.prepare(s).run(...(Array.isArray(p) ? p : [p])),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try { await fn(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  } as unknown as SQLiteDatabase;
  try {
    await initialize(db);
    const d = await save(db, ledger());
    const initial = backup(await load(db));
    const hidden = new Set([historyKey(d.ledger[0]!)]);
    await saveHistoryKeys(db, hidden);
    expect(await loadHistoryKeys(db)).toEqual(hidden);
    expect(backup(await load(db))).toBe(initial);

    const revised = { ...d, ledger: d.ledger.map((e) => e.id === 1 ? { ...e, note: 'Corrected opening' } : e) };
    await save(db, revised, d, hidden);
    expect(await loadHistoryKeys(db)).toEqual(new Set());

    await saveHistoryKeys(db, hidden);
    await save(db, d, undefined, hidden);
    expect(await loadHistoryKeys(db)).toEqual(new Set());
    expect(backup(await load(db))).toBe(initial);
  } finally { sqlite.close(); }
});
