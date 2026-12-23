import { displayDate } from './display';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Parcel,
  cartTotal,
  checkout,
  deleteCart,
  deleteParcel,
  deliveryReminder,
  parcelPayments,
  parcelRemaining,
  parcelStatus,
  payParcel,
  removeItem,
  saveItem,
  saveParcel,
  startCart,
  undoItem,
} from '../ledger/commerce';
import { Data } from '../ledger/model';
import { decimal, parseAmount } from '../ledger/money';
import { validDay } from '../ledger/calendar';
import { availableFunds, position } from '../ledger/balances';
import { accountMasked } from './library';
import { DateField, useGuardedClose } from './dateField';
import { Activity } from './activity';
import { useConfirm } from './dialogs';
import { DividedList } from './planRows';
import { Action, Card, Choices, Field, Heading, Label, Line, Money, s, Tap, useApp } from './ui';

type FormProps = { close: () => void };
type Item = Data['items'][number];

function Form({
  title,
  close,
  children,
  dirty,
  action,
  error,
}: React.PropsWithChildren<
  FormProps & {
    title: string;
    dirty: boolean;
    action: React.ReactNode;
    error?: string;
  }
>) {
  const requestClose = useGuardedClose(dirty, close);
  const { t, motion } = useApp();
  const inset = useSafeAreaInsets();
  return (
    <Modal
      visible
      animationType={motion ? 'fade' : 'none'}
      onRequestClose={requestClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior="height"
        style={{ flex: 1, backgroundColor: t.page, paddingTop: inset.top }}
      >
        <View style={{ paddingHorizontal: 20 }}>
          <Heading title={title} action="Cancel" onPress={requestClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: t.gap }}>
          {children}
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: inset.bottom + 8 }}>
          {!!error && (
            <View accessibilityLiveRegion="polite">
              <Label color={t.bad}>{error}</Label>
            </View>
          )}
          {action}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function amountError(text: string) {
  try {
    parseAmount(text);
    return '';
  } catch (error) {
    return (error as Error).message;
  }
}

function PaymentPreview({ account, amount, total }: { account: number; amount?: string; total: number }) {
  const { d, today, t } = useApp();
  let debit = total;
  if (amount !== undefined) {
    if (!amount) return null;
    try {
      debit = parseAmount(amount);
    } catch (error) {
      return <Label color={t.bad}>{(error as Error).message}</Label>;
    }
    if (debit > total) return <Label color={t.bad}>Payment exceeds the outstanding balance.</Label>;
  }
  if (!account || d.prefs.hidden || accountMasked(d.prefs, account)) return null;
  const { cash, reserved } = position(d, today);
  const funds = availableFunds(cash.get(account) ?? 0, reserved.get(account) ?? 0);
  return (
    <Card tinted>
      <Line title="Available today">
        <Money value={funds} />
      </Line>
      {funds !== null &&
        (funds < debit ? (
          <Label color={t.bad}>Insufficient available balance.</Label>
        ) : (
          <Line title="After payment">
            <Money value={funds - debit} />
          </Line>
        ))}
    </Card>
  );
}

