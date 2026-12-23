import { advance, validDay } from './calendar';
import { Data, Entry, entry, nextId, requireThat } from './model';

export type Parcel = Data['parcels'][number];
type Item = Data['items'][number];

export function deliveryReminder(p: Parcel, today: string) {
  if (p.status === 'Delivered') return '';
  if (p.expected < today) return 'Delivery overdue';
  if (p.expected === today) return 'Expected today';
  if (p.expected === advance(today, 'day', 1)) return 'Expected tomorrow';
  return p.status === 'Out for delivery' ? p.status : '';
}

export function parcelPayments(d: Data, p: Parcel) {
  return d.ledger.filter((e) =>
    p.debt_id ? e.debt_id === p.debt_id && e.kind === 'repay' : e.parcel_id === p.id,
  );
}

function unpaidAmount(d: Data, p: Parcel, through?: string) {
  if (p.prepaid) return 0;
  return parcelPayments(d, p).reduce((n, e) => (through && e.day > through ? n : n - e.centavos), p.centavos);
}

export function parcelStatus(d: Data, p: Parcel, today: string) {
  const upcoming = p.debt_id
    ? d.ledger.find((e) => e.debt_id === p.debt_id && e.kind === 'purchase' && e.day > today)?.day
    : undefined;
  const remaining = upcoming ? 0 : unpaidAmount(d, p, today);
  return { upcoming, remaining, complete: p.status === 'Delivered' && !upcoming && remaining === 0 };
}

// Omit the date only for the payment cap, which includes future payments.
export function parcelRemaining(d: Data, p: Parcel, through?: string) {
  return through ? parcelStatus(d, p, through).remaining : unpaidAmount(d, p);
}

export function saveParcel(d: Data, row: Omit<Parcel, 'id'>, id?: number) {
  const old = d.parcels.find((p) => p.id === id);
  requireThat(!id || old, 'Parcel no longer available.');
  if (old && (old.prepaid || parcelPayments(d, old).length)) {
    requireThat(
      old.debt_id === row.debt_id && old.prepaid === row.prepaid,
      'This order already has a payment. Keep its original payment method.',
    );
    requireThat(old.centavos === row.centavos, 'Keep the original amount on a paid order.');
  }
  const p = { ...row, name: row.name.trim(), platform: row.platform.trim(), id: id ?? nextId(d.parcels) };
  requireThat(p.name && p.platform && validDay(p.expected), 'Enter the product, platform and delivery date.');
  if (old) Object.assign(old, p);
  else d.parcels.push(p);
  return p.id;
}

export function deleteParcel(d: Data, id: number) {
  requireThat(d.parcels.some((parcel) => parcel.id === id), 'Parcel no longer available.');
  // Direct payments are still expenses. Detach their tracker reference before deleting it.
  for (const payment of d.ledger) {
    if (payment.parcel_id === id) payment.parcel_id = null;
  }
  d.parcels = d.parcels.filter((parcel) => parcel.id !== id);
}

function paymentSource(d: Data, account: number, category: number | null, day: string) {
  requireThat(
    d.accounts.some((a) => a.id === account && !a.archived),
    'Select an active source account.',
  );
  if (category !== null)
    requireThat(
      d.categories.some((c) => c.id === category && c.type === 'expense' && !c.archived),
      'Choose an active expense category.',
    );
  requireThat(validDay(day), 'Choose a valid payment date.');
}

// Commands only modify the detached workspace draft. save() validates all dated
// balances, including reserved funds, before it opens the SQLite transaction.
export function payParcel(
  d: Data,
  id: number,
  account: number,
  category: number | null,
  centavos: number,
  day: string,
  expectedRemaining: number,
) {
  const p = d.parcels.find((row) => row.id === id);
  requireThat(p, 'Parcel no longer available.');
  const remaining = parcelRemaining(d, p);
  requireThat(remaining > 0, 'This order is already paid.');
  requireThat(remaining === expectedRemaining, 'The balance changed. Review the remaining amount.');
  requireThat(
    Number.isSafeInteger(centavos) && centavos > 0 && centavos <= remaining,
    'Enter a positive payment within the outstanding balance.',
  );
  paymentSource(d, account, p.debt_id ? null : category, day);
  d.ledger.push(
    entry({
      id: nextId(d.ledger),
      day,
      account_id: account,
      centavos,
      note: 'Parcel · ' + p.name,
      kind: p.debt_id ? 'repay' : 'expense',
      debt_id: p.debt_id,
      parcel_id: p.debt_id ? null : id,
      category_id: p.debt_id ? null : category,
    }),
  );
}

export function startCart(d: Data, day: string) {
  const id = nextId(d.carts);
  d.carts.push({ id, day, ledger_id: null });
  return id;
}

function openCart(d: Data, id: number) {
  const cart = d.carts.find((c) => c.id === id);
  requireThat(cart && cart.ledger_id === null, 'This shopping session is closed.');
  return cart;
}

export function deleteCart(d: Data, id: number) {
  openCart(d, id);
  d.items = d.items.filter((item) => item.cart_id !== id);
  d.carts = d.carts.filter((cart) => cart.id !== id);
}

