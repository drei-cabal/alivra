import { activeGoals } from '../ledger/savings';
import { useConfirm } from './dialogs';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Data, Rule } from '../ledger/model';
import { loanTotals, nextDue, outstanding, post, saved, spent } from '../ledger/finance';
import { Action, Card, Choices, Field, Heading, Label, Line, Meter, Money, s, useApp, Page, Glyph } from './ui';
import { Activity } from './activity';
import { DividedList } from './planRows';
import { deliveryReminder, parcelStatus } from '../ledger/commerce';
import { displayDate } from './display';

export function PlanMenu() {
  const { go, d, today } = useApp();
  const activeParcels = d.parcels.filter((parcel) => !parcelStatus(d, parcel, today).complete);
  const reminders = activeParcels.filter((parcel) => deliveryReminder(parcel, today)).length;
  const groups: [string, [Page, Glyph, number, string][]][] = [
    [
      'Financial planning',
      [
        ['Budgets', 'chart-donut', d.budgets.length, 'Spending limits'],
        ['Savings', 'piggy-bank', activeGoals(d).length, 'Reserved funds and goals'],
        ['Recurring', 'calendar-sync', d.rules.length, 'Upcoming and paused schedules'],
      ],
    ],
    [
      'Financial obligations',
      [
        ['Loans', 'hand-coin', d.debts.filter((x) => !x.provider).length, 'Borrowing and lending'],
        [
          'PayLater',
          'credit-card-outline',
          d.debts.filter((x) => x.provider).length,
          'Purchases and payments',
        ],
      ],
    ],
    [
      'Purchases and orders',
      [
        [
          'Parcels',
          'package-variant-closed',
          activeParcels.length,
          reminders ? 'Delivery reminders · ' + reminders : 'Track deliveries and payments',
        ],
        ['Shopping', 'cart-outline', d.carts.filter((c) => !c.ledger_id).length, 'Open carts and receipts'],
      ],
    ],
  ];
  return (
    <>
      {groups.map(([title, rows]) => (
        <View key={title} style={{ gap: 8 }}>
          <Heading title={title} />
          <DividedList>
            {rows.map(([name, icon, n, desc]) => (
              <Line key={name} icon={icon} title={name + ' · ' + n} sub={desc} onPress={() => go(name)} />
            ))}
          </DividedList>
        </View>
      ))}
    </>
  );
}

export function Progress({
  item,
}: {
  item: Data['budgets'][number] | Data['goals'][number];
  goal?: boolean;
}) {
  const { d, t, today, edit } = useApp();
  const isGoal = 'target' in item;
  const max = isGoal ? item.target : item.limit_amount;
  const value = isGoal ? saved(d, item.id, today) : spent(d, item, today);
  const desc = isGoal
    ? item.deadline
      ? 'By ' + displayDate(item.deadline, d.prefs.dateFormat)
      : 'Savings goal'
    : item.period === 'custom'
      ? displayDate(item.start ?? '', d.prefs.dateFormat) + ' – ' + displayDate(item.end ?? '', d.prefs.dateFormat)
      : item.period === 'week'
        ? 'This week'
        : 'This month';
  const done = value >= max;
  const overdue = isGoal && !done && item.deadline && item.deadline < today;
  const over = !isGoal && value > max;
  const tone = d.prefs.hidden
    ? t.muted
    : over
      ? t.bad
      : overdue
        ? t.warning
        : isGoal && done
          ? t.good
          : t.accent;
  return (
    <View style={{ gap: 8 }}>
      <Line
        title={item.name}
        sub={desc}
        onPress={() => edit({ table: isGoal ? 'goals' : 'budgets', id: item.id })}
      >
        <Label bold color={t.accent}>
          Edit
        </Label>
      </Line>
      {!d.prefs.hidden && <Meter max={max} value={isGoal ? Math.min(value, max) : value} />}
      <View style={s.between}>
        <Label bold color={tone} style={s.grow}>
          {d.prefs.hidden
            ? 'Remaining'
            : over
              ? 'Over'
              : isGoal && done
                ? 'Complete'
                : overdue
                  ? 'Past target date'
                  : 'Remaining'}
        </Label>
        <Money value={over ? value - max : Math.max(0, max - value)} size={18} color={tone} />
      </View>
      <View style={s.wrap}>
        <Label muted size={13}>
          {isGoal ? 'Reserved' : 'Spent'}
        </Label>
        <Money value={value} size={14} />
        <Label muted size={13}>
          {isGoal ? 'Target' : 'Limit'}
        </Label>
        <Money value={max} size={14} />
      </View>
    </View>
  );
}

