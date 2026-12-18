import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, ScrollView, View, useAnimatedValue } from 'react-native';
import { position, availableFunds, balanceWarnings, deleteAccount } from '../ledger/balances';
import { total } from '../ledger/finance';
import { nextId } from '../ledger/model';
import { Action, Card, Field, Label, Line, Money, SymbolIcon, Tap, confirm, s, useApp } from './ui';

function LibraryEditor() {
  const { d, change } = useApp();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(0);
  const groups = d.prefs.libraries;
  function clear() {
    setEditing(0);
    setName('');
  }
  async function save() {
    if (
      await change((x) => {
        const list = x.prefs.libraries;
        if (editing) list.find((g) => g.id === editing)!.name = name.trim();
        else list.push({ id: nextId(list), name: name.trim(), members: [] });
      })
    )
      clear();
  }
  return (
    <Card>
      <Field title={editing ? 'Rename category' : 'New category'} value={name} set={setName} />
      <View style={s.wrap}>
        <Action
          title={editing ? 'Save name' : 'Add category'}
          disabled={!name.trim()}
          primary
          onPress={save}
        />
        {!!editing && <Action title="Cancel" onPress={clear} />}
      </View>
      {groups.map((group, index) => (
        <View key={group.id} style={s.row}>
          <Tap
            label={'Rename ' + group.name}
            style={{ flex: 1 }}
            onPress={() => {
              setName(group.name);
              setEditing(group.id);
            }}
          >
            <Label bold>{group.name}</Label>
            <Label muted size={12}>
              Rename
            </Label>
          </Tap>
          {[-1, 1].map((step) => (
            <Tap
              key={step}
              disabled={!groups[index + step]}
              label={'Move ' + group.name + (step < 0 ? ' up' : ' down')}
              style={{ width: 42, alignItems: 'center' }}
              onPress={() =>
                change((x) => {
                  const list = x.prefs.libraries;
                  list.splice(index + step, 0, ...list.splice(index, 1));
                })
              }
            >
              <SymbolIcon name={step < 0 ? 'arrow-up' : 'arrow-down'} />
            </Tap>
          ))}
          <Tap
            label={'Delete category ' + group.name}
            style={{ width: 42, alignItems: 'center' }}
            onPress={() =>
              confirm('Delete ' + group.name + '?', 'Accounts will move to Uncategorized.', async () => {
                if (
                  await change((x) => {
                    x.prefs.libraries.splice(index, 1);
                  })
                )
                  clear();
              })
            }
          >
            <SymbolIcon name="trash-can-outline" />
          </Tap>
        </View>
      ))}
    </Card>
  );
}

