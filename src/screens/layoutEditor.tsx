import React, { useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { defaults, tabs, type Prefs } from '../ledger/model';
import { useConfirm } from './dialogs';
import { Action, Card, Choices, Glyph, Heading, Label, nav, options, s, SymbolIcon, Tap, useApp } from './ui';

const widgetInfo: Record<Prefs['widgets'][number], [string, Glyph, string]> = {
  Balance: ['Total Balance', 'wallet-outline', 'Included accounts and available funds'],
  'Cash flow': ['Monthly Activity', 'chart-box-outline', 'Income and spending'],
  Budgets: ['Budgets', 'target', 'Spending limits'],
  Savings: ['Savings', 'piggy-bank-outline', 'Goal progress'],
  Upcoming: ['Upcoming', 'calendar-clock', 'Schedules and deliveries'],
  Recent: ['Recent Activity', 'format-list-bulleted', 'Latest entries'],
};

export function LayoutEditor({
  group,
  setDragging,
}: {
  group: 'widgets' | 'tabs';
  setDragging: (active: boolean) => void;
}) {
  const { d, t, prefs, busy } = useApp();
  const confirm = useConfirm();
  const dashboard = group === 'widgets';
  const items = d.prefs[group];
  const launch = d.prefs.launchPage ?? 'Home';
  const heights = useRef(new Map<string, number>());
  const start = useRef(0);
  const offset = useRef(new Animated.Value(0)).current;
  const [drag, setDrag] = useState<number>();
  const stacked = t.width < 360 || t.fontScale > 1.15;
  const height = (index: number) => heights.current.get(items[index]!) ?? 64;

  function move(from: number, to: number) {
    if (busy || from === to || !items[to]) return;
    if (dashboard) {
      const widgets = [...d.prefs.widgets];
      widgets.splice(to, 0, ...widgets.splice(from, 1));
      prefs({ widgets });
    } else {
      const ordered = [...d.prefs.tabs];
      ordered.splice(to, 0, ...ordered.splice(from, 1));
      prefs({ tabs: ordered });
    }
  }

  function target(from: number, distance: number) {
    const step = Math.sign(distance);
    let to = from;
    let travel = Math.abs(distance);
    while (step && items[to + step] && travel >= height(to + step) / 2) {
      to += step;
      travel -= height(to);
    }
    return to;
  }

  function stop() {
    setDrag(undefined);
    offset.setValue(0);
    setDragging(false);
  }

  const shown = d.prefs.widgets.filter((widget) => !d.prefs.disabled.includes(widget));
  const preview = shown.map((key) => ({ key, label: widgetInfo[key][0], icon: widgetInfo[key][1] }));
  const balance = shown.indexOf('Balance');
  if (balance >= 0) {
    const after = shown[balance + 1] === 'Cash flow' ? balance + 2 : balance + 1;
    preview.splice(after, 0, { key: 'Balance', label: 'Loans & PayLater', icon: 'hand-coin-outline' });
  }

  return (
    <>
      <Card>
        <Heading title={dashboard ? 'Dashboard preview' : 'Navigation preview'} />
        {dashboard ? (
          <>
            <View style={s.wrap}>
              {preview.map(({ key, label, icon }) => (
                <View key={label} style={[s.row, {
                  backgroundColor: t.tint, borderRadius: 12, padding: 8, maxWidth: '100%',
                }]}>
                  <SymbolIcon name={icon} size={17} />
                  <Label size={13} style={{ flexShrink: 1 }}>{label}</Label>
                  {key === 'Balance' && label === 'Total Balance' && <Label muted>•••</Label>}
                </View>
              ))}
            </View>
            {!preview.length && <Label muted>No widgets visible.</Label>}
            {balance >= 0 && <Label muted>Loans & PayLater appears with Total Balance when money is owed.</Label>}
          </>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {d.prefs.tabs.map((item) => (
              <View key={item} style={{ flexGrow: 1, flexBasis: 62, minHeight: 48, padding: 4,
                borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                backgroundColor: item === launch ? t.tint : t.page }}>
                <SymbolIcon name={nav[item]} size={20} color={item === launch ? t.accent : t.muted} />
                <Label size={12} bold={item === launch}>{item}</Label>
              </View>
            ))}
          </View>
        )}
      </Card>
      <Card style={{ gap: 0 }}>
        <Heading title={dashboard ? 'Arrange widgets' : 'Arrange tabs'} />
        <Label muted>Drag the handle or use the arrows. Changes save immediately.</Label>
        {items.map((key, index) => {
          const widget = dashboard ? widgetInfo[key as Prefs['widgets'][number]] : null;
          const label = widget?.[0] ?? key;
          const hidden = dashboard && d.prefs.disabled.some((id) => id === key);
          return (
            <Animated.View key={key} onLayout={(e) => heights.current.set(key, e.nativeEvent.layout.height)}
              style={{ paddingVertical: 6, marginTop: 5, borderTopWidth: 1, borderColor: t.line,
                backgroundColor: drag === index ? t.tint : t.card, zIndex: drag === index ? 1 : 0,
                transform: [{ translateY: drag === index ? offset : 0 }] }}>
              <View style={[s.row, { gap: 0, flexWrap: stacked ? 'wrap' : 'nowrap' }]}>
                <View accessible={false} testID={'reorder-' + key}
                  style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
                  onStartShouldSetResponder={() => !busy}
                  onResponderGrant={(e) => {
                    start.current = e.nativeEvent.pageY;
                    setDrag(index);
                    setDragging(true);
                  }}
                  onResponderMove={(e) => offset.setValue(e.nativeEvent.pageY - start.current)}
                  onResponderTerminationRequest={() => false}
                  onResponderTerminate={stop}
                  onResponderRelease={(e) => {
                    const to = target(index, e.nativeEvent.pageY - start.current);
                    stop();
                    move(index, to);
                  }}>
                  <SymbolIcon name="drag-vertical" color={t.muted} />
                </View>
                <View style={[s.row, s.grow]}>
                  <SymbolIcon name={widget?.[1] ?? nav[key as keyof typeof nav]} size={19} />
                  <View style={s.grow}>
                    <Label bold>{label}</Label>
                    {widget && <Label muted size={13}>{hidden ? 'Hidden' : widget[2]}</Label>}
                  </View>
                </View>
                {stacked && <View style={{ width: '100%' }} />}
                {dashboard && <Tap label={(hidden ? 'Show ' : 'Hide ') + label} disabled={busy}
                  style={{ alignItems: 'center' }}
                  onPress={() => prefs({ disabled: hidden
                    ? d.prefs.disabled.filter((id) => id !== key)
                    : [...d.prefs.disabled, key as Prefs['widgets'][number]] })}>
                  <SymbolIcon name={hidden ? 'eye-off-outline' : 'eye-outline'} />
                </Tap>}
                {[-1, 1].map((step) => (
                  <Tap key={step} label={'Move ' + label + (step < 0 ? ' up' : ' down')}
                    disabled={busy || !items[index + step]} style={{ alignItems: 'center' }}
                    onPress={() => move(index, index + step)}>
                    <SymbolIcon name={step < 0 ? 'arrow-up' : 'arrow-down'} />
                  </Tap>
                ))}
              </View>
            </Animated.View>
          );
        })}
      </Card>
      {!dashboard && (
        <Card>
          <Choices title="Launch page" value={launch} options={options([...tabs])}
            set={(page) => prefs({ launchPage: page === 'Home' ? undefined : page as Prefs['launchPage'] })} />
          <Label muted>Opens on a new session after device unlock if enabled.</Label>
        </Card>
      )}
      <Action title={dashboard ? 'Reset dashboard' : 'Reset navigation'} icon="restore" disabled={busy}
        onPress={() => confirm(
          dashboard ? 'Reset dashboard?' : 'Reset navigation?',
          dashboard ? 'Show all widgets in their original order.' : 'Restore the original tab order and open Overview on launch.',
          () => prefs(dashboard
            ? { widgets: [...defaults.widgets], disabled: [...defaults.disabled] }
            : { tabs: [...defaults.tabs], launchPage: undefined }),
          'Reset', 'warning',
        )} />
    </>
  );
}
