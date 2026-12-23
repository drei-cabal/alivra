import Constants from 'expo-constants';
import React, { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import notices from '../../assets/about-notices.json';
import { Card, Glyph, Heading, Label, s, SymbolIcon, useApp } from './ui';

// Historical summaries follow the public notes at github.com/drei-cabal/alivra/releases.
const releases = [
  ['1.5.0', 'Settings has dedicated pages for appearance, dashboard, navigation, privacy, automation and Data. Try offline fonts, date and time formats and layout previews. Transaction categories are searchable, and Overview clarifies monthly activity and outstanding obligations.'],
  ['1.4.0', 'Overview separates cash, available funds and obligations. Account categories remember their masking choices. History keeps its main controls within reach, and paid shopping receipts can be corrected.'],
  ['1.3.1', 'Discard unfinished shopping sessions, use fixed History controls and confirm changes with themed dialogs. Deleting categories preserves past transactions.'],
  ['1.3.0', 'Organize account categories, track incoming parcels and link them to PayLater. Save shopping carts and record one itemized expense at checkout.'],
  ['1.2.0', 'Track PayLater purchases and partial payments. Goal contributions reserve funds in their accounts. History distinguishes cash movements from savings activity and corrections.'],
  ['1.1.0', 'Group and search accounts, keep History when deleting an account, and control dashboard inclusion and visibility. The optional Android screen lock now unlocks once per app process.'],
  ['1.0.1', 'Added a wallet launch screen and navigation transitions with reduced motion support.'],
  ['1.0.0', 'Initial Android release with accounts, transactions, budgets, savings, reports and local backups.'],
] as const;

const privacy = [
  ['Your ledger', 'Alivra stores records and settings in SQLite in its private app storage. It requires no account and does not send ledger data to an Alivra server, analytics service or ad network.'],
  ['Offline operation', 'Core features and fonts work offline. The Android build declares internet and vibration permissions. Alivra does not check for updates or need a connection for budgeting.'],
  ['Files you choose', 'Android’s file picker grants access to the file or folder you select for import, export or backup. JSON and CSV exports are readable files. Choose a private destination and consider the access rules of its provider, including cloud storage. Alivra disables automatic Android app backup.'],
  ['Screen lock and masking', 'On Android 11 or newer, Alivra can ask Android to confirm your PIN, pattern or password when starting a new app session. Android requires the system authentication permission for this credential-only prompt. Alivra receives the result and does not receive or store your credential. Locking or hiding amounts does not encrypt the ledger or your exports.'],
] as const;

function Disclosure({ title, icon, children }: {
  title: string;
  icon?: Glyph;
  children: React.ReactNode;
}) {
  const { t } = useApp();
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityLabel={title}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={({ pressed }) => ({
          ...s.row,
          minHeight: 48,
          paddingVertical: 8,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        {icon && <SymbolIcon name={icon} />}
        <Label bold style={s.grow}>{title}</Label>
        <SymbolIcon name={expanded ? 'chevron-up' : 'chevron-down'} color={t.muted} />
      </Pressable>
      {expanded && <View style={{ gap: t.gap, paddingBottom: t.pad }}>{children}</View>}
    </View>
  );
}

export function About() {
  const { t } = useApp();
  // Our standalone build packages this manifest from the same Expo configuration as Android.
  const config = Constants.expoConfig;
  const name = config?.name ?? 'Alivra';
  const version = config?.version;
  const build = config?.android?.versionCode;
  return (
    <>
      <Card tinted style={{ alignItems: 'center', paddingVertical: t.pad + 8 }}>
        <Image
          accessible={false}
          source={require('../../assets/icon.png')}
          style={{ width: 64, height: 64, borderRadius: 16 }}
        />
        <Label header bold size={23} style={{ textAlign: 'center' }}>{name}</Label>
        <Label muted style={{ textAlign: 'center' }}>
          {version ? 'Version ' + version + (build == null ? '' : ' · Build ' + build) : 'Build information unavailable'}
        </Label>
      </Card>
      <Card style={{ paddingVertical: 0, gap: 0 }}>
        <Disclosure title="What’s new" icon="star-four-points-outline">
          {releases.map(([tag, summary]) => (
            <View key={tag} style={{ gap: 4 }}>
              <Heading title={tag + (tag === version ? ' · This version' : '')} />
              <Label>{summary}</Label>
            </View>
          ))}
        </Disclosure>
        <View style={{ borderTopWidth: 1, borderColor: t.line }}>
          <Disclosure title="Privacy policy" icon="shield-lock-outline">
            {privacy.map(([title, copy]) => (
              <View key={title} style={{ gap: 4 }}>
                <Heading title={title} />
                <Label>{copy}</Label>
              </View>
            ))}
          </Disclosure>
        </View>
        <View style={{ borderTopWidth: 1, borderColor: t.line }}>
          <Disclosure title="Open-source licenses" icon="license">
            <Label muted>Fonts and libraries used by Alivra. Open a notice to read its license offline.</Label>
            {notices.map(({ title, license, text }) => (
              <View key={title} style={{ borderTopWidth: 1, borderColor: t.line }}>
                <Disclosure title={title}>
                  <Label bold>{license}</Label>
                  <Label>{text}</Label>
                </Disclosure>
              </View>
            ))}
          </Disclosure>
        </View>
      </Card>
    </>
  );
}
