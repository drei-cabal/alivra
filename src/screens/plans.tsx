import { activeGoals } from '../ledger/savings';
import { useConfirm } from './dialogs';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Data, Rule } from '../ledger/model';
import { loanTotals, nextDue, outstanding, post, saved, spent } from '../ledger/finance';
import {
  Action,
  Card,
  Field,
  Heading,
  Label,
  Line,
  Meter,
  Money,
  s,
  useApp,
  Page,
  Glyph,
} from './ui';
import { Activity } from './activity';
import { DividedList } from './planRows';
import { deliveryReminder } from '../ledger/commerce';

export function PlanMenu() {
  const { go, d, today } = useApp();
  const incoming = d.parcels.filter((p) => p.status !== 'Delivered');
  const reminders = incoming.filter((p) => deliveryReminder(p, today)).length;
  return (
    <DividedList>
      {(
        [
          ['Budgets', 'chart-donut', d.budgets.length, 'Weekly, monthly and custom limits'],
          ['Savings', 'piggy-bank', activeGoals(d).length, 'Set money aside for goals'],
          ['Recurring', 'calendar-sync', d.rules.length, 'Review upcoming payments'],
          ['Loans', 'hand-coin', d.debts.filter((x) => !x.provider).length, 'Track borrowing and lending'],
          [
            'PayLater',
            'credit-card-outline',
            d.debts.filter((x) => x.provider).length,
            'Purchases and payments',
          ],
          [
            'Parcels',
            'package-variant-closed',
            incoming.length,
            reminders ? 'Delivery reminders · ' + reminders : 'Track incoming orders',
          ],
          [
            'Shopping',
            'cart-outline',
            d.carts.filter((c) => !c.ledger_id).length,
            'Shopping lists and checkout',
          ],
        ] as [Page, Glyph, number, string][]
      ).map(([name, icon, n, desc]) => (
        <Line key={name} icon={icon} title={name + ' · ' + n} sub={desc} onPress={() => go(name)} />
      ))}
    </DividedList>
  );
}

export function Progress({
  item,
  goal = false,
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
      ? 'By ' + item.deadline
      : 'Savings goal'
    : item.period === 'custom'
      ? item.start + ' – ' + item.end
      : item.period === 'week'
        ? 'This week'
        : 'This month';
  const done = value >= max;
  return (
    <View style={{ gap: 8 }}>
      <Line
        title={item.name}
        sub={desc}
        onPress={() => edit({ table: isGoal ? 'goals' : 'budgets', id: item.id })}
      >
        <Label bold color={!isGoal && value > max ? t.bad : t.accent}>
          {goal && done ? 'Complete' : Math.round((value / max) * 100) + '%'}
        </Label>
      </Line>
      <Meter max={max} value={value} />
      <View style={s.between}>
        <Money value={value} size={14} />
        <View style={[s.row, { flexShrink: 1 }]}>
          <Label muted size={13}>
            {value > max ? 'Over' : 'Left'}
          </Label>
          <Money value={Math.abs(max - value)} size={14} color={value > max && !isGoal ? t.bad : t.muted} />
        </View>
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
              <Line title="Target">
                <Money value={item.target} />
              </Line>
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
                      sub={(a.centavos < 0 ? 'Withdrawal' : 'Contribution') + ' · ' + a.day}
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
            <Line title={d.categories.find((c) => c.id === item.category_id)?.name ?? 'All categories'}>
              <Money value={item.limit_amount} />
            </Line>
          )}
        </Card>
      ))}
    </>
  );
}
export function Loans({ payLater = false }: { payLater?: boolean }) {
  const { d, today, edit, go } = useApp();
  const [query, search] = useState('');
  const { amounts } = loanTotals(d, today);
  const matches = d.debts.filter(
    (x) =>
      !!x.provider === payLater &&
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
              : query
                ? 'No matching loans.'
                : 'No loans yet.'}
          </Label>
        )}
        {matches.map((x) => (
          <Line
            key={x.id}
            title={payLater ? x.name + ' · ' + x.provider : x.name}
            onPress={() => go(payLater ? 'Purchase' : 'Loan', x.id)}
          >
            <Money value={amounts.get(x.id) ?? 0} />
          </Line>
        ))}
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
  const account = d.accounts.find((a) => a.id === principal.account_id);
  return (
    <>
      <Card tinted>
        <Heading title={loan.name} action="Edit" onPress={() => edit({ table: 'debts', id })} />
        <Label muted>
          {payLater
            ? loan.provider + ' · ' + principal.day
            : (loan.side === 'borrow' ? 'Borrowed' : 'Lent') +
              ' · ' +
              principal.day +
              ' · ' +
              (account?.name ?? 'No account')}
        </Label>
        <Line title={payLater ? 'Purchase amount' : 'Principal'}>
          <Money value={principal.centavos} />
        </Line>
        <Line
          title={principal.day > today ? 'Upcoming' : left ? 'Outstanding' : 'Settled'}
          sub={loan.due ? 'Due ' + loan.due : undefined}
        >
          <Money value={left} color={loan.due && loan.due < today && left ? t.bad : t.accent} />
        </Line>
        {!!principal.note && <Label>{principal.note}</Label>}
        {!!principal.tags && <Label muted>{principal.tags}</Label>}
      </Card>
      {left > 0 && (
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
          ? 'Paused'
          : !day
            ? 'Finished'
            : (day < today ? 'Overdue' : day === today ? 'Due today' : 'Upcoming') + ' · ' + day
      }
      onPress={() => edit({ table: 'rules', id: r.id })}
    >
      <Money value={r.centavos} color={day < today && !r.paused ? t.bad : t.text} />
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
