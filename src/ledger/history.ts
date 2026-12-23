import { Data, nextId, requireThat } from './model';
import { localDay } from './calendar';
import { savingsHistory } from './savings';

function same(a: Record<string, unknown>, b: Record<string, unknown> | undefined) {
  return !!b && [...Object.keys(a), ...Object.keys(b)].every((key) => (a[key] ?? null) === (b[key] ?? null));
}

// Live postings and allocations are already their own receipts. Only mutations
// of prior records need an additional, non-posting history event.
export function logCorrections(before: Data, after: Data, day = localDay()) {
  after.corrections = before.corrections.slice();
  let id = nextId(after.corrections);
  function add(
    label: string,
    centavos: number,
    updated: number | null,
    account_id: number | null,
    destination_id: number | null = null,
  ) {
    requireThat(Number.isSafeInteger(id), 'History ID exceeds exact range.');
    after.corrections.push({ id: id++, day, label, centavos, updated, account_id, destination_id });
  }
  const entries = new Map(after.ledger.map((e) => [e.id, e]));
  const oldLoans = new Map(before.debts.map((d) => [d.id, d]));
  const loans = new Map(after.debts.map((d) => [d.id, d]));
  const parcelIds = new Set(after.parcels.map((parcel) => parcel.id));
  const deletedParcels = before.parcels.filter((parcel) => !parcelIds.has(parcel.id));
  const detached = new Set(deletedParcels.map((parcel) => parcel.id));
  for (const old of before.ledger) {
    const row = entries.get(old.id);
    const debt = old.debt_id ? oldLoans.get(old.debt_id) : undefined;
    const principal = debt && ['purchase', 'borrow', 'lend'].includes(old.kind);
    const metadata = principal && !same(debt, loans.get(debt.id));
    const comparable = old.parcel_id !== null && detached.has(old.parcel_id) && row?.parcel_id === null
      ? { ...old, parcel_id: null }
      : old;
    if (!metadata && row && same(comparable, row)) continue;
    const source = before.accounts.find((a) => a.id === old.account_id)?.name;
    const destination = before.accounts.find((a) => a.id === old.destination_id)?.name;
    const title = [old.kind, debt?.name || old.note, source, destination, old.day]
      .filter(Boolean)
      .join(' · ');
    add(
      (row ? 'Corrected' : 'Deleted') + ' · ' + title,
      old.centavos,
      row?.centavos ?? null,
      old.account_id,
      old.destination_id,
    );
  }
  const allocations = new Map(after.allocations.map((a) => [a.id, a]));
  for (const old of before.allocations) {
    const row = allocations.get(old.id);
    if (row && same(old, row)) continue;
    const name = before.goals.find((g) => g.id === old.goal_id)?.name;
    add(
      (row ? 'Corrected' : 'Deleted') +
        ' · ' +
        (old.centavos < 0 ? 'Withdrawal' : 'Contribution') +
        ' · ' +
        name +
        ' · ' +
        old.day,
      Math.abs(old.centavos),
      row ? Math.abs(row.centavos) : null,
      old.account_id,
    );
  }
  const accounts = new Map(before.accounts.map((a) => [a.id, a]));
  for (const account of after.accounts)
    if (account.archived && accounts.get(account.id)?.archived === 0)
      add('Account deleted · ' + account.name, 0, null, account.id);
  const categories = new Map(before.categories.map((c) => [c.id, c]));
  for (const category of after.categories)
    if (category.archived && categories.get(category.id)?.archived === 0)
      add('Category deleted · ' + category.name, 0, null, null);
  for (const parcel of deletedParcels)
    add('Parcel tracking deleted · ' + parcel.name, 0, null, null);
}

export function historyRows(d: Data) {
  return [
    ...d.ledger,
    ...savingsHistory(d),
    ...d.corrections.map((row) => ({
      ...row,
      kind: 'correction' as const,
      category_id: null,
      debt_id: null,
      tags: '',
      note: row.label,
    })),
  ];
}
