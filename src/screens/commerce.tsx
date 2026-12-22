import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Parcel,
  cartTotal,
  checkout,
  deleteCart,
  deliveryReminder,
  parcelPayments,
  parcelRemaining,
  payParcel,
  removeItem,
  saveItem,
  saveParcel,
  startCart,
  undoItem,
} from '../ledger/commerce';
import { Data, requireThat } from '../ledger/model';
import { decimal, parseAmount } from '../ledger/money';
import { validDay } from '../ledger/calendar';
import { Activity } from './activity';
import { useConfirm } from './dialogs';
import { DividedList } from './planRows';
import { Action, Card, Choices, Field, Heading, Label, Line, Money, s, useApp } from './ui';

type FormProps = { close: () => void };
type Item = Data['items'][number];

function Form({ title, close, children }: React.PropsWithChildren<FormProps & { title: string }>) {
  const { t, motion } = useApp();
  const inset = useSafeAreaInsets();
  return (
    <Modal visible animationType={motion ? 'slide' : 'none'} onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView
        behavior="height"
        style={{ flex: 1, backgroundColor: t.page, paddingTop: inset.top }}
      >
        <View style={{ paddingHorizontal: 20 }}>
          <Heading title={title} action="Cancel" onPress={close} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: inset.bottom + 20 }}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function PaymentForm({
  parcel,
  cart,
  total,
  close,
}: FormProps & { total: number } & ({ parcel: Parcel; cart?: never } | { cart: number; parcel?: never })) {
  const { d, busy, change, today } = useApp();
  const [account, setAccount] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const accounts = d.accounts.filter((a) => !a.archived);
  const categories = d.categories
    .filter((c) => !c.archived && c.type === 'expense')
    .sort((a, b) => a.position - b.position);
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
    if (ok) close();
  }
  return (
    <Form title={parcel ? 'Record payment' : 'Checkout'} close={close}>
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
      <Action
        primary
        title={parcel ? 'Save payment' : 'Record expense'}
        onPress={submit}
        disabled={busy || !account || (parcel ? !amount.trim() : !category)}
      />
    </Form>
  );
}

