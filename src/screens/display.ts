import type { Prefs } from '../ledger/model';

const systemDate = new Intl.DateTimeFormat();
const systemHeading = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDate = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

export function displayDate(day: string, format?: Prefs['dateFormat'], long = false) {
  if (!day) return day;
  if (format === 'YYYY-MM-DD') return day;
  const [year, month, date] = day.split('-');
  if (format === 'DD/MM/YYYY') return [date, month, year].join('/');
  const local = new Date(day + 'T12:00:00');
  return (format === 'MMM D, YYYY' ? shortDate : long ? systemHeading : systemDate).format(local);
}

export function effectiveTimeFormat(format?: Prefs['timeFormat']) {
  return format === '24-hour' ? '24-hour' : '12-hour';
}

export function displayTime(instant: Date, format?: Prefs['timeFormat']) {
  return instant.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: effectiveTimeFormat(format) === '24-hour' ? 'h23' : 'h12',
  });
}
