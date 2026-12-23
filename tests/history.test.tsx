import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { DialogHost, DialogProvider } from '../src/screens/dialogs';
import { HistoryVisibilityContext } from '../src/screens/historyClear';
import { History, Analytics, Activity } from '../src/screens/activity';
import { App, Context, palette } from '../src/screens/ui';
import { empty, entry } from '../src/ledger/model';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

function fixture() {
  const d = empty();
  d.prefs.dateFormat = 'YYYY-MM-DD';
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

it('groups chronological days without changing largest-first order and resets filters', async () => {
  const app = fixture();
  await render(
    <Context.Provider value={app}>
      <History />
    </Context.Provider>,
  );
  expect(screen.getAllByRole('header').map((x) => x.props.children)).toEqual([
    '2026-12-03',
    '2026-12-02',
    '2026-12-01',
  ]);
  const tap = async (name: string) => fireEvent.press(screen.getByText(name));
  await tap('Filters & sort');
  await tap('Largest');
  await tap('Done');
  const list = within(screen.getByTestId('history-records'));
  expect(list.queryByRole('header')).toBeNull();
  expect(list.getAllByText(/^(Coffee|Deposit|Tea)$/).map((x) => x.props.children)).toEqual([
    'Deposit',
    'Coffee',
    'Tea',
  ]);
  await tap('Filters & sort');
  await fireEvent.press(screen.getByLabelText('Type, All'));
  await fireEvent.changeText(screen.getByLabelText('Search type'), 'income');
  await tap('Income');
  await tap('Done');
  expect(screen.getByText('1 record')).toBeTruthy();
  await tap('Filters & sort');
  await tap('Reset filters');
  await tap('Done');
  expect(screen.getByText('3 records')).toBeTruthy();
});
it('keeps both transfer legs private in global history and account name searches', async () => {
  const app = fixture();
  app.d.prefs.libraries = [{ id: 1, name: 'Private', members: [1] }];
  app.d.prefs.libraryMasks = { '1': true };
  app.d.ledger.push(
    entry({ id: 4, kind: 'transfer', account_id: 2, destination_id: 1, day: app.today, centavos: 777 }),
  );
  await render(
    <Context.Provider value={app}>
      <History />
    </Context.Provider>,
  );
  expect(screen.getByText('₱10.00')).toBeTruthy();
  expect(screen.queryByText(/₱7.77/)).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Search'), 'Wallet');
  expect(screen.queryByText(/₱/)).toBeNull();
});

it('keeps narrow History controls accessible and uses the current filter for new entries', async () => {
  const app = fixture();
  app.t = palette(app.d.prefs, false, 320, 1.3);
  await render(
    <Context.Provider value={app}>
      <History account={1} />
    </Context.Provider>,
  );
  const bar = within(screen.getByTestId('history-toolbar'));
  const press = (name: string) => fireEvent.press(bar.getByRole('button', { name }));
  expect(bar.getByLabelText('Search')).toBeTruthy();
  await press('Filters & sort');
  await fireEvent.press(screen.getByText('Bank'));
  await fireEvent.press(screen.getByText('Done'));
  await press('New entry');
  expect(app.edit).toHaveBeenCalledWith({ table: 'ledger', account: 2 });
  await press('Filters & sort');
  await fireEvent.press(screen.getByText('Reset filters'));
  await fireEvent.press(screen.getByText('Done'));
  await press('New entry');
  expect(app.edit).toHaveBeenLastCalledWith({ table: 'ledger', account: undefined });
});
it('hides the combined report, recent postings and changed amounts without hiding unrelated accounts', async () => {
  const app = fixture();
  app.d.prefs.libraries = [{ id: 1, name: 'Private', members: [1] }];
  app.d.prefs.libraryMasks = { '1': true };
  app.d.corrections.push({
    id: 1,
    label: 'Corrected',
    account_id: 2,
    destination_id: null,
    day: app.today,
    centavos: 200,
    updated: 12345,
  });
  const ui = await render(
    <Context.Provider value={app}>
      <Analytics />
      <Activity row={app.d.ledger[0]!} />
    </Context.Provider>,
  );
  expect(screen.queryByText(/₱/)).toBeNull();
  await fireEvent.press(screen.getByText('Bank'));
  expect(screen.getAllByText('₱10.00').length).toBeGreaterThan(0);
  await ui.rerender(
    <Context.Provider value={app}>
      <History />
    </Context.Provider>,
  );
  expect(screen.queryByText('₱123.45')).toBeNull();
  expect(screen.getByText('₱2.00')).toBeTruthy();
});
it('previews clearing dates across filters and hides records only after confirmation', async () => {
  const app = fixture();
  app.today = '2027-01-15';
  function Boundary() {
    const [hidden, setHidden] = React.useState(new Set<string>());
    return (
      <DialogProvider>
        <Context.Provider value={app}>
          <HistoryVisibilityContext.Provider value={{
            hidden, canUndo: hidden.size > 0,
            clear: (_from: string, _through: string, keys: string[]) => setHidden(new Set(keys)),
            undo: () => setHidden(new Set()),
          }}>
            <History />
            <DialogHost t={app.t} motion={false} />
          </HistoryVisibilityContext.Provider>
        </Context.Provider>
      </DialogProvider>
    );
  }
  await render(<Boundary />);
  await fireEvent.changeText(screen.getByLabelText('Search'), 'Coffee');
  await fireEvent.press(screen.getByLabelText('Clear Older History'));
  await fireEvent.changeText(screen.getByLabelText('Clear from'), '2026-12-01');
  await fireEvent.changeText(screen.getByLabelText('Clear through'), '2027-01-01');
  expect(screen.getByText('Choose an end date before 2026-12-17.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Clear through'), '2026-12-02');
  expect(screen.getByText('2 records to hide from History')).toBeTruthy();
  await fireEvent.press(screen.getByText('Review clear'));
  await fireEvent.press(screen.getByRole('button', { name: 'Clear History' }));
  expect(await screen.findByText('No matching records')).toBeTruthy();
  expect(app.d.ledger).toHaveLength(3);
  await fireEvent.press(screen.getByLabelText('Clear Older History'));
  await fireEvent.press(screen.getByText('Show cleared records'));
  await fireEvent.press(await screen.findByText('Coffee'));
  expect(app.edit).toHaveBeenCalledWith({ table: 'ledger', id: 1 });
  await fireEvent.press(screen.getByLabelText('Clear Older History'));
  await fireEvent.press(screen.getByText('Hide cleared records'));
  expect(await screen.findByText('No matching records')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Clear Older History'));
  await fireEvent.press(screen.getByText('Undo clear this session'));
  expect(await screen.findByText('Coffee')).toBeTruthy();
});
