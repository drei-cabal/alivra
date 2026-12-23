import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  BackHandler,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  View,
  useAnimatedValue,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import * as SplashScreen from 'expo-splash-screen';

import { DialogHost, DialogProvider, useNotice } from './dialogs';
import { Data, decode, defaults } from '../ledger/model';
import { hasDue, postDue } from '../ledger/finance';
import { confirmCredential, isUnlocked } from '../../modules/device-credential';
import { localDay } from '../ledger/calendar';
import { load, save } from '../ledger/storage';
import { historyRows } from '../ledger/history';
import { eligibleHistoryKeys, loadHistoryKeys, retainHistoryKeys, saveHistoryKeys } from '../ledger/historyView';
import { HistoryVisibilityContext } from './historyClear';
import { App, Context, Editor, Label, nav, Page, palette, s, SymbolIcon, TabName, Tap, typeSize, useApp } from './ui';
import { Parcels, ParcelDetail, Shopping, Cart, CartFooter } from './commerce';
import { Home } from './home';
import { AccountLibrary, LibraryEditor } from './library';
import { Categories, Analytics, History } from './activity';
import { Goals, LoanDetail, loanRouteIds, Loans, PlanMenu, Recurring } from './plans';
import { Appearance, Automation, Files, More, Privacy, Settings, settingsPages } from './settings';
import { About } from './about';
import { LayoutEditor } from './layoutEditor';
import { displayDate } from './display';
import { Sheet } from './editor';

const morePages: readonly Page[] = ['Settings', 'Data', 'Analytics', 'Categories', 'About Alivra', ...settingsPages];

function useMotionEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let pending = true;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduced) => {
      pending = false;
      setEnabled(!reduced);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (pending) setEnabled(!reduced);
    });
    return () => {
      pending = false;
      listener.remove();
    };
  }, []);
  return enabled;
}

const easeOut = Easing.out(Easing.cubic);

function NavigationTab({ name, active, motion }: { name: TabName; active: boolean; motion: boolean }) {
  const { t, go } = useApp();
  const scale = useAnimatedValue(1);
  const selected = useAnimatedValue(active ? 1 : 0);
  useEffect(() => {
    const target = active ? 1 : 0;
    if (!motion) {
      scale.setValue(1);
      selected.setValue(target);
      return;
    }
    const animation = Animated.timing(selected, {
      toValue: target,
      duration: 155,
      easing: easeOut,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [active, motion, scale, selected]);

  function press(pressed: boolean) {
    if (!motion) return;
    Animated.timing(scale, {
      toValue: pressed ? 0.86 : 1,
      duration: pressed ? 75 : 145,
      easing: easeOut,
      useNativeDriver: true,
    }).start();
  }

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={name}
      accessibilityState={{ selected: active }}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
      onPress={() => go(name)}
      style={({ pressed }) => ({
        flex: 1,
        minWidth:
          name === 'Accounts' && t.width / t.fontScale < 310 ? Math.max(48, Math.min(84, t.width - 192)) : 48,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <Animated.View style={{ paddingVertical: 4, paddingHorizontal: 13, transform: [{ scale }] }}>
        <Animated.View
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 18,
            backgroundColor: t.tint,
            opacity: selected,
            transform: [{ scaleX: selected.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] }) }],
          }}
        />
        <SymbolIcon name={nav[name]} size={22} color={active ? t.accent : t.muted} />
      </Animated.View>
      <Label bold={active} size={12} color={active ? t.accent : t.muted}>
        {name}
      </Label>
    </Pressable>
  );
}

