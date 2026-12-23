import type { Prefs } from '../ledger/model';

export const fontNames = {
  Default: 'Android system',
  Modern: 'Inter',
  Elegant: 'Manrope',
  Formal: 'Source Sans 3',
  Soft: 'Nunito Sans',
} as const;
type Font = Exclude<NonNullable<Prefs['font']>, 'Default'>;

const assets: Record<Font, string> = {
  Modern: 'inter',
  Elegant: 'manrope',
  Formal: 'sourcesans3',
  Soft: 'nunitosans',
} as const;

export function presetStyle(font: Prefs['font'], bold = false) {
  // Expo Font embeds these assets by filename for Android's ReactFontManager.
  return font && font !== 'Default'
    ? { fontFamily: assets[font] + (bold ? '-700' : '-400'), fontWeight: 'normal' as const }
    : { fontWeight: bold ? '700' as const : '400' as const };
}
