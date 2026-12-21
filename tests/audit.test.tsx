import {
  cartTotal,
  checkout,
  deliveryReminder,
  parcelPayments,
  parcelRemaining,
  payParcel,
  removeItem,
  saveItem,
  saveParcel,
  startCart,
  undoItem,
} from '../src/ledger/commerce';
import { migration4, migration5 } from '../src/ledger/storage';
import { historyRows, logCorrections } from '../src/ledger/history';
import { validateChange } from '../src/ledger/balances';
import { spent } from '../src/ledger/finance';
import { Data, decode, empty, entry } from '../src/ledger/model';
import { initial, apply, removeRecord, Editor } from '../src/ledger/actions';
import { checkBalances, position, balanceWarnings, deleteAccount } from '../src/ledger/balances';
import { report, validate, saved, loanTotals, outstanding, postDue } from '../src/ledger/finance';
import { savingsHistory } from '../src/ledger/savings';
import { backup, restore, fromCsv, toCsv } from '../src/ledger/exchange';
import { schema, summarySql } from '../src/ledger/schema';
import { save, load, migration2, migration3 } from '../src/ledger/storage';
import { initialize } from '../src/ledger/database';
import type { SQLiteDatabase } from 'expo-sqlite';

const day = '2026-02-28',
  first = '2026-02-01',
  future = '2026-03-01';
function cash() {
  const d = empty();
  for (const name of ['Wallet', 'Bank'])
    command(d, { table: 'accounts' }, { name, amount: name === 'Wallet' ? '100' : '', day: first });
  return d;
}
function command(d: Data, e: Editor, values: Record<string, string>) {
  apply(d, e, { ...initial(d, e, day), ...values }, day);
}
function existingExternal(d: Data, side: 'borrow' | 'lend', centavos: number) {
  const id = d.debts.length + 1;
  d.debts.push({ id, name: 'Legacy', side, due: null, provider: null });
  d.ledger.push(entry({ id: d.ledger.length + 1, day, centavos, kind: side, account_id: null, debt_id: id }));
}
function reserve() {
  const d = cash();
  command(d, { table: 'goals' }, { name: 'Trip', amount: '200' });
  command(d, { table: 'allocations', link: 1 }, { amount: '70' });
  return d;
}
function check(base: Data, d: Data) {
  validate(d);
  checkBalances(base, d);
}

