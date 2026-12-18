import { migration2, migration3 } from './storage';
import type { SQLiteDatabase } from 'expo-sqlite';
import { schema, summarySql } from './schema';

export async function initialize(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  // Provider initialization finishes before any screen gets this connection.
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!row || row.user_version > 3) throw new Error('Unsupported database version');
    if (row.user_version === 0) await db.execAsync(schema);
    if (row.user_version < 2) await db.execAsync(migration2);
    if (row.user_version < 3) await db.execAsync(migration3);
  });
}

export async function readBalance(db: SQLiteDatabase, today = new Date()) {
  const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
  const row = await db.getFirstAsync<{ balance: number }>(summarySql, day);
  if (!row || !Number.isSafeInteger(row.balance)) throw new Error('Invalid total');
  return row.balance;
}
