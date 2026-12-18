import React from 'react';
import { View } from 'react-native';
import { range } from '../ledger/calendar';
import { balance, recentEntries, report } from '../ledger/finance';
import { Activity } from './activity';
import { Progress, Schedule, schedules } from './plans';
import { Card, Heading, Label, Line, Money, s, SymbolIcon, Tap, useApp } from './ui';

export function Home() {
  const { d, t, today, go, prefs } = useApp();
  const p = d.prefs;
  const { income, expense, net } = report(d, range('month', today)[0], today);
  const recent = p.disabled.includes('Recent') ? [] : recentEntries(d, today);
  const due = schedules(d)
    .filter((x) => !x.r.paused && x.day)
    .slice(0, 3);
  return (
    <>
      {p.widgets
        .filter((w) => !p.disabled.includes(w))
        .map((w) => {
          switch (w) {
            case 'Balance':
              return (
                <Card tinted key={w} style={{ borderRadius: 27, paddingHorizontal: 22 }}>
                  <View style={s.between}>
                    <Label bold color={t.accent}>
                      Total balance
                    </Label>
                    <Tap
                      label={p.hidden ? 'Show amounts' : 'Hide amounts'}
                      style={{ width: 46, alignItems: 'flex-end' }}
                      onPress={() => prefs({ hidden: !p.hidden })}
                    >
                      <SymbolIcon name={p.hidden ? 'eye-off-outline' : 'eye-outline'} />
                    </Tap>
                  </View>
                  <Money value={balance(d, today)} size={36} />
                  <View style={s.between}>
                    <Label muted size={13}>
                      PHP · All accounts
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
            case 'Cash flow':
              return (
                <Card key={w}>
                  <Heading title="This month" action="Analytics" onPress={() => go('Analytics')} />
                  <View style={s.row}>
                    {(
                      [
                        ['Income', income],
                        ['Spent', expense],
                      ] as const
                    ).map(([text, n], i) => (
                      <View key={text} style={[s.grow, { gap: 6 }]}>
                        <View style={s.row}>
                          <SymbolIcon
                            name={i ? 'arrow-top-right' : 'arrow-bottom-left'}
                            size={18}
                            color={i ? t.bad : t.good}
                          />
                          <Label muted size={14}>
                            {text}
                          </Label>
                        </View>
                        <Money value={n} size={19} />
                      </View>
                    ))}
                  </View>
                  <View style={{ height: 1, backgroundColor: t.line }} />
                  <Line title="Net cash flow">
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
              return due.length ? (
                <Card key={w}>
                  <Heading title={w} action="Manage" onPress={() => go('Recurring')} />
                  {due.map((x) => (
                    <Schedule key={x.r.id} {...x} />
                  ))}
                </Card>
              ) : null;
            default: {
              const items = w === 'Budgets' ? d.budgets : d.goals;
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

      <Tap onPress={() => go('Preferences')}>
        <View style={[s.row, { justifyContent: 'center' }]}>
          <SymbolIcon name="tune" size={19} />
          <Label color={t.accent} bold size={14}>
            Customize overview
          </Label>
        </View>
      </Tap>
    </>
  );
}
