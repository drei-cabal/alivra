import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { empty, entry, decode, Data } from '../src/ledger/model';
import { backup, restore } from '../src/ledger/exchange';
import { AccountLibrary, accountMasked } from '../src/screens/library';
import { DialogProvider } from '../src/screens/dialogs';
import { Context, palette } from '../src/screens/ui';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);

const day = '2026-01-02';
function sample() {
  const d = empty();
  d.accounts.push(
    { id: 1, name: 'Pocket', archived: 0, type: 'Cash', color: '#AC4866', icon: 'wallet' },
    { id: 2, name: 'Rainy day', archived: 0, type: 'Bank', color: '#327565', icon: 'bank' },
  );
  d.ledger.push(
    entry({ id: 1, account_id: 1, kind: 'opening', centavos: 350, day }),
    entry({ id: 2, account_id: 2, kind: 'opening', centavos: 10001, day }),
  );
  d.prefs.libraries = [{ id: 5, name: 'Daily', members: [1] }];
  return d;
}

function Library({ initial }: { initial: Data }) {
  const [d, setData] = useState(initial);
  return (
    <DialogProvider>
      <Context.Provider
        value={{
          d,
          t: palette(d.prefs, false),
          today: day,
          busy: false,
          motion: false,
          go: jest.fn(),
          edit: jest.fn(),
          prefs: jest.fn(),
          change: async (fn) => {
            const draft = decode(d);
            fn(draft);
            setData(restore(backup(draft)));
            return true;
          },
        }}
      >
        <AccountLibrary />
      </Context.Provider>
    </DialogProvider>
  );
}
const press = (label: string) => fireEvent.press(screen.getByLabelText(label));
const tab = (name: string) => fireEvent.press(screen.getByText(name));

it('masks all paths to a category including aggregate totals and partial search', async () => {
  await render(<Library initial={sample()} />);
  expect(screen.getByText('₱103.51')).toBeTruthy();
  await tab('Daily');
  expect(screen.getAllByText('₱3.50')).toHaveLength(2);
  await press('Hide account balances');
  expect(screen.queryByText('₱3.50')).toBeNull();
  await tab('All Accounts');
  expect(screen.queryByText('₱103.51')).toBeNull();
  expect(screen.getByText('₱100.01')).toBeTruthy();
  expect(screen.queryByText('Delete')).toBeNull();
  await press('Actions for Pocket');
  expect(screen.getByText('Edit or move')).toBeTruthy();
  await press('Search accounts');
  await fireEvent.changeText(screen.getByLabelText('Search all accounts'), 'POC');
  expect(screen.getByText('Pocket')).toBeTruthy();
  expect(screen.queryByText(/₱/)).toBeNull();
  await press('Close search');
  await tab('Daily');
  await press('Show account balances');
  await tab('All Accounts');
  expect(screen.getByText('₱103.51')).toBeTruthy();
  await press('Hide account balances');
  expect(screen.queryByText(/₱/)).toBeNull();
  await tab('Uncategorized');
  expect(screen.getAllByText('₱100.01')).toHaveLength(2);
  await press('Search accounts');
  expect(screen.queryByText(/₱/)).toBeNull();
});

it('honors hidden navigation categories, overrides and legacy privacy on restore', async () => {
  const d = sample();
  d.prefs.libraries[0]!.hidden = true;
  d.prefs.accountsHidden = true;
  expect(accountMasked(restore(backup(d)).prefs, 1)).toBe(true);
  d.prefs.libraryMasks = { '-1': false, '0': false };
  const restored = restore(backup(d));
  expect(accountMasked(restored.prefs, 1)).toBe(true);
  expect(accountMasked(restored.prefs, 2)).toBe(false);
  expect(restored.prefs.hidden).toBe(false);
  await render(<Library initial={restored} />);
  expect(screen.queryByText('Daily')).toBeNull();
  await press('Search accounts');
  expect(screen.getByText('Pocket')).toBeTruthy();
  expect(screen.queryByText('₱3.50')).toBeNull();
  expect(screen.queryByText('₱103.51')).toBeNull();
  expect(screen.getByText('₱100.01')).toBeTruthy();
  expect(() => decode({ ...d, prefs: { ...d.prefs, libraryMasks: { bad: false } } })).toThrow();
});

it('keeps masked categories private when switching search visibility on and off', async () => {
  const d = sample();
  d.prefs.libraryMasks = { '5': true };
  d.prefs.hidden = true;
  await render(<Library initial={d} />);
  await press('Search accounts');
  expect(screen.getByText(/shares the All Accounts visibility/)).toBeTruthy();
  expect(screen.getByText(/Total hidden/)).toBeTruthy();
  expect(screen.getByText('Hide all')).toBeTruthy();
  expect(screen.getByText('₱100.01')).toBeTruthy();
  expect(screen.queryByText('₱103.51')).toBeNull();
  await press('Hide balances in All Accounts and search. Category settings stay unchanged.');
  expect(screen.queryByText(/₱/)).toBeNull();
  await press('Show balances in All Accounts and search. Category settings stay unchanged.');
  expect(screen.queryByText('₱3.50')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Search all accounts'), 'RAINY');
  expect(screen.queryByText(/Total hidden/)).toBeNull();
  expect(screen.getAllByText('₱100.01')).toHaveLength(2);
  await press('Close search');
  await tab('Daily');
  expect(screen.queryByText(/₱/)).toBeNull();
});

it('retains the legacy hidden default until each scope is explicitly shown', async () => {
  const d = sample();
  d.prefs.accountsHidden = true;
  await render(<Library initial={restore(backup(d))} />);
  await press('Show account balances');
  expect(screen.queryByText(/₱/)).toBeNull();
  expect(screen.getByText(/Total hidden/)).toBeTruthy();
  await tab('Daily');
  await press('Show account balances');
  expect(screen.getAllByText('₱3.50')).toHaveLength(2);
  await press('Search accounts');
  expect(screen.getByText('₱3.50')).toBeTruthy();
  expect(screen.queryByText('₱100.01')).toBeNull();
  expect(screen.queryByText('₱103.51')).toBeNull();
});