function PageBody({ page, account }: { page: Page; account?: number }) {
  switch (page) {
    case 'Home':
      return <Home />;

    case 'Categories':
      return <Categories />;
    case 'Analytics':
      return <Analytics />;
    case 'Plans':
      return <PlanMenu />;
    case 'Budgets':
      return <Goals budgets />;
    case 'Savings':
      return <Goals />;
    case 'Parcels':
      return <Parcels />;
    case 'Parcel':
      return <ParcelDetail id={account!} />;
    case 'Shopping':
      return <Shopping />;
    case 'Cart':
      return <Cart id={account!} />;
    case 'PayLater':
      return <Loans payLater />;
    case 'Purchase':
      return <LoanDetail id={account!} payLater />;
    case 'Loan':
      return <LoanDetail id={account!} />;
    case 'Loans':
      return <Loans key={account ?? 0}
        initialSide={account === loanRouteIds.borrow ? 'borrow' : account === loanRouteIds.lend ? 'lend' : undefined} />;
    case 'Recurring':
      return <Recurring />;
    case 'Settings':
      return <Settings />;
    case 'Appearance':
      return <Appearance />;
    case 'Privacy & Security':
      return <Privacy />;
    case 'Financial Automation':
      return <Automation />;
    case 'About Alivra':
      return <About />;
    case 'Data & Backups':
    case 'Data':
      return <Files />;
    case 'More':
      return <More />;
  }
}
type PageProps = { page: Page; account?: number; back: () => void };

function PageContent({
  page,
  account,
  back,
  motion,
  inactive = false,
  reverse = false,
}: PageProps & { motion: boolean; inactive?: boolean; reverse?: boolean }) {
  const { d, t, today, edit } = useApp();
  const [dragging, setDragging] = useState(false);
  const progress = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (inactive) {
      progress.setValue(0);
      return;
    }
    if (!motion) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: reverse || !(page in nav) ? 235 : 190,
      easing: easeOut,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [motion, progress, inactive, page, reverse]);
  return (
    <Animated.View
      style={{
        display: inactive ? 'none' : 'flex',
        flex: 1,
        opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }),
        transform: [
          {
            translateX: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [reverse ? -22 : page in nav ? 0 : 26, 0],
            }),
          },
        ],
      }}
    >
      <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} />
      {page !== 'Accounts' && (
        <View style={[s.row, { paddingHorizontal: 16, paddingVertical: 6, minHeight: 56 }]}>
          {!(page in nav) && (
            <Tap label="Back" style={{ width: 48 }} onPress={back}>
              <SymbolIcon name="arrow-left" />
            </Tap>
          )}
          <View style={s.grow}>
            {page === 'Home' && (
              <Label size={14} muted>
                {displayDate(today, d.prefs.dateFormat, true)}
              </Label>
            )}
            <Label size={typeSize.screen} bold header>
              {page === 'Home' ? 'Overview' : page}
            </Label>
          </View>
        </View>
      )}
      {page === 'Accounts' ? (
        <AccountLibrary />
      ) : page === 'History' || page === 'Categories' ? (
        <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: 8, gap: t.gap }}>
          {page === 'History' ? <History account={account} /> : <Categories />}
        </View>
      ) : (
        <ScrollView
          scrollEnabled={!dragging}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, gap: t.gap, paddingBottom: 24 }}
        >
          {page === 'Manage Categories' ? (
            <LibraryEditor setDragging={setDragging} />
          ) : page === 'Dashboard' || page === 'Navigation' ? (
            <LayoutEditor group={page === 'Dashboard' ? 'widgets' : 'tabs'} setDragging={setDragging} />
          ) : (
            <PageBody page={page} account={account} />
          )}
        </ScrollView>
      )}
      {page === 'Cart' && <CartFooter id={account!} />}
      {page === 'Home' && (
        <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          <Tap
            label={d.accounts.some((a) => !a.archived) ? 'New transaction' : 'Add your first account'}
            style={{
              ...s.row,
              backgroundColor: t.accent,
              borderRadius: 12,
              minHeight: 52,
              paddingHorizontal: 12,
            }}
            onPress={() => edit({ table: d.accounts.some((a) => !a.archived) ? 'ledger' : 'accounts' })}
          >
            <SymbolIcon name="plus" size={22} color={t.on} />
            <Label bold color={t.on} style={{ flexShrink: 1 }}>
              {d.accounts.some((a) => !a.archived) ? 'New transaction' : 'Add your first account'}
            </Label>
          </Tap>
        </View>
      )}
    </Animated.View>
  );
}

