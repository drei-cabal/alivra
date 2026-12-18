export const schemaVersion = 1;

// One transaction owns both sides of a transfer. Only opening entries and
// adjustments accept signed amounts. All other directions follow from kind.
export function ledgerSchema(optionalLoans: boolean, purchases = false) {
  const debtKinds = "'borrow','lend','repay','collect'" + (purchases ? ",'purchase'" : '');
  return `
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY,
  account_id INTEGER ${optionalLoans ? '' : 'NOT NULL'} REFERENCES accounts(id) ON DELETE RESTRICT,
  destination_id INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK(kind IN (
    'opening','adjustment','income','expense','transfer',
    ${debtKinds}
  )),
  centavos INTEGER NOT NULL CHECK (
    typeof(centavos) = 'integer' AND centavos BETWEEN -9007199254740991 AND 9007199254740991
    AND centavos <> 0 AND (centavos > 0 OR kind IN ('opening','adjustment'))
  ),
  day TEXT NOT NULL CHECK (
    day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    AND date(day,'+0 days') IS day AND day >= '0001-01-01'
  ),
  CHECK (account_id IS NOT NULL OR kind IN (${debtKinds})),
  CHECK (kind <> 'purchase' OR account_id IS NULL),
  CHECK ((kind = 'transfer') = (destination_id IS NOT NULL)),
  CHECK (destination_id IS NULL OR destination_id <> account_id)
);
CREATE UNIQUE INDEX one_opening ON ledger(account_id) WHERE kind='opening';
CREATE INDEX ledger_day ON ledger(day,account_id);
CREATE INDEX ledger_source ON ledger(account_id,day);
CREATE INDEX ledger_destination ON ledger(destination_id,day) WHERE destination_id IS NOT NULL;

CREATE VIEW movements AS
  SELECT id, day, account_id, kind,
    CASE WHEN kind IN ('expense','transfer','lend','repay')
      THEN -centavos ELSE centavos END AS delta
  FROM ledger WHERE account_id IS NOT NULL
  UNION ALL
  SELECT id, day, destination_id, kind, centavos FROM ledger WHERE kind='transfer';

`;
}

export const schema = `
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(trim(name)) > 0),
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
);

${ledgerSchema(false)}
PRAGMA user_version = 1;
`;

export const summarySql = `
  SELECT COALESCE(SUM(delta),0) AS balance,
    COALESCE(SUM(CASE WHEN kind='income' THEN delta ELSE 0 END),0) AS income,
    COALESCE(SUM(cost),0) AS expenses
  FROM (
    SELECT day, kind, delta, CASE WHEN kind='expense' THEN -delta ELSE 0 END AS cost FROM movements
    UNION ALL
    SELECT day, kind, 0, centavos FROM ledger WHERE kind='purchase'
  ) WHERE day <= ?`;
