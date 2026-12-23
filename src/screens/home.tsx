import { deliveryReminder } from '../ledger/commerce';
import { activeGoals } from '../ledger/savings';
import React from 'react';
import { View } from 'react-native';
import { range } from '../ledger/calendar';
import { position } from '../ledger/balances';
import { loanTotals, recentEntries, report } from '../ledger/finance';
import { Activity } from './activity';
import { Progress, Schedule, schedules } from './plans';
import { Card, Heading, Label, Line, Money, s, SymbolIcon, Tap, useApp } from './ui';

export function Home() {
  const { d, t, today, go, prefs, busy } = useApp();
  const p = d.prefs;
  const { actual, held, available } = position(d, today);
  const { debts, receivables, payLater } = loanTotals(d, today);
  const { income, expense, net } = report(d, range('month', today)[0], today);
  const stackMonth =
    t.width / t.fontScale < 330 || (!p.hidden && (income >= 100000000 || expense >= 100000000));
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
                <Money value={actual} size={34} />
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
            return (
              <Card key={w} style={{ gap: 4 }}>
                <Heading title="Loans & PayLater" />
                {debts !== 0 && (
                  <Line title="Borrowed outstanding" onPress={() => go('Loans')}>
                    <Money value={debts} />
                  </Line>
                )}
                {payLater !== 0 && (
                  <Line title="PayLater outstanding" onPress={() => go('PayLater')}>
                    <Money value={payLater} />
                  </Line>
                )}
                {receivables !== 0 && (
                  <Line title="Owed to you" onPress={() => go('Loans')}>
                    <Money value={receivables} />
                  </Line>
                )}
              </Card>
            );
          case 'Cash flow':
            return (
              <Card key={w}>
                <Heading title="This month" action="Analytics" onPress={() => go('Analytics')} />
                <View style={stackMonth ? { gap: 12 } : s.wrap}>
                  {(
                    [
                      ['Income', income],
                      ['Spent', expense],
                    ] as const
                  ).map(([text, n], i) => (
                    <View key={text} style={stackMonth ? { gap: 4 } : [s.grow, { gap: 8, minWidth: 120 }]}>
                      <View style={s.row}>
                        <SymbolIcon
                          name={i ? 'arrow-top-right' : 'arrow-bottom-left'}
                          size={18}
                          color={i ? t.bad : t.good}
                        />
                        <Label style={{ flexShrink: 1 }} muted size={14}>
                          {text}
                        </Label>
                      </View>
                      <Money value={n} size={19} />
                    </View>
                  ))}
                </View>
                <View style={{ height: 1, backgroundColor: t.line }} />
                <Line title="Income less spending">
                  <Money value={net} color={net < 0 ? t.bad : t.good} />
                </Line>
              </Card>
            );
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
                    sub={deliveryReminder(row, today) + ' · ' + row.expected}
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
