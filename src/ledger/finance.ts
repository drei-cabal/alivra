import { advance, range } from './calendar';
import { Data, Entry, Rule, entry, nextId, keys, requireThat } from './model';

export const flows = (e: Entry) => e.kind === 'income' || e.kind === 'expense';
export function delta(e: Entry, account?: number) {
  if (e.account_id === null) return 0;
  if (e.kind === 'transfer')
    return !account
      ? 0
      : account === e.destination_id
        ? e.centavos
        : account === e.account_id
          ? -e.centavos
          : 0;
  if (account && account !== e.account_id) return 0;
  return ['expense', 'lend', 'repay'].includes(e.kind) ? -e.centavos : e.centavos;
}
export function total(list: number[]) {
  return list.reduce((n, v) => {
    requireThat(Number.isSafeInteger(n + v), 'Amount exceeds exact centavo range.');
    return n + v;
  }, 0);
}
export function balance(d: Data, day: string, account?: number) {
  return total(d.ledger.filter((e) => e.day <= day).map((e) => delta(e, account)));
}
// Keep only the five dashboard entries, including when imports are out of order.
export function recentEntries(d: Data, today: string) {
  const rows: Entry[] = [];
  for (const e of d.ledger) {
    if (e.day > today) continue;
    const i = rows.findIndex((r) => r.day < e.day || (r.day === e.day && r.id < e.id));
    if (i >= 0) rows.splice(i, 0, e);
    else if (rows.length < 5) rows.push(e);
    if (rows.length > 5) rows.pop();
  }
  return rows;
}
export function report(d: Data, from: string, to: string, account?: number) {
  const rows = d.ledger.filter(
    (e) => flows(e) && e.day >= from && e.day <= to && (!account || e.account_id === account),
  );
  const income = total(rows.filter((e) => e.kind === 'income').map((e) => e.centavos));
  const costs = rows.filter((e) => e.kind === 'expense');
  const expense = total(costs.map((e) => e.centavos));
  const groups = new Map<number | null, number>();
  const trend = new Map<string, number>();
  for (const e of costs) groups.set(e.category_id, (groups.get(e.category_id) ?? 0) + e.centavos);
  for (const e of rows) {
    const month = e.day.slice(0, 7);
    trend.set(month, (trend.get(month) ?? 0) + delta(e));
  }
  return {
    income,
    expense,
    net: income - expense,
    groups: [...groups].sort((a, b) => b[1] - a[1]),
    trend: [...trend].sort(([a], [b]) => a.localeCompare(b)),
  };
}

export function spent(d: Data, b: Data['budgets'][number], today: string) {
  const [start, end] = range(b.period, today, b.start ?? '', b.end ?? '');
  const ids = new Set(
    d.categories.filter((c) => c.id === b.category_id || c.parent_id === b.category_id).map((c) => c.id),
  );
  return total(
    d.ledger
      .filter(
        (e) =>
          e.kind === 'expense' &&
          e.day >= start &&
          e.day <= end &&
          e.day <= today &&
          (!b.category_id || (e.category_id && ids.has(e.category_id))),
      )
      .map((e) => e.centavos),
  );
}
export function saved(d: Data, id: number, day: string) {
  return total(d.allocations.filter((a) => a.goal_id === id && a.day <= day).map((a) => a.centavos));
}
export function outstanding(d: Data, id: number, day: string) {
  return total(
    d.ledger
      .filter((e) => e.debt_id === id && e.day <= day)
      .map((e) => (['borrow', 'lend'].includes(e.kind) ? e.centavos : -e.centavos)),
  );
}

