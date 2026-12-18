import { moveAccount } from '../ledger/balances';
import React, { useState } from 'react';
import { Modal, ScrollView, View, KeyboardAvoidingView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, icons, entry, nextId, Entry, Data, Rule, requireThat } from '../ledger/model';
import { decimal, parseAmount } from '../ledger/money';
import { balance, total, postDue } from '../ledger/finance';
import { validDay } from '../ledger/calendar';
import {
  Action,
  Choices,
  Editor,
  Field,
  Label,
  Option,
  options,
  s,
  Tap,
  SymbolIcon,
  confirm,
  useApp,
} from './ui';

type Form = Record<string, string>;
const titles = {
  accounts: 'account',
  categories: 'category',
  ledger: 'transaction',
  budgets: 'budget',
  goals: 'savings goal',
  allocations: 'contribution',
  debts: 'loan',
  rules: 'recurring entry',
};
function initial(d: Data, e: Editor, today: string): Form {
  const row = d[e.table].find((x) => x.id === e.id);
  const principal =
    e.table === 'debts' && e.id
      ? d.ledger.find((x) => x.debt_id === e.id && ['borrow', 'lend'].includes(x.kind))
      : undefined;
  const fields: Form = {
    name: '',
    type: e.table === 'accounts' ? 'Cash' : 'expense',
    kind: 'expense',
    side: 'borrow',
    day: today,
    icon: e.table === 'accounts' ? 'wallet' : 'basket',
    color: colors[0],
    account_id: String(e.account ?? d.accounts.find((a) => !a.archived)?.id ?? ''),
    period: 'month',
    unit: 'month',
    step: '1',
    start: today,
    end: today,
  };
  for (const [k, v] of Object.entries({ ...row, ...principal })) if (v !== null) fields[k] = String(v);
  if (e.table === 'accounts') {
    fields.library = String(
      d.prefs.libraries.find((group) => group.members.includes(e.id ?? 0))?.id ?? e.link ?? 0,
    );
    fields.include = d.prefs.excluded.includes(e.id ?? 0) ? 'no' : 'yes';
  }
  if (e.table === 'debts') fields.account_id = String(principal?.account_id ?? '');
  if (e.table === 'ledger' && row && 'account_id' in row && row.account_id === null) fields.account_id = '';
  if (e.table === 'ledger' && e.link) {
    const loan = d.ledger.find((x) => x.debt_id === e.link && ['borrow', 'lend'].includes(x.kind));
    fields.account_id = loan?.account_id
      ? String(
          d.accounts.find((a) => a.id === loan.account_id && !a.archived)?.id ??
            d.accounts.find((a) => !a.archived)?.id ??
            loan.account_id,
        )
      : '';
  }
  if (e.table === 'ledger' && e.link)
    fields.kind = d.debts.find((x) => x.id === e.link)?.side === 'borrow' ? 'repay' : 'collect';
  const amount = fields.centavos ?? fields.limit_amount ?? fields.target;
  fields.amount = amount ? decimal(Number(amount)) : '';
  return fields;
}
function apply(d: Data, e: Editor, f: Form, today: string) {
  const id = e.id ?? nextId(d[e.table]);
  const name = f.name!.trim(),
    account_id = Number(f.account_id),
    day = f.day!;
  const amount = () => parseAmount(f.amount!);
  const category_id = Number(f.category_id) || null;
  const icon = f.icon as (typeof icons)[number],
    color = f.color as (typeof colors)[number];
  const details = { account_id, note: f.note?.trim() ?? '', tags: f.tags?.trim() ?? '' };
  function put<T extends { id: number }>(list: T[], item: T) {
    const i = list.findIndex((x) => x.id === item.id);
    if (i < 0) list.push(item);
    else list[i] = item;
  }
  if (!['ledger', 'allocations', 'rules'].includes(e.table)) requireThat(name, 'Enter a name.');
  if (['ledger', 'allocations', 'debts'].includes(e.table))
    requireThat(validDay(day), 'Enter a date as YYYY-MM-DD.');
  const old = d.ledger.find((x) => x.id === id);
  switch (e.table) {
    case 'accounts': {
      const a = d.accounts.find((x) => x.id === id);
      requireThat(
        !d.accounts.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()),
        'Choose a unique account name.',
      );
      put(d.accounts, {
        id,
        name,
        icon,
        color,
        type: f.type as Data['accounts'][number]['type'],
        archived: a?.archived ?? 0,
      });
      moveAccount(d, id, Number(f.library));
      d.prefs.excluded = d.prefs.excluded.filter((value) => value !== id);
      if (f.include === 'no') d.prefs.excluded.push(id);
      if (!a && f.amount && !/^0+(\.00?)?$/.test(f.amount))
        d.ledger.push(
          entry({
            id: nextId(d.ledger),
            kind: 'opening',
            account_id: id,
            day,
            centavos: parseAmount(f.amount, true),
          }),
        );
      break;
    }
    case 'categories': {
      const c = d.categories.find((x) => x.id === id);
      requireThat(
        !d.categories.some(
          (x) => x.id !== id && x.type === f.type && x.name.toLowerCase() === name.toLowerCase(),
        ),
        'Choose a unique category name.',
      );
      put(d.categories, {
        id,
        name,
        icon,
        color,
        type: f.type as 'expense' | 'income',
        parent_id: Number(f.parent_id) || null,
        archived: c?.archived ?? 0,
        position: c?.position ?? d.categories.length + 1,
      });
      break;
    }
    case 'ledger': {
      const kind = f.kind as Entry['kind'];
      requireThat(!['borrow', 'lend'].includes(kind), 'Edit the principal from Loans.');
      put(
        d.ledger,
        entry({
          ...details,
          account_id: account_id || null,
          id,
          day,
          kind,
          centavos: parseAmount(f.amount!, kind === 'adjustment' || kind === 'opening'),
          destination_id: kind === 'transfer' ? Number(f.destination_id) : null,
          category_id: ['income', 'expense'].includes(kind) ? category_id : null,
          debt_id: old?.debt_id ?? e.link ?? null,
          occurrence_id: old?.occurrence_id ?? null,
        }),
      );
      break;
    }
    case 'budgets': {
      const period = f.period as 'week' | 'month' | 'custom';
      put(d.budgets, {
        id,
        name,
        period,
        category_id,
        limit_amount: amount(),
        start: period === 'custom' ? f.start! : null,
        end: period === 'custom' ? f.end! : null,
      });
      break;
    }
    case 'goals':
      put(d.goals, { id, name, target: amount(), deadline: f.deadline || null });
      break;
    case 'allocations': {
      const goal_id = e.link ?? Number(f.goal_id);
      const used = total(
        d.allocations
          .filter((x) => x.id !== id && x.account_id === account_id && x.day <= today)
          .map((x) => x.centavos),
      );
      requireThat(
        day <= today && amount() <= balance(d, today, account_id) - used,
        'Choose an existing date and enough unallocated funds.',
      );
      put(d.allocations, { id, goal_id, account_id, centavos: amount(), day });
      break;
    }
    case 'debts': {
      const side = f.side as 'borrow' | 'lend';
      put(d.debts, { id, name, side, due: f.due || null });
      const p = d.ledger.find((x) => x.debt_id === id && ['borrow', 'lend'].includes(x.kind));
      put(
        d.ledger,
        entry({
          ...details,
          account_id: account_id || null,
          id: p?.id ?? nextId(d.ledger),
          day,
          kind: side,
          centavos: amount(),
          debt_id: id,
        }),
      );
      break;
    }
    case 'rules': {
      const r = d.rules.find((x) => x.id === id);
      put(d.rules, {
        id,
        ...details,
        category_id,
        kind: f.kind as Rule['kind'],
        unit: f.unit as Rule['unit'],
        start: f.start!,
        step: Number(f.step),
        centavos: amount(),
        paused: r?.paused ?? 0,
      });
      postDue(d, today);
    }
  }
}

