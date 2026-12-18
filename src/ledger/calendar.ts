export function localDay(d = new Date()) {
  return [
    String(d.getFullYear()).padStart(4, '0'),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

export function validDay(day: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    day >= '0001-01-01' &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
  );
}

export type Unit = 'day' | 'week' | 'month' | 'year';

// Always advance from the original anchor, even after a short February.
export function advance(start: string, unit: Unit, count: number) {
  const d = new Date(start);
  if (unit === 'day' || unit === 'week') {
    d.setUTCDate(d.getUTCDate() + count * (unit === 'week' ? 7 : 1));
  } else {
    const anchor = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + count * (unit === 'year' ? 12 : 1) + 1, 0);
    d.setUTCDate(Math.min(anchor, d.getUTCDate()));
  }
  return Number.isFinite(d.getTime()) && d.getUTCFullYear() <= 9999 ? d.toISOString().slice(0, 10) : '';
}

export function range(unit: 'week' | 'month' | 'custom', today: string, from = '', to = '') {
  if (unit === 'custom') return [from, to] as const;
  if (unit === 'week') {
    const monday = advance(today, 'day', -((new Date(today).getUTCDay() + 6) % 7));
    return [monday, advance(monday, 'day', 6)] as const;
  }
  const first = today.slice(0, 8) + '01';
  return [first, advance(advance(first, 'month', 1), 'day', -1)] as const;
}
