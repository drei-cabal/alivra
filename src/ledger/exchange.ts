import { validateChange } from './balances';
import Papa from 'papaparse';
import { Data, decode, entry, nextId, requireThat } from './model';
import { decimal, parseAmount } from './money';
import { validate } from './finance';

export function backup(d: Data) {
  return JSON.stringify({ format: 'local-budget', version: 6, currency: 'PHP', data: d });
}
export function restore(text: string) {
  const value = JSON.parse(text.replace(/^\uFEFF/, ''));
  requireThat(
    value?.format === 'local-budget' && [2, 3, 4, 5, 6].includes(value.version) && value.currency === 'PHP',
    'Unsupported backup format or currency.',
  );
  requireThat(value.data && typeof value.data === 'object', 'Missing backup data.');
  if (value.version < 4 && !('savings_log' in value.data)) value.data.savings_log = [];
  if (value.version < 5 && !('corrections' in value.data)) value.data.corrections = [];
  if (value.version < 6) {
    for (const key of ['parcels', 'carts', 'items']) value.data[key] ??= [];
    if (Array.isArray(value.data.ledger))
      for (const row of value.data.ledger) row.parcel_id ??= null;
  }
  const d = decode(value.data);
  if (value.version === 2) for (const a of d.accounts) a.archived = 0;
  validate(d);
  return d;
}

const columns = ['date', 'kind', 'amount', 'account', 'destination', 'category', 'notes', 'tags', 'debt_id'];
const purchaseColumns = [...columns, 'product', 'provider', 'due'];
function safe(s: string) {
  return /^[=+@\-\t\r\n']/.test(s) ? "'" + s : s;
}
function unescapeCell(s: string) {
  return /^'[=+@\-\t\r\n']/.test(s) ? s.slice(1) : s;
}
export function toCsv(d: Data) {
  const accounts = new Map(d.accounts.map((a) => [a.id, a.name]));
  const cats = new Map(d.categories.map((c) => [c.id, c.name]));
  const purchases = new Map(d.debts.filter((d) => d.provider).map((d) => [d.id, d]));
  return Papa.unparse([
    purchases.size ? purchaseColumns : columns,
    ...d.ledger.map((e) => [
      e.day,
      e.kind,
      decimal(e.centavos),
      safe(accounts.get(e.account_id ?? 0) ?? ''),
      safe(accounts.get(e.destination_id ?? 0) ?? ''),
      safe(cats.get(e.category_id ?? 0) ?? ''),
      safe(e.note),
      safe(e.tags),
      String(e.debt_id ?? ''),
      ...(purchases.size
        ? [
            safe(purchases.get(e.debt_id ?? 0)?.name ?? ''),
            safe(purchases.get(e.debt_id ?? 0)?.provider ?? ''),
            purchases.get(e.debt_id ?? 0)?.due ?? '',
          ]
        : []),
    ]),
  ]);
}

export function fromCsv(d: Data, text: string) {
  // Accept mixed Windows/Unix row endings without changing quoted notes.
  const normalized = text.replace(/"(?:[^"]|"")*"|\r\n?/g, (part) => (part.startsWith('"') ? part : '\n'));
  const parsed = Papa.parse<string[]>(normalized.replace(/^\uFEFF/, ''), {
    skipEmptyLines: true,
    newline: '\n',
    delimiter: ',',
  });
  requireThat(!parsed.errors.length && parsed.data.length > 1, 'Empty or malformed CSV.');
  const header = parsed.data.shift()!;
  requireThat(
    [columns.length, purchaseColumns.length].includes(header.length) &&
      header.every((c, i) => c === purchaseColumns[i]),
    'Use the column names and order in an exported CSV.',
  );
  function lookup(rows: { name: string; id: number; archived: number }[], name: string) {
    const found = rows.filter((a) => a.name === name && !a.archived);
    requireThat(found.length === 1, 'Missing, archived or ambiguous name: ' + name);
    return found[0]!.id;
  }
  const out = decode(d);
  let id = nextId(out.ledger);
  for (const [i, row] of parsed.data.entries()) {
    try {
      requireThat(row.length === header.length, 'Missing or extra column.');
      const [day, kind, value, account, destination, category, note, tags, debt] = row.map(unescapeCell) as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      requireThat(!debt || /^\d+$/.test(debt), 'Invalid loan ID.');
      if (kind === 'purchase') {
        const product = unescapeCell(row[9] ?? ''),
          provider = unescapeCell(row[10] ?? '');
        requireThat(debt && product && provider && row[11], 'Missing PayLater purchase details.');
        requireThat(!out.debts.some((x) => x.id === Number(debt)), 'Purchase ID already in use.');
        out.debts.push({ id: Number(debt), side: 'borrow', name: product, provider, due: row[11] });
      }
      out.ledger.push(
        entry({
          id: id++,
          day,
          kind: kind as Data['ledger'][number]['kind'],
          centavos: parseAmount(value, true),
          account_id: account ? lookup(out.accounts, account) : null,
          destination_id: destination ? lookup(out.accounts, destination) : null,
          category_id: category
            ? lookup(
                out.categories.filter((c) => c.type === (kind === 'purchase' ? 'expense' : kind)),
                category,
              )
            : null,
          note,
          tags,
          debt_id: debt ? Number(debt) : null,
        }),
      );
    } catch (err) {
      throw Error('Row ' + (i + 2) + ': ' + (err as Error).message);
    }
  }
  const purchases = new Map(out.debts.filter((x) => x.provider).map((x) => [x.id, x]));
  for (const row of parsed.data) {
    const purchase = purchases.get(Number(row[8]));
    if (purchase || row[9] || row[10] || row[11])
      requireThat(
        purchase &&
          purchase.name === unescapeCell(row[9] ?? '') &&
          purchase.provider === unescapeCell(row[10] ?? '') &&
          purchase.due === row[11],
        'PayLater details do not match.',
      );
  }
  const checked = decode(out);
  validateChange(d, checked);
  return checked;
}