export function Sheet({ editor: e }: { editor: Editor }) {
  const { d, t, today, change, edit, busy } = useApp();
  const insets = useSafeAreaInsets();
  const [f, set] = useState(() => initial(d, e, today));
  const { table: k, id } = e;
  const close = () => edit(null);
  const update = (key: string, v: string) =>
    set((old) => ({
      ...old,
      [key]: v,
      ...(key === 'type' || key === 'kind' ? { category_id: '', parent_id: '' } : {}),
    }));
  const field = (key: string, label: string, number = false, placeholder?: string) => (
    <Field
      title={label}
      value={f[key] ?? ''}
      set={(v) => update(key, v)}
      number={number}
      placeholder={placeholder}
    />
  );
  const choose = (key: string, label: string, opts: readonly Option[]) => (
    <Choices title={label} value={f[key] ?? ''} set={(v) => update(key, v)} options={opts} />
  );
  const date = (key: string, label: string) => field(key, label, false, 'YYYY-MM-DD');
  const amount = (label = 'Amount') => (
    <>
      {field('amount', label + ' · PHP', true, '0.00')}
      {(f.kind === 'adjustment' || f.amount?.startsWith('-')) && (
        <Action
          title={f.amount?.startsWith('-') ? 'Use positive amount' : 'Use negative amount'}
          onPress={() =>
            update('amount', f.amount?.startsWith('-') ? f.amount.slice(1) : '-' + (f.amount ?? ''))
          }
        />
      )}
    </>
  );
  const src = d.accounts.filter(
    (a) => !a.archived || (id && [f.account_id, f.destination_id].includes(String(a.id))),
  );
  const unlinkedPayment = k === 'ledger' && ['repay', 'collect'].includes(f.kind!) && !f.account_id;
  const account = (dest = false) =>
    unlinkedPayment ? (
      <Label muted>No linked account</Label>
    ) : (
      choose(dest ? 'destination_id' : 'account_id', dest ? 'To account' : 'Account', [
        ...(k === 'debts' ? [['', 'No account'] as Option] : []),
        ...src
          .filter((a) => !dest || String(a.id) !== f.account_id)
          .map((a) => [String(a.id), a.name] as Option),
      ])
    );
  const category = (kind: string) =>
    choose('category_id', 'Category', [
      ['', k === 'budgets' ? 'All expenses' : 'Uncategorized'],
      ...d.categories
        .filter((c) => c.type === kind && (!c.archived || String(c.id) === f.category_id))
        .sort((a, b) => a.position - b.position)
        .map((c) => [String(c.id), c.name] as Option),
    ]);
  const needAccount = !unlinkedPayment && ['ledger', 'allocations', 'rules'].includes(k) && !src.length;
  const removable = !!id && !['accounts', 'categories', 'rules'].includes(k);
  const remove = () =>
    confirm(
      'Delete ' + titles[k] + '?',
      k === 'debts'
        ? 'Principal and all repayments will be removed from account history.'
        : k === 'goals'
          ? 'This releases all allocations for this goal.'
          : 'This removes the record from your ledger or plan.',
      async () => {
        const ok = await change((x) => {
          if (k === 'debts') x.ledger = x.ledger.filter((r) => r.debt_id !== id);
          if (k === 'goals') x.allocations = x.allocations.filter((a) => a.goal_id !== id);
          const list = x[k],
            i = list.findIndex((r) => r.id === id);
          if (i >= 0) list.splice(i, 1);
        });
        if (ok) close();
      },
    );
  const lockedKind = !!e.link || ['opening', 'repay', 'collect'].includes(f.kind!);
  return (
    <Modal visible animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView
        behavior="height"
        style={{ flex: 1, backgroundColor: t.page, paddingTop: insets.top + 10 }}
      >
        <View style={[s.between, { paddingHorizontal: 20 }]}>
          <Label size={22} bold style={s.grow}>
            {id ? 'Edit' : 'New'} {e.link && k === 'ledger' ? 'repayment' : titles[k]}
          </Label>
          <Tap label="Close" onPress={close} style={{ width: 46, alignItems: 'center' }}>
            <SymbolIcon name="close" />
          </Tap>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18 }}>
          {needAccount ? (
            <Action primary title="Create an account first" onPress={() => edit({ table: 'accounts' })} />
          ) : (
            <>
              {!['ledger', 'allocations', 'rules'].includes(k) &&
                field('name', k === 'debts' ? 'Person or organization' : 'Name')}
              {(k === 'accounts' || k === 'categories') && (
                <>
                  {(k === 'accounts' || !id) &&
                    choose(
                      'type',
                      'Type',
                      options(
                        k === 'accounts' ? ['Cash', 'Bank', 'Savings', 'E-wallet'] : ['expense', 'income'],
                      ),
                    )}
                  {k === 'accounts' && (
                    <>
                      {choose('library', 'Account category', [
                        ['0', 'Uncategorized'],
                        ...d.prefs.libraries.map((group) => [String(group.id), group.name] as Option),
                      ])}
                      {choose('include', 'Include in dashboard total', [
                        ['yes', 'Yes'],
                        ['no', 'No'],
                      ])}
                    </>
                  )}
                  {k === 'accounts' && !id && (
                    <>
                      {amount('Opening balance (optional)')}
                      {date('day', 'Opening date')}
                    </>
                  )}
                  {k === 'categories' &&
                    choose('parent_id', 'Parent', [
                      ['', 'Top level'],
                      ...d.categories
                        .filter((c) => !c.parent_id && c.type === f.type && c.id !== id && !c.archived)
                        .map((c) => [String(c.id), c.name] as Option),
                    ])}
                  {choose(
                    'icon',
                    'Icon',
                    icons.map((i) => [i, i, i]),
                  )}
                  {choose(
                    'color',
                    'Color',
                    colors.map((c) => [c, c, 'circle', c]),
                  )}
                </>
              )}
              {(k === 'rules' || k === 'ledger') && (
                <>
                  {!lockedKind &&
                    choose(
                      'kind',
                      'Type',
                      options(
                        k === 'rules' || f.occurrence_id
                          ? ['expense', 'income']
                          : ['expense', 'income', 'transfer', 'adjustment'],
                      ),
                    )}
                  {amount()}
                  {account()}
                  {f.kind === 'transfer' && account(true)}
                  {['income', 'expense'].includes(f.kind!) && category(f.kind!)}
                  {k === 'rules' && (
                    <>
                      {date('start', 'First occurrence')}
                      {field('step', 'Repeat every', true)}
                      {choose('unit', 'Time unit', options(['day', 'week', 'month', 'year']))}
                    </>
                  )}
                </>
              )}
              {k === 'budgets' && (
                <>
                  {amount('Spending limit')}
                  {category('expense')}
                  {choose('period', 'Period', options(['week', 'month', 'custom']))}
                  {f.period === 'custom' && (
                    <>
                      {date('start', 'From')}
                      {date('end', 'Through')}
                    </>
                  )}
                </>
              )}
              {k === 'goals' && (
                <>
                  {amount('Target')}
                  {date('deadline', 'Deadline (optional)')}
                </>
              )}
              {k === 'allocations' && (
                <>
                  <Label muted>
                    Reserve money already in this account. Your cash balance stays the same.
                  </Label>
                  {amount()}
                  {account()}
                </>
              )}
              {k === 'debts' && (
                <>
                  {!id &&
                    choose('side', 'Direction', [
                      ['borrow', 'I borrowed'],
                      ['lend', 'I lent'],
                    ])}
                  {amount('Principal')}
                  {account()}
                  {date('due', 'Due date (optional)')}
                </>
              )}
              {['ledger', 'allocations', 'debts'].includes(k) && date('day', 'Date')}
              {['ledger', 'rules', 'debts'].includes(k) && (
                <>
                  {field('note', 'Note (optional)')}
                  {field('tags', 'Tags (optional)', false, 'Family, travel')}
                </>
              )}
              {removable && <Action danger title="Delete" icon="trash-can-outline" onPress={remove} />}
            </>
          )}
        </ScrollView>
        {!needAccount && (
          <View style={{ paddingHorizontal: 20, paddingVertical: 10, paddingBottom: insets.bottom + 12 }}>
            <Action
              primary
              icon="check"
              title="Save"
              disabled={busy}
              onPress={async () => {
                if (await change((x) => apply(x, e, f, today))) close();
              }}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
