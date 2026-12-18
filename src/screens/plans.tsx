import React, { useState } from 'react';
import { View } from 'react-native';
import { Data, Rule } from '../ledger/model';
import { nextDue, outstanding, post, saved, spent } from '../ledger/finance';
import { Action, Card, Heading, Label, Line, Meter, Money, s, useApp, confirm, Page, Glyph } from './ui';
import { Activity } from './activity';

export function PlanMenu() {
  const { go, d } = useApp();
  return (
    <Card>
      {(
        [
          ['Budgets', 'chart-donut', d.budgets.length, 'Weekly, monthly and custom limits'],
          ['Savings', 'piggy-bank', d.goals.length, 'Set money aside for goals'],
          ['Recurring', 'calendar-sync', d.rules.length, 'Review upcoming payments'],
          ['Loans', 'hand-coin', d.debts.length, 'Track borrowing and lending'],
        ] as [Page, Glyph, number, string][]
      ).map(([name, icon, n, desc]) => (
        <Line key={name} icon={icon} title={name + ' · ' + n} sub={desc} onPress={() => go(name)} />
      ))}
    </Card>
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
  const { d, edit } = useApp();
  const [open, set] = useState(0);
  const items = budgets ? d.budgets : d.goals;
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
                      sub={a.day}
                      onPress={() => edit({ table: 'allocations', id: a.id })}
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
export function Loans() {
  const { d, t, today, edit } = useApp();
  return (
    <>
      <Action primary title="New loan" icon="plus" onPress={() => edit({ table: 'debts' })} />
      {!d.debts.length && (
        <Card>
          <Label muted>Principal and repayments affect accounts without changing income or expenses.</Label>
        </Card>
      )}
      {d.debts.map((x) => {
        const rows = d.ledger.filter((e) => e.debt_id === x.id);
        const left = outstanding(d, x.id, today);
        return (
          <Card key={x.id}>
            <Line
              title={x.name}
              icon="hand-coin"
              sub={x.side === 'borrow' ? 'I borrowed' : 'I lent'}
              onPress={() => edit({ table: 'debts', id: x.id })}
            />
            <Line title={left ? 'Outstanding' : 'Settled'} sub={x.due ? 'Due ' + x.due : undefined}>
              <Money value={left} color={x.due && x.due < today && left ? t.bad : t.accent} />
            </Line>
            {rows.map((e) => (
              <Activity key={e.id} row={e} />
            ))}
            {left > 0 && (
              <Action
                title={x.side === 'borrow' ? 'Record repayment' : 'Record collection'}
                onPress={() => edit({ table: 'ledger', link: x.id })}
              />
            )}
          </Card>
        );
      })}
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
