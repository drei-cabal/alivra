import { checkBalances } from './balances';
import Papa from 'papaparse';
import { Data, decode, entry, nextId, requireThat } from './model';
import { decimal, parseAmount } from './money';
import { validate } from './finance';

export function backup(d: Data) {
  return JSON.stringify({ format: 'local-budget', version: 3, currency: 'PHP', data: d });
}
export function restore(text: string) {
  const value = JSON.parse(text.replace(/^\uFEFF/, ''));
  requireThat(
    value?.format === 'local-budget' && [2, 3].includes(value.version) && value.currency === 'PHP',
    'Unsupported backup format or currency.',
  );
  const d = decode(value.data);
  if (value.version === 2) for (const a of d.accounts) a.archived = 0;
  validate(d);
  return d;
}

const columns = [
  'date',
  'kind',
  'amount',
  'account',
  'destination',
  'category',
  'notes',
  'tags',
  'debt_id',
];
function safe(s: string) {
  return /^[=+@\-\t\r\n']/.test(s) ? "'" + s : s;
}
function unescapeCell(s: string) {
  return /^'[=+@\-\t\r\n']/.test(s) ? s.slice(1) : s;
}
export function toCsv(d: Data) {
  const accounts = new Map(d.accounts.map((a) => [a.id, a.name]));
  const cats = new Map(d.categories.map((c) => [c.id, c.name]));
  return Papa.unparse([
    columns,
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
    ]),
  ]);
}

export function fromCsv(d: Data, text: string) {
  // Accept mixed Windows/Unix row endings without changing quoted notes.
  const normalized = text.replace(/"(?:[^"]|"")*"|\r\n?/g, part=>part.startsWith('"')?part:'\n');
  const parsed = Papa.parse<string[]>(normalized.replace(/^\uFEFF/, ''), {
    skipEmptyLines: true,
    newline: '\n',
    delimiter: ',',
  });
  requireThat(!parsed.errors.length && parsed.data.length > 1, 'Empty or malformed CSV.');
  const header = parsed.data.shift()!;
  requireThat(
    header.length === columns.length && columns.every((c, i) => header[i] === c),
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
      requireThat(row.length === columns.length, 'Missing or extra column.');
      const [day, kind, value, account, destination, category, note, tags, debt] = row.map(
        unescapeCell,
      ) as [string, string, string, string, string, string, string, string, string];
      requireThat(!debt || /^\d+$/.test(debt), 'Invalid loan ID.');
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
                out.categories.filter((c) => c.type === kind),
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
  const checked = decode(out);
  validate(checked);
  checkBalances(d, checked);
  return checked;
}
