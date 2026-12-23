import { initial, apply, removeRecord } from '../ledger/actions';
import { useConfirm } from './dialogs';
import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, View, KeyboardAvoidingView, Text } from 'react-native';
import { DateField, useGuardedClose } from './dateField';
import { accountMasked } from './library';
import { accountTotals, availableFunds } from '../ledger/balances';
import { validDay } from '../ledger/calendar';
import { delta } from '../ledger/finance';
import { parseAmount } from '../ledger/money';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, icons, entry, Entry } from '../ledger/model';
import { fundingAccounts, reservations } from '../ledger/savings';
import {
  Action,
  Choices,
  Editor,
  Field,
  Label,
  Money,
  Option,
  options,
  s,
  Tap,
  SymbolIcon,
  useApp,
} from './ui';

const titles = {
  accounts: 'account',
  categories: 'category',
  ledger: 'transaction',
  budgets: 'budget',
  goals: 'savings goal',
  allocations: 'savings entry',
  debts: 'loan',
  rules: 'recurring entry',
};
export function Sheet({ editor: e }: { editor: Editor }) {
  const confirm = useConfirm();
  const { d, t, today, change, edit, busy, motion, saved } = useApp();
  const insets = useSafeAreaInsets();
  const [original] = useState(() => {
    const form = initial(d, e, today);
    if (
      !e.id &&
      !e.account &&
      !e.withdraw &&
      (e.table === 'rules' || e.table === 'allocations' || (e.table === 'ledger' && !e.link)) &&
      d.accounts.filter((a) => !a.archived).length > 1
    )
      form.account_id = 'choose';
    return form;
  });
  const [f, set] = useState(original);
  const [error, showError] = useState('');
  const [reveal, setReveal] = useState(false);
  const { table: k, id } = e;
  const close = () => edit(null);
  const requestClose = useGuardedClose(
    Object.keys(f).some((key) => f[key] !== (original[key] ?? '')),
    close,
  );
  const update = (key: string, v: string) => {
    showError('');
    set((old) => ({
      ...old,
      [key]: v,
      ...(key === 'type' || key === 'kind' ? { category_id: '', parent_id: '' } : {}),
      ...(key === 'account_id' && v === old.destination_id ? { destination_id: '' } : {}),
    }));
  };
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
  const date = (key: string, label: string) => (
    <DateField title={label} value={f[key] ?? ''} set={(v) => update(key, v)} />
  );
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
  const withdrawing = k === 'allocations' && f.withdraw === 'yes';
  const src =
    withdrawing && !id
      ? fundingAccounts(d, e.link!, today)
      : d.accounts.filter(
          (a) => !a.archived || (id && [f.account_id, f.destination_id].includes(String(a.id))),
        );
  const purchase = k === 'debts' && (id ? !!d.debts.find((x) => x.id === id)?.provider : !!e.payLater);
  const legacy =
    k === 'debts' &&
    id &&
    d.ledger.some((x) => x.debt_id === id && ['borrow', 'lend'].includes(x.kind) && x.account_id === null);
  const payLaterPayment =
    k === 'ledger' && d.debts.some((x) => x.id === (e.link ?? Number(f.debt_id)) && !!x.provider);
  const payment = k === 'ledger' && ['repay', 'collect'].includes(f.kind!);
  const account = (dest = false) =>
    choose(
      dest ? 'destination_id' : 'account_id',
      dest
        ? 'To account'
        : payment
          ? f.kind === 'repay'
            ? 'Payment account'
            : 'Receiving account'
          : k === 'debts'
            ? f.side === 'borrow'
              ? 'Destination account'
              : 'Source account'
            : f.kind === 'income' || f.kind === 'opening'
              ? 'Destination account'
              : k !== 'allocations' && ['transfer', 'expense'].includes(f.kind!)
                ? 'Source account'
                : 'Account',
      [
        ...(legacy || (payment && !payLaterPayment) ? [['', 'No account'] as Option] : []),
        ...src
          .filter((a) => !dest || String(a.id) !== f.account_id)
          .map((a) => [String(a.id), a.name + (a.archived ? ' (deleted)' : '')] as Option),
      ],
    );
  const category = (kind: string) =>
    choose('category_id', 'Category', [
      ...(receipt ? [] : [['', k === 'budgets' ? 'All expenses' : 'Uncategorized'] as Option]),
      ...d.categories
        .filter((c) => c.type === kind && (!c.archived || String(c.id) === f.category_id))
        .sort((a, b) => a.position - b.position)
        .map((c) => [String(c.id), c.name] as Option),
    ]);
  const needAccount =
    (!payment || payLaterPayment) &&
    (['ledger', 'allocations', 'rules'].includes(k) || (k === 'debts' && !purchase && !legacy)) &&
    !src.length;
  const receipt = k === 'ledger' && id ? d.carts.find((c) => c.ledger_id === id) : undefined;
  const linkedParcel = purchase && id ? d.parcels.find((p) => p.debt_id === id) : undefined;
  const removable = !linkedParcel && !!id && !['accounts', 'categories', 'rules'].includes(k);
  const remove = () =>
    confirm(
      'Delete ' + (purchase ? 'PayLater purchase' : titles[k]) + '?',
      k === 'debts'
        ? 'Principal and all repayments will be removed from account history.'
        : receipt
          ? 'This reverses the expense and reopens its shopping cart.'
          : k === 'goals'
            ? 'This releases all allocations for this goal.'
            : 'This removes the record from your ledger or plan.',
      async () => {
        const ok = await change((x) => removeRecord(x, e, today));
        if (ok) close();
      },
    );
  const lockedKind =
    !!receipt || !!f.parcel_id || !!e.link || ['opening', 'repay', 'collect'].includes(f.kind!);
  const maskAmount =
    !!id &&
    !['accounts', 'categories'].includes(k) &&
    !reveal &&
    (d.prefs.hidden ||
      (!['goals', 'budgets'].includes(k) &&
        [original.account_id, original.destination_id, f.account_id, f.destination_id].some(
          (value) => Number(value) > 0 && accountMasked(d.prefs, Number(value)),
        )));
  const contextName = payment
    ? d.debts.find((x) => x.id === (e.link ?? Number(f.debt_id)))?.name
    : k === 'allocations'
      ? d.goals.find((x) => x.id === (e.link ?? Number(f.goal_id)))?.name
      : '';
  function inputError() {
    if (f.account_id === 'choose')
      return k === 'debts'
        ? f.side === 'borrow'
          ? 'Select a destination account.'
          : 'Select a source account.'
        : payment
          ? 'Select a payment account.'
          : 'Select an account.';
    if (!['ledger', 'allocations', 'rules'].includes(k) && !f.name?.trim()) return 'Enter a name.';
    if (k !== 'categories' && k !== 'accounts') {
      try {
        parseAmount(f.amount!, ['adjustment', 'opening'].includes(f.kind!));
      } catch (err) {
        return (err as Error).message;
      }
    }
    if (f.kind === 'transfer' && (!Number(f.destination_id) || f.destination_id === f.account_id))
      return 'Choose a different destination account.';
    if (purchase && !f.provider?.trim()) return 'Enter a PayLater provider.';
    const dates =
      k === 'rules'
        ? ['start']
        : k === 'budgets' && f.period === 'custom'
          ? ['start', 'end']
          : ['ledger', 'debts', 'allocations'].includes(k) || (k === 'accounts' && !id && !!f.amount)
            ? ['day']
            : [];
    if (purchase || f.due) dates.push('due');
    if (f.deadline) dates.push('deadline');
    if (dates.some((key) => !validDay(f[key] ?? ''))) return 'Check dates. Use YYYY-MM-DD.';
    return '';
  }
  return (
    <Modal
      visible
      animationType={motion ? 'slide' : 'none'}
      onRequestClose={requestClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior="height"
        style={{ flex: 1, backgroundColor: t.page, paddingTop: insets.top + 10 }}
      >
        <View style={[s.between, { paddingHorizontal: 20 }]}>
          <Label size={22} bold style={s.grow}>
            {id ? 'Edit' : 'New'}{' '}
            {purchase
              ? 'PayLater purchase'
              : payment
                ? f.kind === 'repay'
                  ? 'repayment'
                  : 'collection'
                : withdrawing
                  ? 'withdrawal'
                  : titles[k]}
          </Label>
          <Tap label="Close" onPress={requestClose} style={{ width: 48, alignItems: 'center' }}>
            <SymbolIcon name="close" />
          </Tap>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18 }}>
          {needAccount ? (
            <Action primary title="Create an account first" onPress={() => edit({ table: 'accounts' })} />
          ) : (
            <>
              {!!contextName && <Label bold>{contextName}</Label>}
              {maskAmount ? (
                <Action title="Reveal amount" onPress={() => setReveal(true)} />
              ) : (
                !receipt &&
                !['accounts', 'categories'].includes(k) &&
                amount(
                  k === 'budgets'
                    ? 'Spending limit'
                    : k === 'goals'
                      ? 'Target'
                      : k === 'debts'
                        ? purchase
                          ? 'Purchase amount'
                          : 'Principal'
                        : 'Amount',
                )
              )}
              {!['ledger', 'allocations', 'rules'].includes(k) &&
                field('name', purchase ? 'Product name' : k === 'debts' ? 'Person or organization' : 'Name')}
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
                  {payment && !payLaterPayment && (
                    <Label muted>
                      Principal only. No account records an external payment without moving tracked money.
                    </Label>
                  )}
                  {receipt && !maskAmount && (
                    <>
                      <Label bold>Shopping receipt</Label>
                      {d.items
                        .filter((item) => item.cart_id === receipt.id)
                        .map((item) => (
                          <View key={item.id}>
                            <Label>{item.name}</Label>
                            <View style={s.row}>
                              <Label muted>{item.quantity} ×</Label>
                              <Money hidden={false} value={item.centavos} />
                              <Label muted>=</Label>
                              <Money hidden={false} value={item.quantity * item.centavos} />
                            </View>
                          </View>
                        ))}
                      <Money hidden={false} value={Number(f.centavos)} />
                      <Label muted>Delete this expense to reopen the cart and correct items.</Label>
                    </>
                  )}
                  {account()}
                  {f.kind === 'transfer' && account(true)}
                  {k === 'ledger' && <Preview editor={e} form={f} />}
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
              {k === 'goals' && <>{date('deadline', 'Deadline (optional)')}</>}
              {k === 'allocations' && (
                <>
                  <Label muted>
                    {withdrawing
                      ? 'Release reserved money in its funding account. This does not transfer cash.'
                      : 'Reserve money already in this account. Your cash balance stays the same.'}
                  </Label>
                  {account()}
                  <Preview editor={e} form={f} />
                </>
              )}
              {purchase && (
                <>
                  {field('provider', 'Provider')}
                  {linkedParcel && (
                    <Label muted>
                      Changing this amount updates {linkedParcel.name} in Parcels. To delete the purchase,
                      reverse its payments and unlink the parcel first.
                    </Label>
                  )}
                  {category('expense')}
                  {date('due', 'Due date')}
                  <Label muted>
                    Counted as spending on the purchase date. Payments reduce the balance owed.
                  </Label>
                </>
              )}
              {k === 'debts' && !purchase && (
                <>
                  {!id &&
                    choose('side', 'Direction', [
                      ['borrow', 'I borrowed'],
                      ['lend', 'I lent'],
                    ])}
                  <Label muted>
                    {legacy
                      ? 'Existing external loan. Linking it changes historical cash.'
                      : 'Choose the account used for the principal. Payments can use another account.'}
                  </Label>
                  {account()}
                  <Preview editor={e} form={f} />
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
          <View
            style={{ paddingHorizontal: 20, paddingVertical: 8, paddingBottom: insets.bottom + 8, gap: 8 }}
          >
            {!!error && (
              <Text accessibilityLiveRegion="polite" style={{ color: t.bad, fontSize: 14 }}>
                {error}
              </Text>
            )}
            <Action
              primary
              icon="check"
              title="Save"
              disabled={busy}
              onPress={async () => {
                const invalid = inputError();
                if (invalid) return showError(invalid);
                if (await change((x) => apply(x, e, f, today))) {
                  close();
                  saved?.();
                }
              }}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Advisory only. Never project an edit on top of its original posting or a
// backdated entry onto today's cash. Submission still validates every date.
function Preview({ editor, form: f }: { editor: Editor; form: Record<string, string> }) {
  const { d, t, today } = useApp();
  const source = Number(f.account_id);
  const dest = f.kind === 'transfer' ? Number(f.destination_id) : 0;
  const masked =
    d.prefs.hidden || !source || accountMasked(d.prefs, source) || (!!dest && accountMasked(d.prefs, dest));
  const balances = useMemo(
    () =>
      masked
        ? null
        : {
            cash: accountTotals(d, today),
            held: reservations(d, today),
          },
    [d, today, masked],
  );
  if (!balances) return null;
  const allocation = editor.table === 'allocations';
  const kind = (editor.table === 'debts' ? f.side : f.kind) as Entry['kind'];
  let cents = 0;
  if (!editor.id && f.day === today && (!dest || dest !== source) && (kind !== 'transfer' || dest)) {
    try {
      cents = parseAmount(f.amount!, kind === 'adjustment');
    } catch {
      /* Incomplete input shows current funds only. */
    }
  }
  return (
    <View style={{ padding: 12, gap: 8, borderRadius: 12, backgroundColor: t.card }}>
      <Label size={13} muted>
        {cents ? 'Available today → after entry' : 'Available today'}
      </Label>
      {[source, ...(dest && dest !== source ? [dest] : [])].map((id) => {
        const available = availableFunds(balances.cash.get(id) ?? 0, balances.held.get(id) ?? 0);
        const effect = allocation
          ? f.withdraw === 'yes'
            ? cents
            : -cents
          : delta(
              entry({
                kind,
                id: 0,
                account_id: source,
                destination_id: dest || null,
                centavos: cents,
                day: today,
              }),
              id,
            );
        const after = available === null ? null : availableFunds(available, -effect);
        return (
          <View key={id} style={{ gap: 4 }}>
            {!!dest && <Label size={13}>{d.accounts.find((a) => a.id === id)?.name}</Label>}
            <View style={s.wrap}>
              <Money value={available} />
              {!!cents && (
                <>
                  <Label>→</Label>
                  <Money value={after} color={after !== null && after < 0 ? t.bad : t.text} />
                </>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}
