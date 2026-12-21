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
import { checkBalances, dashboardTotal, moveAccount, deleteAccount } from '../src/ledger/balances';
import { migration2, migration3, migration4, migration5, migration6, save, load } from '../src/ledger/storage';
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
it('protects every dated balance through edits, deletion, import and future transfers', () => {
  const d = sample();
  const draft = decode(d);
  draft.ledger[0]!.centavos = 3350;
  expect(() => checkBalances(d, draft)).not.toThrow();
  draft.ledger[0]!.centavos--;
  expect(() => checkBalances(d, draft)).toThrow(/Insufficient/);
  draft.ledger[0]!.centavos = 10000;
  draft.ledger[0]!.day = '2024-03-01';
  expect(() => checkBalances(d, draft)).toThrow(/Insufficient/);
  const source = sample();
  source.ledger = [entry({ id: 4, account_id: 1, kind: 'expense', centavos: 6651, day: '2024-02-01' })];
  expect(() => fromCsv(d, toCsv(source))).toThrow(/Insufficient/);
  d.ledger.push(entry({ id: 4, account_id: 2, kind: 'expense', centavos: 3000, day: '2025-02-01' }));
  const changed = decode(d);
  changed.ledger.splice(2, 1);
  expect(() => checkBalances(d, changed)).toThrow(/Bank/);
});
it.each(['expense', 'lend', 'repay', 'transfer', 'adjustment'] as const)('blocks an excessive %s', (kind) => {
  const d = sample();
  const after = decode(d);
  after.ledger.push(
    entry({
      id: 4,
      account_id: 1,
      kind,
      centavos: kind === 'adjustment' ? -6651 : 6651,
      day,
      destination_id: kind === 'transfer' ? 2 : null,
    }),
  );
  expect(() => checkBalances(d, after)).toThrow(/Insufficient/);
});
it('identifies an empty source rather than posting an overdraft', () => {
  const before = sample();
  const draft = decode(before);
  draft.ledger.push(entry({ id: 4, account_id: 2, kind: 'expense', centavos: 1, day: '2024-02-01' }));
  expect(() => checkBalances(before, draft)).toThrow(/Bank is empty/);
});
it('rejects overdrawing a linked repayment even if the debt covers it', () => {
  const d = sample();
  d.debts.push({ id: 1, name: 'Loan', side: 'borrow', due: null });
  d.ledger.push(entry({ id: 4, account_id: 1, kind: 'borrow', debt_id: 1, centavos: 4000, day }));
  const draft = decode(d);
  draft.ledger.push(entry({ id: 5, account_id: 2, kind: 'repay', debt_id: 1, centavos: 3001, day }));
  validate(draft);
  expect(() => checkBalances(d, draft)).toThrow(/Bank/);
  draft.ledger[4]!.centavos = 3000;
  expect(() => checkBalances(d, draft)).not.toThrow();
  expect(outstanding(draft, 1, day)).toBe(1000);
  expect(balance(draft, day, 2)).toBe(0);
});
it('permits repairing legacy deficits but refuses to deepen them', () => {
  const d = sample();
  d.ledger[0]!.centavos = 2000;
  const draft = restore(backup(d));
  expect(dashboardTotal(draft, day)).toBe(1650);
  expect(() => checkBalances(d, draft)).not.toThrow();
  draft.ledger[0]!.centavos = 2100;
  expect(() => checkBalances(d, draft)).not.toThrow();
  draft.ledger[0]!.centavos = 1999;
  expect(() => checkBalances(d, draft)).toThrow();
});
it.each(['borrow', 'lend'] as const)('tracks unlinked %s and payments without moving cash', (side) => {
  const d = sample();
  d.debts.push({ id: 1, name: 'Outside', side, due: null });
  d.ledger.push(
    entry({ id: 4, kind: side, day, debt_id: 1, account_id: null, centavos: 9000 }),
    entry({
      id: 5,
      kind: side === 'borrow' ? 'repay' : 'collect',
      day,
      debt_id: 1,
      account_id: null,
      centavos: 6000,
    }),
  );
  validate(d);
  expect(outstanding(d, 1, day)).toBe(3000);
  expect(balance(d, day)).toBe(9650);
  expect(dashboardTotal(d, day)).toBe(9650);
  d.ledger[4]!.account_id = 1;
  validate(d);
  expect(balance(d, day)).toBe(side === 'borrow' ? 3650 : 15650);
  expect(outstanding(d, 1, day)).toBe(3000);
});
it('keeps membership exclusive, exclusions local, and deleted history through backup', () => {
  const d = sample();
  d.prefs.libraries = [
    { id: 1, name: 'Daily', members: [1] },
    { id: 2, name: 'Travel', members: [] },
  ];
  moveAccount(d, 1, 2);
  expect(d.prefs.libraries.map((x) => x.members)).toEqual([[], [1]]);
  d.prefs.excluded = [1];
  expect(dashboardTotal(d, day)).toBe(3000);
  expect(balance(d, day, 1)).toBe(6650);
  deleteAccount(d, 1);
  expect(d.prefs.libraries[1]?.members).toEqual([]);
  expect(restore(backup(d))).toEqual(d);
  expect(d.ledger).toEqual(sample().ledger);
  expect(dashboardTotal(d, day)).toBe(3000);
  const legacy = JSON.parse(backup(d));
  legacy.version = 2;
  delete legacy.data.prefs.accountsHidden;
  legacy.data.prefs.hidden = true;
  expect(restore(JSON.stringify(legacy)).prefs.accountsHidden).toBe(true);
  expect(dashboardTotal(restore(JSON.stringify(legacy)), day)).toBe(9650);
  d.prefs.libraries[0]!.members = [2];
  d.prefs.libraries[1]!.members = [2];
  expect(() => validate(d)).toThrow();
});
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
    d.ledger.push(
      entry({ id, account_id: 1, kind: 'income', centavos: id, day: id === 9 ? '2024-03-01' : day }),
    );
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
    d.ledger.push(
      entry({ id: 503 + i, day, account_id: 2, kind: 'repay', centavos: 5, debt_id: 1 + (i % 500) }),
    );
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
  expect(() => restore(backup(d).replace('"version":6', '"version":99'))).toThrow();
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
    sqlite.exec('UPDATE accounts SET archived=1');
    await db.withTransactionAsync(() => db.execAsync(migration3));
    await db.withTransactionAsync(() => db.execAsync(migration4));
    await db.withTransactionAsync(() => db.execAsync(migration5));
    await db.withTransactionAsync(() => db.execAsync(migration6));
    const old = await load(db);
    expect(old.accounts[0]?.archived).toBe(0);
    expect(sqlite.prepare('PRAGMA user_version').get()?.user_version).toBe(6);
    expect(() =>
      sqlite.exec("INSERT INTO ledger(kind,day,centavos) VALUES('expense','2023-02-02',10)"),
    ).toThrow();
    expect(balance(old, day)).toBe(12);
    sqlite.exec("CREATE TRIGGER fail BEFORE INSERT ON ledger BEGIN SELECT RAISE(ABORT,'test failure'); END");
    await expect(save(db, sample())).rejects.toThrow(/test failure/);
    expect(await load(db)).toEqual(old);
    sqlite.exec('DROP TRIGGER fail');
    const fresh = await save(db, restore(backup(sample())));
    expect(await load(db)).toEqual(fresh);
    const invalid = decode(fresh);
    invalid.ledger.shift();
    await expect(save(db, invalid, fresh)).rejects.toThrow(/Insufficient/);
    expect(await load(db)).toEqual(fresh);
    const scheduled = decode(fresh);
    scheduled.prefs.auto = true;
    scheduled.rules.push({
      id: 1,
      account_id: 1,
      category_id: null,
      start: day,
      unit: 'month',
      step: 1,
      kind: 'expense',
      centavos: 6651,
      note: '',
      tags: '',
      paused: 0,
    });
    postDue(scheduled, day);
    expect(scheduled.occurrences).toHaveLength(1);
    await expect(save(db, scheduled, fresh)).rejects.toThrow(/Insufficient/);
    expect(await load(db)).toEqual(fresh);
    const edited = decode(fresh);
    edited.debts.push({ id: 1, name: 'Outside', side: 'borrow', due: null, provider: null });
    edited.ledger.push(entry({ id: 4, account_id: 1, kind: 'borrow', debt_id: 1, centavos: 500, day }));
    edited.prefs.libraries.push({ id: 1, name: 'Daily', members: [1] });
    edited.prefs.excluded = [2];
    edited.ledger.splice(2, 1);
    edited.prefs.lock = true;
    edited.prefs.hidden = true;
    edited.prefs.tabs.reverse();
    edited.prefs.widgets.reverse();
    edited.prefs.disabled = ['Upcoming'];
    Object.assign(edited, await save(db, edited, fresh));
    expect(edited.corrections).toHaveLength(1);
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
  d.debts.push({ id: 1, name: 'Sample', side: 'lend', due: '2024-03-01' });
  d.ledger.push(entry({ id: 4, day, account_id: 2, kind: 'lend', debt_id: 1, centavos: 2700 }));
  d.ledger.push(
    entry({ id: 5, day: '2024-03-01', account_id: 1, kind: 'collect', debt_id: 1, centavos: 2000 }),
  );
  d.accounts[1]!.archived = 1;
  validate(d);
  expect(balance(d, day, 2)).toBe(300);
  expect(outstanding(d, 1, day)).toBe(2700);
  expect(outstanding(d, 1, '2024-03-01')).toBe(700);
  expect(report(d, '2024-03-01', '2024-03-01').income).toBe(0);
  d.ledger[4]!.day = '2024-01-01';
  expect(() => validate(d)).toThrow(/repayment/);
});
