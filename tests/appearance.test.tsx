import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { defaults, empty, type Prefs } from '../src/ledger/model';
import { backup, restore } from '../src/ledger/exchange';
import { Appearance } from '../src/screens/appearance';
import { DialogHost, DialogProvider } from '../src/screens/dialogs';
import { Context, palette } from '../src/screens/ui';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

function Preview({ initial }: { initial: Partial<Prefs> }) {
  const [p, set] = React.useState({ ...defaults, ...initial });
  const d = { ...empty(), prefs: p };
  const t = palette(p, p.theme === 'Dark', 320, 1.3);
  return (
    <DialogProvider>
      <Context.Provider value={{ d, t, today: '2024-02-29', busy: false, motion: false,
        go: jest.fn(), edit: jest.fn(), change: jest.fn(), prefs: (patch) => set((old) => ({ ...old, ...patch })) }}>
        <Appearance />
        <DialogHost t={t} motion={false} />
      </Context.Provider>
    </DialogProvider>
  );
}

it.each([undefined, 'System', '12-hour', '24-hour'] as const)('restores %s and reflects the effective time choice', async (timeFormat) => {
  const d = empty();
  if (timeFormat !== undefined) d.prefs.timeFormat = timeFormat;
  const saved = backup(d);
  const restored = restore(saved);
  expect(JSON.parse(backup(restored))).toEqual(JSON.parse(saved));
  await render(<Preview initial={restored.prefs} />);
  const time = timeFormat === '24-hour' ? '24-hour' : '12-hour';
  expect(screen.getByRole('radio', { name: time, checked: true })).toBeTruthy();
  expect(screen.getByRole('switch', { name: 'Compact Mode' })).toHaveProp('value', false);
});

it('updates Appearance through accessible controls and resets defaults', async () => {
  await render(<Preview initial={{ theme: 'Dark', accent: 'Mint', compact: true, timeFormat: '24-hour' }} />);
  const press = async (title: string) => fireEvent.press(screen.getByText(title));
  expect(screen.getByRole('switch', { name: 'Compact Mode' })).toHaveProp('value', true);
  await fireEvent(screen.getByRole('switch', { name: 'Compact Mode' }), 'valueChange', false);
  expect(screen.getByRole('switch', { name: 'Compact Mode' })).toHaveProp('value', false);
  await press('Font');
  expect(screen.getAllByText('₱1,234.56 · Monthly activity')).toHaveLength(5);
  await fireEvent.press(screen.getByRole('radio', { name: 'Elegant font, Manrope' }));
  expect(screen.queryByRole('radio', { name: 'Elegant font, Manrope' })).toBeNull();
  expect(screen.getByText('Elegant')).toBeTruthy();
  await press('Date format');
  await fireEvent.press(screen.getByRole('radio', { name: 'DD/MM/YYYY, 29/02/2024' }));
  expect(screen.getByText('DD/MM/YYYY · 29/02/2024')).toBeTruthy();
  await press('Reset appearance');
  await fireEvent.press(screen.getByRole('button', { name: 'Reset' }));
  expect(screen.getByRole('radio', { name: '12-hour', checked: true })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Light', checked: true })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Rose', checked: true })).toBeTruthy();
  expect(screen.getByText('Default')).toBeTruthy();
});
