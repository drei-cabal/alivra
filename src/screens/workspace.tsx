import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Platform,
  ScrollView,
  StatusBar,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';

import { Data, decode, tabs } from '../ledger/model';
import { hasDue, postDue } from '../ledger/finance';
import { confirmCredential } from '../../modules/device-credential';
import { localDay } from '../ledger/calendar';
import { load, save } from '../ledger/storage';
import { App, Context, Editor, Glyph, Label, Page, palette, s, SymbolIcon, Tap, useApp } from './ui';
import { Home } from './home';
import { Accounts, Analytics, History } from './activity';
import { Goals, Loans, PlanMenu, Recurring } from './plans';
import { Files, More, Preferences } from './settings';
import { Sheet } from './editor';

const nav: Record<(typeof tabs)[number], Glyph> = {
  Home: 'home-variant-outline',
  History: 'format-list-bulleted',
  Accounts: 'wallet-outline',
  Plans: 'target',
  More: 'dots-horizontal',
};
function PageBody({ page, account }: { page: Page; account?: number }) {
  switch (page) {
    case 'Home':
      return <Home />;
    case 'History':
      return <History account={account} />;
    case 'Accounts':
      return <Accounts />;
    case 'Categories':
      return <Accounts categories />;
    case 'Analytics':
      return <Analytics />;
    case 'Plans':
      return <PlanMenu />;
    case 'Budgets':
      return <Goals budgets />;
    case 'Savings':
      return <Goals />;
    case 'Loans':
      return <Loans />;
    case 'Recurring':
      return <Recurring />;
    case 'Preferences':
      return <Preferences />;
    case 'Data':
      return <Files />;
    case 'More':
      return <More />;
  }
}
function Frame({ page, account, back }: { page: Page; account?: number; back: () => void }) {
  const { d, t, today, go, edit } = useApp();
  const inset = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.page,
        paddingTop: inset.top,
        paddingLeft: inset.left,
        paddingRight: inset.right,
      }}
    >
      <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} />
      <View style={[s.row, { paddingHorizontal: 19, paddingVertical: t.gap }]}>
        {!(page in nav) && (
          <Tap label="Back" style={{ width: 42 }} onPress={back}>
            <SymbolIcon name="arrow-left" />
          </Tap>
        )}
        <View style={s.grow}>
          {page === 'Home' && (
            <Label size={14} muted>
              {new Date(today + 'T12:00:00').toLocaleDateString('en-PH', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </Label>
          )}
          <Label size={28} bold>
            {page === 'Home' ? 'Overview' : page}
          </Label>
        </View>
        {page !== 'Preferences' && (
          <Tap
            label="Preferences"
            style={{ width: 46, alignItems: 'center', backgroundColor: t.card, borderRadius: 18 }}
            onPress={() => go('Preferences')}
          >
            <SymbolIcon name="cog-outline" />
          </Tap>
        )}
      </View>
      <ScrollView
        key={page + String(account)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 17, gap: t.gap, paddingBottom: 20 }}
      >
        <PageBody page={page} account={account} />
      </ScrollView>
      {page === 'Home' && (
        <View style={{paddingHorizontal:17,paddingVertical:8}}>
          <Tap
            label={d.accounts.some(a=>!a.archived)?'New transaction':'Add your first account'}
            style={{...s.row,backgroundColor:t.accent,borderRadius:17,minHeight:48}}
            onPress={() => edit({ table: d.accounts.some((a) => !a.archived) ? 'ledger' : 'accounts' })}
          >
            <SymbolIcon name="plus" size={22} color={t.on} />
            <Label bold color={t.on}>{d.accounts.some(a=>!a.archived)?'New transaction':'Add your first account'}</Label>
          </Tap>
        </View>
      )}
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
            (['Budgets', 'Savings', 'Loans', 'Recurring'].includes(page) && name === 'Plans') ||
            (['Preferences', 'Data', 'Analytics', 'Categories'].includes(page) && name === 'More');
          return (
            <Tap
              key={name}
              label={name}
              selected={active}
              style={{ flex: 1, alignItems: 'center', gap: 3 }}
              onPress={() => go(name)}
            >
              <View
                style={{
                  paddingVertical: 4,
                  paddingHorizontal: 13,
                  borderRadius: 18,
                  backgroundColor: active ? t.tint : 'transparent',
                }}
              >
                <SymbolIcon name={nav[name]} size={22} color={active ? t.accent : t.muted} />
              </View>
              <Label bold={active} size={12} color={active ? t.accent : t.muted}>
                {name}
              </Label>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

export default function Workspace() {
  const db = useSQLiteContext(),
    scheme = useColorScheme();
  const [data, setData] = useState<Data>(),
    [failed, fail] = useState(false),
    [busy, setBusy] = useState(false);
  const [today, date] = useState(() => localDay()),
    [locked, lock] = useState(true);
  const [page, show] = useState<Page>('Home'),
    [account, filter] = useState<number>(),
    [editor, edit] = useState<Editor | null>(null);
  const current = useRef<Data | undefined>(undefined),
    writing = useRef(false),
    authenticating = useRef(false);
  useEffect(() => {
    let active = true;
    load(db).then(
      (d) => {
        if (active) {
          current.current = d;
          setData(d);
          lock(d.prefs.lock);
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
    show(next);
    filter(id);
    edit(null);
  }, []);
  const back = useCallback(() => {
    if (page === 'Home') return false;
    go(
      ['Budgets', 'Savings', 'Loans', 'Recurring'].includes(page)
        ? 'Plans'
        : ['Analytics', 'Categories', 'Data', 'Preferences'].includes(page)
          ? 'More'
          : 'Home',
    );
    return true;
  }, [go, page]);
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
        const result = await save(db, draft, replace ? undefined : before);
        current.current = result;
        setData(result);
        if (replace) go('Home');
        return true;
      } catch (error) {
        Alert.alert('Could not save', (error as Error).message);
        return false;
      } finally {
        writing.current = false;
        setBusy(false);
      }
    },
    [db, go],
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
  const [resume, wake] = useState(0);
  useEffect(() => {
    const state = AppState.addEventListener('change', (v) => {
      if (v === 'background' && current.current?.prefs.lock && !authenticating.current) {
        lock(true);
        edit(null);
      }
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
  if (!data || locked)
    return (
      <View
        style={{
          flex: 1,
          padding: 30,
          backgroundColor: '#FFF8FA',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {failed ? (
          <Text accessibilityRole="alert">Unable to read the ledger. Your data was not reset.</Text>
        ) : data && Number(Platform.Version) < 30 ? (
          <Text accessibilityRole="alert">
            This ledger requires Android 11 or newer to confirm your screen lock. Your data is unchanged.
          </Text>
        ) : data ? (
          <Tap
            onPress={async () => {
              if (await authenticate()) lock(false);
              else Alert.alert('Still locked', 'Confirm your Android PIN, pattern or password to continue.');
            }}
            style={{ padding: 20, borderRadius: 20, backgroundColor: '#FCE2E9' }}
          >
            <Text style={{ fontWeight: '700', fontSize: 18, color: '#903A59' }}>Unlock records</Text>
          </Tap>
        ) : (
          <ActivityIndicator color="#903A59" />
        )}
      </View>
    );
  const t = palette(
    data.prefs,
    data.prefs.theme === 'Dark' || (data.prefs.theme === 'System' && scheme === 'dark'),
  );
  const app: App = {
    d: data,
    t,
    today,
    busy,
    go,
    edit,
    change,
    authenticate,
    prefs: (patch) => {
      void change((x) => {
        Object.assign(x.prefs, patch);
        if (patch.auto) postDue(x, today);
      });
    },
  };
  return (
    <Context.Provider value={app}>
      <Frame page={page} account={account} back={back} />
      {editor && <Sheet key={editor.table + editor.id} editor={editor} />}
    </Context.Provider>
  );
}
