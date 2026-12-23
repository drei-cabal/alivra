import { useConfirm } from './dialogs';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutAnimation,
  FlatList,
  PanResponder,
  ScrollView,
  View,
  useAnimatedValue,
} from 'react-native';
import { position, availableFunds, balanceWarnings, deleteAccount } from '../ledger/balances';
import { total } from '../ledger/finance';
import { nextId, type Prefs } from '../ledger/model';
import { Action, Card, Field, Label, Line, Money, SymbolIcon, Tap, s, typeSize, useApp } from './ui';

export function LibraryEditor({ setDragging }: { setDragging: (active: boolean) => void }) {
  const confirm = useConfirm();
  const { d, change, t, busy } = useApp();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(0);
  const groups = d.prefs.libraries;
  const heights = useRef(new Map<number, number>());
  const start = useRef(0);
  const offset = useAnimatedValue(0);
  const [drag, setDrag] = useState<{ from: number; to: number }>();
  const height = (index: number) => heights.current.get(groups[index]!.id) ?? 64;

  function move(from: number, to: number) {
    if (from === to || !groups[to]) return;
    return change((x) => {
      const list = x.prefs.libraries;
      list.splice(to, 0, ...list.splice(from, 1));
    });
  }
  // Measure wrapped labels rather than assuming a fixed row height.
  function target(from: number, dy: number) {
    const step = Math.sign(dy);
    let to = from;
    let distance = Math.abs(dy);
    while (step && groups[to + step] && distance >= height(to + step) / 2) {
      to += step;
      distance -= height(to);
    }
    return to;
  }
  function endDrag() {
    setDragging(false);
    setDrag(undefined);
    offset.setValue(0);
  }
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
  const form = (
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
    </Card>
  );
  return (
    <>
      {!editing && form}
      <Label muted>
        All Accounts and Uncategorized stay visible. Hiding a tab keeps its accounts in All Accounts.
      </Label>
      {!!groups.length && (
        <Card style={{ gap: 0, padding: 8 }}>
          {groups.map((group, index) => {
            const active = drag?.from === index;
            const shift =
              drag && index > drag.from && index <= drag.to
                ? -height(drag.from)
                : drag && index < drag.from && index >= drag.to
                  ? height(drag.from)
                  : 0;
            return (
              <Animated.View
                key={group.id}
                onLayout={(e) => heights.current.set(group.id, e.nativeEvent.layout.height)}
                style={{
                  backgroundColor: active ? t.tint : t.card,
                  zIndex: active ? 1 : 0,
                  borderTopWidth: index ? 1 : 0,
                  borderColor: t.line,
                  paddingVertical: 8,
                  transform: [{ translateY: active ? offset : shift }],
                }}
              >
                <View style={[s.row, { gap: 0 }]}>
                  <View
                    accessible={false}
                    testID={'drag-' + group.id}
                    style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
                    onStartShouldSetResponder={() => !busy && groups.length > 1}
                    onResponderGrant={(e) => {
                      start.current = e.nativeEvent.pageY;
                      setDragging(true);
                      setDrag({ from: index, to: index });
                    }}
                    onResponderMove={(e) => {
                      const dy = e.nativeEvent.pageY - start.current;
                      offset.setValue(dy);
                      const to = target(index, dy);
                      if (to !== drag?.to) setDrag({ from: index, to });
                    }}
                    onResponderTerminationRequest={() => false}
                    onResponderTerminate={endDrag}
                    onResponderRelease={(e) => {
                      endDrag();
                      move(index, target(index, e.nativeEvent.pageY - start.current));
                    }}
                  >
                    <SymbolIcon name="drag-vertical" color={t.muted} />
                  </View>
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
                      {group.hidden ? 'Hidden · ' : ''}Rename
                    </Label>
                  </Tap>
                </View>
                <View style={[s.wrap, { justifyContent: 'space-between' }]}>
                  {groups.length > 1 && (
                    <View style={s.row}>
                      {[-1, 1].map((step) => (
                        <Tap
                          key={step}
                          disabled={!groups[index + step]}
                          label={'Move ' + group.name + (step < 0 ? ' up' : ' down')}
                          style={{ width: 48, minHeight: 48, alignItems: 'center' }}
                          onPress={() => move(index, index + step)}
                        >
                          <SymbolIcon name={step < 0 ? 'arrow-up' : 'arrow-down'} />
                        </Tap>
                      ))}
                    </View>
                  )}
                  <View style={s.row}>
                    <Tap
                      label={(group.hidden ? 'Show ' : 'Hide ') + group.name}
                      style={{ width: 48, minHeight: 48, alignItems: 'center' }}
                      onPress={() =>
                        change((x) => {
                          x.prefs.libraries.find((g) => g.id === group.id)!.hidden = !group.hidden;
                        })
                      }
                    >
                      <SymbolIcon name={group.hidden ? 'eye-off-outline' : 'eye-outline'} />
                    </Tap>
                    <Tap
                      label={'Delete category ' + group.name}
                      style={{ width: 48, minHeight: 48, alignItems: 'center' }}
                      onPress={() =>
                        confirm(
                          'Delete ' + group.name + '?',
                          'Accounts will move to Uncategorized.',
                          async () => {
                            if (
                              await change((x) => {
                                if (x.prefs.libraryMasks) delete x.prefs.libraryMasks[group.id];
                                x.prefs.libraries = x.prefs.libraries.filter((g) => g.id !== group.id);
                              })
                            )
                              clear();
                          },
                        )
                      }
                    >
                      <SymbolIcon name="trash-can-outline" />
                    </Tap>
                  </View>
                </View>
                {editing === group.id && form}
              </Animated.View>
            );
          })}
        </Card>
      )}
    </>
  );
}

