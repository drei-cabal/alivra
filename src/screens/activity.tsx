import React, { useState } from 'react';
import { View } from 'react-native';
import { DividedList } from './planRows';
import { availableFunds, combinedReserves } from '../ledger/balances';
import { historyRows } from '../ledger/history';
import { reservations } from '../ledger/savings';
import { Entry } from '../ledger/model';
import { range, validDay } from '../ledger/calendar';
import { balance, delta, report } from '../ledger/finance';
import {
  Action,
  Card,
  Choices,
  Field,
  Heading,
  Label,
  Line,
  Meter,
  Money,
  Option,
  options,
  s,
  SymbolIcon,
  Tap,
  useApp,
} from './ui';

export function Activity({ row: e }: { row: Entry }) {
  const { d, t, edit } = useApp();
  const a = d.accounts.find((x) => x.id === e.account_id);
  const cat = d.categories.find((x) => x.id === e.category_id);
  const loan = d.debts.find((x) => x.id === e.debt_id);
  const dest = d.accounts.find((x) => x.id === e.destination_id);
  const title = loan?.provider
    ? loan.name
    : e.note || cat?.name || loan?.name || e.kind.charAt(0).toUpperCase() + e.kind.slice(1);
  const amount = e.kind === 'purchase' ? -e.centavos : e.account_id === null ? e.centavos : delta(e);
  return (
    <Line
      icon={cat?.icon ?? (dest ? 'swap-horizontal' : loan ? 'hand-coin' : (a?.icon ?? 'wallet'))}
      color={cat?.color ?? a?.color}
      title={title}
      sub={[
        (e.kind === 'purchase'
          ? 'PayLater · ' + loan?.provider + ' · No cash movement'
          : (a?.name ?? 'External · No cash movement')) + (dest ? ' → ' + dest.name : ''),
        loan?.provider && e.kind === 'repay' ? 'PayLater payment' : e.kind,
        e.day,
        e.tags,
      ]
        .filter(Boolean)
        .join(' · ')}
      onPress={() =>
        ['borrow', 'lend', 'purchase'].includes(e.kind)
          ? edit({ table: 'debts', id: e.debt_id! })
          : edit({ table: 'ledger', id: e.id })
      }
    >
      <Money value={dest ? e.centavos : amount} color={e.account_id && amount > 0 ? t.good : t.text} />
    </Line>
  );
}

