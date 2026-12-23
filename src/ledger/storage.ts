import type { SQLiteDatabase } from 'expo-sqlite';
import { Data, Table, keys, tables, decode, defaults, requireThat } from './model';
import { logCorrections } from './history';
import { logSavings } from './savings';
import { validate } from './finance';

import { ledgerSchema } from './schema';
import { validateChange } from './balances';
import { historyViewSchema, retainHistoryKeys, saveHistoryKeys } from './historyView';

const ledgerColumns = `
ALTER TABLE ledger ADD COLUMN category_id INTEGER REFERENCES categories(id);
ALTER TABLE ledger ADD COLUMN debt_id INTEGER REFERENCES debts(id);
ALTER TABLE ledger ADD COLUMN occurrence_id INTEGER REFERENCES occurrences(id);
ALTER TABLE ledger ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE ledger ADD COLUMN tags TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX one_posting ON ledger(occurrence_id) WHERE occurrence_id IS NOT NULL;
CREATE INDEX by_debt ON ledger(debt_id) WHERE debt_id IS NOT NULL;
`;

// Signed allocations reserve or release funds without moving cash.
export const migration4 = `
ALTER TABLE goals ADD COLUMN closed TEXT;
ALTER TABLE allocations RENAME TO old_allocations;
CREATE TABLE allocations (
 id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL REFERENCES goals(id),
 account_id INTEGER NOT NULL REFERENCES accounts(id),
 centavos INTEGER NOT NULL CHECK(typeof(centavos)='integer' AND centavos<>0 AND centavos BETWEEN -9007199254740991 AND 9007199254740991),
 day TEXT NOT NULL
);
INSERT INTO allocations SELECT id,goal_id,account_id,centavos,day FROM old_allocations;
DROP TABLE old_allocations;
CREATE TABLE savings_log (
 id INTEGER PRIMARY KEY, day TEXT NOT NULL, account_id INTEGER REFERENCES accounts(id),
 label TEXT NOT NULL, centavos INTEGER NOT NULL CHECK(typeof(centavos)='integer')
);
PRAGMA user_version=4;
`;

function rebuildLedger(purchases: boolean) {
  return `
DROP VIEW movements;
DROP INDEX one_opening;
DROP INDEX ledger_day;
DROP INDEX ledger_source;
DROP INDEX ledger_destination;
DROP INDEX one_posting;
DROP INDEX by_debt;
ALTER TABLE ledger RENAME TO previous_ledger;
${ledgerSchema(true, purchases)}
${ledgerColumns}
INSERT INTO ledger (id,account_id,destination_id,kind,centavos,day,category_id,debt_id,occurrence_id,note,tags)
  SELECT id,account_id,destination_id,kind,centavos,day,category_id,debt_id,occurrence_id,note,tags FROM previous_ledger;
DROP TABLE previous_ledger;
`;
}
export const migration3 = `
UPDATE accounts SET archived=0;
${rebuildLedger(false)}
PRAGMA user_version=3;
`;

export const migration5 = `
ALTER TABLE debts ADD COLUMN provider TEXT CHECK(provider IS NULL OR (side='borrow' AND due IS NOT NULL AND length(trim(provider))>0));
CREATE TABLE corrections (
 id INTEGER PRIMARY KEY, day TEXT NOT NULL, account_id INTEGER REFERENCES accounts(id),
 destination_id INTEGER REFERENCES accounts(id), label TEXT NOT NULL, centavos INTEGER NOT NULL, updated INTEGER
);
${rebuildLedger(true)}
PRAGMA user_version=5;
`;

export const migration2 = `
ALTER TABLE accounts ADD COLUMN type TEXT NOT NULL DEFAULT 'Cash';
ALTER TABLE accounts ADD COLUMN icon TEXT NOT NULL DEFAULT 'wallet';
ALTER TABLE accounts ADD COLUMN color TEXT NOT NULL DEFAULT '#AC4866';

CREATE TABLE categories (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('income','expense')),
  icon TEXT NOT NULL, color TEXT NOT NULL, archived INTEGER NOT NULL CHECK(archived IN (0,1)),
  parent_id INTEGER REFERENCES categories(id), position INTEGER NOT NULL, CHECK(parent_id<>id)
);
CREATE TABLE budgets (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, limit_amount INTEGER NOT NULL CHECK(limit_amount>0),
  category_id INTEGER REFERENCES categories(id), period TEXT NOT NULL CHECK(period IN ('week','month','custom')),
  start TEXT, end TEXT, CHECK(start<=end)
);
CREATE TABLE goals (id INTEGER PRIMARY KEY,name TEXT NOT NULL,target INTEGER NOT NULL CHECK(target>0), deadline TEXT);
CREATE TABLE allocations (
  id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL REFERENCES goals(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id), centavos INTEGER NOT NULL CHECK(centavos>0),day TEXT NOT NULL
);
CREATE TABLE debts (id INTEGER PRIMARY KEY,name TEXT NOT NULL,side TEXT NOT NULL CHECK(side IN ('borrow','lend')),due TEXT);
CREATE TABLE rules (
  id INTEGER PRIMARY KEY,account_id INTEGER NOT NULL REFERENCES accounts(id),category_id INTEGER REFERENCES categories(id),
  kind TEXT NOT NULL CHECK(kind IN ('income','expense')),centavos INTEGER NOT NULL CHECK(centavos>0),
  note TEXT NOT NULL,tags TEXT NOT NULL,start TEXT NOT NULL,unit TEXT NOT NULL CHECK(unit IN ('day','week','month','year')),
  step INTEGER NOT NULL CHECK(step>0),paused INTEGER NOT NULL CHECK(paused IN (0,1))
);
CREATE TABLE occurrences (
  id INTEGER PRIMARY KEY, rule_id INTEGER NOT NULL REFERENCES rules(id),scheduled TEXT NOT NULL,UNIQUE(rule_id,scheduled)
);
${ledgerColumns}
CREATE TABLE preferences (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);
INSERT INTO categories(id,name,type,icon,color,archived,position) VALUES
 (1,'Groceries','expense','basket','#327565',0,1),(2,'Dining','expense','food','#AC4866',0,2),
 (3,'Transport','expense','bus','#356C91',0,3),(4,'Home','expense','home','#78518F',0,4),
 (5,'Salary','income','briefcase','#327565',0,5),(6,'Other income','income','gift','#94601E',0,6);
PRAGMA user_version=2;
`;