function addLine(sum: number, item: Pick<Item, 'quantity' | 'centavos'>) {
  requireThat(Number.isSafeInteger(item.quantity) && item.quantity > 0, 'Enter a whole quantity above zero.');
  requireThat(Number.isSafeInteger(item.centavos) && item.centavos > 0, 'Enter a positive unit price.');
  const value = sum + item.quantity * item.centavos;
  requireThat(Number.isSafeInteger(value), 'Shopping total exceeds exact centavo range.');
  return value;
}

export function cartTotal(d: Data, id: number) {
  return d.items.reduce((n, item) => (item.cart_id === id && !item.removed ? addLine(n, item) : n), 0);
}

export function saveItem(
  d: Data,
  cartId: number,
  fields: Pick<Item, 'name' | 'quantity' | 'centavos'>,
  id?: number,
) {
  openCart(d, cartId);
  const name = fields.name.trim();
  requireThat(name, 'Enter an item name.');
  addLine(0, fields);
  const old = d.items.find((i) => i.id === id && i.cart_id === cartId && !i.removed);
  requireThat(!id || old, 'Item no longer available.');
  if (old) Object.assign(old, { name, quantity: fields.quantity, centavos: fields.centavos });
  else d.items.push({ ...fields, name, cart_id: cartId, id: nextId(d.items), removed: 0 });
}

function forgetUndo(d: Data, id: number) {
  d.items = d.items.filter((i) => i.cart_id !== id || !i.removed);
}

export function removeItem(d: Data, cartId: number, id: number) {
  openCart(d, cartId);
  const item = d.items.find((i) => i.id === id && i.cart_id === cartId && !i.removed);
  requireThat(item, 'Item no longer available.');
  forgetUndo(d, cartId);
  item.removed = 1;
}

export function undoItem(d: Data, id: number) {
  openCart(d, id);
  const item = d.items.find((i) => i.cart_id === id && i.removed);
  requireThat(item, 'No deleted item to restore.');
  item.removed = 0;
}

export function checkout(
  d: Data,
  id: number,
  account: number,
  category: number,
  day: string,
  expectedTotal: number,
) {
  const cart = openCart(d, id);
  const centavos = cartTotal(d, id);
  requireThat(centavos > 0, 'Add an item before checkout.');
  requireThat(centavos === expectedTotal, 'Your total changed. Review the cart before checkout.');
  requireThat(category, 'Select an expense category.');
  paymentSource(d, account, category, day);
  forgetUndo(d, id);
  cart.ledger_id = nextId(d.ledger);
  d.ledger.push(
    entry({
      id: cart.ledger_id,
      kind: 'expense',
      account_id: account,
      category_id: category,
      day,
      centavos,
      note: 'Shopping · #' + id,
    }),
  );
}

// Validate imports and corrections as well as normal checkout.
export function validateCommerce(d: Data) {
  const parcels = new Map(d.parcels.map((p) => [p.id, p]));
  const linked = new Set<number>();
  const purchases = new Map<number, number>();
  const paid = new Map<number, number>();
  const entries = new Map<number, Entry>();
  for (const e of d.ledger) {
    entries.set(e.id, e);
    if (e.kind === 'purchase') purchases.set(e.debt_id!, e.centavos);
    if (!e.parcel_id) continue;
    const p = parcels.get(e.parcel_id);
    requireThat(
      p && !p.prepaid && !p.debt_id && e.kind === 'expense' && !e.occurrence_id,
      'Invalid parcel payment.',
    );
    const sum = (paid.get(p.id) ?? 0) + e.centavos;
    requireThat(sum <= p.centavos, 'Payments exceed the parcel amount.');
    paid.set(p.id, sum);
  }
  for (const p of d.parcels) {
    if (!p.debt_id) continue;
    requireThat(
      !p.prepaid && purchases.get(p.debt_id) === p.centavos,
      'Keep the linked PayLater purchase and parcel amounts equal. Unlink an unpaid parcel before deleting its purchase.',
    );
    requireThat(!linked.has(p.debt_id), 'This PayLater purchase already has a parcel.');
    linked.add(p.debt_id);
  }
  const totals = new Map(d.carts.map((c) => [c.id, 0]));
  const undo = new Set<number>();
  for (const item of d.items) {
    const n = totals.get(item.cart_id);
    requireThat(n !== undefined, 'Missing shopping session.');
    if (item.removed) {
      requireThat(!undo.has(item.cart_id), 'Invalid shopping undo history.');
      undo.add(item.cart_id);
      addLine(0, item);
    } else totals.set(item.cart_id, addLine(n, item));
  }
  const receipts = new Set<number>();
  for (const cart of d.carts) {
    if (!cart.ledger_id) continue;
    const row = entries.get(cart.ledger_id);
    requireThat(
      row?.kind === 'expense' &&
        row.category_id &&
        !row.parcel_id &&
        !row.occurrence_id &&
        !receipts.has(row.id) &&
        !undo.has(cart.id) &&
        totals.get(cart.id) === row.centavos,
      'Shopping receipt must match one categorized expense. Delete the expense to reopen the cart.',
    );
    receipts.add(row.id);
  }
}