export function validate(d: Data) {
  for (const key of keys)
    requireThat(new Set(d[key].map((x) => x.id)).size === d[key].length, 'Duplicate ' + key + ' ID.');
  for (const a of d.accounts) {
    const reserved = total(d.allocations.filter((x) => x.account_id === a.id).map((x) => x.centavos));
    requireThat(Number.isSafeInteger(reserved), 'Invalid allocation total.');
  }
  const accounts = new Set(d.accounts.map((a) => a.id));
  const assigned = new Set<number>();
  const names = new Set(['all accounts', 'uncategorized']);
  const libraries = new Set<number>();
  for (const group of d.prefs.libraries) {
    const name = group.name.trim().toLowerCase();
    requireThat(!names.has(name) && !libraries.has(group.id), 'Choose a unique category name.');
    names.add(name);
    libraries.add(group.id);
    for (const member of group.members) {
      requireThat(accounts.has(member) && !assigned.has(member), 'Invalid account category.');
      assigned.add(member);
    }
  }
  requireThat(d.prefs.excluded.every(id => accounts.has(id)), 'Invalid dashboard account.');
  const cats = new Map(d.categories.map((c) => [c.id, c]));
  const checkCategory = (id: number | null, kind: string) => {
    if (id !== null) requireThat(cats.get(id)?.type === kind, 'Select a matching category.');
  };
  for (const c of d.categories)
    if (c.parent_id !== null) {
      checkCategory(c.parent_id, c.type);
      requireThat(cats.get(c.parent_id)?.parent_id === null, 'Choose a top-level parent.');
    }
  for (const b of d.budgets) {
    checkCategory(b.category_id, 'expense');
    requireThat(
      b.period === 'custom' ? b.start && b.end && b.start <= b.end : !b.start && !b.end,
      'Check the budget dates.',
    );
  }
  const goals = new Set(d.goals.map((g) => g.id));
  for (const a of d.allocations)
    requireThat(goals.has(a.goal_id) && accounts.has(a.account_id), 'Invalid savings link.');
  for (const g of d.goals) saved(d, g.id, '9999-12-31');
  const rules = new Set(d.rules.map((r) => r.id));
  const dates = new Set<string>();
  const occurrences = new Set(d.occurrences.map((o) => o.id));
  for (const o of d.occurrences) {
    const key = o.rule_id + '/' + o.scheduled;
    requireThat(rules.has(o.rule_id) && !dates.has(key), 'Duplicate or invalid scheduled payment.');
    dates.add(key);
  }
  for (const r of d.rules) {
    requireThat(accounts.has(r.account_id), 'Missing recurring account.');
    checkCategory(r.category_id, r.kind);
  }
  const openings = new Set<number>();
  const loans = new Map(d.debts.map((x) => [x.id, [] as Entry[]]));
  const sums = new Map<string, number>();
  const add = (key: string, n: number) => sums.set(key, total([sums.get(key) ?? 0, n]));
  for (const e of d.ledger) {
    requireThat(e.account_id === null ? ['borrow','lend','repay','collect'].includes(e.kind)
      : accounts.has(e.account_id), 'Select an account.');
    requireThat(
      e.centavos > 0 || ['adjustment', 'opening'].includes(e.kind),
      'Expected a positive amount.',
    );
    requireThat(
      e.kind === 'transfer'
        ? e.destination_id && accounts.has(e.destination_id) && e.destination_id !== e.account_id
        : e.destination_id === null,
      'Select two different accounts for a transfer.',
    );
    checkCategory(e.category_id, e.kind);
    if (e.kind === 'opening' && e.account_id !== null) {
      requireThat(!openings.has(e.account_id), 'Only one opening entry is allowed per account.');
      openings.add(e.account_id);
    }
    if (e.occurrence_id !== null)
      requireThat(flows(e) && occurrences.delete(e.occurrence_id), 'Duplicate or invalid posting.');
    if (['borrow', 'lend', 'repay', 'collect'].includes(e.kind)) {
      const rows = e.debt_id === null ? undefined : loans.get(e.debt_id);
      requireThat(rows, 'Invalid loan link.');
      rows.push(e);
    } else requireThat(e.debt_id === null, 'Invalid loan link.');
    // Bound both signs so any subset of historical postings can be summed exactly.
    for (const account of [e.account_id, e.destination_id])
      if (account) {
        const n = delta(e, account);
        add(account + '/' + Math.sign(n), n);
        add('all/' + Math.sign(n), n);
      }
  }
  for (const debt of d.debts) {
    const rows = loans.get(debt.id)!;
    const principal = rows.find((e) => e.kind === debt.side);
    requireThat(principal, 'Loan needs a principal entry.');
    requireThat(!debt.due || debt.due >= principal.day, 'Due date precedes principal.');
    requireThat(rows.every(e => (e.account_id === null) === (principal.account_id === null)),
      'Principal and payments must both be linked or both be unlinked.');
    const payment = debt.side === 'borrow' ? 'repay' : 'collect';
    requireThat(
      rows.every((e) => e === principal || (e.kind === payment && e.day >= principal.day)),
      'Invalid repayment date or direction.',
    );
    const paid = total(rows.map((e) => (e === principal ? 0 : e.centavos)));
    requireThat(paid <= principal.centavos, 'Repayment exceeds the outstanding balance.');
  }
}

// Occurrences remain after deleting the posting. A deleted charge must not reappear.
export function nextDue(d: Data, r: Rule) {
  const posted = new Set(d.occurrences.filter((o) => o.rule_id === r.id).map((o) => o.scheduled));
  for (let i = 0; i <= posted.size; i++) {
    const day = advance(r.start, r.unit, i * r.step);
    if (!day || !posted.has(day)) return day;
  }
  return '';
}
function addOccurrence(d: Data, r: Rule, day: string, id: number, occurrence_id: number) {
  d.occurrences.push({ id: occurrence_id, rule_id: r.id, scheduled: day });
  const { account_id, category_id, kind, centavos, note, tags } = r;
  d.ledger.push(entry({ id, day, account_id, category_id, kind, centavos, note, tags, occurrence_id }));
}
export function post(d: Data, r: Rule, day: string) {
  requireThat(!r.paused && day && day === nextDue(d, r), 'Schedule has changed.');
  requireThat(
    d.accounts.some((a) => a.id === r.account_id && !a.archived) &&
      (!r.category_id || d.categories.some((c) => c.id === r.category_id && !c.archived)),
    'Update archived items first.',
  );
  addOccurrence(d, r, day, nextId(d.ledger), nextId(d.occurrences));
}
function activeRule(d: Data, r: Rule) {
  return !r.paused && d.accounts.some((a) => a.id === r.account_id && !a.archived) &&
    (!r.category_id || d.categories.some((c) => c.id === r.category_id && !c.archived));
}
export function hasDue(d: Data, today: string) {
  return d.prefs.auto && d.rules.some((r) => {
    if (!activeRule(d, r)) return false;
    const day = nextDue(d, r);
    return !!day && day <= today;
  });
}
export function postDue(d: Data, today: string) {
  if (!d.prefs.auto) return;
  let event = nextId(d.ledger),
    token = nextId(d.occurrences);
  for (const r of d.rules) {
    if (!activeRule(d, r)) continue;
    const posted = new Set(d.occurrences.filter((o) => o.rule_id === r.id).map((o) => o.scheduled));
    for (let i = 0; ; i++) {
      const day = advance(r.start, r.unit, i * r.step);
      if (!day || day > today) break;
      if (posted.has(day)) continue;
      addOccurrence(d, r, day, event++, token++);
    }
  }
}
