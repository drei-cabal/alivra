import type { SQLiteDatabase } from 'expo-sqlite';
import { advance, validDay } from './calendar';
import { historyRows } from './history';
import type { Data } from './model';

export const historyViewSchema = `CREATE TABLE IF NOT EXISTS history_view (
  id INTEGER PRIMARY KEY CHECK(id=1), hidden TEXT NOT NULL
) STRICT;`;

type HistoryRow = ReturnType<typeof historyRows>[number];

export function historyKey(row: HistoryRow) {
  return row.kind + '/' + row.id + '/' + row.day;
}

export function protectedHistoryStart(today: string) {
  return advance(today, 'day', -29);
}

export function eligibleHistoryKeys(rows: HistoryRow[], hidden: ReadonlySet<string>, today: string, from: string, through: string) {
  if (!validDay(from) || !validDay(through) || through < from || through >= protectedHistoryStart(today)) return [];
  return rows.filter((row) => row.day >= from && row.day <= through && !hidden.has(historyKey(row))).map(historyKey);
}

// An edit or ID reuse must never inherit an earlier row's visibility.
export function retainHistoryKeys(hidden: ReadonlySet<string>, before: Data, after: Data) {
  const old = new Map(historyRows(before).map((row) => [historyKey(row), row]));
  return new Set(historyRows(after).filter((row) => {
    const key = historyKey(row);
    const previous = old.get(key);
    return hidden.has(key) && previous && Object.entries(row).every(([field, value]) =>
      previous[field as keyof HistoryRow] === value);
  }).map(historyKey));
}

export async function loadHistoryKeys(db: SQLiteDatabase): Promise<Set<string>> {
  const row = await db.getFirstAsync<{ hidden: string }>('SELECT hidden FROM history_view WHERE id=1');
  if (!row || typeof row.hidden !== 'string') return new Set();
  try {
    const keys: unknown = JSON.parse(row.hidden);
    return new Set(Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

export async function saveHistoryKeys(db: SQLiteDatabase, hidden: ReadonlySet<string>) {
  if (hidden.size) {
    await db.runAsync('INSERT OR REPLACE INTO history_view(id,hidden) VALUES(1,?)', JSON.stringify([...hidden]));
  } else {
    await db.execAsync('DELETE FROM history_view WHERE id=1');
  }
}
