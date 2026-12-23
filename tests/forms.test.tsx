import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { empty, entry } from '../src/ledger/model';
import { DialogHost, DialogProvider } from '../src/screens/dialogs';
import { Sheet } from '../src/screens/editor';
import { App, Context, palette } from '../src/screens/ui';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

const tap = (name: string) => fireEvent.press(screen.getByLabelText(name));
const press = (name: string) => fireEvent.press(screen.getByText(name));
async function open(mask = false, id?: number) {
  const d = empty();
  d.prefs.accountsHidden = mask;
  d.accounts.push({ name: 'Cash box', type: 'Cash', id: 1, icon: 'wallet', color: '#327565', archived: 0 });
  const today = '2028-02-07';
  d.ledger.push(entry({ id: 1, kind: 'opening', account_id: 1, centavos: 10001, day: today }));
  d.allocations.push({ id: 1, account_id: 1, goal_id: 1, day: today, centavos: 4000 });
  const app: App = {
    d,
    today,
    t: palette(d.prefs, false),
    motion: false,
    busy: false,
    change: jest.fn(),
    edit: jest.fn(),
    go: jest.fn(),
    prefs: jest.fn(),
  };
  await render(
    <Context.Provider value={app}>
      <DialogProvider>
        <Sheet editor={{ table: 'ledger', id }} />
        <DialogHost t={app.t} motion={false} />
      </DialogProvider>
    </Context.Provider>,
  );
  return app;
}

it('previews actual available centavos without posting and keeps input after rejection or cancel', async () => {
  const app = await open();
  expect(screen.getByText('₱60.01')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Amount · PHP'), '10.02');
  expect(screen.getByText('₱49.99')).toBeTruthy();
  await tap('Income');
  expect(screen.getByText('₱70.03')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Amount · PHP'), '10.023');
  await press('Save');
  expect(screen.getByText(/two decimal places/)).toBeTruthy();
  await tap('Close');
  await press('Cancel');
  expect(screen.getByDisplayValue('10.023')).toBeTruthy();
  expect(app.edit).not.toHaveBeenCalled();
  await tap('Close');
  await press('Discard');
  await waitFor(() => expect(app.edit).toHaveBeenCalledWith(null));
  expect(app.change).not.toHaveBeenCalled();
});

it('respects Accounts masking and lets a leap day be picked without time conversion', async () => {
  const app = await open(true);
  expect(screen.queryByText('₱60.01')).toBeNull();
  await tap('Pick Date');
  expect(screen.queryByLabelText('2028-02-30')).toBeNull();
  await tap('2028-02-29');
  expect(screen.getByDisplayValue('2028-02-29')).toBeTruthy();
  expect(app.change).not.toHaveBeenCalled();
});

it('requires intentional disclosure to edit a hidden existing amount', async () => {
  await open(true, 1);
  expect(screen.queryByDisplayValue('100.01')).toBeNull();
  await press('Reveal amount');
  expect(screen.getByDisplayValue('100.01')).toBeTruthy();
});

it('requires intentional disclosure for a masked dashboard goal', async () => {
  const app = await open();
  app.d.prefs.hidden = true;
  app.d.goals.push({ id: 1, name: 'Savings', target: 43210, deadline: null });
  await screen.rerender(
    <Context.Provider value={app}>
      <DialogProvider>
        <Sheet key="goals1" editor={{ table: 'goals', id: 1 }} />
      </DialogProvider>
    </Context.Provider>,
  );
  expect(screen.queryByDisplayValue('432.10')).toBeNull();
  await press('Reveal amount');
  expect(screen.getByDisplayValue('432.10')).toBeTruthy();
});