function PaymentForm({
  parcel,
  cart,
  total,
  close,
}: FormProps & { total: number } & ({ parcel: Parcel; cart?: never } | { cart: number; parcel?: never })) {
  const { d, busy, change, today, saved } = useApp();
  const [account, setAccount] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const accounts = d.accounts.filter((a) => !a.archived);
  const categories = d.categories
    .filter((c) => !c.archived && c.type === 'expense')
    .sort((a, b) => a.position - b.position);
  const missing = [!account && 'a source account', !category && 'an expense category'].filter(Boolean);
  const showHint = !parcel && accounts.length > 0 && categories.length > 0 && missing.length > 0;
  async function submit() {
    const ok = await change((draft) => {
      if (parcel) {
        payParcel(
          draft,
          parcel.id,
          +account,
          parcel.debt_id || !category ? null : +category,
          parseAmount(amount),
          today,
          total,
        );
      } else {
        checkout(draft, cart, +account, +category, today, total);
      }
    });
    if (ok) {
      close();
      saved?.();
    }
  }
  return (
    <Form
      title={parcel ? 'Record payment' : 'Checkout'}
      close={close}
      dirty={!!(account || category || amount)}
      action={
        <View style={{ gap: 8 }}>
          {showHint && (
            <View accessibilityLiveRegion="polite">
              <Label muted size={13}>
                Choose {missing.join(' and ')}.
              </Label>
            </View>
          )}
          <Action
            primary
            title={parcel ? 'Save payment' : 'Record expense'}
            onPress={submit}
            disabled={busy || !account || (parcel ? !amount.trim() : !category)}
          />
        </View>
      }
    >
      <Line title={parcel ? 'Balance after scheduled payments' : 'Shopping total'} sub={today}>
        <Money value={total} />
      </Line>
      {parcel && <Field title="Payment · PHP" value={amount} set={setAmount} number placeholder="0.00" />}
      {accounts.length ? (
        <Choices
          title="Source account"
          options={accounts.map((a) => [String(a.id), a.name])}
          value={account}
          set={setAccount}
        />
      ) : (
        <Label muted>Create a source account in Accounts first.</Label>
      )}
      <PaymentPreview account={+account} amount={parcel ? amount : undefined} total={total} />
      {parcel?.debt_id ? (
        <Label muted>This reduces PayLater debt. The purchase already counts as spending.</Label>
      ) : categories.length || parcel ? (
        <Choices
          title="Expense category"
          options={[
            ...(parcel ? [['', 'Uncategorized'] as const] : []),
            ...categories.map((c) => [String(c.id), c.name] as const),
          ]}
          value={category}
          set={setCategory}
        />
      ) : (
        <Label muted>Add an expense category under More first.</Label>
      )}
    </Form>
  );
}