const SaveContext = React.createContext(0);
function SaveStatus() {
  const tick = React.useContext(SaveContext),
    { t } = useApp();
  const [visible, set] = useState(false);
  useEffect(() => {
    if (!tick) return;
    set(true);
    const handle = setTimeout(() => set(false), 1700);
    return () => clearTimeout(handle);
  }, [tick]);
  return visible ? (
    <View
      pointerEvents="none"
      style={{
        alignSelf: 'center',
        marginVertical: 4,
        backgroundColor: t.text,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 16,
      }}
    >
      <Text accessibilityLiveRegion="polite" style={{ color: t.card, fontWeight: '600' }}>
        Saved
      </Text>
    </View>
  ) : null;
}
function Frame({ page, account, back, loanScope }: PageProps & { loanScope?: number }) {
  const { d, t, motion } = useApp();
  const inset = useSafeAreaInsets();
  const parents: Partial<Record<Page, Page>> = {
    Loan: 'Loans',
    Purchase: 'PayLater',
    Parcel: 'Parcels',
    Cart: 'Shopping',
    'Manage Categories': 'Accounts',
  };
  const parent = parents[page];
  const previous = useRef<Page>(page);
  const [reverse, setReverse] = useState(false);
  React.useLayoutEffect(() => {
    if (previous.current !== page) {
      setReverse(parents[previous.current] === page || (!(previous.current in nav) && page in nav));
      previous.current = page;
    }
  }, [page]);

  return (
    <View
      onLayout={SplashScreen.hide}
      style={{
        flex: 1,
        backgroundColor: t.page,
        paddingTop: inset.top,
        paddingLeft: inset.left,
        paddingRight: inset.right,
      }}
    >
      {(parent ? [parent, page] : [page]).map((name) => {
        const subject = name === page ? account : name === 'Loans' ? loanScope : undefined;
        return (
          <PageContent key={name + String(subject)} page={name} account={subject} back={back}
            motion={motion} reverse={reverse} inactive={name !== page} />
        );
      })}
      <SaveStatus />
      <View
        style={{
          flexDirection: 'row',
          paddingTop: 8,
          paddingBottom: inset.bottom + 6,
          borderTopWidth: 1,
          borderColor: t.line,
          backgroundColor: t.card,
        }}
      >
        {d.prefs.tabs.map((name) => {
          const active =
            page === name ||
            (page === 'Manage Categories' && name === 'Accounts') ||
            ([
              'Budgets',
              'Savings',
              'Loans',
              'PayLater',
              'Purchase',
              'Loan',
              'Parcels',
              'Parcel',
              'Shopping',
              'Cart',
              'Recurring',
            ].includes(page) &&
              name === 'Plans') ||
            (morePages.includes(page) && name === 'More');
          return <NavigationTab key={name} name={name} active={active} motion={motion} />;
        })}
      </View>
    </View>
  );
}

export default function Workspace() {
  return (
    <DialogProvider>
      <LedgerWorkspace />
    </DialogProvider>
  );
}