const ALL = -1;
function masked(prefs: Prefs, category: number) {
  return prefs.libraryMasks?.[category] ?? prefs.accountsHidden ?? prefs.hidden;
}

// Search, cross-category summaries and contextual previews must respect both scopes.
export function accountMasked(prefs: Prefs, accountId: number) {
  const group = prefs.libraries.find((g) => g.members.includes(accountId));
  return masked(prefs, ALL) || masked(prefs, group?.id ?? 0);
}

export function AccountLibrary() {
  const confirm = useConfirm();
  const { d, today, change, edit, go, t, motion, busy } = useApp();
  const [selected, select] = useState(ALL);
  const [query, search] = useState<string>();
  const [menu, setMenu] = useState<number>();
  const [masking, setMasking] = useState<number>();
  const strip = useRef<import('react-native').ScrollViewInstance>(null);
  const positions = useRef(new Map<number, number>());
  const offset = useAnimatedValue(0);
  const groups = d.prefs.libraries;
  const tabs = [
    { id: ALL, name: 'All Accounts' },
    ...groups.filter((g) => !g.hidden),
    { id: 0, name: 'Uncategorized' },
  ];
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === selected),
  );
  const searching = query !== undefined;
  const current = tabs[searching ? 0 : index]!;
  useEffect(() => {
    if (!index && selected !== ALL) {
      // A hidden or deleted tab must not reappear selected if its ID is reused.
      select(ALL);
      setMenu(undefined);
    }
  }, [index, selected]);
  const isHidden = (id: number) => masking === id || masked(d.prefs, id);
  const hidden = isHidden(current.id);
  const { cash, reserved } = React.useMemo(() => position(d, today), [d, today]);
  const warnings = React.useMemo(() => balanceWarnings(d), [d, today]);
  const membership = React.useMemo(() => {
    const map = new Map<number, Prefs['libraries'][number]>();
    for (const group of groups) for (const id of group.members) map.set(id, group);
    return map;
  }, [groups]);
  const term = query?.trim().toLowerCase();
  const rows = d.accounts.filter(
    (a) =>
      !a.archived &&
      (current.id === ALL || (membership.get(a.id)?.id ?? 0) === current.id) &&
      (!term || a.name.toLowerCase().includes(term)),
  );
  const rowHidden = (id: number) => hidden || isHidden(membership.get(id)?.id ?? 0);
  const partial = !hidden && rows.some((a) => rowHidden(a.id));
  const hideTotal = hidden || partial;
  const eyeAction = hidden ? 'Show' : 'Hide';
  const explainScope = searching || partial;
  const eyeLabel = explainScope
    ? eyeAction + ' balances in All Accounts and search. Category settings stay unchanged.'
    : eyeAction + ' account balances';

  async function toggleMask() {
    if (!hidden) setMasking(current.id);
    await change((draft) => {
      draft.prefs.libraryMasks ??= {};
      draft.prefs.libraryMasks[current.id] = !hidden;
    });
    setMasking(undefined);
  }
  function slide(start?: number) {
    offset.stopAnimation();
    if (!motion) return offset.setValue(0);
    if (start !== undefined) offset.setValue(start);
    Animated.timing(offset, {
      toValue: 0,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }
  function move(target: number) {
    const next = tabs[target];
    if (!next) return slide();
    search(undefined);
    setMenu(undefined);
    select(next.id);
    if (index !== target) slide(target > index ? 56 : -56);
  }
  useEffect(() => {
    strip.current?.scrollTo({
      x: Math.max(0, (positions.current.get(current.id) ?? 0) - 48),
      animated: motion,
    });
  }, [current.id, index, motion, searching]);
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      !searching && Math.abs(g.dx) > 12 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderMove: (_, g) => {
      if (motion) offset.setValue(Math.max(-72, Math.min(72, g.dx * 0.6)));
    },
    onPanResponderTerminate: () => slide(),
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 38) move(index + (g.dx < 0 ? 1 : -1));
      else slide();
    },
  });
  const iconButton = { width: 48, alignItems: 'center' } as const;
  const summary = (
    <Card tinted style={{ gap: 4 }}>
      <View style={s.row}>
        <View style={s.grow}>
          <Label size={13}>
            {searching ? 'Search results' : current.name} · {rows.length}
          </Label>
          <Label bold>Actual balance</Label>
        </View>
        <Tap
          label={eyeLabel}
          style={explainScope ? { alignItems: 'center' } : iconButton}
          disabled={busy}
          onPress={toggleMask}
        >
          <SymbolIcon name={hidden ? 'eye-off-outline' : partial ? 'eye-minus-outline' : 'eye-outline'} />
          {explainScope && (
            <Label size={13} color={t.accent}>
              {partial ? 'Hide all' : eyeAction}
            </Label>
          )}
        </Tap>
      </View>
      <Money
        hidden={hideTotal}
        size={26}
        value={hideTotal ? null : total(rows.map((a) => cash.get(a.id) ?? 0))}
      />
      {partial && <Label size={13}>Total hidden. Show balances in each masked category to reveal it.</Label>}
      {searching && <Label size={13}>Search shares the All Accounts visibility setting.</Label>}
    </Card>
  );
  return (
    <View style={{ flex: 1, paddingHorizontal: 16, gap: t.gap }}>
      <View style={[s.row, { paddingTop: t.gap, gap: 4 }]}>
        <Label header size={typeSize.screen} bold style={s.grow}>
          Accounts
        </Label>
        <Tap
          label={searching ? 'Close search' : 'Search accounts'}
          style={iconButton}
          onPress={() => {
            setMenu(undefined);
            search(searching ? undefined : '');
          }}
        >
          <SymbolIcon name={searching ? 'close' : 'magnify'} />
        </Tap>
        <Tap label="Manage account categories" style={iconButton} onPress={() => go('Manage Categories')}>
          <SymbolIcon name="folder-edit-outline" />
        </Tap>
      </View>
      {searching ? (
        <Field title="Search all accounts" value={query} set={search} placeholder="Account name" />
      ) : (
        <>
          <Action
            title="Add Account"
            primary
            icon="plus"
            onPress={() => edit({ table: 'accounts', link: current.id > 0 ? current.id : undefined })}
          />
          <ScrollView
            ref={strip}
            horizontal
            style={{ flexGrow: 0, flexShrink: 0 }}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {tabs.map((tab, i) => (
              <View key={tab.id} onLayout={(e) => positions.current.set(tab.id, e.nativeEvent.layout.x)}>
                <Tap
                  selected={index === i}
                  style={{
                    paddingHorizontal: 12,
                    borderRadius: 16,
                    backgroundColor: index === i ? t.tint : t.card,
                  }}
                  onPress={() => move(i)}
                >
                  <Label bold={index === i} color={index === i ? t.accent : t.muted}>
                    {tab.name}
                  </Label>
                </Tap>
              </View>
            ))}
          </ScrollView>
        </>
      )}
      <Animated.View style={{ flex: 1, transform: [{ translateX: offset }] }} {...pan.panHandlers}>
        <FlatList
          key={searching ? 'search' : current.id}
          data={rows}
          keyExtractor={(a) => String(a.id)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ gap: 8, paddingBottom: 20 }}
          ListHeaderComponent={summary}
          ListEmptyComponent={
            <Label muted>{searching ? 'No matching accounts.' : 'No accounts here.'}</Label>
          }
          renderItem={({ item: a }) => {
            const amount = cash.get(a.id) ?? 0;
            const held = reserved.get(a.id) ?? 0;
            const mask = rowHidden(a.id);
            const open = menu === a.id;
            const manage = () => edit({ table: 'accounts', id: a.id });
            return (
              <Card style={{ padding: d.prefs.compact ? 8 : 12, gap: 8 }}>
                <View style={[s.row, { gap: 0 }]}>
                  <Tap onPress={manage} style={{ flex: 1 }}>
                    <View style={[s.wrap, { justifyContent: 'space-between' }]}>
                      <View style={{ flexGrow: 1, flexBasis: 152 }}>
                        <Line
                          title={a.name}
                          icon={a.icon}
                          color={a.color}
                          sub={a.type + ' · ' + (membership.get(a.id)?.name ?? 'Uncategorized')}
                        />
                      </View>
                      <Money value={amount} hidden={mask} />
                    </View>
                    {d.prefs.excluded.includes(a.id) && (
                      <Label size={13} muted>
                        Excluded from dashboard
                      </Label>
                    )}
                  </Tap>
                  <Tap
                    label={'Actions for ' + a.name}
                    style={iconButton}
                    selected={open}
                    onPress={() => {
                      if (motion)
                        LayoutAnimation.configureNext({ duration: 190, update: { type: 'easeInEaseOut' } });
                      setMenu(open ? undefined : a.id);
                    }}
                  >
                    <SymbolIcon name={open ? 'chevron-up' : 'dots-vertical'} />
                  </Tap>
                </View>
                {!mask && amount >= 0 && warnings.has(a.id) && (
                  <Label color={t.bad}>{warnings.get(a.id)}</Label>
                )}
                {!mask && amount < 0 && (
                  <Label color={t.bad}>
                    Negative balance. Review history and correct the entries or add an adjustment.
                  </Label>
                )}
                {!!held && !mask && (
                  <>
                    <Line title="Available">
                      <Money
                        value={availableFunds(amount, held)}
                        hidden={false}
                        color={amount < held ? t.bad : t.text}
                      />
                    </Line>
                    <Line title="Reserved for goals">
                      <Money value={held} hidden={false} />
                    </Line>
                  </>
                )}
                {open && (
                  <View style={s.wrap}>
                    <Action title="History" onPress={() => go('History', a.id)} />
                    <Action title="Edit or move" onPress={manage} />
                    <Action
                      danger
                      title="Delete"
                      onPress={() =>
                        confirm(
                          'Are you sure you want to delete this account?',
                          a.name +
                            ' will leave active totals. History stays available and linked schedules pause.' +
                            (mask
                              ? ' Any reserved funds will be released.'
                              : held
                                ? ' Reserved goal funds in this account will be released.'
                                : ''),
                          () => change((x) => deleteAccount(x, a.id, today)),
                        )
                      }
                    />
                  </View>
                )}
              </Card>
            );
          }}
        />
      </Animated.View>
    </View>
  );
}
