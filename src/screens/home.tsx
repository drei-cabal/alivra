import { deliveryReminder } from '../ledger/commerce';
import { activeGoals } from '../ledger/savings';
import React from 'react';
import { View } from 'react-native';
import { range } from '../ledger/calendar';
import { position } from '../ledger/balances';
import { loanTotals, recentEntries, report } from '../ledger/finance';
import { pesos } from '../ledger/money';
import { Activity } from './activity';
import { displayDate } from './display';
import { loanRouteIds, Progress, Schedule, schedules } from './plans';
import { Card, Heading, Label, Line, Money, s, SymbolIcon, Tap, typeSize, useApp } from './ui';

function MonthlyActivity({
  income,
  expense,
  net,
}: Pick<ReturnType<typeof report>, 'income' | 'expense' | 'net'>) {
  const { d, t, go } = useApp();
  const hidden = d.prefs.hidden;
  const stack =
    t.width / t.fontScale < 340 ||
    (!hidden && Math.max(pesos(income).length, pesos(expense).length) > 11);
  const result = net > 0 ? 'Surplus' : net < 0 ? 'Deficit' : 'Balanced';
  return (
    <Card>
      <Heading title="This month" action="Analytics" onPress={() => go('Analytics')} />
      <View style={stack ? { gap: 8 } : { flexDirection: 'row', gap: 8 }}>
        {([
          ['Income', income, 'arrow-bottom-left', t.good],
          ['Spending', expense, 'arrow-top-right', t.bad],
        ] as const).map(([label, amount, icon, color]) => (
          <View
            key={label}
            style={[
              !stack && s.grow,
              { gap: 4, padding: t.gap, borderRadius: 12, backgroundColor: color + '12' },
            ]}
          >
            <View style={s.row}>
              <SymbolIcon name={icon} size={18} color={color} />
              <Label muted size={14} style={{ flexShrink: 1 }}>
                {label}
              </Label>
            </View>
            <Money value={amount} size={19} />
          </View>
        ))}
      </View>
      <View style={{ height: 1, backgroundColor: t.line }} />
      <Line title="Income less spending" sub={hidden ? undefined : result}>
        <Money value={net} color={net < 0 ? t.bad : net > 0 ? t.good : t.text} />
      </Line>
    </Card>
  );
}

function Obligations({
  debts,
  payLater,
  receivables,
}: Pick<ReturnType<typeof loanTotals>, 'debts' | 'payLater' | 'receivables'>) {
  const { d, t, go } = useApp();
  const rows = ([
    ['Borrowed outstanding', debts, 'hand-coin-outline', t.bad, 'Loans', loanRouteIds.borrow],
    ['PayLater outstanding', payLater, 'credit-card-clock-outline', t.warning, 'PayLater', undefined],
    ['Owed to you', receivables, 'cash-clock', t.good, 'Loans', loanRouteIds.lend],
  ] as const).filter(([, amount]) => amount !== 0);
  return (
    <Card style={{ gap: 4 }}>
      <Heading title="Loans & PayLater" />
      {rows.map(([title, amount, icon, tone, page, filter], index) => {
        const stack =
          t.width / t.fontScale < 340 ||
          (!d.prefs.hidden && (amount === null || pesos(amount).length > 11));
        return (
          <Tap
            key={title}
            onPress={() => go(page, filter)}
            style={{
              paddingVertical: 7,
              borderTopWidth: index ? 1 : 0,
              borderTopColor: t.line,
              gap: 4,
            }}
          >
            <View style={s.row}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 11,
                  backgroundColor: tone + '12',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <SymbolIcon name={icon} size={18} color={tone} />
              </View>
              <Label style={s.grow}>{title}</Label>
              {!stack && <Money value={amount} />}
              <SymbolIcon name="chevron-right" size={18} color={t.muted} />
            </View>
            {stack && <Money value={amount} />}
          </Tap>
        );
      })}
    </Card>
  );
}