export function History({ account }: { account?: number }) {
  const { d, t, edit } = useApp();
  const [q, search] = useState(''),
    [kind, setKind] = useState(''),
    [sort, setSort] = useState('Newest');
  const [filter, setFilter] = useState(String(account ?? '')),
    [show, toggle] = useState(!!account);
  const [start, from] = useState(''),
    [end, to] = useState(''),
    [category, setCategory] = useState('');
  const [limit, more] = useState(40);
  const receipts = new Map(d.carts.filter((c) => c.ledger_id).map((c) => [c.ledger_id, c.id]));
  const rows = historyRows(d)
    .filter((e) => {
      if (
        (kind && e.kind !== kind) ||
        (filter && e.account_id !== +filter && e.destination_id !== +filter) ||
        (category && e.category_id !== +category) ||
        (start && start > e.day) ||
        (end && end < e.day)
      )
        return false;
      if (!q.trim()) return true;
      return [
        e.day,
        e.kind,
        e.note,
        e.tags,
        e.kind === 'expense' && receipts.has(e.id)
          ? d.items.filter((i) => i.cart_id === receipts.get(e.id)).map((i) => i.name).join(' ')
          : '',
        d.categories.find((c) => c.id === e.category_id)?.name,
        d.accounts.find((a) => a.id === e.account_id)?.name,
        d.accounts.find((a) => a.id === e.destination_id)?.name,
        d.debts.find((x) => x.id === e.debt_id)?.name,
        d.debts.find((x) => x.id === e.debt_id)?.provider,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase());
    })
    .sort((a, b) =>
      sort === 'Largest'
        ? Math.abs(b.centavos) - Math.abs(a.centavos)
        : (b.day.localeCompare(a.day) || b.id - a.id) * (sort === 'Newest' ? 1 : -1),
    );
  return (
    <>
      <Field title="Search" value={q} set={search} placeholder="Note, category, tag or account" />
      <View style={s.between}>
        <Action title={show ? 'Hide filters' : 'Filters & sort'} icon="tune" onPress={() => toggle(!show)} />
        <Action title="New entry" primary icon="plus" onPress={() => edit({ table: 'ledger', account })} />
      </View>
      {show && (
        <Card>
          <Choices title="Account" value={filter} set={setFilter} options={accountOptions(d.accounts)} />
          <Choices
            title="Type"
            value={kind}
            set={setKind}
            options={[
              ['', 'All'],
              ...options([
                'income',
                'expense',
                'adjustment',
                'transfer',
                'opening',
                'borrow',
                'lend',
                'repay',
                'collect',
                'purchase',
                'correction',
                'savings',
              ]),
            ]}
          />
          <Choices
            title="Category"
            value={category}
            set={setCategory}
            options={accountOptions(d.categories)}
          />
          <Choices
            title="Order"
            value={sort}
            set={setSort}
            options={options(['Newest', 'Oldest', 'Largest'])}
          />
          <Field title="From" value={start} set={from} placeholder="YYYY-MM-DD" />
          <Field title="Through" value={end} set={to} placeholder="YYYY-MM-DD" />
        </Card>
      )}
      {(start && !validDay(start)) || (end && !validDay(end)) || (start && end && end < start) ? (
        <Label color={t.bad}>Check the filter dates.</Label>
      ) : (
        <DividedList>
          <Label muted>
            {rows.length} {rows.length === 1 ? 'record' : 'records'}
          </Label>
          {rows.slice(0, limit).map((e) =>
            e.kind === 'correction' ? (
              <Line key={'c' + e.id} icon="history" title={e.label} sub={e.day + ' · Activity only'}>
                {e.centavos !== 0 && (
                  <View style={{ alignItems: 'flex-end' }}>
                    <Money value={e.centavos} />
                    {e.updated !== null && e.updated !== e.centavos && (
                      <>
                        <Label muted>Changed to</Label>
                        <Money value={e.updated} />
                      </>
                    )}
                  </View>
                )}
              </Line>
            ) : e.kind === 'savings' ? (
              <Line
                key={'s' + e.id}
                icon="piggy-bank"
                title={e.label}
                sub={[
                  e.day,
                  d.accounts.find((a) => a.id === e.account_id)?.name,
                  e.account_id ? 'Reserve only' : 'Target · Activity only',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onPress={
                  e.id < 0 && 'locked' in e && !e.locked
                    ? () => edit({ table: 'allocations', id: -e.id })
                    : undefined
                }
              >
                <Money value={e.centavos} />
              </Line>
            ) : (
              <Activity key={e.id} row={e} />
            ),
          )}
          {limit < rows.length && <Action title="Show more" onPress={() => more(limit + 40)} />}
        </DividedList>
      )}
    </>
  );
}
function accountOptions(items: { id: number; name: string }[]): Option[] {
  return [['', 'All'], ...items.map((x) => [String(x.id), x.name] as Option)];
}

export function Categories() {
  const { d, edit, change } = useApp();
  const table = 'categories';
  const [archived, setArchived] = useState(false);
  const sorted = d.categories.slice().sort((a, b) => a.position - b.position);
  const rows = sorted.filter((x) => !!x.archived === archived);
  function reorder(id: number, step: number) {
    const i = sorted.findIndex((c) => c.id === id),
      item = sorted[i];
    if (!item || !sorted[i + step]) return;
    const list = sorted.slice();
    list.splice(i, 1);
    list.splice(i + step, 0, item);
    change((x) => {
      for (const c of x.categories) c.position = list.findIndex((y) => y.id === c.id) + 1;
    });
  }
  return (
    <>
      <View style={s.between}>
        <Action title={archived ? 'Active' : 'Archived'} onPress={() => setArchived(!archived)} />
        <Action primary icon="plus" title="Category" onPress={() => edit({ table })} />
      </View>
      {!rows.length && (
        <Card>
          <Label muted>{archived ? 'No archived items.' : 'Add a category for your reports.'}</Label>
        </Card>
      )}
      {rows.map((a) => {
        const parent = d.categories.find((c) => c.id === a.parent_id);
        return (
          <Card key={a.id}>
            <Line
              title={a.name}
              icon={a.icon}
              color={a.color}
              sub={[a.type, parent?.name].filter(Boolean).join(' · ')}
              onPress={() => edit({ table, id: a.id })}
            >
              <SymbolIcon name="pencil-outline" />
            </Line>
            <View style={s.wrap}>
              {[-1, 1].map((step) => (
                <Tap
                  key={step}
                  label={step < 0 ? 'Move up' : 'Move down'}
                  style={{ width: 46, alignItems: 'center' }}
                  onPress={() => reorder(a.id, step)}
                >
                  <SymbolIcon name={step < 0 ? 'arrow-up' : 'arrow-down'} />
                </Tap>
              ))}
              <Action
                title={a.archived ? 'Restore' : 'Archive'}
                onPress={() =>
                  change((x) => {
                    const row = x[table].find((r) => r.id === a.id)!;
                    row.archived = a.archived ? 0 : 1;
                    if (row.archived) {
                      const ids = [a.id];
                      for (const c of x.categories)
                        if (c.parent_id === a.id) {
                          c.archived = 1;
                          ids.push(c.id);
                        }
                      for (const r of x.rules) if (ids.includes(r.category_id ?? 0)) r.paused = 1;
                    }
                  })
                }
              />
            </View>
          </Card>
        );
      })}
      <Label muted size={13}>
        Archiving keeps historical balances and pauses linked schedules. Tap a name to edit.
      </Label>
    </>
  );
}
export function Analytics() {
  const { d, t, today } = useApp();
  const [account, set] = useState(''),
    [from, start] = useState(range('month', today)[0]),
    [to, end] = useState(today);
  const held = reservations(d, to);
  const reserved = account ? (held.get(+account) ?? 0) : combinedReserves(held.values());
  const r = report(d, from, to, Number(account));
  const peak = r.trend.reduce((m, [, n]) => Math.max(m, Math.abs(n)), 1);
  return (
    <>
      <Card>
        <Choices title="Account" options={accountOptions(d.accounts)} value={account} set={set} />
        <Field title="From" value={from} set={start} />
        <Field title="Through" value={to} set={end} />
      </Card>
      {!validDay(from) || !validDay(to) || from > to ? (
        <Label color={t.bad}>Check the date range.</Label>
      ) : (
        <>
          <Card tinted>
            <Label muted>
              {account ? 'Balance' : 'All accounts including deleted'} at {to}
            </Label>
            <Money value={balance(d, to, Number(account))} size={28} />
            {reserved !== 0 && (
              <>
                <Line title="Reserved for goals">
                  <Money value={reserved} />
                </Line>
                <Line title="Available">
                  <Money value={availableFunds(balance(d, to, Number(account)), reserved)} />
                </Line>
              </>
            )}
            <Line title="Income">
              <Money color={t.good} value={r.income} />
            </Line>
            <Line title="Spending">
              <Money value={r.expense} />
            </Line>
            <Line title="Income less spending">
              <Money value={r.net} />
            </Line>
          </Card>
          <Card>
            <Heading title="Spending by category" />
            {!r.groups.length && <Label muted>No spending in this period.</Label>}
            {r.groups.map(([id, n]) => (
              <View key={String(id)} style={{ gap: 7 }}>
                <Line title={d.categories.find((x) => x.id === id)?.name ?? 'Uncategorized'}>
                  <Money value={n} />
                </Line>
                <Meter value={n} max={r.expense} />
              </View>
            ))}
          </Card>
          <Card>
            <Heading title="Monthly income less spending" />
            {!r.trend.length && <Label muted>No activity in this period.</Label>}
            {r.trend.map(([month, n]) => (
              <View key={month} style={{ gap: 7 }}>
                <Line title={month}>
                  <Money value={n} color={n < 0 ? t.bad : t.good} />
                </Line>
                <View style={{ height: 9, backgroundColor: t.line, borderRadius: 6 }}>
                  <View
                    style={{
                      marginLeft: ((n < 0 ? 50 - (50 * Math.abs(n)) / peak : 50) + '%') as `${number}%`,
                      width: ((50 * Math.abs(n)) / peak + '%') as `${number}%`,
                      height: 9,
                      borderRadius: 6,
                      backgroundColor: n < 0 ? t.bad : t.good,
                    }}
                  />
                </View>
              </View>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
