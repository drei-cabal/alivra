import { isSecure } from '../../modules/device-credential';
import React from 'react';
import { useConfirm, useNotice } from './dialogs';
import { Platform, View } from 'react-native';
import { Directory, File } from 'expo-file-system';
import { balanceWarnings } from '../ledger/balances';
import { empty, Prefs } from '../ledger/model';
import { backup, fromCsv, restore, toCsv } from '../ledger/exchange';
import {
  accents,
  Action,
  Card,
  Choices,
  Glyph,
  Heading,
  Label,
  Line,
  options,
  Page,
  s,
  SymbolIcon,
  Tap,
  useApp,
} from './ui';

export function More() {
  const { go } = useApp();
  return (
    <Card>
      {(
        [
          ['Analytics', 'chart-box-outline', 'Spending and cash flow'],
          ['Categories', 'shape-outline', 'Organize income and spending'],
          ['Preferences', 'tune', 'Appearance, navigation and privacy'],
          ['Data', 'folder-outline', 'CSV, backups and restore'],
        ] as [Page, Glyph, string][]
      ).map(([name, icon, sub]) => (
        <Line key={name} title={name} sub={sub} icon={icon} onPress={() => go(name)} />
      ))}
    </Card>
  );
}

function Toggle({ title, on, flip, sub }: { title: string; on: boolean; flip: () => void; sub?: string }) {
  const { t } = useApp();
  return (
    <Line title={title} sub={sub} onPress={flip}>
      <Label bold color={on ? t.accent : t.muted}>
        {on ? 'On' : 'Off'}
      </Label>
    </Line>
  );
}
function Order({ group }: { group: 'widgets' | 'tabs' }) {
  const { d, prefs } = useApp();
  const p = d.prefs;
  const items = p[group];
  const move = (i: number, step: number) => {
    const list = [...items];
    const [item] = list.splice(i, 1);
    list.splice(i + step, 0, item!);
    prefs({ [group]: list });
  };
  return (
    <Card>
      <Heading title={group === 'tabs' ? 'Navigation' : 'Dashboard widgets'} />
      {items.map((text, i) => {
        const hidden = p.disabled.some((x) => x === text);
        return (
          <View key={text} style={s.row}>
            <Label style={s.grow} bold>
              {text}
            </Label>
            {group === 'widgets' && (
              <Tap
                label={(hidden ? 'Show ' : 'Hide ') + text}
                style={{ width: 48, alignItems: 'center' }}
                onPress={() =>
                  prefs({
                    disabled: hidden ? p.disabled.filter((x) => x !== text) : [...p.disabled, p.widgets[i]!],
                  })
                }
              >
                <SymbolIcon name={hidden ? 'eye-off-outline' : 'eye-outline'} />
              </Tap>
            )}
            {[-1, 1].map((step) => (
              <Tap
                key={step}
                label={'Move ' + text + (step < 0 ? ' up' : ' down')}
                disabled={!items[i + step]}
                style={{ width: 48, alignItems: 'center' }}
                onPress={() => move(i, step)}
              >
                <SymbolIcon name={step < 0 ? 'arrow-up' : 'arrow-down'} />
              </Tap>
            ))}
          </View>
        );
      })}
    </Card>
  );
}

export function Preferences() {
  const confirm = useConfirm();
  const notify = useNotice();
  const { d, prefs } = useApp();
  const p = d.prefs;
  return (
    <>
      <Card>
        <Heading title="Appearance" />
        <Choices
          title="Theme"
          value={p.theme}
          options={options(['Light', 'Dark', 'System'])}
          set={(x) => prefs({ theme: x as Prefs['theme'] })}
        />
        <Choices
          title="Accent"
          value={p.accent}
          options={options(Object.keys(accents))}
          set={(x) => prefs({ accent: x as Prefs['accent'] })}
        />
        <Toggle title="Compact spacing" on={p.compact} flip={() => prefs({ compact: !p.compact })} />
      </Card>
      <Order group="widgets" />
      <Order group="tabs" />
      <Card>
        <Heading title="Privacy & security" />
        <Toggle title="Hide Home amounts" on={p.hidden} flip={() => prefs({ hidden: !p.hidden })} />
        {Number(Platform.Version) >= 30 ? (
          <Toggle
            title="Device lock"
            sub="Ask for your Android PIN, pattern or password on cold launch. This does not encrypt the database."
            on={p.lock}
            flip={() => {
              if (p.lock || isSecure()) prefs({ lock: !p.lock });
              else
                notify('Screen lock required', 'Set an Android PIN, pattern or password first.', 'warning');
            }}
          />
        ) : (
          <Label muted>Device lock requires Android 11 or newer.</Label>
        )}
      </Card>
      <Card>
        <Heading title="Financial automation" />
        <Toggle
          title="Automatic posting"
          sub="Post all due occurrences when opening the app, including overdue ones."
          on={p.auto}
          flip={() =>
            p.auto
              ? prefs({ auto: false })
              : confirm(
                  'Enable automatic posting?',
                  'This will record all missed payments for active schedules.',
                  () => prefs({ auto: true }),
                  'Enable',
                  'warning',
                )
          }
        />
      </Card>
    </>
  );
}