export function Home() {
  const { d, t, today, go, prefs, busy } = useApp();
  const p = d.prefs;
  const { actual, held, available } = position(d, today);
  const { debts, receivables, payLater } = loanTotals(d, today);
  const { income, expense, net } = report(d, range('month', today)[0], today);
  const recent = p.disabled.includes('Recent') ? [] : recentEntries(d, today);
  const deliveries = d.parcels
    .filter((row) => deliveryReminder(row, today))
    .sort((a, b) => a.expected.localeCompare(b.expected));
  const due = schedules(d)
    .filter((x) => !x.r.paused && x.day)
    .slice(0, 3);
  const layout = p.widgets.filter((w) => !p.disabled.includes(w));
  const sections: ((typeof layout)[number] | 'Obligations')[] = [...layout];
  const index = layout.indexOf('Balance');
  if (index >= 0 && (debts !== 0 || payLater !== 0 || receivables !== 0)) {
    sections.splice(index + (layout[index + 1] === 'Cash flow' ? 2 : 1), 0, 'Obligations');
  }
  return (
    <>
      {sections.map((w) => {
        switch (w) {
          case 'Balance':
            return (
              <Card tinted key={w} style={{ gap: 4, paddingHorizontal: t.pad }}>
                <View style={s.between}>
                  <Label bold color={t.accent}>
                    Total balance
                  </Label>
                  <Tap
                    disabled={busy}
                    label={p.hidden ? 'Show amounts' : 'Hide amounts'}
                    style={{ width: 48, alignItems: 'flex-end' }}
                    onPress={() => prefs({ hidden: !p.hidden })}
                  >
                    <SymbolIcon name={p.hidden ? 'eye-off-outline' : 'eye-outline'} />
                  </Tap>
                </View>
                <Money value={actual} size={typeSize.balance} />
                {held !== 0 && (
                  <>
                    <Line title="Reserved for goals">
                      <Money value={held} />
                    </Line>
                    <Line title="Available">
                      <Money value={available} color={(available ?? 0) < 0 ? t.bad : t.text} />
                    </Line>
                  </>
                )}
                <View style={s.between}>
                  <Label style={s.grow} muted size={13}>
                    {p.excluded.length ? 'Included accounts · PHP' : 'All active accounts · PHP'}
                  </Label>
                  <Tap onPress={() => go('Accounts')}>
                    <View style={s.row}>
                      <Label bold size={14} color={t.accent}>
                        Accounts
                      </Label>
                      <SymbolIcon size={18} name="arrow-right" />
                    </View>
                  </Tap>
                </View>
              </Card>
            );
          case 'Obligations':
            return <Obligations key={w} debts={debts} payLater={payLater} receivables={receivables} />;
          case 'Cash flow':
            return <MonthlyActivity key={w} income={income} expense={expense} net={net} />;
          case 'Recent':
            return (
              <Card key={w}>
                <Heading title="Recent activity" action="View all" onPress={() => go('History')} />
                {recent.length ? (
                  recent.map((e) => <Activity key={e.id} row={e} />)
                ) : (
                  <Label muted>Your latest entries will appear here.</Label>
                )}
              </Card>
            );
          case 'Upcoming':
            return due.length || deliveries.length ? (
              <Card key={w}>
                <Heading title={w} action="Manage" onPress={() => go(due.length ? 'Recurring' : 'Parcels')} />
                {deliveries.slice(0, 3).map((row) => (
                  <Line
                    key={'parcel' + row.id}
                    icon="package-variant-closed"
                    title={row.name}
                    sub={deliveryReminder(row, today) + ' · ' + displayDate(row.expected, p.dateFormat)}
                    onPress={() => go('Parcel', row.id)}
                  />
                ))}
                {due.map((x) => (
                  <Schedule key={x.r.id} {...x} />
                ))}
              </Card>
            ) : null;
          default: {
            const items = w === 'Budgets' ? d.budgets : activeGoals(d);
            return items.length ? (
              <Card key={w}>
                <Heading title={w} action="View all" onPress={() => go(w)} />
                {items.slice(0, 3).map((item) => (
                  <Progress key={item.id} goal={w === 'Savings'} item={item} />
                ))}
              </Card>
            ) : null;
          }
        }
      })}
    </>
  );
}
