import { Data, requireThat } from './model';
import { delta, total } from './finance';

export function accountTotals(data: Data, day: string) {
  const amounts = new Map<number, number>();
  for (const row of data.ledger) {
    if (row.day > day) continue;
    for (const id of [row.account_id, row.destination_id]) {
      if (id) amounts.set(id, (amounts.get(id) ?? 0) + delta(row, id));
    }
  }
  return amounts;
}

export function dashboardTotal(data: Data, day: string) {
  const amounts = accountTotals(data, day);
  const excluded = new Set(data.prefs.excluded);
  return total(
    data.accounts.filter((a) => !a.archived && !excluded.has(a.id)).map((a) => amounts.get(a.id) ?? 0),
  );
}

// Dates have day precision. Compare both timelines at every changed or unchanged
// posting date, including future dates and dates removed by an edit.
export function checkBalances(before: Data, after: Data) {
  const changes = new Map<number, Map<string, [number, number]>>();
  function collect(data: Data, side: 0 | 1) {
    for (const row of data.ledger) {
      for (const id of [row.account_id, row.destination_id]) {
        if (!id) continue;
        let byDate = changes.get(id);
        if (!byDate) changes.set(id, (byDate = new Map()));
        const pair = byDate.get(row.day) ?? [0, 0];
        pair[side] += delta(row, id);
        byDate.set(row.day, pair);
      }
    }
  }
  collect(before, 0);
  collect(after, 1);
  for (const [id, days] of changes) {
    let prior = 0;
    let next = 0;
    for (const day of [...days.keys()].sort()) {
      const [oldAmount, newAmount] = days.get(day)!;
      prior += oldAmount;
      const start = next;
      next += newAmount;
      if (next < Math.min(0, prior)) {
        const name = after.accounts.find((a) => a.id === id)?.name;
        throw Error(
          start === 0 && newAmount < 0 && prior === 0
            ? `${name} is empty on ${day}. Add funds first.`
            : `Insufficient balance in ${name} on ${day}. Check the amount and date.`,
        );
      }
    }
  }
}

export function moveAccount(data: Data, account: number, library: number) {
  const target = data.prefs.libraries.find((group) => group.id === library);
  requireThat(!library || target, 'Choose an existing category.');
  for (const group of data.prefs.libraries) group.members = group.members.filter((id) => id !== account);
  target?.members.push(account);
}

export function deleteAccount(data: Data, id: number) {
  // Keep the referenced account as a history-only record.
  const account = data.accounts.find((a) => a.id === id);
  requireThat(account, 'Account not found.');
  account.archived = 1;
  moveAccount(data, id, 0);
  data.prefs.excluded = data.prefs.excluded.filter((value) => value !== id);
  for (const rule of data.rules) if (rule.account_id === id) rule.paused = 1;
}