export const migration6 = `
${historyViewSchema}
CREATE TABLE parcels(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, platform TEXT NOT NULL,
  centavos INTEGER NOT NULL CHECK(centavos > 0), expected TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Ordered','Shipped','Out for delivery','Delivered')),
  debt_id INTEGER UNIQUE REFERENCES debts(id), prepaid INTEGER NOT NULL CHECK(prepaid IN (0,1)),
  CHECK(prepaid=0 OR debt_id IS NULL)
) STRICT;
ALTER TABLE ledger ADD COLUMN parcel_id INTEGER REFERENCES parcels(id)
  CHECK(parcel_id IS NULL OR (kind='expense' AND occurrence_id IS NULL));
CREATE TABLE carts(
  id INTEGER PRIMARY KEY, ledger_id INTEGER UNIQUE REFERENCES ledger(id), day TEXT NOT NULL
) STRICT;
CREATE TABLE items(
  id INTEGER PRIMARY KEY, cart_id INTEGER NOT NULL REFERENCES carts(id), name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity > 0), centavos INTEGER NOT NULL CHECK(centavos > 0),
  removed INTEGER NOT NULL CHECK(removed IN (0,1))
) STRICT;
CREATE UNIQUE INDEX one_undo_per_cart ON items(cart_id) WHERE removed=1;
PRAGMA user_version=6;
`;

export async function load(db: SQLiteDatabase) {
  const source: Record<string, unknown> = {};
  for (const key of keys) source[key] = await db.getAllAsync('SELECT * FROM ' + key + ' ORDER BY id');
  const pref = await db.getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE id=1');
  source.prefs = pref ? JSON.parse(pref.value) : defaults;
  const data = decode(source);
  validate(data);
  return data;
}

type Row = { id: number; [key: string]: string | number | null };
async function writeRows(db: SQLiteDatabase, key: Table, rows: Row[], prior?: Row[]) {
  const cols = Object.keys(tables[key].shape);
  const before = new Map(prior?.map((r) => [r.id, r]));
  const sql =
    'INSERT INTO ' +
    key +
    ' (' +
    cols.join(',') +
    ') VALUES (' +
    cols.map(() => '?').join(',') +
    ') ON CONFLICT(id) DO UPDATE SET ' +
    cols
      .slice(1)
      .map((c) => c + '=excluded.' + c)
      .join(',');
  for (const row of rows) {
    const old = before.get(row.id);
    if (old && cols.every((c) => old[c] === row[c])) continue;
    await db.runAsync(
      sql,
      cols.map((c) => row[c] ?? null),
    );
  }
}

// The provider owns a single serialized writer. Identifiers come exclusively
// from the compiled schema. Replacement and validation share a transaction.
export async function save(
  db: SQLiteDatabase, input: unknown, prior?: Data, hiddenHistory?: ReadonlySet<string>,
) {
  const data = decode(input);
  if (prior) {
    logSavings(prior, data);
    logCorrections(prior, data);
    validateChange(prior, data);
  } else validate(data);
  await db.withTransactionAsync(async () => {
    await db.execAsync('PRAGMA defer_foreign_keys=ON;');
    for (const key of [...keys].reverse()) {
      if (!prior) await db.execAsync('DELETE FROM ' + key);
      else {
        const ids = new Set(data[key].map((row) => row.id));
        for (const old of prior[key])
          if (!ids.has(old.id)) await db.runAsync('DELETE FROM ' + key + ' WHERE id=?', old.id);
      }
    }
    for (const key of keys) await writeRows(db, key, data[key], prior?.[key]);
    await db.runAsync('INSERT OR REPLACE INTO preferences(id,value) VALUES(1,?)', JSON.stringify(data.prefs));
    if (hiddenHistory?.size) {
      const retained = prior ? retainHistoryKeys(hiddenHistory, prior, data) : new Set<string>();
      if (retained.size !== hiddenHistory.size) await saveHistoryKeys(db, retained);
    }
    const broken = await db.getFirstAsync('PRAGMA foreign_key_check');
    requireThat(!broken, 'Broken database relationship.');
    if (!prior) {
      const status = await db.getFirstAsync<{ integrity_check: string }>('PRAGMA integrity_check');
      requireThat(status?.integrity_check === 'ok', 'Integrity check failed.');
    }
  });
  return data;
}
