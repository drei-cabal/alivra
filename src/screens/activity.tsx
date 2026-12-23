import { displayDate } from './display';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { availableFunds, combinedReserves, deleteCategory } from '../ledger/balances';
import { useConfirm } from './dialogs';
import { accountMasked } from './library';
import { DateField } from './dateField';
import { historyRows } from '../ledger/history';
import { historyKey, protectedHistoryStart } from '../ledger/historyView';
import { HistoryClear, HistoryVisibilityContext } from './historyClear';
import { reservations } from '../ledger/savings';
import type { Data, Entry } from '../ledger/model';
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

export function Activity({
  row: e,
  grouped,
  account,
  hidden,
}: {
  row: Entry;
  grouped?: boolean;
  account?: number;
  hidden?: boolean;
}) {
  const { d, t, edit } = useApp();
  const a = d.accounts.find((x) => x.id === e.account_id);
  const cat = d.categories.find((x) => x.id === e.category_id);
  const loan = d.debts.find((x) => x.id === e.debt_id);
  const dest = d.accounts.find((x) => x.id === e.destination_id);
  const title = loan?.provider
    ? loan.name
    : e.note || cat?.name || loan?.name || e.kind.charAt(0).toUpperCase() + e.kind.slice(1);
  const privateAmount =
    hidden ??
    (d.prefs.hidden ||
      [e.account_id, e.destination_id].some((id) => id !== null && accountMasked(d.prefs, id)));
  const movement = delta(e, account);
  const amount = movement || e.centavos;
  const direction = movement > 0 ? 'In' : movement < 0 ? 'Out' : null;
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
        direction,
        cat && cat.name !== title ? cat.name : null,
        grouped ? null : displayDate(e.day, d.prefs.dateFormat),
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
      <Money hidden={privateAmount} value={amount} color={e.kind === 'income' ? t.good : t.text} />
    </Line>
  );
}