function ParcelForm({ parcel, close }: FormProps & { parcel?: Parcel }) {
  const { d, change, busy, go, saved } = useApp();
  const [name, setName] = useState(parcel?.name ?? '');
  const [platform, setPlatform] = useState(parcel?.platform ?? '');
  const [expected, setExpected] = useState(parcel?.expected ?? '');
  const initialAmount = parcel && !d.prefs.hidden ? decimal(parcel.centavos) : '';
  const [amount, setAmount] = useState(initialAmount);
  const [status, setStatus] = useState<Parcel['status']>(parcel?.status ?? 'Ordered');
  const initialMethod = parcel?.prepaid ? 'paid' : parcel?.debt_id ? 'linked' : 'direct';
  const [method, setMethod] = useState(initialMethod);
  const [debt, setDebt] = useState(String(parcel?.debt_id ?? ''));
  const choices = d.debts.filter(
    (x) => x.provider && !d.parcels.some((p) => p.id !== parcel?.id && p.debt_id === x.id),
  );
  const purchase = d.ledger.find((e) => e.kind === 'purchase' && e.debt_id === +debt);
  const fixed = !!parcel && (!!parcel.prepaid || parcelPayments(d, parcel).length > 0);
  const linked = method === 'linked';
  const [attempted, setAttempted] = useState(false);
  const invalid =
    (!linked && !fixed && !(parcel && d.prefs.hidden && !amount) && amountError(amount)) ||
    (!name.trim() && 'Enter the product name.') ||
    (!platform.trim() && 'Enter the platform.') ||
    (!validDay(expected) && 'Choose an expected delivery date.') ||
    '';
  async function submit() {
    if (invalid) return setAttempted(true);
    let id = 0;
    const ok = await change((draft) => {
      id = saveParcel(
        draft,
        {
          name: name.trim(),
          platform: platform.trim(),
          expected,
          status,
          centavos: linked
            ? purchase!.centavos
            : parcel && (fixed || (d.prefs.hidden && !amount))
              ? parcel.centavos
              : parseAmount(amount),
          prepaid: method === 'paid' ? 1 : 0,
          debt_id: linked ? +debt : null,
        },
        parcel?.id,
      );
    });
    if (ok) {
      close();
      saved?.();
      if (!parcel) go('Parcel', id);
    }
  }
  return (
    <Form
      title={parcel ? 'Edit parcel' : 'New parcel'}
      error={attempted ? invalid : ''}
      close={close}
      dirty={
        name !== (parcel?.name ?? '') ||
        platform !== (parcel?.platform ?? '') ||
        expected !== (parcel?.expected ?? '') ||
        status !== (parcel?.status ?? 'Ordered') ||
        amount !== initialAmount ||
        method !== initialMethod ||
        debt !== String(parcel?.debt_id ?? '')
      }
      action={
        <Action primary title="Save parcel" onPress={submit} disabled={busy || (linked && !purchase)} />
      }
    >
      {!fixed && (
        <Choices
          title="Payment method"
          value={method}
          set={setMethod}
          options={[
            ['direct', 'Pay directly'],
            ['paid', 'Already paid'],
            ['linked', 'Link PayLater'],
          ]}
        />
      )}
      {linked &&
        !fixed &&
        (choices.length ? (
          <Choices
            title="PayLater purchase"
            value={debt}
            set={setDebt}
            options={choices.map((x) => [String(x.id), x.name + ' · ' + x.provider + ' · #' + x.id])}
          />
        ) : (
          <Label muted>No unlinked purchases. Add the purchase in PayLater first.</Label>
        ))}
      {linked ? (
        purchase && (
          <Line title="PayLater purchase" sub={displayDate(purchase.day, d.prefs.dateFormat)}>
            <Money value={purchase.centavos} />
          </Line>
        )
      ) : fixed ? (
        <Line title="Order amount">
          <Money value={parcel.centavos} />
        </Line>
      ) : (
        <Field
          title="Amount · PHP"
          value={amount}
          set={setAmount}
          number
          placeholder={parcel && d.prefs.hidden ? 'Leave blank to keep amount' : '0.00'}
        />
      )}
      <Field title="Product name" value={name} set={setName} />
      <Field title="Platform" value={platform} set={setPlatform} placeholder="Online store" />
      <DateField title="Expected delivery" value={expected} set={setExpected} />
      <Choices
        title="Delivery status"
        value={status}
        set={(x) => setStatus(x as Parcel['status'])}
        options={['Ordered', 'Shipped', 'Out for delivery', 'Delivered'].map((x) => [x, x])}
      />
      {!!parcel?.debt_id && (!linked || +debt !== parcel.debt_id) && (
        <Label bold>
          Unlinking leaves the original PayLater purchase in your spending. Only pay directly if this parcel
          is a different purchase.
        </Label>
      )}
      <Label muted>
        {linked
          ? 'Payments and outstanding balance follow the linked purchase.'
          : method === 'paid'
            ? 'For payments already recorded elsewhere. This will never deduct money.'
            : 'Track this order now. Only recorded payments affect your account.'}
      </Label>
    </Form>
  );
}

function paymentState(d: Data, p: Parcel, today: string) {
  const { upcoming, remaining, complete } = parcelStatus(d, p, today);
  const status = upcoming
    ? 'Upcoming purchase · ' + displayDate(upcoming, d.prefs.dateFormat)
    : p.prepaid
      ? 'Paid elsewhere'
      : !remaining
        ? 'Paid'
        : remaining === p.centavos
          ? 'Unpaid'
          : 'Partly paid';
  return { remaining, status, upcoming, complete };
}

