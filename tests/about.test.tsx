import { fireEvent, render, screen } from '@testing-library/react-native';
import { empty } from '../src/ledger/model';
import { About } from '../src/screens/about';
import { Context, palette } from '../src/screens/ui';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { name: 'Alivra QA', version: '9.8.7', android: { versionCode: 642 } } },
}));
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);

it('uses embedded build information and opens release, privacy and license content offline', async () => {
  const d = empty();
  await render(
    <Context.Provider value={{
      d,
      t: palette(d.prefs, false, 320, 1.3),
      today: '2026-01-01',
      busy: false,
      motion: false,
      go: jest.fn(),
      change: jest.fn(),
      edit: jest.fn(),
      prefs: jest.fn(),
    }}>
      <About />
    </Context.Provider>,
  );

  expect(screen.getByText('Alivra QA')).toBeTruthy();
  expect(screen.getByText('Version 9.8.7 · Build 642')).toBeTruthy();
  const releaseButton = screen.getByRole('button', { name: 'What’s new', expanded: false });
  await fireEvent.press(releaseButton);
  expect(screen.getByRole('button', { name: 'What’s new', expanded: true })).toBeTruthy();
  expect(screen.getByText('1.0.0')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Privacy policy' }));
  expect(screen.getByText(/does not encrypt the ledger or your exports/)).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Open-source licenses' }));
  for (const name of ['Inter', 'Manrope', 'Source Sans 3', 'Nunito Sans']) {
    await fireEvent.press(screen.getByRole('button', { name, expanded: false }));
  }
  expect(screen.getAllByText('SIL Open Font License 1.1')).toHaveLength(4);
  expect(screen.getByText(/Reserved Font Name 'Source'/)).toBeTruthy();
});