export function History({ account }: { account?: number }) {
  const { d, t, edit, motion, today } = useApp();
  const visibility = React.useContext(HistoryVisibilityContext);
  const hiddenHistory = visibility?.hidden;
  const [clearing, openClear] = useState(false);
  const [showingCleared, setShowingCleared] = useState(false);
  const inset = useSafeAreaInsets();
  const [q, search] = useState(''),
    [kind, setKind] = useState(''),
    [sort, setSort] = useState('Newest');
  const [filter, setFilter] = useState(String(account ?? '')),
    [show, toggle] = useState(false);
  const [start, from] = useState(''),
    [end, to] = useState(''),
    [category, setCategory] = useState('');
  const list = useRef<FlatList<ReturnType<typeof historyRows>[number]>>(null);
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [q, kind, sort, filter, start, end, category]);
  const badDates = Boolean(
    (start && !validDay(start)) || (end && !validDay(end)) || (start && end && end < start),
  );
  const activeAccount = d.accounts.find((a) => a.id === +filter);
  const hiddenIds = React.useMemo(
    () => new Set(d.accounts.filter((a) => accountMasked(d.prefs, a.id)).map((a) => a.id)),
    [d.accounts, d.prefs],
  );
  const narrow = t.width / t.fontScale < 340;
  const newEntry = () =>
    edit({ table: 'ledger', account: activeAccount?.archived ? undefined : activeAccount?.id });
  const filters = [
    kind,
    category && d.categories.find((c) => c.id === +category)?.name,
    start && 'From ' + start,
    end && 'To ' + end,
    sort !== 'Newest' && sort,
  ].filter(Boolean);
  function reset() {
    setFilter('');
    setKind('');
    setCategory('');
    from('');
    to('');
    setSort('Newest');
    search('');
  }
  const rows = React.useMemo(() => {
    const term = q.trim().toLowerCase();
    const cutoff = protectedHistoryStart(today);
    const receipts = new Map(d.carts.filter((c) => c.ledger_id).map((c) => [c.ledger_id, c.id]));
    return historyRows(d)
      .filter((e) => {
        if (
          (!showingCleared && e.day < cutoff && hiddenHistory?.has(historyKey(e))) ||
          (kind && e.kind !== kind) ||
          (filter && e.account_id !== +filter && e.destination_id !== +filter) ||
          (category && e.category_id !== +category) ||
          (start && start > e.day) ||
          (end && end < e.day)
        )
          return false;
        if (!term) return true;
        return [
          e.day,
          e.kind,
          e.note,
          e.tags,
          e.kind === 'expense' && receipts.has(e.id)
            ? d.items
                .filter((i) => i.cart_id === receipts.get(e.id))
                .map((i) => i.name)
                .join(' ')
            : '',
          d.categories.find((c) => c.id === e.category_id)?.name,
          d.accounts.find((a) => a.id === e.account_id)?.name,
          d.accounts.find((a) => a.id === e.destination_id)?.name,
          d.debts.find((x) => x.id === e.debt_id)?.name,
          d.debts.find((x) => x.id === e.debt_id)?.provider,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) =>
        sort === 'Largest'
          ? Math.abs(b.centavos) - Math.abs(a.centavos)
          : (b.day.localeCompare(a.day) || b.id - a.id) * (sort === 'Newest' ? 1 : -1),
      );
  }, [d, q, kind, filter, category, start, end, sort, today, hiddenHistory, showingCleared]);
  const clearButton = visibility && (
    <Tap
      label="Clear Older History"
      style={{ width: 48, alignItems: 'center', backgroundColor: t.tint, borderRadius: 12 }}
      onPress={() => openClear(true)}
    >
      <SymbolIcon name="calendar-remove-outline" />
    </Tap>
  );
  return (
    <>
      {narrow ? (
        <View testID="history-toolbar" style={s.row}>
          <Field inline title="Search" placeholder="Search" value={q} set={search} />
          {clearButton}
          <Tap
            label="Filters & sort"
            style={{ width: 48, alignItems: 'center', backgroundColor: t.tint, borderRadius: 12 }}
            onPress={() => toggle(true)}
          >
            <SymbolIcon name="tune" />
          </Tap>
          <Tap
            label="New entry"
            style={{ width: 48, alignItems: 'center', backgroundColor: t.accent, borderRadius: 12 }}
            onPress={newEntry}
          >
            <SymbolIcon name="plus" color={t.on} />
          </Tap>
        </View>
      ) : (
        <>
          <Field title="Search" value={q} set={search} placeholder="Note, category, tag or account" />
          <View style={[s.between, { flexWrap: 'wrap' }]}>
            <Action title="Filters & sort" icon="tune" onPress={() => toggle(true)} />
            {clearButton}
            <Action title="New entry" primary icon="plus" onPress={newEntry} />
          </View>
        </>
      )}
      {clearing && <HistoryClear close={() => openClear(false)} showing={showingCleared}
        setShowing={setShowingCleared} />}
      {show && (
        <Modal
          visible
          animationType={motion ? 'slide' : 'none'}
          onRequestClose={() => toggle(false)}
          statusBarTranslucent
        >
          <KeyboardAvoidingView
            behavior="height"
            style={{
              flex: 1,
              backgroundColor: t.page,
              paddingTop: inset.top,
              paddingLeft: inset.left,
              paddingRight: inset.right,
            }}
          >
            <View style={{ paddingHorizontal: 17 }}>
              <Heading title="Filters & sort" action="Done" onPress={() => toggle(false)} />
            </View>
            <ScrollView
              testID="history-filter-options"
              style={{ flex: 1 }}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 17, paddingBottom: inset.bottom + 20, gap: t.gap }}
            >
              <Action title="Reset filters" onPress={reset} />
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
              <DateField title="From" value={start} set={from} />
              <DateField title="Through" value={end} set={to} />
              {badDates && <Label color={t.bad}>Check the filter dates.</Label>}
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
      )}
      {badDates ? (
        <Label color={t.bad}>Check the filter dates.</Label>
      ) : (
        <Card style={{ flex: 1, paddingVertical: t.gap / 2, gap: t.gap / 2 }}>
          <View style={s.row}>
            <Label muted lines={2} style={s.grow}>
              {rows.length} {rows.length === 1 ? 'record' : 'records'}
              {activeAccount ? ' · ' + activeAccount.name : ''}
            </Label>
            {!!filters.length && (
              <Label size={13} color={t.accent} style={{ maxWidth: '50%' }}>
                {sort} · {filters.length} active
              </Label>
            )}
          </View>
          <FlatList
            ref={list}
            testID="history-records"
            style={{ flex: 1 }}
            initialNumToRender={8}
            maxToRenderPerBatch={5}
            windowSize={9}
            data={rows}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            keyExtractor={(e) => e.kind + '/' + e.id}
            ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: t.line }} />}
            ListEmptyComponent={<Label muted>No matching records</Label>}
            renderItem={({ item: e, index }) => {
              const masked =
                d.prefs.hidden || hiddenIds.has(e.account_id ?? 0) || hiddenIds.has(e.destination_id ?? 0);
              return (
                <View style={{ paddingVertical: t.gap / 2 }}>
                  {sort !== 'Largest' && rows[index - 1]?.day !== e.day && (
                    <View style={{ paddingVertical: 8 }}>
                      <Label header bold color={t.accent} size={13}>
                        {displayDate(e.day, d.prefs.dateFormat)}
                      </Label>
                    </View>
                  )}
                  {e.kind === 'correction' ? (
                    <Line
                      icon="history"
                      title={e.label}
                      sub={sort === 'Largest' ? displayDate(e.day, d.prefs.dateFormat) + ' · Activity only' : 'Activity only'}
                    >
                      {e.centavos !== 0 && (
                        <View style={{ alignItems: 'flex-end' }}>
                          <Money hidden={masked} value={e.centavos} />
                          {e.updated !== null && e.updated !== e.centavos && (
                            <>
                              <Label muted>Changed to</Label>
                              {/* Corrections only store the original account. A replacement may be private. */}
                              <Money hidden={masked || hiddenIds.size > 0} value={e.updated} />
                            </>
                          )}
                        </View>
                      )}
                    </Line>
                  ) : e.kind === 'savings' ? (
                    <Line
                      icon="piggy-bank"
                      title={e.label}
                      sub={[
                        sort === 'Largest' ? displayDate(e.day, d.prefs.dateFormat) : null,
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
                      <Money hidden={masked} value={e.centavos} />
                    </Line>
                  ) : (
                    <Activity row={e} grouped={sort !== 'Largest'} account={+filter} hidden={masked} />
                  )}
                </View>
              );
            }}
          />
        </Card>
      )}
    </>
  );
}
function accountOptions(items: { id: number; name: string }[]): Option[] {
  return [['', 'All'], ...items.map((x) => [String(x.id), x.name] as Option)];
}