export function Parcels() {
  const { d, go, today, t } = useApp();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [group, setGroup] = useState<'Active' | 'Completed'>('Active');
  const rows = d.parcels
    .filter((p) =>
      [p.name, p.platform, p.status].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
    .map((p) => ({ parcel: p, ...paymentState(d, p, today) }))
    .filter(({ complete }) => complete === (group === 'Completed'))
    .sort(
      ({ parcel: a }, { parcel: b }) =>
        group === 'Completed' ? b.expected.localeCompare(a.expected)
          : Number(a.status === 'Delivered') - Number(b.status === 'Delivered') ||
            a.expected.localeCompare(b.expected),
    );
  return (
    <>
      <Action primary title="New parcel" icon="plus" onPress={() => setCreating(true)} />
      <Field title="Search parcels" value={query} set={setQuery} placeholder="Product, platform or status" />
      <View accessibilityRole="tablist" style={s.row}>
        {(['Active', 'Completed'] as const).map((tab) => (
          <Tap key={tab} role="tab" selected={tab === group} onPress={() => setGroup(tab)} style={{
            ...s.grow,
            alignItems: 'center',
            paddingHorizontal: 6,
            paddingVertical: 4,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: tab === group ? t.accent : t.line,
            backgroundColor: tab === group ? t.tint : t.card,
          }}>
            <Label color={tab === group ? t.accent : t.text} bold={tab === group} style={{ textAlign: 'center' }}>
              {tab}
            </Label>
          </Tap>
        ))}
      </View>
      <DividedList>
        {!rows.length && <Label muted>{query.trim() ? 'No matching parcels.' : 'No ' + group.toLowerCase() + ' parcels.'}</Label>}
        {rows.map(({ parcel: p, remaining, status }) => {
          const reminder = deliveryReminder(p, today);
          const eta = p.status === 'Delivered' ? '' : displayDate(p.expected, d.prefs.dateFormat);
          return (
            <Line
              key={p.id}
              title={p.name}
              onPress={() => go('Parcel', p.id)}
              sub={[
                p.platform,
                p.status,
                reminder !== p.status && reminder,
                eta,
                p.debt_id && 'PayLater',
                status,
              ]
                .filter(Boolean)
                .join(' · ')}
            >
              <Money value={remaining} />
            </Line>
          );
        })}
      </DividedList>
      {creating && <ParcelForm close={() => setCreating(false)} />}
    </>
  );
}

export function ParcelDetail({ id }: { id: number }) {
  const { d, today, t, busy, change, go } = useApp();
  const confirm = useConfirm();
  const [form, setForm] = useState<'edit' | 'pay' | null>(null);
  const parcel = d.parcels.find((p) => p.id === id);
  if (!parcel) return null;
  const { remaining, status, upcoming } = paymentState(d, parcel, today);
  const payable = parcelRemaining(d, parcel);
  const payments = parcelPayments(d, parcel);
  const reminder = deliveryReminder(parcel, today);
  const loan = d.debts.find((x) => x.id === parcel.debt_id);
  const close = () => setForm(null);
  return (
    <>
      <Card tinted>
        <Heading title={parcel.name} action="Edit" onPress={() => setForm('edit')} />
        <Line title={parcel.status} sub={parcel.platform + ' · Expected ' + displayDate(parcel.expected, d.prefs.dateFormat)} />
        {!!reminder && reminder !== parcel.status && (
          <Label color={t.accent} bold>
            {reminder}
          </Label>
        )}
        <Line title="Order amount" sub={loan ? 'PayLater · ' + loan.provider + ' · ' + loan.name : undefined}>
          <Money value={parcel.centavos} />
        </Line>
        <Line title="Outstanding" sub={status}>
          <Money value={remaining} />
        </Line>
        {payments.some((p) => p.day > today) && (
          <Label muted>
            Scheduled payments count toward your payment limit. Cash moves on their recorded dates.
          </Label>
        )}
      </Card>
      {!upcoming && payable > 0 && <Action primary title="Record payment" onPress={() => setForm('pay')} />}
      <DividedList>
        <Heading title="Payment history" />
        {!!parcel.prepaid && <Label muted>Already paid elsewhere. No account deduction.</Label>}
        {!parcel.prepaid && !payments.length && <Label muted>No payments yet.</Label>}
        {payments.map((e) => (
          <Activity key={e.id} row={e} />
        ))}
      </DividedList>
      <Action title="Delete parcel" icon="trash-can-outline" danger disabled={busy} onPress={() => confirm(
        'Delete parcel?',
        'Remove tracking for ' + parcel.name + '? Recorded payments and linked PayLater balances will stay in your ledger.',
        async () => { if (await change((draft) => deleteParcel(draft, id))) go('Parcels'); },
      )} />
      {form === 'edit' && <ParcelForm parcel={parcel} close={close} />}
      {form === 'pay' && <PaymentForm parcel={parcel} total={payable} close={close} />}
    </>
  );
}

export function Shopping() {
  const { d, busy, change, go, today } = useApp();
  async function start() {
    let id = 0;
    if (
      await change((draft) => {
        id = startCart(draft, today);
      })
    )
      go('Cart', id);
  }
  const carts = [...d.carts].reverse();
  const expenses = new Map(d.ledger.filter((e) => e.kind === 'expense').map((e) => [e.id, e]));
  return (
    <>
      <Action primary title="Start Shopping" icon="cart-outline" disabled={busy} onPress={start} />
      {!carts.length && (
        <Card>
          <Label muted>Add items as you go. Pay once at checkout.</Label>
        </Card>
      )}
      {[false, true].map((paid) => {
        const group = carts.filter((c) => !!c.ledger_id === paid);
        return group.length ? (
          <DividedList key={String(paid)}>
            <Heading title={paid ? 'Checked out' : 'In progress'} />
            {group.map((c) => {
              const names = d.items.filter((x) => x.cart_id === c.id && !x.removed).map((x) => x.name);
              const expense = c.ledger_id ? expenses.get(c.ledger_id) : undefined;
              const account = expense?.account_id;
              return (
                <Line
                  key={c.id}
                  title={names.slice(0, 2).join(', ') || 'Empty cart'}
                  sub={'Cart #' + c.id + ' · ' + displayDate(expense?.day ?? c.day, d.prefs.dateFormat)}
                  onPress={() => go('Cart', c.id)}
                >
                  <Money
                    value={cartTotal(d, c.id)}
                    hidden={d.prefs.hidden || (!!account && accountMasked(d.prefs, account))}
                  />
                </Line>
              );
            })}
          </DividedList>
        ) : null;
      })}
    </>
  );
}

function ItemForm({ cart, item, close }: FormProps & { cart: number; item?: Item }) {
  const { change, busy, d, saved } = useApp();
  const [name, setName] = useState(item?.name ?? '');
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const initialPrice = item && !d.prefs.hidden ? decimal(item.centavos) : '';
  const [price, setPrice] = useState(initialPrice);
  const [attempted, setAttempted] = useState(false);
  const invalid =
    (!(item && d.prefs.hidden && !price) && amountError(price)) ||
    (!name.trim() && 'Enter the item name.') ||
    ((!/^\d+$/.test(quantity) || +quantity <= 0 || !Number.isSafeInteger(+quantity)) &&
      'Enter a positive whole quantity.') ||
    '';
  async function submit() {
    if (invalid) return setAttempted(true);
    const ok = await change((draft) => {
      const centavos = item && d.prefs.hidden && !price ? item.centavos : parseAmount(price);
      saveItem(draft, cart, { name: name.trim(), quantity: +quantity, centavos }, item?.id);
    });
    if (ok) {
      close();
      saved?.();
    }
  }
  return (
    <Form
      title={item ? 'Edit item' : 'Add item'}
      error={attempted ? invalid : ''}
      close={close}
      dirty={
        name !== (item?.name ?? '') || quantity !== String(item?.quantity ?? 1) || price !== initialPrice
      }
      action={<Action title="Save item" primary disabled={busy} onPress={submit} />}
    >
      <Field
        title="Unit price · PHP"
        value={price}
        set={setPrice}
        number
        placeholder={item && d.prefs.hidden ? 'Leave blank to keep amount' : '0.00'}
      />
      <Field title="Item name" value={name} set={setName} />
      <Field title="Quantity" value={quantity} set={setQuantity} number />
      {item && (
        <Action
          title="Remove item"
          danger
          disabled={busy}
          onPress={async () => {
            if (await change((draft) => removeItem(draft, cart, item.id))) close();
          }}
        />
      )}
    </Form>
  );
}

export function Cart({ id }: { id: number }) {
  const { d, change, busy, go, edit } = useApp();
  const confirm = useConfirm();
  const [form, setForm] = useState<Item | null>(null);
  const cart = d.carts.find((c) => c.id === id);
  if (!cart) return null;
  const items = d.items.filter((x) => x.cart_id === id);
  const active = items.filter((x) => !x.removed);
  const total = cartTotal(d, id);
  const paid = !!cart.ledger_id;
  const expense = paid ? d.ledger.find((e) => e.id === cart.ledger_id) : undefined;
  const hidden =
    d.prefs.hidden || (!!expense && !!expense.account_id && accountMasked(d.prefs, expense.account_id));
  const close = () => setForm(null);
  return (
    <>
      <Card tinted>
        <Line
          title={paid ? 'Checked out' : 'Running total'}
          sub={'Cart #' + id + ' · ' + displayDate(expense?.day ?? cart.day, d.prefs.dateFormat)}
        >
          <Money value={total} size={20} hidden={hidden} />
        </Line>
        {!!expense && (
          <>
            <Action
              title="Edit expense"
              icon="pencil-outline"
              disabled={busy}
              onPress={() => edit({ table: 'ledger', id: expense.id })}
            />
            <Label muted size={13}>
              To change items, delete the expense in the editor. This restores the recorded balance and
              reopens the cart.
            </Label>
          </>
        )}
      </Card>
      {!!active.length && (
        <DividedList>
          {active.map((x) => (
            <Line key={x.id} title={x.name} onPress={paid ? undefined : () => setForm(x)}>
              <View style={{ alignItems: 'flex-end' }}>
                <Money value={x.centavos * x.quantity} hidden={hidden} />
                <View style={{ ...s.wrap, justifyContent: 'flex-end' }}>
                  <Label muted size={13} style={{ flexShrink: 1 }}>
                    {x.quantity} ×
                  </Label>
                  <Money value={x.centavos} size={13} hidden={hidden} />
                </View>
              </View>
            </Line>
          ))}
        </DividedList>
      )}
      {!paid && <Label muted>Tap an item to edit or remove it. No money moves until checkout.</Label>}
      {!paid && (
        <Action
          title="Delete session"
          icon="trash-can-outline"
          danger
          disabled={busy}
          onPress={() =>
            confirm('Delete shopping session?', 'This removes the session and all its items.', async () => {
              if (await change((draft) => deleteCart(draft, id))) go('Shopping');
            })
          }
        />
      )}
      {form && <ItemForm cart={id} item={form} close={close} />}
    </>
  );
}

// Outside the scrolling receipt, so the next item and checkout stay reachable.
export function CartFooter({ id }: { id: number }) {
  const { d, busy, change, t } = useApp();
  const [form, setForm] = useState<'add' | 'checkout' | null>(null);
  const cart = d.carts.find((c) => c.id === id);
  if (!cart || cart.ledger_id) return null;
  const removed = d.items.find((x) => x.cart_id === id && x.removed);
  const total = cartTotal(d, id);
  const close = () => setForm(null);
  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: t.card }}>
      {removed && (
        <View style={s.wrap}>
          <View accessibilityLiveRegion="polite" style={s.grow}>
            <Label>Item removed</Label>
          </View>
          <Action
            title="Undo removal"
            disabled={busy}
            icon="undo"
            onPress={() => change((draft) => undoItem(draft, id))}
          />
        </View>
      )}
      <View style={[s.wrap, { justifyContent: 'space-between' }]}>
        <Action
          primary={!total}
          title="Add item"
          icon="plus"
          disabled={busy}
          onPress={() => setForm('add')}
        />
        {total > 0 && <Action primary title="Checkout" disabled={busy} onPress={() => setForm('checkout')} />}
      </View>
      {form === 'checkout' && <PaymentForm cart={id} total={total} close={close} />}
      {form === 'add' && <ItemForm cart={id} close={close} />}
    </View>
  );
}
