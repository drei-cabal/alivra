import { empty, entry, decode, Rule } from '../src/ledger/model';
import { parseAmount } from '../src/ledger/money';
import { advance, range } from '../src/ledger/calendar';
import {
  balance,
  recentEntries,
  hasDue,
  report,
  spent,
  saved,
  outstanding,
  validate,
  nextDue,
  post,
  postDue,
} from '../src/ledger/finance';
import { backup, restore, toCsv, fromCsv } from '../src/ledger/exchange';
import { schema } from '../src/ledger/schema';
import { migration2, save, load } from '../src/ledger/storage';
import type { SQLiteDatabase } from 'expo-sqlite';

const day = '2024-02-29';
function sample() {
  const d = empty();
  d.accounts.push(
    { id: 1, name: 'Cash', archived: 0, type: 'Cash', color: '#AC4866', icon: 'wallet' },
    { id: 2, name: 'Bank', archived: 0, type: 'Bank', color: '#327565', icon: 'bank' },
  );
  d.categories.push({
    id: 1,
    name: 'Food',
    type: 'expense',
    position: 1,
    parent_id: null,
    archived: 0,
    color: '#327565',
    icon: 'food',
  });
  d.categories.push({ ...d.categories[0]!, id: 2, name: 'Lunch', parent_id: 1 });
  d.ledger.push(
    entry({ id: 1, account_id: 1, kind: 'income', centavos: 10000, day: '2024-01-31' }),
    entry({
      id: 2,
      account_id: 1,
      kind: 'expense',
      centavos: 350,
      day,
      category_id: 2,
      note: '=cmd, "meal"\nsecond line',
    }),
    entry({ id: 3, account_id: 1, kind: 'transfer', centavos: 3000, day, destination_id: 2 }),
  );
  return d;
}
it('parses centavos exactly and rejects malformed amounts', () => {
  expect(parseAmount('123.04')).toBe(12304);
  expect(parseAmount('-0.09', true)).toBe(-9);
  for (const v of ['-3', '0', '1e3', '1.112', '2,000', '5.7x', '90071992547409.92'])
    expect(() => parseAmount(v)).toThrow();
});
it('separates cash, principal, savings, and activity across accounts and dates', () => {
  const d = sample();
  d.goals.push({ id: 1, name: 'Fund', deadline: null, target: 7000 });
  d.allocations.push({ id: 1, goal_id: 1, account_id: 2, centavos: 1000, day });
  d.debts.push({ id: 1, name: 'Relative', side: 'borrow', due: null });
  d.ledger.push(
    entry({ id: 4, kind: 'borrow', account_id: 1, centavos: 400, day, debt_id: 1 }),
    entry({ id: 5, kind: 'repay', account_id: 2, centavos: 150, day, debt_id: 1 }),
  );
  validate(d);
  expect(saved(d, 1, day)).toBe(1000);
  expect(outstanding(d, 1, day)).toBe(250);
  expect(balance(d, '2024-02-28')).toBe(10000);
  expect(balance(d, day)).toBe(9900);
  expect(balance(d, day, 2)).toBe(2850);
  expect(report(d, '2024-02-01', day)).toMatchObject({ net: -350, income: 0, expense: 350 });
  expect(report(d, '2024-02-01', day, 2).net).toBe(0);
  d.ledger[4]!.centavos = 401;
  expect(() => validate(d)).toThrow(/exceeds/);
});
it('uses Monday weeks, month boundaries, custom periods and child categories', () => {
  const d = sample();
  expect(range('week', '2025-01-01')).toEqual(['2024-12-30', '2025-01-05']);
  expect(range('month', day)).toEqual(['2024-02-01', day]);
  const b = {
    id: 1,
    name: 'Meals',
    period: 'week' as const,
    start: null,
    end: null,
    category_id: 1,
    limit_amount: 200,
  };
  expect(spent(d, b, day)).toBe(350);
  expect(spent(d, { ...b, period: 'month' }, '2024-03-01')).toBe(0);
  expect(spent(d, { ...b, period: 'custom', start: day, end: day }, '2024-03-01')).toBe(350);
});
it('anchors monthly and leap schedules and never reposts deleted events', () => {
  expect(advance(day, 'year', 1)).toBe('2025-02-28');
  expect(advance(day, 'year', 4)).toBe('2028-02-29');
  const d = sample();
  const r: Rule = {
    id: 1,
    start: '2024-01-31',
    kind: 'expense',
    account_id: 1,
    centavos: 200,
    category_id: null,
    note: 'Rent',
    tags: '',
    unit: 'month',
    step: 1,
    paused: 0,
  };
  d.rules.push(r);
  expect(hasDue(d, day)).toBe(false);
  postDue(d, day);
  expect(d.occurrences).toHaveLength(0);
  post(d, r, r.start);
  expect(() => post(d, r, r.start)).toThrow();
  d.ledger.pop();
  expect(nextDue(d, r)).toBe(day);
  d.prefs.auto = true;
  expect(hasDue(d, day)).toBe(true);
  d.accounts[0]!.archived = 1;
  expect(hasDue(d, day)).toBe(false);
  d.accounts[0]!.archived = 0;
  postDue(d, day);
  postDue(d, day);
  expect(hasDue(d, day)).toBe(false);
  expect(nextDue(d, r)).toBe('2024-03-31');
  expect(d.occurrences).toHaveLength(2);
  r.paused = 1;
  expect(hasDue(d, '2025-01-01')).toBe(false);
  postDue(d, '2025-01-01');
  expect(d.occurrences).toHaveLength(2);
  expect(restore(backup(d))).toEqual(d);
});
it('keeps only the five latest entries in date and ID order without mutating history', () => {
  const d = sample();
  expect(recentEntries(d, '2024-01-01')).toEqual([]);
  for (const id of [9, 6, 5, 4, 7, 8])
    d.ledger.push(entry({ id, account_id: 1, kind: 'income', centavos: id, day: id === 9 ? '2024-03-01' : day }));
  expect(recentEntries(d, day).map((e) => e.id)).toEqual([8, 7, 6, 5, 4]);
  expect(d.ledger.map((e) => e.id)).toEqual([1, 2, 3, 9, 6, 5, 4, 7, 8]);
});

