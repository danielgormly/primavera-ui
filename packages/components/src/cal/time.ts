export const oneDayMs = 864e5;

// Local midnight of the Monday on or before the given date
export const getStartOfWeek = (date: Date) => {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday);
};

// UTC midnight timestamp carrying the local date of the start of the week
export const getStartOfWeekUTC = (date: Date) => {
  return utcZeroDate(getStartOfWeek(date)).valueOf();
};

// Warning: this is the UTC date midnight (i.e. the 0th millisecond of the day, of the UTC moment of the day)
export function utcMidnight(date: Date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function utcZeroDate(date: Date) {
  return new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
}

export function isTodayUTC(utcDate: Date) {
  const today = new Date();
  const date = today.getDate();
  const month = today.getMonth();
  const year = today.getFullYear();
  return (
    utcDate.getUTCDate() === date &&
    utcDate.getUTCMonth() === month &&
    utcDate.getUTCFullYear() === year
  );
}

export function validateUTCMidnight(date: Date) {
  if (date.valueOf() % oneDayMs !== 0) {
    throw new Error("localZeroDate expects 0:00:00 timestamp");
  }
  return true;
}

// Returns same date as provided UTC/GMT time, but moves to 00:00 in local time
// This is useful for translating to calendar space to user local time
export function localZeroDate(date: Date) {
  validateUTCMidnight(date); // throw if not valid UTC midnight timestamp
  const newDate = new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    0,
    0,
    0,
    0,
  );
  return newDate;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const getDateUTC = (date: Date, month = false) => {
  const days = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const day = days[date.getUTCDay()];
  const dateMonth = date.getUTCDate();
  const str = `${day} ${dateMonth.toString().padStart(2, "0")}`;
  if (month) {
    return `${str} ${MONTHS[date.getUTCMonth()]}`;
  }
  return str;
};

export const getDate = (date: Date) => {
  const days = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const day = days[date.getDay()];
  const dateMonth = date.getDate();
  return `${day} ${dateMonth.toString().padStart(2, "0")} ${MONTHS[date.getMonth()]}`;
};

const relativeDay = (dateVal: number, relativeDays: number) => {
  return new Date(dateVal + relativeDays * oneDayMs);
};

export const getDateArray = (startDate: number, dayCount: number): Date[] => {
  let arr: Date[] = [];
  for (let i = 0; i < dayCount; i++) {
    arr.push(relativeDay(startDate, i));
  }
  return arr;
};

// Expects a UTC midnight date (as used for day columns)
export function isWeekend(date: Date) {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export class DayRange {
  start: Date;
  days: number;
  constructor(start: Date, days: number) {
    this.start = start;
    this.days = days;
  }
  get end() {
    return new Date(this.start.valueOf() + oneDayMs * this.days);
  }
  buffer(days: number = 3) {
    this.start = new Date(this.start.valueOf() - oneDayMs * days);
    this.days = this.days + days;
    return this;
  }
  get localStart() {
    return localZeroDate(this.start);
  }
  get localEnd() {
    return localZeroDate(this.end);
  }
}

export function localMidnight(date: Date) {
  const newDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  newDate.setMilliseconds(0);
  newDate.setMinutes(0);
  newDate.setHours(0);
  return newDate.valueOf();
}

export function addDays(date: Date, i: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + i);
  return next;
}

export function addDaysNumber(number: number, i: number) {
  return addDays(new Date(number), i).valueOf();
}

const pad2 = (n: number) => n.toString().padStart(2, "0");

// "14:30" / "2:30pm" ("2pm" on the hour)
export function getTime(dateNum: number, hour12 = false) {
  const date = new Date(dateNum);
  const hours = date.getHours();
  const minutes = date.getMinutes();
  if (!hour12) return `${pad2(hours)}:${pad2(minutes)}`;
  const mins = minutes ? `:${pad2(minutes)}` : "";
  return `${hours % 12 || 12}${mins}${hours < 12 ? "am" : "pm"}`;
}

// "08:00–10:00" / "8–10am" (en dash). In 12hr the start drops a meridiem it shares with the
// end, unless the range is long enough for that to be ambiguous.
export function getTimeRange(start: number, end: number, hour12 = false) {
  const from = getTime(start, hour12);
  const to = getTime(end, hour12);
  if (!hour12) return `${from}–${to}`;
  const sameHalf =
    new Date(start).getHours() < 12 === new Date(end).getHours() < 12;
  const short = end - start < oneDayMs / 2;
  return sameHalf && short ? `${from.slice(0, -2)}–${to}` : `${from}–${to}`;
}

// Hour column label for the line at `hour` (1–24) e.g. "13:00" / "1pm"
export function getHourLabel(hour: number, hour12 = false) {
  if (!hour12) return `${pad2(hour)}:00`;
  return `${hour % 12 || 12}${hour % 24 < 12 ? "am" : "pm"}`;
}

// Short name of the local time zone at the given moment e.g. "AEST"
// (locales without an abbreviation for the zone get an offset e.g. "GMT+10")
export function getTimeZoneName(date: Date = new Date()) {
  const part = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName");
  return part?.value ?? "";
}

export function ddmm(dateNum: number) {
  const date = new Date(dateNum);
  return `${date.getDate().toString().padStart(2, "0")}/${(date.getMonth() + 1).toString().padStart(2, "0")}`;
}

export function timeToY(date: Date, hourPx: number) {
  const hours = date.getHours() * hourPx;
  const min = (date.getMinutes() * hourPx) / 60;
  return hours + min;
}

// Grid y of a moment within the local day ending at dayEnd (the next local midnight, which
// is the bottom of the grid). The grid is laid out in wall-clock hours, so on 23/25h DST days
// positions follow the hour labels rather than elapsed time.
export function gridY(time: number, dayEnd: number, hourPx: number) {
  return time >= dayEnd ? 24 * hourPx : timeToY(new Date(time), hourPx);
}

// Wall-clock minutes past local midnight
export function minutesOfDay(date: Date) {
  return date.getHours() * 60 + date.getMinutes();
}

// The local date `days` after `date`, at `minutes` past its midnight on the wall clock.
// Minutes outside 0–1440 roll into neighbouring days; times skipped by DST move forward.
export function atLocalMinutes(date: Date, days: number, minutes: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, minutes);
}
