import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { schema, schemaVersion, summarySql } from '../src/ledger/schema.ts';
import { pesos } from '../src/ledger/money.ts';

function setup(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(schema);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, schemaVersion);
  db.exec("INSERT INTO accounts(name) VALUES ('Cash'),('Bank')");
  return db;
}
const insert = 'INSERT INTO ledger(account_id,kind,centavos,destination_id,day) VALUES(1,?,?,?,?)';
const day = '2024-02-29';

test('both transfer legs change together and principal stays out of reports', () => {
  const db = setup();
  const post = db.prepare(insert);
  for (const [kind, amount] of [
    ['opening',10000], ['income',1000], ['expense',230], ['adjustment',-70],
    ['borrow',500], ['lend',300], ['repay',100], ['collect',50],
  ]) post.run(kind,amount,null,day);
  post.run('transfer',4000,2,day);
  post.run('expense',10,null,'2024-03-01');
  const summary = () => ({...db.prepare(summarySql).get(day)});
  const total = {balance:10850,income:1000,expenses:230};
  assert.deepEqual(summary(), total);
  const bank = () => db.prepare('SELECT coalesce(sum(delta),0) AS cents FROM movements WHERE account_id=2').get().cents;
  assert.equal(bank(),4000);
  db.exec("UPDATE accounts SET archived=1 WHERE id=2; UPDATE ledger SET centavos=50 WHERE kind='transfer'");
  assert.equal(bank(),50);
  assert.deepEqual(summary(),total);
  db.exec("DELETE FROM ledger WHERE kind='transfer'");
  assert.equal(bank(),0);
  assert.deepEqual(summary(),total);
  db.close();
});

test('invalid dates, fractional money and invalid relationships fail', () => {
  const db = setup();
  const post = db.prepare(insert);
  for (const args of [
    ['income',1,null,'2023-02-29'], ['expense',1,null,'2024-04-31'],
    ['transfer',1,1,day], ['transfer',1,3,day], ['transfer',1,null,day],
    ['income',1,2,day], ['expense',0,null,day], ['income',1.1,null,day],
    ['expense',-1,null,day], ['income',2**53,null,day],
  ]) assert.throws(() => post.run(...args), /constraint/i);
  post.run('opening',-10,null,day);
  assert.throws(() => post.run('opening',10,null,day), /unique/i);
  db.close();
});

test('rollback and reopen retain only committed records', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-test-'));
  const path = join(dir,'test.db');
  let db = setup(path);
  try {
    db.prepare(insert).run('income',42,null,day);
    db.exec('BEGIN; DELETE FROM ledger; ROLLBACK;');
    db.close();
    db = new DatabaseSync(path);
    assert.equal(db.prepare(summarySql).get(day).balance,42);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  } finally {
    db.close();
    rmSync(dir,{recursive:true});
  }
});

test('PHP formatting preserves centavos', () => {
  assert.equal(pesos(-1),'-₱0.01');
  assert.equal(pesos(Number.MAX_SAFE_INTEGER),'₱90,071,992,547,409.91');
  assert.throws(() => pesos(0.01));
});