export function Goals({ budgets = false }: { budgets?: boolean }) {
  const { d, edit, today } = useApp();
  const [open, set] = useState(0);
  const items = budgets ? d.budgets : activeGoals(d);
  return (
    <>
      <Action
        title={budgets ? 'New budget' : 'New savings goal'}
        icon="plus"
        primary
        onPress={() => edit({ table: budgets ? 'budgets' : 'goals' })}
      />
      {!items.length && (
        <Card>
          <Label muted>
            {budgets
              ? 'Limit spending across all categories or just one.'
              : 'Reserve money in an existing account without counting it as spending.'}
          </Label>
        </Card>
      )}
      {items.map((item) => (
        <Card key={item.id}>
          <Progress item={item} goal={!budgets} />
          {'target' in item ? (
            <>
              <View style={s.wrap}>
                <Action title="Contribute" onPress={() => edit({ table: 'allocations', link: item.id })} />
                {saved(d, item.id, today) > 0 && (
                  <Action
                    title="Withdraw"
                    onPress={() => edit({ table: 'allocations', link: item.id, withdraw: true })}
                  />
                )}
                <Action
                  title={open === item.id ? 'Close' : 'Contributions'}
                  onPress={() => set(open === item.id ? 0 : item.id)}
                />
              </View>
              {open === item.id &&
                d.allocations
                  .filter((a) => a.goal_id === item.id)
                  .map((a) => (
                    <Line
                      key={a.id}
                      title={d.accounts.find((x) => x.id === a.account_id)!.name}
                      sub={
                        (a.centavos < 0 ? 'Withdrawal' : 'Contribution') + ' · ' +
                        displayDate(a.day, d.prefs.dateFormat)
                      }
                      onPress={
                        d.accounts.find((x) => x.id === a.account_id)?.archived
                          ? undefined
                          : () => edit({ table: 'allocations', id: a.id })
                      }
                    >
                      <Money value={a.centavos} />
                    </Line>
                  ))}
            </>
          ) : (
            <Label muted size={13}>
              {d.categories.find((c) => c.id === item.category_id)?.name ?? 'All categories'}
            </Label>
          )}
        </Card>
      ))}
    </>
  );
}
export const loanRouteIds = { borrow: 1, lend: 2 } as const;

export function Loans({
  payLater = false,
  initialSide,
}: {
  payLater?: boolean;
  initialSide?: Data['debts'][number]['side'];
}) {
  const { d, today, edit, go } = useApp();
  const [query, search] = useState('');
  const [side, setSide] = useState<string>(initialSide ?? 'all');
  const totals = loanTotals(d, today);
  const principals = new Map(
    d.ledger
      .filter((e) => e.kind === 'borrow' || e.kind === 'lend' || e.kind === 'purchase')
      .map((e) => [e.debt_id, e]),
  );
  const matches = d.debts.filter(
    (x) =>
      !!x.provider === payLater &&
      (payLater || side === 'all' || x.side === side) &&
      [x.name, x.provider].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <Action
        primary
        title={payLater ? 'New purchase' : 'New loan'}
        icon="plus"
        onPress={() => edit({ table: 'debts', payLater })}
      />
      <Card tinted>
        {payLater ? (
          <Line title="PayLater outstanding">
            <Money value={totals.payLater} size={20} />
          </Line>
        ) : (
          <>
            <Line title="You owe">
              <Money value={totals.debts} size={18} />
            </Line>
            <Line title="Owed to you">
              <Money value={totals.receivables} size={18} />
            </Line>
          </>
        )}
      </Card>
      {!payLater && (
        <Choices
          title="Loan direction"
          value={side}
          set={setSide}
          options={[
            ['all', 'All'],
            ['borrow', 'Borrowed'],
            ['lend', 'Lent'],
          ]}
        />
      )}
      <Field
        title={payLater ? 'Search PayLater' : 'Search loans'}
        value={query}
        set={search}
        placeholder={payLater ? 'Product or provider' : 'Person or organization'}
      />
      <DividedList>
        {!matches.length && (
          <Label muted>
            {payLater
              ? query
                ? 'No matching purchases.'
                : 'No purchases yet.'
              : query || side !== 'all'
                ? 'No matching loans.'
                : 'No loans yet.'}
          </Label>
        )}
        {matches.map((x) => {
          const principal = principals.get(x.id)!;
          const amount = totals.amounts.get(x.id) ?? 0;
          const status =
            principal.day > today
              ? 'Upcoming'
              : !amount
                ? 'Paid'
                : amount < principal.centavos
                  ? 'Partly paid'
                  : 'Pending';
          const due =
            x.due && (amount && x.due < today ? 'Overdue · ' : 'Due ') + displayDate(x.due, d.prefs.dateFormat);
          const direction = !payLater && (x.side === 'borrow' ? 'Borrowed' : 'Lent');
          return (
            <Line
              key={x.id}
              title={payLater ? x.name + ' · ' + x.provider : x.name}
              sub={[direction, status, due].filter(Boolean).join(' · ')}
              onPress={() => go(payLater ? 'Purchase' : 'Loan', x.id)}
            >
              <Money value={amount} />
            </Line>
          );
        })}
      </DividedList>
    </>
  );
}

