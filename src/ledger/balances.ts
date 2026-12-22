import { Data, requireThat } from './model';
import { localDay } from './calendar';
import { reservations, releaseFunds } from './savings';
import { delta, total, validate } from './finance';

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

// Legacy individual goal and account values may fit even when the total does not.
export function combinedReserves(values: Iterable<number>) {
  let sum = 0;
  for (const amount of values) {
    sum += amount;
    if (!Number.isSafeInteger(sum)) return null;
  }
  return sum;
}

export function availableFunds(cash: number, held: number | null) {
  if (held === null) return null;
  const available = cash - held;
  return Number.isSafeInteger(available) ? available : null;
}

export function position(data: Data, day: string) {
  const cash = accountTotals(data, day);
  const reserved = reservations(data, day);
  const excluded = new Set(data.prefs.excluded);
  const included = data.accounts.filter((a) => !a.archived && !excluded.has(a.id));
  const actual = total(included.map((a) => cash.get(a.id) ?? 0));
  const held = combinedReserves(included.map((a) => reserved.get(a.id) ?? 0));
  return { cash, reserved, actual, held, available: availableFunds(actual, held) };
}

export function dashboardTotal(data: Data, day: string) {
  return position(data, day).actual;
}

// Compare both timelines at the union of posting dates. Check actual cash
// independently so releasing a reserve cannot conceal an actual overdraft.
function timelines(before: Data, after: Data) {
  type Day = { cash: number; held: number };
  const changes = new Map<number, Map<string, [Day, Day]>>();
  function collect(data: Data, side: 0 | 1) {
    function on(id: number, day: string) {
      let dates = changes.get(id);
      if (!dates) changes.set(id, (dates = new Map()));
      let pair = dates.get(day);
      if (!pair)
        dates.set(
          day,
          (pair = [
            { cash: 0, held: 0 },
            { cash: 0, held: 0 },
          ]),
        );
      return pair[side];
    }
    for (const e of data.ledger)
      for (const id of [e.account_id, e.destination_id]) if (id) on(id, e.day).cash += delta(e, id);
    for (const a of data.allocations) on(a.account_id, a.day).held += a.centavos;
  }
  collect(before, 0);
  if (before !== after) collect(after, 1);
  return changes;
}

export function balanceWarnings(data: Data) {
  const warnings = new Map<number, string>();
  for (const [id, dates] of timelines(data, data)) {
    let cash = 0,
      held = 0;
    for (const day of [...dates.keys()].sort()) {
      const [row] = dates.get(day)!;
      cash += row.cash;
      held += row.held;
      if (cash < held) {
        warnings.set(
          id,
          (cash < 0 ? 'Negative balance' : 'Savings exceed funds') + ' on ' + day + '. Review history.',
        );
        break;
      }
    }
  }
  const held = reservations(data, localDay());
  for (const a of data.accounts)
    if (a.archived && held.get(a.id))
      warnings.set(a.id, 'Deleted account still funds a savings goal. Review its contributions in Savings.');
  return warnings;
}

export function validateChange(before: Data, after: Data) {
  validate(after);
  const previous = new Map(before.ledger.map((e) => [e.id, e]));
  const active = new Set(after.accounts.filter((a) => !a.archived).map((a) => a.id));
  const activeCategories = new Set(after.categories.filter((c) => !c.archived).map((c) => c.id));
  for (const row of after.ledger) {
    const old = previous.get(row.id);
    if (row.kind === 'borrow' || row.kind === 'lend') {
      const unchanged =
        old?.debt_id === row.debt_id && old.kind === row.kind && old.account_id === row.account_id;
      requireThat(
        unchanged || (row.account_id && active.has(row.account_id)),
        row.kind === 'borrow' ? 'Select a destination account.' : 'Select a source account.',
      );
    }
    if (row.kind === 'repay' && row.account_id && row.account_id !== old?.account_id)
      requireThat(active.has(row.account_id), 'Select an active payment account.');
    requireThat(
      row.account_id === null || row.account_id === old?.account_id || active.has(row.account_id),
      'Select an active account.',
    );
    requireThat(
      row.destination_id === null ||
        row.destination_id === old?.destination_id ||
        active.has(row.destination_id),
      'Select an active destination account.',
    );
    requireThat(
      row.category_id === null ||
        row.category_id === old?.category_id ||
        activeCategories.has(row.category_id),
      'Select an active category.',
    );
  }
  checkBalances(before, after);
}

export function checkBalances(before: Data, after: Data) {
  const archived = new Set(after.accounts.filter((a) => a.archived).map((a) => a.id));
  for (const [id, dates] of timelines(before, after)) {
    let prior = 0,
      next = 0,
      oldHeld = 0,
      held = 0;
    for (const day of [...dates.keys()].sort()) {
      const [old, row] = dates.get(day)!;
      prior += old.cash;
      oldHeld += old.held;
      const start = next;
      next += row.cash;
      held += row.held;
      requireThat(
        !archived.has(id) || held <= oldHeld,
        'Cannot restore reserved funds to a deleted account.',
      );
      const cashShort = next < Math.min(0, prior);
      if (
        cashShort ||
        BigInt(next) - BigInt(held) < (prior < oldHeld ? BigInt(prior) - BigInt(oldHeld) : BigInt(0))
      ) {
        const name = after.accounts.find((a) => a.id === id)?.name;
        if (!cashShort)
          throw Error(
            'Insufficient available balance in ' +
              name +
              ' on ' +
              day +
              '. Release reserved savings or choose another account.',
          );
        throw Error(
          start === 0 && row.cash < 0 && prior === 0
            ? name + ' is empty on ' + day + '. Add funds first.'
            : 'Insufficient balance in ' + name + ' on ' + day + '. Check the amount and date.',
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

export function deleteAccount(data: Data, id: number, day = localDay()) {
  // Keep the referenced account as a history-only record.
  const account = data.accounts.find((a) => a.id === id);
  requireThat(account, 'Account not found.');
  releaseFunds(data, 'account_id', id, day);
  account.archived = 1;
  moveAccount(data, id, 0);
  data.prefs.excluded = data.prefs.excluded.filter((value) => value !== id);
  for (const rule of data.rules) if (rule.account_id === id) rule.paused = 1;
}

export function deleteCategory(data: Data, id: number) {
  requireThat(data.categories.some((c) => c.id === id && !c.archived), 'Category is no longer active.');
  const deleted = new Set<number>();
  for (const category of data.categories) {
    if (category.id !== id && category.parent_id !== id) continue;
    // Keep IDs and hierarchy for historical labels and category budgets.
    category.archived = 1;
    deleted.add(category.id);
  }
  for (const rule of data.rules)
    if (rule.category_id !== null && deleted.has(rule.category_id)) rule.paused = 1;
}