export function AccountLibrary() {
  const { d, today, change, edit, go, t, prefs, motion } = useApp();
  const [selected, select] = useState(-1);
  const [query, search] = useState<string>();
  const [manage, toggle] = useState(false);
  const strip = useRef<import('react-native').ScrollViewInstance>(null);
  const positions = useRef(new Map<number, number>());
  const offset = useAnimatedValue(0);
  const groups = d.prefs.libraries;
  const tabs = [{ id: -1, name: 'All Accounts' }, ...groups, { id: 0, name: 'Uncategorized' }];
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === selected),
  );
  const current = tabs[index]!;
  const hidden = d.prefs.accountsHidden ?? d.prefs.hidden;
  const { cash: amounts, reserved: reserves } = position(d, today);
  const warnings = React.useMemo(() => balanceWarnings(d), [d]);
  const membership = new Map<number, number>();
  for (const group of groups) for (const id of group.members) membership.set(id, group.id);
  const rows = d.accounts.filter(
    (a) =>
      !a.archived &&
      (query !== undefined
        ? a.name.toLowerCase().includes(query.trim().toLowerCase())
        : current.id === -1 || (membership.get(a.id) ?? 0) === current.id),
  );
  function move(target: number) {
    const next = tabs[target];
    if (!next) return;
    search(undefined);
    select(next.id);
    if (motion && index !== target) {
      offset.setValue(target > index ? 42 : -42);
      Animated.timing(offset, {
        toValue: 0,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }
  useEffect(() => {
    strip.current?.scrollTo({
      x: Math.max(0, (positions.current.get(current.id) ?? 0) - 48),
      animated: motion,
    });
  }, [current.id, index, motion]);
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      query === undefined && Math.abs(g.dx) > 12 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 38) move(index + (g.dx < 0 ? 1 : -1));
    },
  });
  return (
    <>
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {tabs.map((tab, i) => {
          const active = query === undefined && index === i;
          return (
            <View key={tab.id} onLayout={(e) => positions.current.set(tab.id, e.nativeEvent.layout.x)}>
              <Tap
                selected={active}
                style={{ paddingHorizontal: 13, borderRadius: 16, backgroundColor: active ? t.tint : t.card }}
                onPress={() => move(i)}
              >
                <Label bold={active} color={active ? t.accent : t.muted}>
                  {tab.name}
                </Label>
              </Tap>
            </View>
          );
        })}
      </ScrollView>
      <View style={s.between}>
        <Action
          title="Account"
          primary
          icon="plus"
          onPress={() => edit({ table: 'accounts', link: current.id > 0 ? current.id : undefined })}
        />
        <Tap
          label="Manage account categories"
          style={{ width: 46, alignItems: 'center' }}
          onPress={() => {
            toggle(!manage);
            select(-1);
            search(undefined);
          }}
        >
          <SymbolIcon name={manage ? 'close' : 'folder-edit-outline'} />
        </Tap>
        <Tap
          label={query === undefined ? 'Search accounts' : 'Close search'}
          style={{ width: 46, alignItems: 'center' }}
          onPress={() => search(query === undefined ? '' : undefined)}
        >
          <SymbolIcon name={query === undefined ? 'magnify' : 'close'} />
        </Tap>
        <Tap
          label={hidden ? 'Show account balances' : 'Hide account balances'}
          style={{ width: 46, alignItems: 'center' }}
          onPress={() => prefs({ accountsHidden: !hidden })}
        >
          <SymbolIcon name={hidden ? 'eye-off-outline' : 'eye-outline'} />
        </Tap>
      </View>
      {manage && <LibraryEditor />}
      {query !== undefined && (
        <Field title="Search all accounts" value={query} set={search} placeholder="Account name" />
      )}
      <Animated.View
        style={{ gap: t.gap, minHeight: 290, transform: [{ translateX: offset }] }}
        {...pan.panHandlers}
      >
        <Card tinted>
          <Label muted>
            {query === undefined ? current.name : 'Search results'} · {rows.length}
          </Label>
          <Money hidden={hidden} size={26} value={total(rows.map((a) => amounts.get(a.id) ?? 0))} />
        </Card>
        {!rows.length && <Label muted>No accounts here.</Label>}
        {rows.map((a) => {
          const amount = amounts.get(a.id) ?? 0;
          const reserved = reserves.get(a.id) ?? 0;
          return (
            <Card key={a.id}>
              <Line
                title={a.name}
                icon={a.icon}
                color={a.color}
                sub={[
                  a.type,
                  groups.find((g) => g.id === membership.get(a.id))?.name ?? 'Uncategorized',
                  d.prefs.excluded.includes(a.id) ? 'Excluded from dashboard' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onPress={() => edit({ table: 'accounts', id: a.id })}
              >
                <Money value={amount} hidden={hidden} size={18} />
              </Line>
              {amount >= 0 && warnings.has(a.id) && <Label color={t.bad}>{warnings.get(a.id)}</Label>}
              {amount < 0 && (
                <Label color={t.bad}>
                  Negative balance. Review history and correct the entries or add an adjustment.
                </Label>
              )}
              {!!reserved && (
                <>
                  <Line title="Available">
                    <Money
                      value={availableFunds(amount, reserved)}
                      hidden={hidden}
                      color={amount < reserved ? t.bad : t.text}
                    />
                  </Line>
                  <Line title="Reserved for goals">
                    <Money value={reserved} hidden={hidden} />
                  </Line>
                </>
              )}
              <View style={s.wrap}>
                <Action title="History" onPress={() => go('History', a.id)} />
                <Action
                  danger
                  title="Delete"
                  onPress={() =>
                    confirm(
                      'Are you sure you want to delete this account?',
                      a.name +
                        ' will leave active totals. History stays available and linked schedules pause.' +
                        (reserved ? ' Reserved goal funds in this account will be released.' : ''),
                      () => change((x) => deleteAccount(x, a.id, today)),
                    )
                  }
                />
              </View>
            </Card>
          );
        })}
      </Animated.View>
    </>
  );
}