export function Files() {
  const confirm = useConfirm();
  const notify = useNotice();
  const { d, change, busy, go, t } = useApp();
  const warnings = React.useMemo(() => balanceWarnings(d), [d]);
  async function transfer(mode: 'backup' | 'restore' | 'export' | 'import') {
    try {
      if (mode === 'backup' || mode === 'export') {
        const json = mode === 'backup';
        const body = json ? backup(d) : toCsv(d);
        const dir = await Directory.pickDirectoryAsync();
        const file = dir.createFile(
          'budget-' + Date.now() + (json ? '.json' : '.csv'),
          json ? 'application/json' : 'text/csv',
        );
        await file.write(body);
        if ((await file.text()) !== body)
          throw Error('Read-back verification failed. Keep your previous backup.');
        notify('Saved and verified', file.name, 'success');
        return;
      }
      const picked = await File.pickFileAsync({});
      if (picked.canceled) return;
      const text = await picked.result.text();
      const replace = mode === 'restore';
      const data = replace ? restore(text) : fromCsv(d, text);
      const count = data.ledger.length - (replace ? 0 : d.ledger.length);
      const commit = async () => {
        if (replace && data.prefs.lock && !isSecure()) {
          notify(
            'Restore canceled',
            'This backup requires an Android 11 or newer PIN, pattern or password.',
            'warning',
          );
          return;
        }
        if (
          await (replace
            ? change(() => {}, data)
            : change((current) => {
                const imported = fromCsv(current, text);
                current.ledger = imported.ledger;
                current.debts = imported.debts;
              }))
        )
          notify(
            'Saved',
            count + (count === 1 ? ' record ' : ' records ') + (replace ? 'restored.' : 'added.'),
            'success',
          );
      };
      confirm(
        replace ? 'Replace all local data?' : 'Append CSV rows?',
        replace
          ? `Accounts: ${data.accounts.length} · Entries: ${count}\nCurrent records and settings will be replaced.`
          : `${count} validated ${count === 1 ? 'row' : 'rows'}. Importing a file twice can duplicate entries.`,
        commit,
        replace ? 'Restore' : 'Import',
        replace ? 'danger' : 'warning',
      );
    } catch (e) {
      notify(
        'File operation stopped',
        e instanceof SyntaxError ? 'Invalid JSON file.' : (e as Error).message,
      );
    }
  }
  return (
    <>
      <Card>
        <Heading title="Full backup" />
        <Label muted>
          Save records and preferences as versioned JSON. Exports are readable files. Choose a private folder.
        </Label>
        <Action
          title="Save backup"
          primary
          icon="download"
          disabled={busy}
          onPress={() => transfer('backup')}
        />
        <Action title="Restore backup" icon="restore" disabled={busy} onPress={() => transfer('restore')} />
      </Card>
      <Card>
        <Heading title="Transaction CSV" />
        <Label muted>
          Use the exported headers and YYYY-MM-DD dates. Match active account and category names. Linked
          repayments need an existing loan. CSV omits parcel links and shopping receipts. Use a full JSON
          backup to move between devices.
        </Label>
        <Action
          title="Export CSV"
          icon="file-delimited-outline"
          disabled={busy}
          onPress={() => transfer('export')}
        />
        <Action title="Import CSV" icon="upload" disabled={busy} onPress={() => transfer('import')} />
      </Card>
      <Card>
        <Heading title="Balance review" />
        {!warnings.size && <Label muted>No cash or savings shortfalls found across recorded dates.</Label>}
        {d.accounts
          .filter((a) => warnings.has(a.id))
          .map((a) => (
            <Line key={a.id} title={a.name} sub={warnings.get(a.id)} onPress={() => go('History', a.id)}>
              <Label color={t.bad}>Review</Label>
            </Line>
          ))}
      </Card>
      <Action
        danger
        title="Reset local data"
        disabled={busy}
        onPress={() =>
          confirm(
            'Erase all local data?',
            'All accounts, categories, entries, plans and settings will be erased. Save a backup first.',
            async () => {
              await change(() => {}, empty());
            },
            'Erase all',
          )
        }
      />
    </>
  );
}
