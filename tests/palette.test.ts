import { accents, palette } from '../src/screens/ui';
import { defaults } from '../src/ledger/model';
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
function luminance(hex: string, base = '#000000') {
  const alpha = hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
  return [1, 3, 5].reduce((sum, i, k) => {
    const channel = (value: string) => parseInt(value.slice(i, i + 2), 16) / 255;
    const c = channel(hex) * alpha + channel(base) * (1 - alpha);
    return sum + [0.2126, 0.7152, 0.0722][k]! * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
}
it('maintains label contrast for all accents on light and dark surfaces', () => {
  for (const dark of [false, true])
    for (const accent of Object.keys(accents) as (keyof typeof accents)[]) {
      const p = palette({ ...defaults, accent }, dark);
      function check(text: string, bg: string) {
        const a = luminance(text),
          b = luminance(bg, p.page);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
      for (const bg of [p.card, p.page, p.tint])
        for (const fg of [p.text, p.muted, p.accent, p.bad, p.good, p.warning]) check(fg, bg);
      for (const bg of [p.accent, p.bad, p.warning, p.good]) check(p.on, bg);
    }
});
