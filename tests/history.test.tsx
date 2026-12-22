import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { History } from '../src/screens/activity';
import { App, Context, palette } from '../src/screens/ui';
import { empty, entry } from '../src/ledger/model';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

function fixture() {
  const d = empty();
  d.accounts.push(
    { id: 1, name: 'Wallet', type: 'Cash', archived: 0, icon: 'wallet', color: '#AC4866' },
    { id: 2, name: 'Bank', type: 'Bank', archived: 0, icon: 'bank', color: '#356C91' },
  );
  d.ledger.push(
    entry({ id: 1, account_id: 1, kind: 'expense', centavos: 500, day: '2026-12-01', note: 'Coffee' }),
    entry({ id: 2, account_id: 1, kind: 'expense', centavos: 100, day: '2026-12-02', note: 'Tea' }),
    entry({ id: 3, account_id: 2, kind: 'income', centavos: 1000, day: '2026-12-03', note: 'Deposit' }),
  );
  return {
    d,
    t: palette(d.prefs, false),
    today: '2026-12-03',
    busy: false,
    motion: false,
    edit: jest.fn(),
    go: jest.fn(),
    change: jest.fn(async () => true),
    prefs: jest.fn(),
  } satisfies App;
}

it('keeps search and actions outside the scrolling records and searches all postings', async () => {
  const app = fixture();
  for (let id = 4; id <= 49; id++) {
    app.d.ledger.push(
      entry({ id, account_id: 2, kind: 'income', centavos: 1, day: '2026-12-03', note: 'Interest' }),
    );
  }
  await render(
    <Context.Provider value={app}>
      <History />
    </Context.Provider>,
  );
  const list = () => within(screen.getByTestId('history-records'));
  expect(screen.getByText('49 records')).toBeTruthy();
  expect(list().queryByLabelText('Search')).toBeNull();
  expect(list().queryByRole('button', { name: 'Filters & sort' })).toBeNull();
  expect(list().queryByRole('button', { name: 'New entry' })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Search'), 'Coffee');
  expect(list().getByText('Coffee')).toBeTruthy();
  expect(list().queryByText('Tea')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'New entry' }));
  expect(app.edit).toHaveBeenCalledWith({ table: 'ledger', account: undefined });
});

it('opens account history prefiltered and applies filter form choices on return', async () => {
  const app = fixture();
  await render(
    <Context.Provider value={app}>
      <History account={1} />
    </Context.Provider>,
  );
  expect(screen.queryByTestId('history-filter-options')).toBeNull();
  expect(screen.getByText('2 records · Wallet')).toBeTruthy();
  expect(screen.queryByText('Deposit')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Filters & sort' }));
  const options = () => within(screen.getByTestId('history-filter-options'));
  await fireEvent.press(options().getByText('Oldest'));
  await fireEvent.press(screen.getByText('Done'));
  expect(
    within(screen.getByTestId('history-records'))
      .getAllByText(/^(Coffee|Tea)$/)
      .map((label) => label.props.children),
  ).toEqual(['Coffee', 'Tea']);
  await fireEvent.press(screen.getByRole('button', { name: 'Filters & sort' }));
  await fireEvent.changeText(options().getByLabelText('Through'), '2026-12-01');
  await fireEvent.press(screen.getByText('Done'));
  expect(screen.getByText('1 record · Wallet')).toBeTruthy();
  expect(screen.getByText('Coffee')).toBeTruthy();
  expect(screen.queryByText('Tea')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'New entry' }));
  expect(app.edit).toHaveBeenCalledWith({ table: 'ledger', account: 1 });
});
