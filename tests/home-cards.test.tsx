import { fireEvent, render, screen } from '@testing-library/react-native';
import { empty, entry } from '../src/ledger/model';
import { Home } from '../src/screens/home';
import { Loans, loanRouteIds } from '../src/screens/plans';
import { App, Context, palette } from '../src/screens/ui';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);

const today = '2027-01-21';

function fixture(hidden = false) {
  const d = empty();
  d.prefs.hidden = hidden;
  d.prefs.disabled = ['Recent'];
  d.accounts.push({ id: 1, name: 'Wallet', type: 'Cash', archived: 0, icon: 'wallet', color: '#AC4866' });
  d.debts.push(
    { id: 1, name: 'Borrowed from Alex', side: 'borrow', due: '' },
    { id: 2, name: 'Lent to Casey', side: 'lend', due: '' },
    { id: 3, name: 'Desk', side: 'borrow', due: '', provider: 'Fixture PayLater' },
  );
  const posting = (id: number, kind: Parameters<typeof entry>[0]['kind'], centavos: number, debt_id: number | null = null) =>
    entry({ id, kind, centavos, debt_id, day: today, account_id: kind === 'purchase' ? null : 1 });
  d.ledger.push(
    posting(1, 'income', 100_000),
    posting(2, 'expense', 10_000),
    posting(3, 'borrow', 50_000, 1),
    posting(4, 'repay', 4_000, 1),
    posting(5, 'lend', 3_000, 2),
    posting(6, 'purchase', 5_000, 3),
    posting(7, 'repay', 1_000, 3),
  );
  return {
    d,
    t: palette(d.prefs, true, 320, 1.4),
    today,
    busy: false,
    motion: false,
    edit: jest.fn(),
    go: jest.fn(),
    change: jest.fn(async () => true),
    prefs: jest.fn(),
  } satisfies App;
}

it('retains monthly spending and principal classifications and opens the matching obligations', async () => {
  const app = fixture();
  await render(<Context.Provider value={app}><Home /></Context.Provider>);
  for (const amount of ['₱1,000.00', '₱150.00', '₱850.00', '₱460.00', '₱40.00', '₱30.00'])
    expect(screen.getByText(amount)).toBeTruthy();
  expect(screen.getByText('Surplus')).toBeTruthy();
  await fireEvent.press(screen.getByText('Borrowed outstanding'));
  expect(app.go).toHaveBeenLastCalledWith('Loans', loanRouteIds.borrow);
  await fireEvent.press(screen.getByText('PayLater outstanding'));
  expect(app.go).toHaveBeenLastCalledWith('PayLater', undefined);
  await fireEvent.press(screen.getByText('Owed to you'));
  expect(app.go).toHaveBeenLastCalledWith('Loans', loanRouteIds.lend);
  await fireEvent.press(screen.getByText('Analytics'));
  expect(app.go).toHaveBeenLastCalledWith('Analytics');
  expect(app.change).not.toHaveBeenCalled();
});

it('keeps the monthly result and obligation amounts private when Home is masked', async () => {
  const app = fixture(true);
  await render(<Context.Provider value={app}><Home /></Context.Provider>);
  expect(screen.queryAllByText(/₱\d/)).toHaveLength(0);
  expect(screen.queryByText('Surplus')).toBeNull();
  expect(screen.getByText('Income less spending')).toBeTruthy();
  expect(screen.getByText('PayLater outstanding')).toBeTruthy();
});

it('opens a loan direction without losing access to other loans', async () => {
  const app = fixture();
  await render(<Context.Provider value={app}><Loans initialSide="lend" /></Context.Provider>);
  expect(screen.getByText('Lent to Casey')).toBeTruthy();
  expect(screen.queryByText('Borrowed from Alex')).toBeNull();
  await fireEvent.press(screen.getByText('All'));
  expect(screen.getByText('Borrowed from Alex')).toBeTruthy();
  expect(screen.getByText('Lent to Casey')).toBeTruthy();
  expect(screen.queryByText(/Fixture PayLater/)).toBeNull();
});
