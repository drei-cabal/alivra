import { migration2, migration3, migration4, migration5, migration6 } from './storage';
import type { SQLiteDatabase } from 'expo-sqlite';
import { schema, summarySql } from './schema';
import { historyViewSchema } from './historyView';

export async function initialize(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  // Provider initialization finishes before any screen gets this connection.
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!row || row.user_version > 6) throw new Error('Unsupported database version');
    if (row.user_version === 0) await db.execAsync(schema);
    if (row.user_version < 2) await db.execAsync(migration2);
    if (row.user_version < 3) await db.execAsync(migration3);
    if (row.user_version < 4) await db.execAsync(migration4);
    if (row.user_version < 5) await db.execAsync(migration5);
    if (row.user_version < 6) await db.execAsync(migration6);
    else await db.execAsync(historyViewSchema);
    if (row.user_version < 6 && (await db.getFirstAsync('PRAGMA foreign_key_check')))
      throw Error('Broken database relationship.');
  });
}

export async function readBalance(db: SQLiteDatabase, today = new Date()) {
  const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((value) => String(value).padStart(2, '0'))
    .join('-');
  const row = await db.getFirstAsync<{ balance: number }>(summarySql, day);
  if (!row || !Number.isSafeInteger(row.balance)) throw new Error('Invalid total');
  return row.balance;
}