it('validates interleaved repayments against the correct principal on a large ledger', () => {
  const d = sample();
  for (let i = 1; i <= 500; i++) {
    d.debts.push({ id: i, side: 'borrow', name: 'Test ' + i, due: null });
    d.ledger.push(entry({ id: i + 3, day, account_id: 1, kind: 'borrow', centavos: 100, debt_id: i }));
  }
  for (let i = 1; i <= 9500; i++)
    d.ledger.push(entry({ id: 503 + i, day, account_id: 2, kind: 'repay', centavos: 5, debt_id: 1 + (i % 500) }));
  validate(d);
  expect(balance(d, day)).toBe(12150);
  expect(outstanding(d, 1, day)).toBe(5);
  expect(report(d, day, day).net).toBe(-350);
  d.ledger[503]!.centavos = 11;
  expect(() => validate(d)).toThrow(/exceeds/);
});
it('round trips CSV quotes, newlines, formulas and rejects invalid batches', () => {
  const d = sample(),
    blank = sample();
  blank.ledger = [];
  expect(fromCsv(blank, toCsv(d))).toEqual(d);
  expect(() => fromCsv(blank, toCsv(d).replace('2024-02-29', '2023-02-29'))).toThrow();
  expect(blank.ledger).toHaveLength(0);
  expect(() => restore(backup(d).replace('"version":2', '"version":99'))).toThrow();
  d.ledger[0]!.account_id = 90;
  expect(() => restore(backup(d))).toThrow();
});
it('accepts mixed CSV row endings and preserves CRLF inside a quoted note', () => {
  const d = sample();
  d.ledger[1]!.note = 'Lunch, "shared"\r\nSecond line';
  const csv = toCsv(d).replace('\r\n', '\n') + '\r\n';
  expect(fromCsv({ ...d, ledger: [] }, csv)).toEqual(d);
});
it('migrates v1 without loss and restores atomically on real SQLite', async () => {
  const sqlite = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  const db = {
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
  try {
    sqlite.exec(
      schema +
        "INSERT INTO accounts(name) VALUES('Before'); INSERT INTO ledger(account_id,kind,day,centavos) VALUES(1,'income','2023-01-01',12);" +
        migration2,
    );
    const old = await load(db);
    expect(balance(old, day)).toBe(12);
    sqlite.exec(
      "CREATE TRIGGER fail BEFORE INSERT ON ledger BEGIN SELECT RAISE(ABORT,'test failure'); END",
    );
    await expect(save(db, sample())).rejects.toThrow(/test failure/);
    expect(await load(db)).toEqual(old);
    sqlite.exec('DROP TRIGGER fail');
    const fresh = await save(db, restore(backup(sample())));
    expect(await load(db)).toEqual(fresh);
    const edited = decode(fresh);
    edited.ledger.splice(2, 1);
    edited.prefs.lock = true;
    edited.prefs.hidden = true;
    edited.prefs.tabs.reverse();
    edited.prefs.widgets.reverse();
    edited.prefs.disabled = ['Upcoming'];
    await save(db, edited, fresh);
    expect(await load(db)).toEqual(edited);
    const copy = backup(edited);
    await save(db, empty());
    expect(await load(db)).toEqual(empty());
    await save(db, restore(copy));
    expect(await load(db)).toEqual(edited);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toHaveLength(0);
  } finally {
    sqlite.close();
  }
});

it('rejects broken backups, duplicate IDs and unsafe aggregate totals', () => {
  const d = sample();
  d.ledger[0]!.centavos = Number.MAX_SAFE_INTEGER;
  expect(() => restore(backup(d))).toThrow(/exact centavo/);
  d.ledger[0]!.centavos = 1000;
  d.accounts.push(d.accounts[0]!);
  expect(() => restore(backup(d))).toThrow(/Duplicate/);
  d.accounts.pop();
  d.categories[0]!.parent_id = 2;
  expect(() => restore(backup(d))).toThrow(/parent/);
  d.categories[0]!.parent_id = null;
  d.ledger[2]!.destination_id = 1;
  expect(() => restore(backup(d))).toThrow(/different/);
});

it('keeps lending and collections out of income and preserves archived reports', () => {
  const d = sample();
  d.debts.push({id:1, name:'Sample', side:'lend',due:'2024-03-01'});
  d.ledger.push(entry({id:4,day,account_id:2,kind:'lend',debt_id:1,centavos:2700}));
  d.ledger.push(entry({id:5,day:'2024-03-01',account_id:1,kind:'collect',debt_id:1,centavos:2000}));
  d.accounts[1]!.archived=1;
  validate(d);
  expect(balance(d,day,2)).toBe(300);
  expect(outstanding(d,1,day)).toBe(2700);
  expect(outstanding(d,1,'2024-03-01')).toBe(700);
  expect(report(d,'2024-03-01','2024-03-01').income).toBe(0);
  d.ledger[4]!.day='2024-01-01';
  expect(()=>validate(d)).toThrow(/repayment/);
});
