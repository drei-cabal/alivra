import { Data, nextId, requireThat } from './model';
import { localDay } from './calendar';

export function activeGoals(d: Data) {
  return d.goals.filter((g) => !g.closed);
}

// Closing either side releases only its remaining reserve on the closing date.
// The original contributions still determine earlier as-of reports.
export function releaseFunds(d: Data, key: 'account_id' | 'goal_id', id: number, day: string) {
  const other = key === 'account_id' ? 'goal_id' : 'account_id';
  const remaining = new Map<number, number>();
  for (const a of d.allocations)
    if (a[key] === id) {
      requireThat(a.day <= day, 'Review future savings before deleting this item.');
      remaining.set(a[other], (remaining.get(a[other]) ?? 0) + a.centavos);
    }
  let next = nextId(d.allocations);
  for (const [value, n] of remaining)
    if (n > 0)
      d.allocations.push({
        id: next++,
        goal_id: key === 'goal_id' ? id : value,
        account_id: key === 'account_id' ? id : value,
        day,
        centavos: -n,
      });
}

export function reservations(d: Data, day: string) {
  const result = new Map<number, number>();
  for (const row of d.allocations)
    if (row.day <= day) {
      result.set(row.account_id, (result.get(row.account_id) ?? 0) + row.centavos);
    }
  return result;
}

export function fundingAccounts(d: Data, goal: number, day: string) {
  const byAccount = new Map<number, number>();
  for (const a of d.allocations)
    if (a.goal_id === goal && a.day <= day)
      byAccount.set(a.account_id, (byAccount.get(a.account_id) ?? 0) + a.centavos);
  return d.accounts.filter((a) => (byAccount.get(a.id) ?? 0) > 0);
}

// A release can only consume the same goal's funds in the same account.
// Contributions precede withdrawals on the same civil date.
export function validateSavings(d: Data) {
  const accounts = new Set(d.accounts.map((a) => a.id));
  const goals = new Map(d.goals.map((g) => [g.id, g.closed]));
  const amounts = new Map<string, number>();
  for (const event of d.savings_log)
    requireThat(
      event.account_id === null || accounts.has(event.account_id),
      'Invalid savings history account.',
    );
  // Bound each direction independently. Historical sums stay exact even
  // when an edited posting changes date without changing its row ID.
  const positive = new Map<string, number>();
  for (const row of [...d.allocations].sort(
    (a, b) => a.day.localeCompare(b.day) || Math.sign(b.centavos) - Math.sign(a.centavos),
  )) {
    requireThat(accounts.has(row.account_id) && goals.has(row.goal_id), 'Invalid savings link.');
    if (row.centavos > 0) {
      for (const key of ['account/' + row.account_id, 'goal/' + row.goal_id]) {
        const amount = (positive.get(key) ?? 0) + row.centavos;
        requireThat(Number.isSafeInteger(amount), 'Amount exceeds exact centavo range.');
        positive.set(key, amount);
      }
    }
    const closed = goals.get(row.goal_id);
    requireThat(!closed || row.day <= closed, 'Savings entry after goal closure.');
    const key = row.goal_id + '/' + row.account_id;
    const amount = (amounts.get(key) ?? 0) + row.centavos;
    requireThat(amount >= 0, 'Withdrawal exceeds savings for this goal and account on ' + row.day + '.');
    amounts.set(key, amount);
  }
  for (const [key, amount] of amounts)
    if (amount && goals.get(Number(key.split('/')[0]))) throw Error('Closed goal still has reserved funds.');
}

// Active allocations supply their own History rows. Keep previous versions
// when corrected or removed. These snapshots never participate in balances.
export function logSavings(before: Data, after: Data, day = localDay()) {
  let id = nextId(before.savings_log);
  after.savings_log = before.savings_log.slice();
  const oldGoals = new Map(before.goals.map((g) => [g.id, g]));
  const goals = new Map(after.goals.map((g) => [g.id, g]));
  const add = (label: string, centavos: number, account_id: number | null = null, date = day) => {
    requireThat(Number.isSafeInteger(id), 'Savings history ID exceeds exact range.');
    after.savings_log.push({ id: id++, label, day: date, account_id, centavos });
  };
  for (const goal of after.goals) {
    const old = oldGoals.get(goal.id);
    if (!old) add('Goal created · ' + goal.name, goal.target);
    else if (goal.closed && !old.closed) add('Goal deleted · ' + goal.name, goal.target, null, goal.closed);
    else if (old.name !== goal.name || old.target !== goal.target || old.deadline !== goal.deadline)
      add(
        'Goal updated · ' +
          (old.name === goal.name ? '' : old.name + ' → ') +
          goal.name +
          (goal.deadline ? ' · Due ' + goal.deadline : ''),
        goal.target,
      );
  }
  for (const goal of before.goals) if (!goals.has(goal.id)) add('Goal deleted · ' + goal.name, goal.target);
}

export function savingsHistory(d: Data) {
  const goals = new Map(d.goals.map((g) => [g.id, g.name]));
  const archived = new Set(d.accounts.filter((a) => a.archived).map((a) => a.id));
  const closed = new Set(d.goals.filter((g) => g.closed).map((g) => g.id));
  return [
    ...d.savings_log,
    ...d.allocations.map((row) => ({
      ...row,
      id: -row.id,
      locked: closed.has(row.goal_id) || archived.has(row.account_id),
      label: (row.centavos < 0 ? 'Withdrawal' : 'Contribution') + ' · ' + goals.get(row.goal_id),
      centavos: Math.abs(row.centavos),
    })),
  ].map((row) => ({
    ...row,
    kind: 'savings' as const,
    category_id: null,
    destination_id: null,
    debt_id: null,
    tags: '',
    note: row.label,
  }));
}
