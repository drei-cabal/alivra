import { displayDate, displayTime } from '../src/screens/display';

it('formats presentation dates across calendar boundaries without changing their source values', () => {
  const leapDay = '2024-02-29';
  expect(displayDate(leapDay, 'YYYY-MM-DD')).toBe(leapDay);
  expect(displayDate(leapDay, 'DD/MM/YYYY')).toBe('29/02/2024');
  expect(displayDate(leapDay, 'MMM D, YYYY')).toContain('Feb');
  expect(displayDate(leapDay)).toBe(displayDate(leapDay, 'System'));
  expect(displayDate('', 'DD/MM/YYYY')).toBe('');
});

it('uses 00 for midnight in 24-hour time and a day-period marker in 12-hour time', () => {
  const midnight = new Date(2024, 1, 29, 0, 15);
  expect(displayTime(midnight, '24-hour')).toMatch(/00:15/);
  expect(displayTime(midnight, '12-hour')).toMatch(/12:15/);
});
