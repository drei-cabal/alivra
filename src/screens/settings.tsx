import { displayDate, displayTime } from './display';
import { fontNames, presetStyle } from './typography';
import { isSecure } from '../../modules/device-credential';
import React from 'react';
import { useConfirm, useNotice } from './dialogs';
import { Platform, Text, View } from 'react-native';
import { Directory, File } from 'expo-file-system';
import { balanceWarnings } from '../ledger/balances';
import { dateFormats, defaults, empty, fontPresets, Prefs, timeFormats } from '../ledger/model';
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

type Destination = [Page, Glyph, string?];

function DestinationGroup({ title, rows }: { title?: string; rows: Destination[] }) {
  const { go, t } = useApp();
  return (
    <Card>
      {title && <Heading title={title} />}
      {rows.map(([name, icon, sub], index) => (
        <View key={name} style={index ? { borderTopWidth: 1, borderTopColor: t.line } : undefined}>
          <Line title={name} sub={sub} icon={icon} onPress={() => go(name)} />
        </View>
      ))}
    </Card>
  );
}

export const settingsPages: readonly Page[] = [
  'Appearance', 'Dashboard', 'Navigation', 'Privacy & Security', 'Financial Automation', 'Data & Backups',
];

export function More() {
  return (
    <>
      <DestinationGroup title="Financial management" rows={[
        ['Analytics', 'chart-box-outline'],
        ['Categories', 'shape-outline'],
      ]} />
      <DestinationGroup title="Application" rows={[
        ['Settings', 'tune'],
        ['Data', 'folder-outline'],
        ['About Alivra', 'information-outline'],
      ]} />
    </>
  );
}

export function Settings() {
  const { d } = useApp();
  const p = d.prefs;
  return <DestinationGroup rows={[
    ['Appearance', 'palette-outline', p.theme + ' · ' + p.accent],
    ['Dashboard', 'view-dashboard-outline', 'Widgets and arrangement'],
    ['Navigation', 'dock-bottom', 'Tab order and launch page'],
    ['Privacy & Security', 'shield-lock-outline', 'Amount visibility and device lock'],
    ['Financial Automation', 'calendar-sync-outline', p.auto ? 'Automatic posting on' : 'Automatic posting off'],
    ['Data & Backups', 'folder-outline', 'CSV, backup and restore'],
  ]} />;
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
export function Appearance() {
  const { d, prefs, t, today } = useApp();
  const confirm = useConfirm();
  const p = d.prefs;
  const exampleTime = new Date(2020, 0, 1, 15, 45);
  return (
    <>
      <Card style={{ backgroundColor: t.tint }}>
        <Heading title="Appearance preview" />
        <Label bold size={24}>₱1,234.56</Label>
        <Label>{displayDate(today, p.dateFormat, true)} · {displayTime(exampleTime, p.timeFormat)}</Label>
      </Card>
      <Card>
        <Choices title="Theme" value={p.theme} options={options(['Light', 'Dark', 'System'])}
          set={(x) => prefs({ theme: x as Prefs['theme'] })} />
        <Choices title="Accent" value={p.accent} options={options(Object.keys(accents))}
          set={(x) => prefs({ accent: x as Prefs['accent'] })} />
        <Choices title="Density" value={p.compact ? 'Compact' : 'Balanced'}
          options={options(['Balanced', 'Compact'])} set={(x) => prefs({ compact: x === 'Compact' })} />
      </Card>
      <Card>
        <Heading title="Font" />
        {fontPresets.map((font) => {
          const selected = (p.font ?? 'Default') === font;
          return (
            <Tap key={font} label={font + ' font, ' + (font === 'Formal' ? 'based on ' : '') + fontNames[font]}
              role="radio" selected={selected}
              onPress={() => prefs({ font: font === 'Default' ? undefined : font })}
              style={{ padding: t.gap, gap: 4, borderWidth: 1, borderRadius: 14,
                borderColor: selected ? t.accent : t.line, backgroundColor: selected ? t.tint : t.card }}>
              <View style={s.between}>
                <Text style={{ fontSize: 19, color: t.text, flexShrink: 1, ...presetStyle(font, true) }}>
                  {font === 'Formal' ? font : font + ' · ' + fontNames[font]}
                </Text>
                {selected && <SymbolIcon name="check" />}
              </View>
              {font === 'Formal' && <Label size={13} muted>Based on Source Sans 3</Label>}
              <Text style={{ fontSize: 16, color: t.text, ...presetStyle(font) }}>
                {'₱1,234.56 · Your monthly activity'}
              </Text>
            </Tap>
          );
        })}
      </Card>
      <Card>
        <Choices title="Date display" value={p.dateFormat ?? 'System'} options={dateFormats.map(
          (format) => [format, format + ' · ' + displayDate(today, format)],
        )} set={(x) => prefs({ dateFormat: x === 'System' ? undefined : x as Prefs['dateFormat'] })} />
        <Choices title="Time display" value={p.timeFormat ?? 'System'} options={timeFormats.map(
          (format) => [format, format + ' · ' + displayTime(exampleTime, format)],
        )} set={(x) => prefs({ timeFormat: x === 'System' ? undefined : x as Prefs['timeFormat'] })} />
        <Label muted>Time format applies where a time is available. Ledger entries store calendar dates.</Label>
      </Card>
      <Action title="Reset appearance" icon="restore" onPress={() => confirm(
        'Reset appearance?', 'Restore the default theme, accent, font, density and date and time formats.',
        () => prefs({
          theme: defaults.theme, accent: defaults.accent, compact: defaults.compact,
          font: undefined, dateFormat: undefined, timeFormat: undefined,
        }), 'Reset', 'warning',
      )} />
    </>
  );
}

export function Privacy() {
  const notify = useNotice();
  const { d, prefs, go } = useApp();
  const p = d.prefs;
  return (
    <Card>
      <Toggle title="Hide Home amounts" sub="Masks dashboard amounts. Account eyes are set separately."
        on={p.hidden} flip={() => prefs({ hidden: !p.hidden })} />
      <Line title="Account visibility" icon="eye-outline" sub="Set the eye for each category from Accounts."
        onPress={() => go('Accounts')} />
      {Number(Platform.Version) >= 30 ? (
        <Toggle title="Device lock"
          sub="Use your Android PIN, pattern or password when starting Alivra. The ledger and backups remain unencrypted."
          on={p.lock}
          flip={() => {
            if (p.lock || isSecure()) prefs({ lock: !p.lock });
            else notify('Screen lock required', 'Set an Android PIN, pattern or password first.', 'warning');
          }}
        />
      ) : <Label muted>Device lock requires Android 11 or newer.</Label>}
    </Card>
  );
}

export function Automation() {
  const confirm = useConfirm();
  const { d, prefs, go } = useApp();
  return (
    <Card>
      <Line title="Recurring transactions" icon="calendar-sync-outline" onPress={() => go('Recurring')} />
      <Toggle title="Automatic posting"
        sub="Post all due occurrences when opening the app, including overdue ones."
        on={d.prefs.auto}
        flip={() =>
          d.prefs.auto ? prefs({ auto: false }) : confirm(
            'Enable automatic posting?',
            'This will record all missed payments for active schedules.',
            () => prefs({ auto: true }),
            'Enable',
            'warning',
          )
        }
      />
    </Card>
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