it.each(['borrow', 'lend'] as const)('posts %s in the correct direction and reverses both legs', (side) => {
  const d = cash();
  command(d, { table: 'debts' }, { side, name: 'Test', amount: '80', account_id: '1' });
  check(cash(), d);
  const borrow = side === 'borrow';
  expect(position(d, day).actual).toBe(borrow ? 18000 : 2000);
  const payment = { table: 'ledger', link: 1 } as const;
  expect(initial(d, payment, day).account_id).toBe('1');
  command(d, payment, { amount: '10', account_id: '' });
  expect(position(d, day).actual).toBe(borrow ? 18000 : 2000);
  command(d, payment, { amount: '15' });
  check(cash(), d);
  expect(position(d, day).actual).toBe(borrow ? 16500 : 3500);
  expect(loanTotals(d, day)).toMatchObject({ debts: borrow ? 5500 : 0, receivables: borrow ? 0 : 5500 });
  expect(report(d, first, day)).toMatchObject({ income: 0, expense: 0, net: 0 });
  const before = decode(d);
  command(d, { table: 'ledger', id: 4 }, { account_id: '2' });
  if (borrow) expect(() => check(before, d)).toThrow(/empty/);
  else {
    check(before, d);
    expect(position(d, day).cash.get(2)).toBe(1500);
  }
  removeRecord(d, { table: 'ledger', id: 4 });
  expect(outstanding(d, 1, day)).toBe(7000);
  removeRecord(d, { table: 'debts', id: 1 });
  check(before, d);
  expect(position(d, day).actual).toBe(10000);
  expect(d.ledger).toHaveLength(1);
});
it.each(['borrow', 'lend'] as const)('rejects malformed %s and excessive or early payment', (side) => {
  const d = cash();
  command(d, { table: 'debts' }, { side, name: 'Test', amount: '50', account_id: '2' });
  if (side === 'lend') expect(() => check(cash(), d)).toThrow(/empty/);
  else check(cash(), d);
  const duplicate = decode(d);
  duplicate.ledger.push({ ...duplicate.ledger[1]!, id: 3 });
  expect(() => validate(duplicate)).toThrow(/principal/);
  command(d, { table: 'ledger', link: 1 }, { amount: '50.01', account_id: '' });
  expect(() => validate(d)).toThrow(/exceeds/);
  command(d, { table: 'ledger', id: 3 }, { amount: '10', day: first });
  expect(() => validate(d)).toThrow(/date/);
});
it('accepts incoming principal into an empty or over-reserved account, protects debt funding on reversal', () => {
  const d = reserve();
  d.allocations[0]!.centavos = 12000;
  const repaired = decode(d);
  command(repaired, { table: 'debts' }, { side: 'borrow', name: 'Repair', amount: '10', account_id: '1' });
  check(d, repaired);
  expect(position(repaired, day).available).toBe(-1000);
  expect(balanceWarnings(repaired).get(1)).toMatch(/Savings exceed/);
  expect(() => check(repaired, d)).toThrow(/available/);
  const old = decode(repaired);
  existingExternal(repaired, 'lend', 7000);
  command(repaired, { table: 'ledger', link: 2 }, { account_id: '1', amount: '30' });
  check(old, repaired);
  expect(position(repaired, day).available).toBe(2000);
  expect(balanceWarnings(repaired).size).toBe(0);
});
it.each(['expense', 'transfer', 'adjustment', 'lend', 'repay'] as const)(
  'cannot spend reserved cash on %s',
  (kind) => {
    const d = reserve(),
      draft = decode(d);
    if (kind === 'lend')
      command(draft, { table: 'debts' }, { name: 'Lent', amount: '30.01', side: kind, account_id: '1' });
    else if (kind === 'repay') {
      existingExternal(draft, 'borrow', 4000);
      command(draft, { table: 'ledger', link: 1 }, { account_id: '1', amount: '30.01' });
    } else
      command(
        draft,
        { table: 'ledger' },
        { kind, amount: kind === 'adjustment' ? '-30.01' : '30.01', destination_id: '2' },
      );
    expect(() => check(d, draft)).toThrow(/available/);
    draft.ledger.at(-1)!.centavos = kind === 'adjustment' ? -3000 : 3000;
    check(d, draft);
    expect(position(draft, day).available).toBe(kind === 'transfer' ? 3000 : 0);
    expect(saved(draft, 1, day)).toBe(7000);
  },
);
it('checks release dates, account, goal and reversal against later spending', () => {
  const d = reserve(),
    draft = decode(d);
  const withdrawal = { table: 'allocations', link: 1, withdraw: true } as const;
  command(draft, withdrawal, { amount: '20' });
  check(d, draft);
  expect(position(draft, day)).toMatchObject({ actual: 10000, held: 5000, available: 5000 });
  expect(report(draft, first, day).expense).toBe(0);
  for (const patch of [{ centavos: -7001 }, { day: first }, { account_id: 2 }, { goal_id: 2 }]) {
    const invalid = decode(draft);
    invalid.goals.push({ ...invalid.goals[0]!, id: 2 });
    Object.assign(invalid.allocations[1]!, patch);
    expect(() => check(d, invalid)).toThrow(/Withdrawal/);
  }
  command(draft, { table: 'ledger' }, { kind: 'expense', amount: '50', day: future });
  check(d, draft);
  const reversed = decode(draft);
  removeRecord(reversed, { table: 'allocations', id: 2 });
  expect(() => check(draft, reversed)).toThrow(/2026-03-01/);
  const moved = decode(draft);
  moved.ledger[0]!.day = future;
  expect(() => check(draft, moved)).toThrow(/2026-02-28/);
  const closed = decode(draft);
  deleteAccount(closed, 1, day);
  check(draft, closed);
  expect(saved(closed, 1, day)).toBe(0);
  expect(closed.ledger).toEqual(draft.ledger);
});
it('rejects CSV and scheduled charges against protected cash without changing the source', () => {
  const d = reserve(),
    csv = cash();
  csv.ledger = [entry({ id: 1, kind: 'expense', account_id: 1, day, centavos: 3001 })];
  const original = backup(d);
  expect(() => fromCsv(d, toCsv(csv))).toThrow(/available/);
  const due = decode(d);
  due.prefs.auto = true;
  due.rules.push({
    id: 1,
    start: day,
    unit: 'month',
    step: 1,
    paused: 0,
    category_id: null,
    kind: 'expense',
    centavos: 3001,
    account_id: 1,
    note: '',
    tags: '',
  });
  postDue(due, day);
  expect(() => check(d, due)).toThrow(/available/);
  expect(backup(d)).toBe(original);
});
function database() {
  const db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  const adapter = {
    execAsync: async (sql: string) => db.exec(sql),
    getFirstAsync: async (sql: string) => db.prepare(sql).get(),
    getAllAsync: async (sql: string) => db.prepare(sql).all(),
    runAsync: async (sql: string, args: any) => db.prepare(sql).run(...(Array.isArray(args) ? args : [args])),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      db.exec('BEGIN');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  return { db, adapter };
}
it('migrates existing positive savings and preserves legacy shortfalls without inventing events', async () => {
  const { db, adapter } = database();
  try {
    db.exec(
      schema +
        migration2 +
        migration3 +
        `
    INSERT INTO accounts(name) VALUES('Wallet');
    INSERT INTO goals(name,target) VALUES('House',5000);
    INSERT INTO allocations VALUES(1,1,1,1500,'2026-02-01');
    INSERT INTO ledger(kind,account_id,day,centavos) VALUES('income',1,'2026-02-01',1000);
  `,
    );
    await initialize(adapter);
    await initialize(adapter);
    const original = await load(adapter);
    expect(original.savings_log).toEqual([]);
    expect(position(original, day).available).toBe(-500);
    const legacy = JSON.parse(backup(original));
    delete legacy.data.savings_log;
    legacy.version = 3;
    expect(restore(JSON.stringify(legacy))).toEqual(original);
    const repaired = decode(original);
    command(repaired, { table: 'allocations', link: 1, withdraw: true }, { amount: '5' });
    command(repaired, { table: 'goals', id: 1 }, { name: 'Home' });
    db.exec(
      "CREATE TRIGGER fail_log BEFORE INSERT ON savings_log BEGIN SELECT RAISE(ABORT,'history fault'); END",
    );
    await expect(save(adapter, repaired, original)).rejects.toThrow(/history fault/);
    expect(await load(adapter)).toEqual(original);
    db.exec('DROP TRIGGER fail_log');
    const result = await save(adapter, repaired, original);
    expect(position(result, day).available).toBe(0);
    expect(db.prepare(summarySql).get(day)).toMatchObject({ balance: 1000, income: 1000, expenses: 0 });
    expect(await load(adapter)).toEqual(result);
    const deleted = decode(result);
    removeRecord(deleted, { table: 'goals', id: 1 }, future);
    expect(saved(deleted, 1, day)).toBe(1000);
    expect(saved(deleted, 1, future)).toBe(0);
    const final = await save(adapter, deleted, result);
    expect(savingsHistory(final).map((row) => row.label)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Goal deleted/),
        expect.stringMatching(/Withdrawal/),
        expect.stringMatching(/Contribution/),
      ]),
    );
    expect(restore(backup(final))).toEqual(await load(adapter));
    const boundary = decode(result);
    boundary.savings_log[0]!.id = Number.MAX_SAFE_INTEGER;
    const existing = await save(adapter, boundary);
    const changed = decode(existing);
    changed.goals[0]!.target++;
    await expect(save(adapter, changed, existing)).rejects.toThrow(/history ID/);
    expect(await load(adapter)).toEqual(existing);
    expect(db.prepare('PRAGMA integrity_check').get()?.integrity_check).toBe('ok');
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});
it('defaults to the original account and requires a deliberate choice after deletion', () => {
  const d = cash();
  command(d, { table: 'debts' }, { side: 'borrow', name: 'Test', amount: '50', account_id: '1' });
  deleteAccount(d, 1, day);
  const e = { table: 'ledger', link: 1 } as const;
  expect(() => command(d, e, { amount: '10' })).toThrow(/Select a payment account/);
  command(d, e, { amount: '10', account_id: '' });
  expect(outstanding(d, 1, day)).toBe(4000);
  expect(position(d, day).actual).toBe(0);
});
it('cannot reverse funding after the recipient used a transfer for a goal', () => {
  const d = reserve();
  command(d, { table: 'ledger' }, { kind: 'transfer', account_id: '1', destination_id: '2', amount: '25' });
  command(d, { table: 'allocations', link: 1 }, { amount: '25', account_id: '2' });
  check(cash(), d);
  expect(position(d, day)).toMatchObject({ actual: 10000, held: 9500, available: 500 });
  const reversed = decode(d);
  removeRecord(reversed, { table: 'ledger', id: 2 });
  expect(() => check(d, reversed)).toThrow(/available/);
  const released = decode(d);
  command(released, { table: 'allocations', link: 1, withdraw: true }, { account_id: '2', amount: '25' });
  removeRecord(released, { table: 'ledger', id: 2 });
  check(d, released);
  expect(position(released, day)).toMatchObject({ actual: 10000, available: 3000 });
});
it('preserves the last centavo at the safe integer boundary and flags unrepresentable totals', () => {
  const d = cash();
  d.ledger[0]!.centavos = Number.MAX_SAFE_INTEGER;
  command(d, { table: 'goals' }, { name: 'Bound', amount: '9' });
  command(d, { table: 'allocations', link: 1 }, { amount: '90071992547409.90' });
  check(cash(), d);
  expect(position(d, day).available).toBe(1);
  for (let i = 0; i < 2; i++) existingExternal(d, 'borrow', Number.MAX_SAFE_INTEGER);
  validate(d);
  expect(loanTotals(d, day).debts).toBeNull();
  expect(position(d, day).available).toBe(1);
  const invalid = decode(d);
  command(invalid, { table: 'ledger' }, { amount: '0.02' });
  expect(() => check(d, invalid)).toThrow(/available/);
});
it('independently reconciles each source and destination over a sequence of edits', () => {
  const d = reserve();
  for (const [kind, amount, account_id, destination_id] of [
    ['income', '12.34', '2', ''],
    ['expense', '1.23', '1', ''],
    ['transfer', '5.55', '1', '2'],
    ['adjustment', '-0.01', '2', ''],
  ] as const)
    command(d, { table: 'ledger' }, { kind, amount, account_id, destination_id });
  const base = decode(d);
  check(cash(), base);
  expect(position(d, day).cash).toEqual(
    new Map([
      [1, 9322],
      [2, 1788],
    ]),
  );
  command(d, { table: 'ledger', id: 4 }, { account_id: '2', destination_id: '1', amount: '8.01' });
  check(base, d);
  expect(position(d, day).cash).toEqual(
    new Map([
      [1, 10678],
      [2, 432],
    ]),
  );
  expect(position(d, day).available).toBe(4110);
  expect(report(d, day, day)).toMatchObject({ income: 1234, expense: 123, net: 1111 });
  expect(position(d, first)).toMatchObject({ actual: 10000, available: 10000 });
});
it('keeps an archived funding account closed to new reservations but permits a legacy release', () => {
  const old = reserve();
  const archived = decode(old);
  archived.accounts[0]!.archived = 1;
  const closed = decode(archived);
  command(closed, { table: 'allocations', link: 1, withdraw: true }, { amount: '70' });
  check(archived, closed);
  expect(() => check(closed, archived)).toThrow(/deleted account/);
  expect(savingsHistory(closed).every((row) => 'locked' in row && row.locked)).toBe(true);
});
it('opens legacy individually safe reserves even when their combined sum is outside exact range', () => {
  const d = reserve();
  d.goals.push({ ...d.goals[0]!, id: 2 });
  d.allocations[0]!.centavos = Number.MAX_SAFE_INTEGER;
  d.allocations.push({ id: 2, goal_id: 2, account_id: 2, day, centavos: 1 });
  const legacy = JSON.parse(backup(d));
  legacy.version = 3;
  delete legacy.data.savings_log;
  const loaded = restore(JSON.stringify(legacy));
  expect(position(loaded, day)).toMatchObject({ actual: 10000, held: null, available: null });
  expect(saved(loaded, 1, day)).toBe(Number.MAX_SAFE_INTEGER);
  expect(balanceWarnings(loaded).size).toBe(2);
});
function purchase() {
  const d = reserve();
  d.categories.push({
    id: 1,
    name: 'House',
    type: 'expense',
    parent_id: null,
    position: 1,
    archived: 0,
    color: '#327565',
    icon: 'home',
  });
  command(
    d,
    { table: 'debts', payLater: true },
    { name: 'Lamp', provider: 'Flex', amount: '60', due: '2026-03-05', category_id: '1' },
  );
  return d;
}
it('counts a purchase on its date exactly once across budgets, totals and trends', () => {
  const d = purchase();
  validateChange(reserve(), d);
  expect(loanTotals(d, first).payLater).toBe(0);
  expect(loanTotals(d, day)).toMatchObject({ debts: 0, receivables: 0, payLater: 6000 });
  expect(position(d, day)).toMatchObject({ actual: 10000, available: 3000 });
  command(d, { table: 'ledger', link: 1 }, { account_id: '1', amount: '30', day: future });
  validateChange(purchase(), d);
  expect(report(d, day, future)).toMatchObject({
    income: 0,
    expense: 6000,
    net: -6000,
    groups: [[1, 6000]],
    trend: [['2026-02', -6000]],
  });
  expect(report(d, day, future, 1).expense).toBe(0);
  expect(report(d, future, future).expense).toBe(0);
  const budget = {
    id: 1,
    name: 'House',
    period: 'month' as const,
    category_id: 1,
    limit_amount: 7000,
    start: null,
    end: null,
  };
  expect(spent(d, budget, day)).toBe(6000);
  expect(spent(d, budget, future)).toBe(0);
  expect(position(d, future)).toMatchObject({ actual: 7000, available: 0 });
  expect(loanTotals(d, future).payLater).toBe(3000);
  expect(historyRows(d).filter((x) => x.debt_id === 1)).toHaveLength(2);
  expect(restore(backup(d))).toEqual(d);
});
it('rejects missing, empty, overdrawn, early or excessive PayLater payments and invalid purchases', () => {
  const d = purchase();
  const e = { table: 'ledger', link: 1 } as const;
  expect(() => command(d, e, { amount: '20' })).toThrow(/account/);
  for (const [patch, error] of [
    [{ account_id: '' }, /account/],
    [{ account_id: '2' }, /empty/],
    [{ amount: '30.01' }, /available/],
    [{ day: first }, /date/],
    [{ amount: '60.01' }, /outstanding/],
  ] as const) {
    const draft = decode(d);
    command(draft, e, { account_id: '1', amount: '20', ...patch });
    expect(() => validateChange(d, draft)).toThrow(error);
  }
  for (const values of [
    { provider: '', due: future },
    { provider: 'Flex', due: '' },
  ]) {
    expect(() =>
      command(d, { table: 'debts', payLater: true }, { name: 'Lamp', amount: '1', ...values }),
    ).toThrow();
  }
  const malformed = decode(d);
  malformed.ledger[1]!.account_id = 1;
  expect(() => validate(malformed)).toThrow(/deposit/);
  expect(historyRows(d).length).toBe(3);
});
it('supports PayLater corrections, reversal, settlement and atomic history on real SQLite', async () => {
  const { db, adapter } = database();
  try {
    await initialize(adapter);
    const base = await save(adapter, reserve());
    const start = await save(adapter, purchase(), base);
    const draft = decode(start);
    command(draft, { table: 'ledger', link: 1 }, { account_id: '1', amount: '20' });
    const paid = await save(adapter, draft, start);
    expect(db.prepare(summarySql).get(day)).toMatchObject({ balance: 8000, expenses: 6000, income: 0 });
    const tooSmall = decode(paid);
    command(tooSmall, { table: 'debts', id: 1 }, { amount: '19.99' });
    await expect(save(adapter, tooSmall, paid)).rejects.toThrow(/outstanding/);
    expect(await load(adapter)).toEqual(paid);
    const edit = decode(paid);
    command(edit, { table: 'ledger', id: 3 }, { amount: '30' });
    db.exec(
      "CREATE TRIGGER fail_post BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT,'payment fault'); END",
    );
    await expect(save(adapter, edit, paid)).rejects.toThrow(/payment fault/);
    expect(await load(adapter)).toEqual(paid);
    db.exec('DROP TRIGGER fail_post');
    const updated = await save(adapter, edit, paid);
    expect(updated.corrections).toHaveLength(1);
    expect(updated.corrections[0]).toMatchObject({ centavos: 2000, updated: 3000 });
    const repeat = await save(adapter, updated, updated);
    expect(repeat.corrections).toHaveLength(1);
    expect(await load(adapter)).toEqual(repeat);
    const settled = decode(updated);
    command(settled, { table: 'debts', id: 1 }, { amount: '30' });
    const final = await save(adapter, settled, updated);
    expect(loanTotals(final, day).payLater).toBe(0);
    const undo = decode(final);
    removeRecord(undo, { table: 'ledger', id: 3 });
    const reversed = await save(adapter, undo, final);
    expect(position(reversed, day).actual).toBe(10000);
    expect(outstanding(reversed, 1, day)).toBe(3000);
    expect(reversed.corrections).toHaveLength(3);
    expect(restore(backup(reversed))).toEqual(await load(adapter));
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});
it.each(['borrow', 'lend'] as const)(
  'requires linked new %s while preserving external v4 principal',
  (side) => {
    const d = cash();
    expect(() => command(d, { table: 'debts' }, { side, name: 'New', amount: '15' })).toThrow(/account/);
    const legacy = decode(d);
    existingExternal(legacy, side, 1500);
    expect(() => validateChange(d, legacy)).toThrow(/account/);
    const json = JSON.parse(backup(legacy));
    json.version = 4;
    delete json.data.corrections;
    delete json.data.debts[0].provider;
    const loaded = restore(JSON.stringify(json));
    const updated = decode(loaded);
    command(updated, { table: 'debts', id: 1 }, { name: 'Old' });
    validateChange(loaded, updated);
    expect(position(updated, day).actual).toBe(10000);
    expect(outstanding(updated, 1, day)).toBe(1500);
  },
);
it('records exactly one activity per corrected or removed savings entry', () => {
  const d = reserve(),
    edit = decode(d);
  command(edit, { table: 'allocations', id: 1 }, { amount: '50' });
  logCorrections(d, edit, day);
  expect(historyRows(edit).filter((x) => x.kind === 'correction')).toHaveLength(1);
  expect(saved(edit, 1, day)).toBe(5000);
  const removed = decode(edit);
  removeRecord(removed, { table: 'allocations', id: 1 });
  logCorrections(edit, removed, day);
  expect(historyRows(removed).filter((x) => x.kind === 'correction')).toHaveLength(2);
  expect(position(removed, day).available).toBe(10000);
});
it('round trips PayLater CSV with identity checks and rejects duplicate purchase IDs', () => {
  const source = purchase();
  source.debts[0]!.provider = '=example';
  command(source, { table: 'ledger', link: 1 }, { account_id: '1', amount: '10' });
  const rows = toCsv(source);
  const blank = decode(source);
  blank.debts = [];
  blank.ledger = [];
  const imported = fromCsv(blank, rows);
  expect(imported).toEqual(source);
  expect(() => fromCsv(source, rows)).toThrow(/already in use/);
  expect(() => fromCsv(blank, rows.replace('Lamp', 'Other'))).toThrow(/do not match/);
});

const order = {
  name: 'Lamp',
  platform: 'Shop',
  expected: future,
  status: 'Ordered' as const,
  prepaid: 0 as const,
  debt_id: null,
  centavos: 6000,
};

it('shares one PayLater obligation across screens and caps future settlements', () => {
  const d = purchase();
  saveParcel(d, { ...order, debt_id: 1 });
  const p = d.parcels[0]!;
  expect(deliveryReminder(p, day)).toBe('Expected tomorrow');
  expect(deliveryReminder(p, future)).toBe('Expected today');
  expect(deliveryReminder(p, '2026-03-02')).toMatch(/overdue/);
  payParcel(d, 1, 1, null, 2000, day, 6000);
  expect(() => payParcel(d, 1, 1, null, 2000, day, 6000)).toThrow(/changed/);
  command(d, { table: 'ledger', link: 1 }, { account_id: '1', day: future, amount: '10' });
  validateChange(purchase(), d);
  expect(parcelRemaining(d, p, day)).toBe(4000);
  expect(parcelRemaining(d, p)).toBe(3000);
  expect(parcelPayments(d, p)).toHaveLength(2);
  expect(outstanding(d, 1, future)).toBe(3000);
  expect(position(d, day).available).toBe(1000);
  expect(report(d, first, future).expense).toBe(6000);
  expect(() => saveParcel(d, order, 1)).toThrow(/payment/);
  const corrected = decode(d);
  command(corrected, { table: 'debts', id: 1 }, { amount: '51.50' });
  validateChange(d, corrected);
  expect(parcelRemaining(corrected, corrected.parcels[0]!, day)).toBe(3150);
  expect(report(corrected, first, future).expense).toBe(5150);
  const duplicate = decode(d);
  saveParcel(duplicate, { ...order, debt_id: 1 });
  expect(() => restore(backup(duplicate))).toThrow(/already has/);
  const orphan = decode(d);
  removeRecord(orphan, { table: 'debts', id: 1 });
  expect(() => validate(orphan)).toThrow(/linked/);
  const upcoming = purchase();
  upcoming.ledger.find((e) => e.kind === 'purchase')!.day = future;
  saveParcel(upcoming, { ...order, debt_id: 1 });
  expect(parcelRemaining(upcoming, upcoming.parcels[0]!, day)).toBe(0);
  expect(parcelRemaining(upcoming, upcoming.parcels[0]!, future)).toBe(6000);
});

it('keeps delivery and prepaid orders independent and reverses direct payments exactly once', () => {
  const d = reserve();
  saveParcel(d, { ...order, prepaid: 1 });
  expect(() => payParcel(d, 1, 1, null, 1, day, 0)).toThrow(/already paid/);
  expect(() => saveParcel(d, order, 1)).toThrow(/payment/);
  saveParcel(d, { ...order, status: 'Delivered', centavos: 3000 });
  const p = d.parcels[1]!;
  expect(deliveryReminder(p, day)).toBe('');
  expect(parcelRemaining(d, p)).toBe(3000);
  expect(() => payParcel(d, 2, 0, null, 1, day, 3000)).toThrow(/account/);
  expect(() => payParcel(d, 2, 1, null, 3001, day, 3000)).toThrow(/outstanding/);
  payParcel(d, 2, 1, null, 3000, day, 3000);
  validateChange(reserve(), d);
  expect(() => payParcel(d, 2, 1, null, 3000, day, 3000)).toThrow(/already paid/);
  expect(report(d, first, day).expense).toBe(3000);
  command(d, { table: 'ledger', id: 2 }, { amount: '29.99' });
  expect(parcelRemaining(d, p)).toBe(1);
  removeRecord(d, { table: 'ledger', id: 2 });
  expect(parcelRemaining(d, p)).toBe(3000);
  expect(position(d, day).available).toBe(3000);
});

it('keeps one undo per session and rejects unsafe totals, invalid receipts and duplicate checkout', () => {
  const d = purchase();
  const id = startCart(d, day);
  saveItem(d, id, { name: 'A', quantity: 2, centavos: 1000 });
  saveItem(d, id, { name: 'B', quantity: 3, centavos: 500 });
  removeItem(d, id, 1);
  removeItem(d, id, 2);
  undoItem(d, id);
  expect(cartTotal(d, id)).toBe(1500);
  expect(() => undoItem(d, id)).toThrow();
  expect(() => saveItem(d, id, { name: 'C', quantity: 1.1, centavos: 1 })).toThrow();
  expect(() => saveItem(d, id, { name: 'C', quantity: 2, centavos: Number.MAX_SAFE_INTEGER })).toThrow();
  expect(() => checkout(d, id, 1, 0, day, 1500)).toThrow(/category/);
  expect(() => checkout(d, id, 1, 1, day, 1501)).toThrow(/changed/);
  checkout(d, id, 1, 1, day, 1500);
  expect(() => checkout(d, id, 1, 1, day, 1500)).toThrow(/closed/);
  expect(() => removeItem(d, id, 2)).toThrow(/closed/);
  expect(historyRows(d).filter((e) => e.kind === 'expense')).toHaveLength(1);
  const invalid = decode(d);
  invalid.items[0]!.centavos++;
  expect(() => restore(backup(invalid))).toThrow(/receipt/);
  removeRecord(d, { table: 'ledger', id: d.carts[0]!.ledger_id! });
  expect(d.carts[0]!.ledger_id).toBeNull();
  expect(position(d, day).available).toBe(3000);
});

it('upgrades v5, rejects reserved spending and rolls back an interrupted checkout on SQLite', async () => {
  const { db, adapter } = database();
  try {
    db.exec(schema + migration2 + migration3 + migration4 + migration5);
    db.exec(
      "INSERT INTO accounts(name) VALUES('Wallet'); INSERT INTO ledger(account_id,kind,day,centavos) VALUES(1,'income','2026-02-01',12)",
    );
    await initialize(adapter);
    await initialize(adapter);
    const old = await load(adapter);
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(6);
    expect(position(old, day).actual).toBe(12);
    const legacy = JSON.parse(backup(old));
    legacy.version = 5;
    for (const key of ['parcels', 'items', 'carts']) delete legacy.data[key];
    delete legacy.data.ledger[0].parcel_id;
    expect(restore(JSON.stringify(legacy))).toEqual(old);
    const d = purchase();
    saveParcel(d, order);
    const id = startCart(d, day);
    saveItem(d, id, { name: 'C', quantity: 1, centavos: 3001 });
    const before = await save(adapter, d);
    const over = decode(before);
    checkout(over, id, 1, 1, day, 3001);
    await expect(save(adapter, over, before)).rejects.toThrow(/Insufficient available/);
    const direct = decode(before);
    payParcel(direct, 1, 1, null, 3001, day, 6000);
    await expect(save(adapter, direct, before)).rejects.toThrow(/Insufficient available/);
    expect(await load(adapter)).toEqual(before);
    const draft = decode(before);
    saveItem(draft, id, { name: 'C', quantity: 3, centavos: 1000 }, 1);
    checkout(draft, id, 1, 1, day, 3000);
    db.exec("CREATE TRIGGER fault BEFORE INSERT ON ledger BEGIN SELECT RAISE(ABORT,'interrupt'); END");
    await expect(save(adapter, draft, before)).rejects.toThrow(/interrupt/);
    expect(await load(adapter)).toEqual(before);
    db.exec('DROP TRIGGER fault');
    const result = await save(adapter, draft, before);
    expect(position(result, day).available).toBe(0);
    expect(restore(backup(result))).toEqual(await load(adapter));
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});
