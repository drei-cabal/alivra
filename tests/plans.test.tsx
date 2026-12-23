import { fireEvent, render, screen } from '@testing-library/react-native';
import { empty, entry } from '../src/ledger/model';
import { Context, palette } from '../src/screens/ui';
import { Goals, Loans, PlanMenu, LoanDetail } from '../src/screens/plans';
import { Cart, CartFooter, Shopping } from '../src/screens/commerce';
import { DialogProvider } from '../src/screens/dialogs';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

function fixture() {
  const d = empty();
  d.prefs.dateFormat = 'YYYY-MM-DD';
  const today = '2026-01-20';
  d.debts.push(
    { id: 1, name: 'Ada', side: 'borrow', due: '2026-01-19' },
    { id: 2, name: 'Bruno', side: 'lend', due: null },
    { id: 3, name: 'Lamp', provider: 'Shop', side: 'borrow', due: '2026-03-01' },
  );
  d.accounts.push({ id: 1, name: 'Cash', type: 'Cash', icon: 'cash', color: '#327565', archived: 0 });
  const base = { day: '2026-01-01', account_id: 1 };
  d.ledger.push(
    entry({ ...base, id: 1, debt_id: 1, kind: 'borrow', centavos: 20000 }),
    entry({ ...base, id: 2, debt_id: 1, kind: 'repay', centavos: 1234 }),
    entry({ ...base, id: 3, debt_id: 2, kind: 'lend', centavos: 5000 }),
    entry({
      ...base,
      id: 4,
      debt_id: 3,
      kind: 'purchase',
      centavos: 7000,
      day: '2026-02-01',
      account_id: null,
    }),
    entry({
      ...base,
      id: 5,
      debt_id: 1,
      kind: 'repay',
      centavos: 18766,
      day: '2026-01-25',
      account_id: null,
    }),
  );
  return {
    d,
    t: palette(d.prefs, false),
    today,
    motion: false,
    busy: false,
    go: jest.fn(),
    change: jest.fn(),
    edit: jest.fn(),
    prefs: jest.fn(),
  };
}

it('keeps principal directions distinct and global loan totals stable while searching', async () => {
  const app = fixture();
  await render(
    <Context.Provider value={app}>
      <PlanMenu />
      <Loans />
    </Context.Provider>,
  );
  for (const title of [
    'Financial planning',
    'Financial obligations',
    'Purchases and orders',
    'You owe',
    'Owed to you',
  ])
    expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getByText(/Borrowed · Partly paid · Overdue/)).toBeTruthy();
  expect(screen.getByText(/Lent · Pending/)).toBeTruthy();
  expect(screen.getAllByText('₱187.66')).toHaveLength(2);
  await fireEvent.changeText(screen.getByLabelText('Search loans'), 'BRU');
  expect(screen.queryByText('Ada')).toBeNull();
  expect(screen.getByText('₱187.66')).toBeTruthy();
  expect(screen.getAllByText('₱50.00')).toHaveLength(2);
  expect(app.change).not.toHaveBeenCalled();
});

it('shows future purchases as upcoming and respects scheduled loan payment limits', async () => {
  const app = fixture();
  await render(
    <Context.Provider value={app}>
      <Loans payLater />
      <LoanDetail id={1} />
    </Context.Provider>,
  );
  expect(screen.getByText(/Upcoming · Due 2026-03-01/)).toBeTruthy();
  expect(screen.getAllByText('₱0.00')).toHaveLength(2);
  expect(screen.getByText(/Scheduled payments/)).toBeTruthy();
  expect(screen.queryByText('Record repayment')).toBeNull();
});

it('hides monetary summaries, progress and status when masked', async () => {
  const app = fixture();
  app.d.prefs.hidden = true;
  app.d.goals.push({ id: 1, target: 400, name: 'Fare', deadline: '2026-01-10' });
  await render(
    <Context.Provider value={app}>
      <Loans />
      <Goals />
    </Context.Provider>,
  );
  expect(screen.queryByText(/₱|%|Past target date/)).toBeNull();
  expect(screen.queryByRole('progressbar')).toBeNull();
});

it('previews available cash net of reservations before checkout and never posts a preview', async () => {
  const app = fixture();
  app.d.categories.push({
    id: 1,
    name: 'Dining',
    type: 'expense',
    parent_id: null,
    archived: 0,
    position: 1,
    icon: 'food',
    color: '#327565',
  });
  app.d.goals.push({ id: 1, target: 400, name: 'Fare', deadline: null });
  app.d.allocations.push({ id: 1, day: app.today, account_id: 1, goal_id: 1, centavos: 300 });
  app.d.carts.push({ id: 1, day: app.today, ledger_id: null });
  app.d.items.push({ id: 1, cart_id: 1, name: 'Coffee', quantity: 2, centavos: 200, removed: 0 });
  await render(
    <DialogProvider>
      <Context.Provider value={app}>
        <CartFooter id={1} />
      </Context.Provider>
    </DialogProvider>,
  );
  await fireEvent.press(screen.getByText('Checkout'));
  const submit = () => screen.getByRole('button', { name: 'Record expense' });
  expect(submit()).toBeDisabled();
  expect(screen.getByText('Choose a source account and an expense category.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Cash'));
  expect(submit()).toBeDisabled();
  expect(screen.getByText('Choose an expense category.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Dining'));
  expect(submit()).toBeEnabled();
  expect(screen.queryByText('Choose an expense category.')).toBeNull();
  expect(screen.getByText('₱134.66')).toBeTruthy();
  expect(screen.getByText('₱130.66')).toBeTruthy();
  expect(app.change).not.toHaveBeenCalled();
});

it('keeps paid receipt totals and item prices masked while providing a direct correction path', async () => {
  const app = fixture();
  app.d.prefs.libraryMasks = { '0': true };
  app.d.ledger.push(
    entry({ id: 6, day: app.today, kind: 'expense', centavos: 400, account_id: 1, category_id: 1 }),
  );
  app.d.carts.push({ id: 1, day: '2026-01-18', ledger_id: 6 });
  app.d.items.push({ id: 1, cart_id: 1, name: 'Coffee', quantity: 2, centavos: 200, removed: 0 });
  await render(
    <DialogProvider>
      <Context.Provider value={app}>
        <Shopping />
        <Cart id={1} />
        <CartFooter id={1} />
      </Context.Provider>
    </DialogProvider>,
  );
  expect(screen.queryByText(/₱/)).toBeNull();
  expect(screen.getAllByText('Cart #1 · ' + app.today)).toHaveLength(2);
  expect(screen.queryByText('Checkout')).toBeNull();
  expect(screen.queryByText('Delete session')).toBeNull();
  expect(screen.getByText(/reopens the cart/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Edit expense' }));
  expect(app.edit).toHaveBeenCalledWith({ table: 'ledger', id: 6 });
  expect(app.change).not.toHaveBeenCalled();
});