export function Categories() {
  const { d, t, edit, busy, change } = useApp();
  const confirm = useConfirm();
  const [query, search] = useState('');
  const [type, filter] = useState('');
  const [openId, showActions] = useState<number>();
  const list = useRef<FlatList<CategoryRow>>(null);
  const table = 'categories';
  const term = query.trim().toLowerCase();
  const rows = activeCategories(d.categories);
  const visible = rows.filter((row) => (!type || row.type === type) && row.name.toLowerCase().includes(term));
  const narrow = t.width / t.fontScale < 350;

  function resetActions() {
    showActions(undefined);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }
  function reorder(id: number, step: number) {
    if (term) return;
    change((x) => {
      const active = activeCategories(x.categories);
      const slots = active.flatMap((row, index) => (!type || row.type === type ? [index] : []));
      const index = slots.findIndex((slot) => active[slot]?.id === id);
      const source = slots[index];
      const target = slots[index + step];
      if (source === undefined || target === undefined) return;
      [active[source], active[target]] = [active[target]!, active[source]!];
      active.forEach((category, i) => {
        category.position = i + 1;
      });
    });
  }
  return (
    <>
      <View style={s.row} testID="category-toolbar">
        <Field
          inline
          title="Search categories"
          placeholder="Search categories"
          value={query}
          set={(text) => {
            search(text);
            resetActions();
          }}
        />
        {narrow ? (
          <Tap
            label="Add Category"
            style={{ alignItems: 'center', borderRadius: 12, backgroundColor: t.accent }}
            onPress={() => edit({ table })}
          >
            <SymbolIcon name="plus" color={t.on} />
          </Tap>
        ) : (
          <Action primary icon="plus" title="Add Category" onPress={() => edit({ table })} />
        )}
      </View>
      <View style={s.wrap} accessibilityLabel="Category type">
        {options(['All', 'Income', 'Expense']).map(([, label]) => {
          const value = label === 'All' ? '' : label.toLowerCase();
          const selected = type === value;
          return (
            <Tap
              key={label}
              label={label}
              selected={selected}
              style={{
                paddingHorizontal: 12,
                borderRadius: 12,
                backgroundColor: selected ? t.tint : t.card,
                borderWidth: 1,
                borderColor: selected ? t.accent : t.line,
              }}
              onPress={() => {
                filter(value);
                resetActions();
              }}
            >
              <Label bold={selected} color={selected ? t.accent : t.text}>{label}</Label>
            </Tap>
          );
        })}
      </View>
      <FlatList
        ref={list}
        testID="category-list"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 16 }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        data={visible}
        keyExtractor={(row) => String(row.id)}
        ListEmptyComponent={
          <Card>
            <Label muted>
              {rows.length ? 'No categories match these filters.' : 'Add a category for your reports.'}
            </Label>
          </Card>
        }
        renderItem={({ item, index }) => {
          const parent = d.categories.find((row) => row.id === item.parent_id);
          const open = item.id === openId;
          const typeLabel = item.type === 'income' ? 'Income' : 'Expense';
          const editCategory = () => edit({ table, id: item.id });
          return (
            <View style={{ paddingHorizontal: 6, paddingVertical: 4, borderBottomWidth: 1, borderColor: t.line }}>
              <View style={s.row}>
                <Tap style={s.grow} onPress={editCategory}>
                  <Line
                    title={item.name}
                    icon={item.icon}
                    color={item.color}
                    sub={parent ? typeLabel + ' · ' + parent.name : typeLabel}
                  />
                </Tap>
                <Tap
                  label={'Actions for ' + item.name}
                  selected={open}
                  style={{ alignItems: 'center' }}
                  onPress={() => showActions(open ? undefined : item.id)}
                >
                  <SymbolIcon name={open ? 'chevron-up' : 'dots-vertical'} />
                </Tap>
              </View>
              {open && (
                <>
                  {!!term && <Label muted size={13}>Clear search to reorder categories.</Label>}
                  <View style={s.wrap}>
                    <Action icon="pencil-outline" title="Edit" onPress={editCategory} />
                    {[-1, 1].map((step) => (
                      <Tap
                        key={step}
                        label={'Move ' + item.name + (step < 0 ? ' up' : ' down')}
                        style={{ alignItems: 'center' }}
                        disabled={busy || !!term || !visible[index + step]}
                        onPress={() => reorder(item.id, step)}
                      >
                        <SymbolIcon name={step < 0 ? 'arrow-up' : 'arrow-down'} />
                      </Tap>
                    ))}
                    <Action
                      danger
                      disabled={busy}
                      title="Delete"
                      onPress={() => {
                        const hasChildren = rows.some((row) => row.parent_id === item.id);
                        confirm(
                          'Delete ' + item.name + (hasChildren ? ' and its subcategories?' : '?'),
                          'Past transactions and budgets keep their categories. Linked schedules will pause.',
                          async () => {
                            if (await change((x) => deleteCategory(x, item.id))) showActions(undefined);
                          },
                        );
                      }}
                    />
                  </View>
                </>
              )}
            </View>
          );
        }}
      />
    </>
  );
}

