import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import notices from '../assets/about-notices.json';
import { empty } from '../src/ledger/model';
import { About } from '../src/screens/about';
import { DialogHost, DialogProvider } from '../src/screens/dialogs';
import { Context, palette } from '../src/screens/ui';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { name: 'Alivra QA', version: '9.8.7', android: { versionCode: 642 } } },
}));
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

function renderAbout() {
  const d = empty();
  const t = palette(d.prefs, false, 320, 1.3);
  return render(
    <DialogProvider>
      <Context.Provider value={{
        d, t,
        today: '2026-01-01',
        busy: false,
        motion: false,
        go: jest.fn(),
        change: jest.fn(),
        edit: jest.fn(),
        prefs: jest.fn(),
      }}>
        <About />
        <DialogHost t={t} motion={false} />
      </Context.Provider>
    </DialogProvider>,
  );
}

it('uses embedded build information and opens release and privacy content offline', async () => {
  await renderAbout();

  expect(screen.getByText('Alivra QA')).toBeTruthy();
  expect(screen.getByText('Version 9.8.7 · Build 642')).toBeTruthy();
  const releaseButton = screen.getByRole('button', { name: 'What’s new', expanded: false });
  await fireEvent.press(releaseButton);
  expect(screen.getByRole('button', { name: 'What’s new', expanded: true })).toBeTruthy();
  expect(screen.getByText('1.0.0')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Privacy policy' }));
  expect(screen.getByText(/does not encrypt the ledger or your exports/)).toBeTruthy();

});

it('shows license names in one list and reads every unabridged notice offline', async () => {
  await renderAbout();
  expect(screen.getByRole('header', { name: 'Open-source licenses' })).toBeTruthy();
  expect(screen.getAllByText('SIL Open Font License 1.1')).toHaveLength(4);
  for (const { license, text, sources } of notices) {
    for (const { name } of sources) {
      await fireEvent.press(screen.getByRole('button', { name: 'Read ' + name + ' license, ' + license }));
      expect(screen.getByText(text)).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'OK' }));
    }
  }
});

it('opens verified links only on request and leaves local notices usable if a link fails', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  try {
    await renderAbout();
    expect(open).not.toHaveBeenCalled();
    for (const { sources } of notices) {
      for (const { name, url } of sources) {
        await fireEvent.press(screen.getByRole('link', { name: 'Visit ' + name + ' official site' }));
        expect(open).toHaveBeenLastCalledWith(url);
      }
    }
    open.mockRejectedValueOnce(Error('Browser unavailable'));
    await fireEvent.press(screen.getByRole('link', { name: 'Visit Inter official site' }));
    expect(await screen.findByText('Could not open the official site')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'OK' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Read Inter license, SIL Open Font License 1.1' }));
    expect(screen.getByText(/Copyright 2020 The Inter Project Authors/)).toBeTruthy();
  } finally {
    open.mockRestore();
  }
});
