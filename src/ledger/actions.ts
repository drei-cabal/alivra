import { moveAccount } from './balances';
import { colors, icons, entry, nextId, Entry, Data, Rule, requireThat, Table } from './model';
import { decimal, parseAmount } from './money';
import { fundingAccounts, releaseFunds } from './savings';
import { postDue } from './finance';
import { validDay, localDay } from './calendar';

export type Editor = {
  table: Exclude<Table, 'occurrences' | 'savings_log' | 'corrections' | 'parcels' | 'carts' | 'items'>;
  id?: number;
  link?: number;
  account?: number;
  withdraw?: boolean;
  payLater?: boolean;
};
type Form = Record<string, string>;

// Commands operate on the workspace's detached draft. Only the validated
// snapshot returned by save() may become visible to readers.
export function initial(d: Data, e: Editor, today: string): Form {
  const row = d[e.table].find((x) => x.id === e.id);
  const principal =
    e.table === 'debts' && e.id
      ? d.ledger.find((x) => x.debt_id === e.id && ['borrow', 'lend', 'purchase'].includes(x.kind))
      : undefined;
  const fields: Form = {
    name: '',
    type: e.table === 'accounts' ? 'Cash' : 'expense',
    kind: 'expense',
    side: 'borrow',
    day: today,
    icon: e.table === 'accounts' ? 'wallet' : 'basket',
    color: colors[0],
    account_id: String(e.account ?? d.accounts.find((a) => !a.archived)?.id ?? ''),
    period: 'month',
    unit: 'month',
    step: '1',
    start: today,
    end: today,
  };
  for (const [k, v] of Object.entries({ ...row, ...principal })) if (v !== null) fields[k] = String(v);
  if (e.table === 'accounts') {
    fields.library = String(
      d.prefs.libraries.find((group) => group.members.includes(e.id ?? 0))?.id ?? e.link ?? 0,
    );
    fields.include = d.prefs.excluded.includes(e.id ?? 0) ? 'no' : 'yes';
  }
  if (e.table === 'debts')
    fields.account_id = principal ? String(principal.account_id ?? '') : e.payLater ? '' : 'choose';
  if (e.table === 'ledger' && row && 'account_id' in row && row.account_id === null) fields.account_id = '';
  if (e.table === 'ledger' && e.link) {
    const loan = d.ledger.find(
      (x) => x.debt_id === e.link && ['borrow', 'lend', 'purchase'].includes(x.kind),
    );
    fields.account_id =
      loan?.kind === 'purchase'
        ? 'choose'
        : !loan?.account_id
          ? ''
          : d.accounts.some((a) => a.id === loan.account_id && !a.archived)
            ? String(loan.account_id)
            : 'choose';
  }
  if (e.table === 'ledger' && e.link)
    fields.kind = d.debts.find((x) => x.id === e.link)?.side === 'borrow' ? 'repay' : 'collect';
  if (e.table === 'allocations') {
    fields.withdraw = e.withdraw || Number(fields.centavos) < 0 ? 'yes' : 'no';
    if (fields.centavos) fields.centavos = String(Math.abs(Number(fields.centavos)));
    if (e.withdraw) fields.account_id = String(fundingAccounts(d, e.link!, today)[0]?.id ?? '');
  }
  const amount = fields.centavos ?? fields.limit_amount ?? fields.target;
  fields.amount = amount ? decimal(Number(amount)) : '';
  return fields;
}
export function apply(d: Data, e: Editor, f: Form, today: string) {
  requireThat(
    f.account_id !== 'choose',
    e.table === 'debts'
      ? f.side === 'borrow'
        ? 'Select a destination account.'
        : 'Select a source account.'
      : 'Select a payment account.',
  );
  if (e.id)
    requireThat(
      d[e.table].some((row) => row.id === e.id),
      'This record is no longer available.',
    );
  const id = e.id ?? nextId(d[e.table]);
  const name = f.name!.trim(),
    account_id = Number(f.account_id),
    day = f.day!;
  const amount = () => parseAmount(f.amount!);
  const category_id = Number(f.category_id) || null;
  const icon = f.icon as (typeof icons)[number],
    color = f.color as (typeof colors)[number];
  const details = { account_id, note: f.note?.trim() ?? '', tags: f.tags?.trim() ?? '' };
  function put<T extends { id: number }>(list: T[], item: T) {
    const i = list.findIndex((x) => x.id === item.id);
    if (i < 0) list.push(item);
    else list[i] = item;
  }
  if (!['ledger', 'allocations', 'rules'].includes(e.table)) requireThat(name, 'Enter a name.');
  if (['ledger', 'allocations', 'debts'].includes(e.table))
    requireThat(validDay(day), 'Enter a date as YYYY-MM-DD.');
  const old = d.ledger.find((x) => x.id === id);
  switch (e.table) {
    case 'accounts': {
      const a = d.accounts.find((x) => x.id === id);
      requireThat(
        !d.accounts.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()),
        'Choose a unique account name.',
      );
      put(d.accounts, {
        id,
        name,
        icon,
        color,
        type: f.type as Data['accounts'][number]['type'],
        archived: a?.archived ?? 0,
      });
      moveAccount(d, id, Number(f.library));
      d.prefs.excluded = d.prefs.excluded.filter((value) => value !== id);
      if (f.include === 'no') d.prefs.excluded.push(id);
      if (!a && f.amount && !/^0+(\.00?)?$/.test(f.amount))
        d.ledger.push(
          entry({
            id: nextId(d.ledger),
            kind: 'opening',
            account_id: id,
            day,
            centavos: parseAmount(f.amount, true),
          }),
        );
      break;
    }
    case 'categories': {
      const c = d.categories.find((x) => x.id === id);
      requireThat(
        !d.categories.some(
          (x) => x.id !== id && x.type === f.type && x.name.toLowerCase() === name.toLowerCase(),
        ),
        'Choose a unique category name.',
      );
      put(d.categories, {
        id,
        name,
        icon,
        color,
        type: f.type as 'expense' | 'income',
        parent_id: Number(f.parent_id) || null,
        archived: c?.archived ?? 0,
        position: c?.position ?? d.categories.length + 1,
      });
      break;
    }
    case 'ledger': {
      const kind = f.kind as Entry['kind'];
      requireThat(!['borrow', 'lend', 'purchase'].includes(kind), 'Edit the principal from Loans.');
      put(
        d.ledger,
        entry({
          ...details,
          account_id: account_id || null,
          id,
          day,
          kind,
          centavos: parseAmount(f.amount!, kind === 'adjustment' || kind === 'opening'),
          destination_id: kind === 'transfer' ? Number(f.destination_id) : null,
          category_id: ['income', 'expense'].includes(kind) ? category_id : null,
          debt_id: old?.debt_id ?? e.link ?? null,
          parcel_id: old?.parcel_id ?? null,
          occurrence_id: old?.occurrence_id ?? null,
        }),
      );
      break;
    }
    case 'budgets': {
      const period = f.period as 'week' | 'month' | 'custom';
      put(d.budgets, {
        id,
        name,
        period,
        category_id,
        limit_amount: amount(),
        start: period === 'custom' ? f.start! : null,
        end: period === 'custom' ? f.end! : null,
      });
      break;
    }
    case 'goals':
      requireThat(!d.goals.find((g) => g.id === id)?.closed, 'This goal has been deleted.');
      put(d.goals, { id, name, target: amount(), deadline: f.deadline || null, closed: null });
      break;
    case 'allocations': {
      const goal_id = e.link ?? Number(f.goal_id);
      requireThat(day <= today, 'Choose an existing date and enough unallocated funds.');
      put(d.allocations, {
        id,
        goal_id,
        account_id,
        centavos: f.withdraw === 'yes' ? -amount() : amount(),
        day,
      });
      break;
    }
    case 'debts': {
      const side = f.side as 'borrow' | 'lend';
      const purchase = e.id ? !!d.debts.find((x) => x.id === id)?.provider : !!e.payLater;
      const p = d.ledger.find((x) => x.debt_id === id && ['borrow', 'lend', 'purchase'].includes(x.kind));
      const provider = purchase ? f.provider?.trim() : null;
      if (purchase) {
        requireThat(provider, 'Enter a PayLater provider.');
        requireThat(f.due && validDay(f.due), 'Enter a valid due date.');
      } else if (p?.account_id !== null)
        requireThat(
          account_id,
          side === 'borrow' ? 'Select a destination account.' : 'Select a source account.',
        );
      const centavos = amount();
      const parcel = purchase && d.parcels.find((row) => row.debt_id === id);
      if (parcel) parcel.centavos = centavos;
      put(d.debts, { id, name, side: purchase ? 'borrow' : side, due: f.due || null, provider });
      put(
        d.ledger,
        entry({
          ...details,
          account_id: purchase ? null : account_id || null,
          category_id: purchase ? category_id : null,
          id: p?.id ?? nextId(d.ledger),
          day,
          kind: purchase ? 'purchase' : side,
          centavos,
          debt_id: id,
        }),
      );
      break;
    }
    case 'rules': {
      const r = d.rules.find((x) => x.id === id);
      put(d.rules, {
        id,
        ...details,
        category_id,
        kind: f.kind as Rule['kind'],
        unit: f.unit as Rule['unit'],
        start: f.start!,
        step: Number(f.step),
        centavos: amount(),
        paused: r?.paused ?? 0,
      });
      postDue(d, today);
    }
  }
}

export function removeRecord(x: Data, { table: k, id }: Editor, day = localDay()) {
  requireThat(id, 'Select a record.');
  requireThat(!['accounts', 'categories', 'rules'].includes(k), 'Use the dedicated management action.');
  if (k === 'ledger') {
    const cart = x.carts.find((c) => c.ledger_id === id);
    if (cart) cart.ledger_id = null;
  }
  if (k === 'debts') x.ledger = x.ledger.filter((r) => r.debt_id !== id);
  if (k === 'goals') {
    const goal = x.goals.find((g) => g.id === id);
    requireThat(goal && !goal.closed, 'Select an active goal.');
    releaseFunds(x, 'goal_id', id, day);
    goal.closed = day;
    return;
  }
  const list = x[k],
    i = list.findIndex((r) => r.id === id);
  if (i >= 0) list.splice(i, 1);
}