function ParcelForm({ parcel, close }: FormProps & { parcel?: Parcel }) {
  const { d, change, busy, go } = useApp();
  const [name, setName] = useState(parcel?.name ?? '');
  const [platform, setPlatform] = useState(parcel?.platform ?? '');
  const [expected, setExpected] = useState(parcel?.expected ?? '');
  const [amount, setAmount] = useState(parcel && !d.prefs.hidden ? decimal(parcel.centavos) : '');
  const [status, setStatus] = useState<Parcel['status']>(parcel?.status ?? 'Ordered');
  const [method, setMethod] = useState(parcel?.prepaid ? 'paid' : parcel?.debt_id ? 'linked' : 'direct');
  const [debt, setDebt] = useState(String(parcel?.debt_id ?? ''));
  const choices = d.debts.filter(
    (x) => x.provider && !d.parcels.some((p) => p.id !== parcel?.id && p.debt_id === x.id),
  );
  const purchase = d.ledger.find((e) => e.kind === 'purchase' && e.debt_id === +debt);
  const fixed = !!parcel && (!!parcel.prepaid || parcelPayments(d, parcel).length > 0);
  const linked = method === 'linked';
  async function submit() {
    let id = 0;
    const ok = await change((draft) => {
      requireThat(name.trim() && platform.trim(), 'Enter the product and platform.');
      requireThat(validDay(expected), 'Enter the expected delivery date as YYYY-MM-DD.');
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
      if (!parcel) go('Parcel', id);
    }
  }
  return (
    <Form title={parcel ? 'Edit parcel' : 'New parcel'} close={close}>
      <Field title="Product name" value={name} set={setName} />
      <Field title="Platform" value={platform} set={setPlatform} placeholder="Online store" />
      <Field title="Expected delivery" value={expected} set={setExpected} placeholder="YYYY-MM-DD" />
      <Choices
        title="Delivery status"
        value={status}
        set={(x) => setStatus(x as Parcel['status'])}
        options={['Ordered', 'Shipped', 'Out for delivery', 'Delivered'].map((x) => [x, x])}
      />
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
          <Line title="PayLater purchase" sub={purchase.day}>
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
      {!!parcel?.debt_id && (!linked || +debt !== parcel.debt_id) && (
        <Label bold>
          Unlinking leaves the original PayLater purchase in your spending. Only pay directly if this
          parcel is a different purchase.
        </Label>
      )}
      <Label muted>
        {linked
          ? 'Payments and outstanding balance follow the linked purchase.'
          : method === 'paid'
            ? 'For payments already recorded elsewhere. This will never deduct money.'
            : 'Track this order now. Only recorded payments affect your account.'}
      </Label>
      <Action primary title="Save parcel" onPress={submit} disabled={busy || (linked && !purchase)} />
    </Form>
  );
}

function paymentState(d: Data, p: Parcel, today: string) {
  const purchase = p.debt_id
    ? d.ledger.find((e) => e.debt_id === p.debt_id && e.kind === 'purchase')
    : undefined;
  const upcoming = purchase && purchase.day > today;
  const remaining = parcelRemaining(d, p, today);
  const status = upcoming
    ? 'Upcoming purchase · ' + purchase.day
    : p.prepaid
      ? 'Paid elsewhere'
      : !remaining
        ? 'Paid'
        : remaining === p.centavos
          ? 'Unpaid'
          : 'Partly paid';
  return { remaining, status, upcoming };
}

export function Parcels() {
  const { d, go, today } = useApp();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const rows = d.parcels
    .filter((p) =>
      [p.name, p.platform, p.status].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(a.status === 'Delivered') - Number(b.status === 'Delivered') ||
        a.expected.localeCompare(b.expected),
    );
  return (
    <>
      <Action primary title="New parcel" icon="plus" onPress={() => setCreating(true)} />
      <Field title="Search parcels" value={query} set={setQuery} placeholder="Product, platform or status" />
      <DividedList>
        {!rows.length && <Label muted>{query ? 'No matching parcels.' : 'No parcels yet.'}</Label>}
        {rows.map((p) => {
          const { remaining, status } = paymentState(d, p, today);
          const reminder = deliveryReminder(p, today);
          const eta =
            p.status === 'Delivered' ? '' : reminder && reminder !== p.status ? reminder : p.expected;
          return (
            <Line
              key={p.id}
              title={p.name}
              onPress={() => go('Parcel', p.id)}
              sub={[p.platform, p.status, eta, status].filter(Boolean).join(' · ')}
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
  const { d, today, t } = useApp();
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
        <Line title={parcel.status} sub={parcel.platform + ' · Expected ' + parcel.expected} />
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
              return (
                <Line
                  key={c.id}
                  title={names.slice(0, 2).join(', ') || 'Empty cart'}
                  sub={'Cart #' + c.id + ' · ' + c.day}
                  onPress={() => go('Cart', c.id)}
                >
                  <Money value={cartTotal(d, c.id)} />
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
  const { change, busy, d } = useApp();
  const [name, setName] = useState(item?.name ?? '');
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [price, setPrice] = useState(item && !d.prefs.hidden ? decimal(item.centavos) : '');
  async function submit() {
    const ok = await change((draft) => {
      requireThat(name.trim(), 'Enter the item name.');
      requireThat(
        /^\d+$/.test(quantity) && +quantity > 0 && Number.isSafeInteger(+quantity),
        'Enter a positive whole quantity.',
      );
      const centavos = item && d.prefs.hidden && !price ? item.centavos : parseAmount(price);
      saveItem(draft, cart, { name: name.trim(), quantity: +quantity, centavos }, item?.id);
    });
    if (ok) close();
  }
  return (
    <Form title={item ? 'Edit item' : 'Add item'} close={close}>
      <Field title="Item name" value={name} set={setName} />
      <Field title="Quantity" value={quantity} set={setQuantity} number />
      <Field
        title="Unit price · PHP"
        value={price}
        set={setPrice}
        number
        placeholder={item && d.prefs.hidden ? 'Leave blank to keep amount' : '0.00'}
      />
      <Action title="Save item" primary disabled={busy} onPress={submit} />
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
  const { d, change, busy, go } = useApp();
  const confirm = useConfirm();
  const [form, setForm] = useState<'checkout' | 'add' | Item | null>(null);
  const cart = d.carts.find((c) => c.id === id);
  if (!cart) return null;
  const items = d.items.filter((x) => x.cart_id === id);
  const active = items.filter((x) => !x.removed);
  const total = cartTotal(d, id);
  const paid = !!cart.ledger_id;
  const close = () => setForm(null);
  return (
    <>
      <Card tinted>
        <Line title={paid ? 'Checked out' : 'Running total'} sub={'Cart #' + id + ' · ' + cart.day}>
          <Money value={total} size={20} />
        </Line>
        {!paid && (
          <View style={s.wrap}>
            <Action primary title="Add item" icon="plus" onPress={() => setForm('add')} />
            {!!active.length && <Action title="Checkout" onPress={() => setForm('checkout')} />}
          </View>
        )}
      </Card>
      {!paid && items.some((x) => x.removed) && (
        <Action
          title="Undo removal"
          disabled={busy}
          icon="undo"
          onPress={() => change((draft) => undoItem(draft, id))}
        />
      )}
      {!!active.length && (
        <DividedList>
          {active.map((x) => (
            <Line key={x.id} title={x.name} onPress={paid ? undefined : () => setForm(x)}>
              <View style={{ alignItems: 'flex-end', maxWidth: '54%' }}>
                <Money value={x.centavos * x.quantity} />
                <View style={s.row}>
                  <Label muted size={13}>
                    {x.quantity} ×
                  </Label>
                  <Money value={x.centavos} size={13} />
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
            confirm(
              'Delete shopping session?',
              'This removes the session and all its items.',
              async () => {
                if (await change((draft) => deleteCart(draft, id))) go('Shopping');
              },
            )
          }
        />
      )}
      {form === 'checkout' ? (
        <PaymentForm cart={id} total={total} close={close} />
      ) : (
        form && <ItemForm cart={id} item={form === 'add' ? undefined : form} close={close} />
      )}
    </>
  );
}
