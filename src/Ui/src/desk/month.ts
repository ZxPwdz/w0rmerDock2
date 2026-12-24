// The sheet of a calendar: six weeks, whatever the month, so that it never changes its height.

export interface Day { date: Date; inside: boolean }

/** @param first The day a week starts with: 1 is Monday, 7 is Sunday. */
export function sheet(year: number, month: number, first: number): Day[] {
  const before = (new Date(year, month, 1).getDay() - first + 7) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(year, month, 1 - before + i);
    return { date, inside: date.getMonth() === new Date(year, month, 1).getMonth() };
  });
}

export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The day weeks start with where this PC is. */
export function firstDay(language = navigator.language): number {
  const locale = new Intl.Locale(language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } };
  return locale.getWeekInfo?.().firstDay ?? 1;
}