function LedgerWorkspace() {
  const notify = useNotice();
  const [hiding, setHiding] = useState(false);
  const [saved, signal] = useState(0);
  const motion = useMotionEnabled();
  const db = useSQLiteContext(),
    scheme = useColorScheme();
  const [data, setData] = useState<Data>(),
    [failed, fail] = useState(false),
    [busy, setBusy] = useState(false);
  const [today, date] = useState(() => localDay()),
    [locked, lock] = useState(true);
  const [page, show] = useState<Page>('Home'),
    [account, filter] = useState<number>(),
    [loanScope, setLoanScope] = useState<number>(),
    [editor, edit] = useState<Editor | null>(null);
  const current = useRef<Data | undefined>(undefined),
    writing = useRef(false),
    authenticating = useRef(false);
  const [hiddenHistory, setHiddenHistory] = useState<ReadonlySet<string>>(() => new Set());
  const historyKeys = useRef<ReadonlySet<string>>(hiddenHistory);
  const [sessionClears, setSessionClears] = useState<ReadonlySet<string>>(() => new Set());
  function applyHistoryKeys(keys: ReadonlySet<string>) {
    historyKeys.current = keys;
    setHiddenHistory(keys);
  }
  useEffect(() => {
    let active = true;
    load(db).then(async (d) => ({ d, hidden: await loadHistoryKeys(db) })).then(
      ({ d, hidden }) => {
        if (active) {
          current.current = d;
          applyHistoryKeys(hidden);
          setData(d);
          const needsUnlock = d.prefs.lock && !isUnlocked();
          lock(needsUnlock);
          if (!needsUnlock) show(d.prefs.launchPage ?? 'Home');
        }
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, [db]);
  const go = useCallback((next: Page, id?: number) => {
    if (next === 'Loans') setLoanScope(id);
    show(next);
    filter(id);
    edit(null);
  }, []);
  const back = useCallback(() => {
    if (page === 'Home') return false;
    if (page === 'Manage Categories') {
      go('Accounts');
      return true;
    }
    if (page === 'Cart' || page === 'Parcel') {
      go(page === 'Cart' ? 'Shopping' : 'Parcels');
      return true;
    }
    if (page === 'Loan' || page === 'Purchase') {
      if (page === 'Purchase') go('PayLater');
      else go('Loans', loanScope);
      return true;
    }
    go(
      ['Budgets', 'Savings', 'Loans', 'PayLater', 'Parcels', 'Shopping', 'Recurring'].includes(page)
        ? 'Plans'
        : morePages.includes(page)
          ? settingsPages.includes(page) ? 'Settings' : 'More'
          : 'Home',
    );
    return true;
  }, [go, page, loanScope]);
  useEffect(() => {
    const key = BackHandler.addEventListener('hardwareBackPress', back);
    return () => key.remove();
  }, [back]);
  const change = useCallback<App['change']>(
    async (fn, replace) => {
      if (writing.current || !current.current) return false;
      writing.current = true;
      setBusy(true);
      try {
        const before = current.current;
        const draft = decode(replace ?? before);
        fn(draft);
        const hidden = historyKeys.current;
        const result = await save(db, draft, replace ? undefined : before, hidden);
        if (hidden.size) {
          const retained = replace ? new Set<string>() : retainHistoryKeys(hidden, before, result);
          if (retained.size !== hidden.size) {
            applyHistoryKeys(retained);
            setSessionClears((previous) => new Set([...previous].filter((key) => retained.has(key))));
          }
        }
        current.current = result;
        setData(result);
        if (replace) go('Home');
        return true;
      } catch (error) {
        notify('Could not save', (error as Error).message);
        return false;
      } finally {
        writing.current = false;
        setBusy(false);
      }
    },
    [db, go, notify],
  );
  const authenticate = useCallback(async () => {
    if (authenticating.current) return false;
    authenticating.current = true;
    try {
      return await confirmCredential();
    } catch {
      return false;
    } finally {
      authenticating.current = false;
    }
  }, []);
  async function updateHistory(selection?: { from: string; through: string; preview: string[] }) {
    if (writing.current || !current.current) {
      notify('History is busy', 'Try again after the current save finishes.', 'warning');
      return;
    }
    const hidden = new Set(historyKeys.current);
    const keys = selection
      ? eligibleHistoryKeys(historyRows(current.current), hidden, localDay(), selection.from, selection.through)
      : [...sessionClears];
    if (selection && (keys.length !== selection.preview.length ||
        keys.some((key, index) => key !== selection.preview[index]))) {
      notify('Preview changed', 'Review the date range again before clearing.', 'warning');
      return;
    }
    if (!keys.length) return;
    for (const key of keys) {
      if (selection) hidden.add(key);
      else hidden.delete(key);
    }
    writing.current = true;
    setBusy(true);
    try {
      await saveHistoryKeys(db, hidden);
      applyHistoryKeys(hidden);
      setSessionClears(selection ? new Set([...sessionClears, ...keys]) : new Set());
    } catch {
      notify('Could not update History', 'Your History view stayed the same.');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  const [resume, wake] = useState(0);
  useEffect(() => {
    const state = AppState.addEventListener('change', (v) => {
      if (v === 'active') {
        date(localDay());
        wake((n) => n + 1);
      }
    });
    const clock = setInterval(() => date(localDay()), 30000);
    return () => {
      state.remove();
      clearInterval(clock);
    };
  }, []);
  useEffect(() => {
    if (locked || !data?.prefs.auto) return;
    if (hasDue(data, today)) void change((x) => postDue(x, today));
  }, [locked, data, today, resume, change]);
  const { width, fontScale } = useWindowDimensions();
  const preferences = data?.prefs ?? defaults;
  const t = palette(
    preferences,
    preferences.theme === 'Dark' || (preferences.theme === 'System' && scheme === 'dark'),
    width,
    fontScale,
  );
  if (!data && !failed) return null;
  if (!data || locked)
    return (
      <View
        onLayout={SplashScreen.hide}
        style={{
          flex: 1,
          padding: 30,
          backgroundColor: t.page,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} />
        {failed ? (
          <Text accessibilityRole="alert" style={{ color: t.text }}>
            Unable to read the ledger. Your data was not reset.
          </Text>
        ) : data && Number(Platform.Version) < 30 ? (
          <Text accessibilityRole="alert" style={{ color: t.text }}>
            This ledger requires Android 11 or newer to confirm your screen lock. Your data is unchanged.
          </Text>
        ) : data ? (
          <Tap
            onPress={async () => {
              if (await authenticate()) {
                show(current.current?.prefs.launchPage ?? 'Home');
                lock(false);
              }
              else
                notify(
                  'Still locked',
                  'Confirm your Android PIN, pattern or password to continue.',
                  'warning',
                );
            }}
            style={{ padding: 20, borderRadius: 20, backgroundColor: t.tint }}
          >
            <Text style={{ ...t.strong, fontSize: 18, color: t.accent }}>Unlock records</Text>
          </Tap>
        ) : null}
        <DialogHost t={t} motion={motion} />
      </View>
    );
  const app: App = {
    d: hiding ? { ...data, prefs: { ...data.prefs, hidden: true } } : data,
    t,
    today,
    busy,
    motion,
    go,
    edit,
    change,
    saved: () => signal((n) => n + 1),
    prefs: (patch) => {
      if (patch.hidden) setHiding(true);
      void change((x) => {
        Object.assign(x.prefs, patch);
        if (patch.auto) postDue(x, today);
      }).finally(() => {
        if (patch.hidden) setHiding(false);
      });
    },
  };
  return (
    <Context.Provider value={app}>
      <SaveContext.Provider value={saved}>
        <HistoryVisibilityContext.Provider value={{
          hidden: hiddenHistory,
          canUndo: sessionClears.size > 0,
          clear: (from, through, preview) => void updateHistory({ from, through, preview }),
          undo: () => void updateHistory(),
        }}>
          <Frame page={page} account={account} back={back} loanScope={loanScope} />
        </HistoryVisibilityContext.Provider>
      </SaveContext.Provider>
      {editor && <Sheet key={editor.table + editor.id} editor={editor} />}
      <DialogHost t={t} motion={motion} />
    </Context.Provider>
  );
}