export function LoanDetail({ id, payLater = false }: { id: number; payLater?: boolean }) {
  const { d, today, edit, go, t } = useApp();
  const loan = d.debts.find((x) => x.id === id);
  const rows = d.ledger.filter((e) => e.debt_id === id);
  const principal = rows.find((e) => e.kind === (payLater ? 'purchase' : loan?.side));
  React.useEffect(() => {
    if (!loan) go(payLater ? 'PayLater' : 'Loans');
  }, [loan, go, payLater]);
  if (!loan || !principal) return null;
  const left = outstanding(d, id, today);
  const payments = rows
    .filter((e) => e !== principal)
    .sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id);
  const payable = outstanding(d, id, '9999-12-31');
  const account = d.accounts.find((a) => a.id === principal.account_id);
  return (
    <>
      <Card tinted>
        <Heading title={loan.name} action="Edit" onPress={() => edit({ table: 'debts', id })} />
        <Label muted>
          {payLater
            ? loan.provider + ' · ' + displayDate(principal.day, d.prefs.dateFormat)
            : (loan.side === 'borrow' ? 'Borrowed' : 'Lent') +
              ' · ' +
              displayDate(principal.day, d.prefs.dateFormat) +
              ' · ' +
              (account?.name ?? 'No account')}
        </Label>
        <Line title={payLater ? 'Purchase amount' : 'Principal'}>
          <Money value={principal.centavos} />
        </Line>
        <Line
          title={principal.day > today ? 'Upcoming' : left ? 'Outstanding' : 'Settled'}
          sub={loan.due ? 'Due ' + displayDate(loan.due, d.prefs.dateFormat) : undefined}
        >
          <Money value={left} color={loan.due && loan.due < today && left ? t.bad : t.accent} />
        </Line>
        {!!principal.note && <Label>{principal.note}</Label>}
        {!!principal.tags && <Label muted>{principal.tags}</Label>}
      </Card>
      {left > payable && <Label muted>Scheduled payments count toward your payment limit.</Label>}
      {left > 0 && payable > 0 && (
        <Action
          primary
          title={
            payLater ? 'Record payment' : loan.side === 'borrow' ? 'Record repayment' : 'Record collection'
          }
          onPress={() => edit({ table: 'ledger', link: id })}
        />
      )}
      <DividedList>
        <Heading title="Payment history" />
        {!payments.length && <Label muted>No payments yet.</Label>}
        {payments.map((e) => (
          <Activity key={e.id} row={e} />
        ))}
      </DividedList>
    </>
  );
}
export function schedules(d: Data) {
  return d.rules.map((r) => ({ r, day: nextDue(d, r) })).sort((a, b) => a.day.localeCompare(b.day));
}
export function Schedule({ r, day }: { r: Rule; day: string }) {
  const { t, today, d, edit } = useApp();
  return (
    <Line
      title={r.note || d.categories.find((c) => c.id === r.category_id)?.name || r.kind}
      icon="calendar-month-outline"
      sub={
        r.paused
          ? day
            ? 'Paused · Next unposted ' + day
            : 'Paused'
          : !day
            ? 'Finished'
            : (day < today ? 'Overdue' : day === today ? 'Due today' : 'Upcoming') +
              ' · ' + displayDate(day, d.prefs.dateFormat)
      }
      onPress={() => edit({ table: 'rules', id: r.id })}
    >
      <Money value={r.centavos} color={day && day < today && !r.paused ? t.bad : t.text} />
    </Line>
  );
}
export function Recurring() {
  const confirm = useConfirm();
  const { d, change, edit } = useApp();
  return (
    <>
      <Action primary title="New schedule" icon="plus" onPress={() => edit({ table: 'rules' })} />
      <Label muted>
        {d.prefs.auto
          ? 'Due entries post automatically when the app opens.'
          : 'Confirm each occurrence here. Early confirmations use the scheduled date.'}
      </Label>
      {schedules(d).map(({ r, day }) => (
        <Card key={r.id}>
          <Schedule r={r} day={day} />
          <Label muted>
            {r.kind} · Every {r.step} {r.unit}
            {r.step === 1 ? '' : 's'} · {d.accounts.find((a) => a.id === r.account_id)?.name}
          </Label>
          <View style={s.wrap}>
            {!r.paused && day && (
              <Action
                title="Confirm"
                onPress={() =>
                  confirm(
                    'Post this entry?',
                    'Record it on ' + day + '.',
                    () => change((x) => post(x, r, day)),
                    'Post',
                  )
                }
              />
            )}
            <Action
              title={r.paused ? 'Resume' : 'Pause'}
              onPress={() =>
                change((x) => {
                  const current = x.rules.find((y) => y.id === r.id)!;
                  if (
                    current.paused &&
                    (x.accounts.some((a) => a.id === r.account_id && a.archived) ||
                      x.categories.some((c) => c.id === r.category_id && c.archived))
                  )
                    throw Error('Choose active items first.');
                  current.paused = current.paused ? 0 : 1;
                })
              }
            />
          </View>
        </Card>
      ))}
    </>
  );
}
