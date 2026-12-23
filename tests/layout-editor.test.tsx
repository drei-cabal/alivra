import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { defaults, empty } from '../src/ledger/model';
import { DialogHost, DialogProvider } from '../src/screens/dialogs';
import { LayoutEditor } from '../src/screens/layoutEditor';
import { Context, palette, type App } from '../src/screens/ui';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null, { virtual: true });
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));

function setup(group: 'widgets' | 'tabs') {
  const d = empty();
  d.prefs.hidden = true;
  d.prefs.launchPage = 'Plans';
  const app: App = {
    d, t: palette(d.prefs, false, 320, 1.3), today: '2026-12-23',
    busy: false, motion: false, go: jest.fn(), edit: jest.fn(),
    change: jest.fn(), prefs: jest.fn(),
  };
  const dragging = jest.fn();
  return {
    app, dragging,
    render: () => render(
      <DialogProvider>
        <Context.Provider value={app}>
          <LayoutEditor group={group} setDragging={dragging} />
          <DialogHost t={app.t} motion={false} />
        </Context.Provider>
      </DialogProvider>,
    ),
  };
}

it('uses masked preview content and saves stable widget IDs for visibility and reorder', async () => {
  const { app, dragging, render: mount } = setup('widgets');
  await mount();
  expect(screen.queryByText(/₱/)).toBeNull();
  await fireEvent.press(screen.getByLabelText('Hide Total Balance'));
  expect(app.prefs).toHaveBeenLastCalledWith({ disabled: ['Balance'] });
  await fireEvent.press(screen.getByLabelText('Move Total Balance down'));
  const widgets = ['Cash flow', 'Balance', ...defaults.widgets.slice(2)];
  expect(app.prefs).toHaveBeenLastCalledWith({ widgets });
  const handle = screen.getByTestId('reorder-Balance');
  await fireEvent(handle, 'responderGrant', { nativeEvent: { pageY: 100 } });
  await fireEvent(handle, 'responderRelease', { nativeEvent: { pageY: 140 } });
  expect(dragging.mock.calls).toEqual([[true], [false]]);
  expect(app.prefs).toHaveBeenLastCalledWith({ widgets });
});

it('keeps every destination in reordered tabs and scopes reset to navigation', async () => {
  const { app, render: mount } = setup('tabs');
  await mount();
  await fireEvent.press(screen.getByLabelText('Move More up'));
  expect(app.prefs).toHaveBeenLastCalledWith({ tabs: ['Home', 'History', 'Accounts', 'More', 'Plans'] });
  await fireEvent.press(screen.getByLabelText('Reset navigation'));
  await fireEvent.press(screen.getByRole('button', { name: 'Reset' }));
  expect(app.prefs).toHaveBeenLastCalledWith({ tabs: defaults.tabs, launchPage: undefined });
});