type CategoryRow = Data['categories'][number];

function activeCategories(categories: CategoryRow[]) {
  return categories.filter((row) => !row.archived).sort((a, b) => a.position - b.position || a.id - b.id);
}

export function Analytics() {
  const { d, t, today } = useApp();
  const [account, set] = useState(''),
    [from, start] = useState(range('month', today)[0]),
    [to, end] = useState(today);
  const masked =
    d.prefs.hidden ||
    (account ? accountMasked(d.prefs, +account) : d.accounts.some((a) => accountMasked(d.prefs, a.id)));
  const held = reservations(d, to);
  const reserved = account ? (held.get(+account) ?? 0) : combinedReserves(held.values());
  const r = report(d, from, to, Number(account));
  const peak = r.trend.reduce((m, [, n]) => Math.max(m, Math.abs(n)), 1);
  return (
    <>
      <Card>
        <Choices title="Account" options={accountOptions(d.accounts)} value={account} set={set} />
        <DateField title="From" value={from} set={start} />
        <DateField title="Through" value={to} set={end} />
      </Card>
      {!validDay(from) || !validDay(to) || from > to ? (
        <Label color={t.bad}>Check the date range.</Label>
      ) : (
        <>
          <Card tinted>
            <Heading title="Period summary" />
            {masked && <Label muted>Amounts hidden by your visibility settings.</Label>}
            <Label muted>
              {from} – {to}
            </Label>
            <Label muted>
              {account ? 'Balance' : 'All accounts including deleted'} at {to}
            </Label>
            <Money hidden={masked} value={balance(d, to, Number(account))} size={28} />
            {reserved !== 0 && (
              <>
                <Line title="Reserved for goals">
                  <Money hidden={masked} value={reserved} />
                </Line>
                <Line title="Available">
                  <Money hidden={masked} value={availableFunds(balance(d, to, Number(account)), reserved)} />
                </Line>
              </>
            )}
            <Line title="Income">
              <Money hidden={masked} color={t.good} value={r.income} />
            </Line>
            <Line title="Spending">
              <Money hidden={masked} value={r.expense} />
            </Line>
            <Line title="Income less spending">
              <Money hidden={masked} value={r.net} />
            </Line>
          </Card>
          <Card>
            <Heading title="Spending by category" />
            {!r.groups.length && <Label muted>No spending in this period.</Label>}
            {r.groups.map(([id, n]) => (
              <View key={String(id)} style={{ gap: 7 }}>
                <Line title={d.categories.find((x) => x.id === id)?.name ?? 'Uncategorized'}>
                  <Money hidden={masked} value={n} />
                </Line>
                {!masked && <Meter value={n} max={r.expense} />}
              </View>
            ))}
          </Card>
          <Card>
            <Heading title="Monthly income less spending" />
            {!r.trend.length && <Label muted>No activity in this period.</Label>}
            {r.trend.map(([month, n]) => (
              <View key={month} style={{ gap: 7 }}>
                <Line title={month}>
                  <Money hidden={masked} value={n} color={n < 0 ? t.bad : t.good} />
                </Line>
                {!masked && (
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
                )}
              </View>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
