import { initial, apply, removeRecord } from '../ledger/actions';
import { useConfirm } from './dialogs';
import React, { useState } from 'react';
import { Modal, ScrollView, View, KeyboardAvoidingView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, icons } from '../ledger/model';
import { fundingAccounts } from '../ledger/savings';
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
  return (
    <Modal visible animationType="slide" onRequestClose={close} statusBarTranslucent>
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
                  {receipt ? (
                    <>
                      <Label bold>Shopping receipt</Label>
                      {d.items
                        .filter((item) => item.cart_id === receipt.id)
                        .map((item) => (
                          <View key={item.id}>
                            <Label>{item.name}</Label>
                            <View style={s.row}>
                              <Label muted>{item.quantity} ×</Label>
                              <Money value={item.centavos} />
                              <Label muted>=</Label>
                              <Money value={item.quantity * item.centavos} />
                            </View>
                          </View>
                        ))}
                      <Money value={Number(f.centavos)} />
                      <Label muted>Delete this expense to reopen the cart and correct items.</Label>
                    </>
                  ) : (
                    amount()
                  )}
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
                    {withdrawing
                      ? 'Release reserved money in its funding account. This does not transfer cash.'
                      : 'Reserve money already in this account. Your cash balance stays the same.'}
                  </Label>
                  {amount()}
                  {account()}
                </>
              )}
              {purchase && (
                <>
                  {field('provider', 'Provider')}
                  {amount('Purchase amount')}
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
