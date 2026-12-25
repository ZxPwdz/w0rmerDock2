import { describe, expect, test } from 'vitest';
import { firstDay, sameDay, sheet } from './month';

const days = (year: number, month: number, first: number) => sheet(year, month, first).map(({ date, inside }) => (inside ? date.getDate() : 0));

describe('the sheet of a month', () => {
  test('is always six weeks, and all days of the month are on it once', () => {
    for (let month = 0; month < 12; month++) {
      for (const first of [1, 6, 7]) {
        const all = days(2028, month, first);
        expect(all).toHaveLength(42);
        expect(all.filter(Boolean)).toEqual(Array.from({ length: new Date(2028, month + 1, 0).getDate() }, (_, i) => i + 1));
      }
    }
  });

  test('starts with the first day of the week', () => {
    for (const first of [1, 6, 7]) expect(sheet(2026, 11, first)[0].date.getDay()).toBe(first % 7);
    expect(days(2026, 11, 1).indexOf(1)).toBe(1); // 1 December 2026 is a Tuesday
    expect(days(2026, 11, 7).indexOf(1)).toBe(2);
    expect(days(2026, 1, 7).indexOf(1)).toBe(0); // and 1 February 2026 a Sunday
  });

  test('has no day twice where the clocks change', () => {
    const all = sheet(2026, 2, 1).map(({ date }) => date.toDateString());
    expect(new Set(all).size).toBe(42);
  });

  test('goes on into the next year', () => expect(sheet(2026, 11, 1).at(-1)!.date).toEqual(new Date(2027, 0, 10)));
});

test('the same day is the same whatever the time', () => {
  expect(sameDay(new Date(2026, 11, 24, 0, 1), new Date(2026, 11, 24, 23, 59))).toBe(true);
  expect(sameDay(new Date(2026, 11, 24), new Date(2027, 11, 24))).toBe(false);
});

test('weeks start where the PC says they do', () => {
  expect(firstDay('de-DE')).toBe(1);
  expect(firstDay('en-US')).toBe(7);
});
