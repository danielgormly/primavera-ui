// Local calendar-day helpers. Every Date here is a local midnight.

// `YYYY-MM-DD` of a local date. Stamps order as strings, so days compare without Date maths
export function dayStamp(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

// The local midnight a stamp names
export function parseDayStamp(stamp: string): Date {
  const [y, mo, d] = stamp.split("-").map(Number);
  return new Date(y, mo - 1, d);
}

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

export const sameMonth = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

export interface DateShift {
  year?: number;
  month?: number;
  day?: number;
}

// `date` moved by whole years, months, days. A month or year step clamps the day to the
// target month's length (31 Jan + 1 month is 28/29 Feb, 29 Feb + 1 year is 28 Feb)
export function shiftDate(date: Date, by: DateShift): Date {
  const year = date.getFullYear() + (by.year ?? 0);
  const month = date.getMonth() + (by.month ?? 0);
  let day = date.getDate() + (by.day ?? 0);
  if (by.month || by.year) day = Math.min(daysInMonth(year, month), day);
  return new Date(year, month, day);
}

// Days from the start of `date`'s week back to it, for a week starting on `weekStart` (0 = Sunday)
export const daysIntoWeek = (date: Date, weekStart: number) => (date.getDay() - weekStart + 7) % 7;

// The weeks of `month`, the first and last filled from the months either side.
// Always six under `fixedWeeks`, the extra filled from the next month.
export function monthWeeks(month: Date, weekStart: number, fixedWeeks: boolean): Date[][] {
  const y = month.getFullYear();
  const mo = month.getMonth();
  const before = daysIntoWeek(new Date(y, mo, 1), weekStart);
  const count = fixedWeeks ? 6 : Math.ceil((daysInMonth(y, mo) + before) / 7);
  const weeks: Date[][] = [];
  for (let w = 0; w < count; w++) {
    const week: Date[] = [];
    for (let d = 0; d < 7; d++) week.push(new Date(y, mo, 1 - before + w * 7 + d));
    weeks.push(week);
  }
  return weeks;
}

// Where a move from `from` to `target` should land when days can be disabled: `target` if it
// is enabled; else, with `onward`, the first enabled day past it in the direction of travel
// (within a year); else the enabled day nearest `target` on the way back to `from`. Null when
// there is none, i.e. don't move.
export function nearestEnabledDay(
  from: Date,
  target: Date,
  isDisabled: (date: Date) => boolean,
  onward = true,
): Date | null {
  if (!isDisabled(target)) return target;
  const dir = target < from ? -1 : 1;
  if (onward) {
    for (let i = 1; i <= 366; i++) {
      const day = shiftDate(target, { day: dir * i });
      if (!isDisabled(day)) return day;
    }
  }
  for (let day = shiftDate(target, { day: -dir }); dir * (day.valueOf() - from.valueOf()) > 0; ) {
    if (!isDisabled(day)) return day;
    day = shiftDate(day, { day: -dir });
  }
  return null;
}

// Whole weeks from `a` to `b` (negative when `b` is earlier). Rounded, as a span of local
// midnights across a daylight saving change is an hour off a multiple of 24.
export const weeksBetween = (a: Date, b: Date) =>
  Math.round((b.valueOf() - a.valueOf()) / (7 * 864e5));
