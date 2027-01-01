import type {
  CalendarEvent,
  CalendarEventConstructorProps,
  CalendarEventPatch,
} from "./model";
import type { EventChangeIntentDetail } from "./events/intents";
import type { EventDB } from "./state";
import { addDays, minutesOfDay, oneDayMs, shiftSpan, utcZeroDate } from "./time";

// Recurring events, see spec.md "Repeating events". A series is stored as one event with a
// `recurrence`; its occurrences are worked out on demand and never stored.

// In getDay() order; the codes are iCalendar's, in lower case
const WEEKDAYS = ["su", "mo", "tu", "we", "th", "fr", "sa"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

interface RecurrenceBase {
  // Repeats every `interval` days, weeks, months or years, counted from the series' start. Left out, 1.
  interval?: number;
  // Last local day an occurrence may start on (inclusive; its time of day is ignored).
  // Left out, the series never ends.
  until?: Date;
  // Number of occurrences, including those in `except`, as iCalendar's COUNT. Instead of `until`.
  count?: number;
  // Local dates ("2027-01-01") it skips, as iCalendar's EXDATE
  except?: string[];
}

export interface DailyRecurrence extends RecurrenceBase {
  freq: "daily";
}

export interface WeeklyRecurrence extends RecurrenceBase {
  freq: "weekly";
  // Days of the week it falls on. Left out, the weekday of the series' start.
  byDay?: Weekday[];
  // First day of the week, "mo" when left out. Decides which days share a week, so it only
  // matters with `byDay` and an interval over 1.
  weekStart?: Weekday;
}

// How a monthly or yearly rule takes its day from the series' start. Left out, by its date.
// "weekday": by its weekday and which one of the month it is, e.g. the 2nd Tuesday.
// "lastWeekday": the last one of its weekday in the month, which the start has to be.
const MONTH_DAYS = ["weekday", "lastWeekday"] as const;
export type MonthDay = (typeof MONTH_DAYS)[number];

// On the day of the month of the series' start. Months without that day are skipped.
export interface MonthlyRecurrence extends RecurrenceBase {
  freq: "monthly";
  by?: MonthDay;
}

// On the day of the series' start, in its month. One on February 29 only falls on leap years.
export interface YearlyRecurrence extends RecurrenceBase {
  freq: "yearly";
  by?: MonthDay;
}

export type Recurrence =
  | DailyRecurrence
  | WeeklyRecurrence
  | MonthlyRecurrence
  | YearlyRecurrence;

const FREQS: Recurrence["freq"][] = ["daily", "weekly", "monthly", "yearly"];

// Identifies an occurrence within its series
export interface SeriesRef {
  id: string; // the stored event
  date: string; // local date the occurrence starts on, "2027-01-01"
}

function checkWeekday(day: Weekday) {
  if (!WEEKDAYS.includes(day)) throw new RangeError(`Invalid recurrence weekday: ${day}`);
}

// Days from weekday a forward to weekday b, 0–6
function weekdayOffset(a: number, b: number) {
  return (b - a + 7) % 7;
}

function shiftWeekday(day: Weekday, days: number) {
  return WEEKDAYS[(((WEEKDAYS.indexOf(day) + days) % 7) + 7) % 7];
}

// A checked and normalised copy, so the db never aliases the caller's object
export function copyRecurrence(recurrence?: Recurrence): Recurrence | undefined {
  if (!recurrence) return undefined;
  const { freq, interval = 1, until, count, except } = recurrence;
  if (!FREQS.includes(freq)) {
    throw new RangeError(`Unsupported recurrence freq: ${freq}`);
  }
  if (!Number.isSafeInteger(interval) || interval < 1) {
    throw new RangeError(`Invalid recurrence interval: ${interval}`);
  }
  const copy: Recurrence = { freq };
  if (interval > 1) copy.interval = interval;
  if (until !== undefined) {
    if (Number.isNaN(until.valueOf())) throw new RangeError("Invalid recurrence until");
    copy.until = new Date(until);
  }
  if (count !== undefined) {
    if (!Number.isSafeInteger(count) || count < 1) {
      throw new RangeError(`Invalid recurrence count: ${count}`);
    }
    if (until !== undefined) throw new RangeError("Recurrence can't have both until and count");
    copy.count = count;
  }
  if (except?.length) {
    for (const date of except) {
      if (!isDateKey(date)) throw new RangeError(`Invalid recurrence except: ${date}`);
    }
    copy.except = [...new Set(except)].sort();
  }
  if (recurrence.freq === "weekly" && copy.freq === "weekly") {
    const { byDay, weekStart = "mo" } = recurrence;
    checkWeekday(weekStart);
    if (byDay) {
      if (!byDay.length) throw new RangeError("Recurrence byDay is empty");
      byDay.forEach(checkWeekday);
      copy.byDay = WEEKDAYS.filter((day) => byDay.includes(day)); // in order, no duplicates
      if (interval > 1 && weekStart !== "mo") copy.weekStart = weekStart;
    }
  } else if ("byDay" in recurrence && recurrence.byDay !== undefined) {
    throw new RangeError("Recurrence byDay needs freq weekly");
  }
  if ("by" in recurrence && recurrence.by !== undefined) {
    if (copy.freq !== "monthly" && copy.freq !== "yearly") {
      throw new RangeError("Recurrence by needs freq monthly or yearly");
    }
    if (!MONTH_DAYS.includes(recurrence.by)) {
      throw new RangeError(`Invalid recurrence by: ${recurrence.by}`);
    }
    copy.by = recurrence.by;
  }
  return copy;
}

// Throws if a series with this rule can't start on `start`
export function checkSeriesStart(recurrence: Recurrence | undefined, start: Date) {
  if (recurrence && monthDay(recurrence) === "lastWeekday" && !inLastWeek(start)) {
    throw new RangeError("Recurrence by lastWeekday needs a start in the last 7 days of its month");
  }
}

function monthDay(recurrence: Recurrence) {
  return "by" in recurrence ? recurrence.by : undefined;
}

// Expects normalised recurrences (copyRecurrence)
export function sameRecurrence(a?: Recurrence, b?: Recurrence) {
  if (!a || !b) return a === b;
  const key = (r: Recurrence) =>
    JSON.stringify([
      r.freq,
      r.interval,
      r.until?.valueOf(),
      r.count,
      r.except,
      r.freq === "weekly" && [r.byDay, r.weekStart],
      monthDay(r),
    ]);
  return key(a) === key(b);
}

// Calendar days from a's local date to b's
function daysBetween(a: Date, b: Date) {
  return Math.round((utcZeroDate(b).valueOf() - utcZeroDate(a).valueOf()) / oneDayMs);
}

function dateKey(date: Date) {
  const pad = (n: number, length = 2) => n.toString().padStart(length, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDateKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// A real date in the exact form of dateKey, so that keys can be compared as strings
function isDateKey(key: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(parseDateKey(key)) === key;
}

export function occurrenceId({ id, date }: SeriesRef) {
  return `${id}@${date}`;
}

// A checked copy of a changed occurrence's `series`
export function copySeriesRef(event: {
  id?: string;
  series?: SeriesRef;
  recurrence?: Recurrence;
}): SeriesRef | undefined {
  if (!event.series) return undefined;
  const { id, date } = event.series;
  if (!isDateKey(date)) throw new RangeError(`Invalid series date: ${date}`);
  if (event.recurrence) throw new RangeError("An occurrence of a series can't have a recurrence");
  if (event.id && event.id !== occurrenceId({ id, date })) {
    throw new RangeError(`The id of a changed occurrence must be ${occurrenceId({ id, date })}`);
  }
  return { id, date };
}

const OCCURRENCE_ID = /^([^]+)@((\d{4})-(\d{2})-(\d{2}))$/;

// The series and date named by an occurrence id. Only the shape is checked: a stored event
// may have an id that looks like this.
export function parseOccurrenceId(id: string): SeriesRef | undefined {
  const match = OCCURRENCE_ID.exec(id);
  return match ? { id: match[1], date: match[2] } : undefined;
}

// The days a series falls on, counted from its start and including those in `except`. Indexes are in order, from 0 for the
// first occurrence.
interface Pattern {
  // Undefined where the rule skips a month that lacks the day
  dayAt(index: number): number | undefined;
  // Index of the last occurrence on or before a day, never a skipped one. Negative if none.
  indexUpTo(day: number): number;
  // Index of the nth occurrence, from 1. Infinity if it is later than a Date can be.
  indexOfNth(n: number): number;
}

// `offsets` (ascending), repeated every `period` days. The first `skip` offsets are earlier in
// the week than the start.
function dayPattern(period: number, offsets = [0], skip = 0): Pattern {
  return {
    dayAt(index) {
      const slot = index + skip;
      return Math.floor(slot / offsets.length) * period + offsets[slot % offsets.length];
    },
    indexUpTo(day) {
      const periods = Math.floor((day - offsets[0]) / period);
      const rest = day - periods * period;
      const reached = offsets.filter((offset) => offset <= rest).length;
      return periods * offsets.length + reached - 1 - skip;
    },
    indexOfNth: (n) => n - 1,
  };
}

// The day of a month that a rule anchored on `anchor` falls on, undefined if the month has none.
// `month` may run past the year's end.
function dayInMonth(anchor: Date, by: MonthDay | undefined, year: number, month: number) {
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weekday = anchor.getDay();
  if (by === "lastWeekday") {
    const lastDay = new Date(Date.UTC(year, month, length)).getUTCDay();
    return length - weekdayOffset(weekday, lastDay);
  }
  let day = anchor.getDate();
  if (by === "weekday") {
    const firstDay = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const week = Math.floor((day - 1) / 7);
    day = 1 + weekdayOffset(firstDay, weekday) + week * 7;
  }
  return day <= length ? day : undefined;
}

// Whether a date is the last of its weekday in its month
function inLastWeek(date: Date) {
  return date.getMonth() !== addDays(date, 7).getMonth();
}

// The start's day of the month (see MonthDay), every `interval` months. Always worked out from
// the start, so a short month doesn't change the ones after it.
function monthPattern(start: Date, interval: number, by?: MonthDay): Pattern {
  const first = utcZeroDate(start);
  const dayAt = (index: number) => {
    const year = first.getUTCFullYear();
    const month = first.getUTCMonth() + index * interval;
    const day = dayInMonth(start, by, year, month);
    if (day === undefined) return undefined;
    return Math.round((Date.UTC(year, month, day) - first.valueOf()) / oneDayMs);
  };
  return {
    dayAt,
    indexUpTo(day) {
      const date = new Date(first.valueOf() + day * oneDayMs);
      const months =
        (date.getUTCFullYear() - first.getUTCFullYear()) * 12 +
        date.getUTCMonth() -
        first.getUTCMonth();
      let index = Math.floor(months / interval);
      while (index >= 0 && !((dayAt(index) ?? Infinity) <= day)) index--;
      return index;
    },
    indexOfNth(n) {
      // Every month has these days, so no index is skipped
      if (by === "lastWeekday" || start.getDate() <= 28) return n - 1;
      let index = 0; // the start itself
      for (let found = 1; found < n; ) {
        index++;
        const month = first.getUTCMonth() + index * interval;
        if (Number.isNaN(Date.UTC(first.getUTCFullYear(), month))) return Infinity;
        if (dayAt(index) !== undefined) found++;
      }
      return index;
    },
  };
}

// Months between occurrences of a monthly or yearly rule, undefined for the others
function monthInterval({ freq, interval = 1 }: Recurrence) {
  if (freq === "monthly") return interval;
  return freq === "yearly" ? interval * 12 : undefined;
}

function patternOf({ start, recurrence }: CalendarEvent): Pattern {
  const interval = recurrence?.interval ?? 1;
  const months = recurrence && monthInterval(recurrence);
  if (months) return monthPattern(start, months, monthDay(recurrence));
  if (recurrence?.freq !== "weekly") return dayPattern(interval);
  const period = interval * 7;
  const { byDay, weekStart = "mo" } = recurrence;
  if (!byDay) return dayPattern(period);
  const first = WEEKDAYS.indexOf(weekStart);
  const startOffset = weekdayOffset(first, start.getDay());
  const offsets = byDay
    .map((day) => weekdayOffset(first, WEEKDAYS.indexOf(day)) - startOffset)
    .sort((a, b) => a - b);
  return dayPattern(period, offsets, offsets.filter((offset) => offset < 0).length);
}

function isSkipped({ recurrence }: CalendarEvent, date: string) {
  return recurrence?.except?.includes(date) ?? false;
}

// Index of the last occurrence, even if in `except`: Infinity if endless, negative if there are none
function lastIndex(series: CalendarEvent, pattern: Pattern) {
  const { until, count } = series.recurrence ?? {};
  if (count) return pattern.indexOfNth(count);
  return until ? pattern.indexUpTo(daysBetween(series.start, until)) : Infinity;
}

// Same wall-clock start as the series, `days` on
function occurrenceSpan(series: CalendarEvent, days: number) {
  // On the first day it is exactly the stored event: re-resolving its wall clock could move
  // a start in the repeated hour of a 25h day
  if (days === 0) return { start: new Date(series.start), end: new Date(series.end) };
  return shiftSpan(series, { days, minutes: 0 });
}

function occurrenceAt(series: CalendarEvent, days: number): CalendarEvent {
  const span = occurrenceSpan(series, days);
  const date = dateKey(span.start);
  // Keeps the prototype and extra fields of CalendarEvent subclasses
  return Object.assign(Object.create(Object.getPrototypeOf(series)), series, span, {
    id: occurrenceId({ id: series.id, date }),
    recurrence: undefined,
    series: { id: series.id, date },
  });
}

// End of the last occurrence in ms, even if in `except`. Infinity for an endless series
export function seriesEnd(series: CalendarEvent) {
  const pattern = patternOf(series);
  const last = lastIndex(series, pattern);
  if (last === Infinity) return Infinity;
  const end = occurrenceSpan(series, last < 0 ? 0 : pattern.dayAt(last)!).end.valueOf();
  return Number.isNaN(end) ? Infinity : end; // a `count` may run past the last possible Date
}

// Occurrences intersecting [from, to), in order. Costs the same however old the series is.
export function occurrencesBetween(series: CalendarEvent, from: Date, to: Date) {
  const found: CalendarEvent[] = [];
  const pattern = patternOf(series);
  // Reach back far enough for occurrences that started earlier and run into the range
  const length = Math.max(0, daysBetween(series.start, series.end)) + 1;
  const reach = daysBetween(series.start, from) - length;
  const first = Math.max(0, pattern.indexUpTo(reach - 1) + 1);
  const last = Math.min(
    lastIndex(series, pattern),
    pattern.indexUpTo(daysBetween(series.start, to)),
  );
  for (let index = first; index <= last; index++) {
    const days = pattern.dayAt(index);
    if (days === undefined) continue;
    const { start, end } = occurrenceSpan(series, days);
    if (isSkipped(series, dateKey(start))) continue;
    // Zero-length events still occupy their start
    if (start < to && Math.max(end.valueOf(), start.valueOf() + 1) > from.valueOf()) {
      found.push(occurrenceAt(series, days));
    }
  }
  return found;
}

// The occurrence starting on a local date ("2027-01-01"), if the series has one
export function occurrenceOn(series: CalendarEvent, date: string) {
  if (isSkipped(series, date)) return undefined;
  const days = daysBetween(series.start, parseDateKey(date));
  const pattern = patternOf(series);
  const index = pattern.indexUpTo(days);
  if (!(index >= 0 && index <= lastIndex(series, pattern))) return undefined;
  if (pattern.dayAt(index) !== days) return undefined;
  const occurrence = occurrenceAt(series, days);
  return occurrence.series?.date === date ? occurrence : undefined; // e.g. not for Feb 31
}

export function firstOccurrence(series: CalendarEvent) {
  const pattern = patternOf(series);
  const last = lastIndex(series, pattern);
  // Ends even for an endless series, as `except` is finite
  for (let index = 0; index <= last; index++) {
    const days = pattern.dayAt(index);
    if (days === undefined) continue;
    const occurrence = occurrenceAt(series, days);
    if (!isSkipped(series, occurrence.series!.date)) return occurrence;
  }
  return undefined;
}

// Where an occurrence's date goes when its series moves. Undefined if it has none.
type MoveDate = (date: string) => string | undefined;

// The same daily or weekly rule `days` later: every occurrence moves by exactly that much
function shiftRecurrence(recurrence: Recurrence, days: number): Recurrence {
  const next = { ...recurrence };
  if (next.until) next.until = addDays(next.until, days);
  next.except = next.except?.map((date) => dateKey(addDays(parseDateKey(date), days)));
  if (next.freq === "weekly" && next.byDay) {
    next.byDay = next.byDay.map((day) => shiftWeekday(day, days));
    // The week moves too, so days that shared one still do
    next.weekStart = shiftWeekday(next.weekStart ?? "mo", days);
  }
  return copyRecurrence(next)!;
}

// A monthly or yearly series after one of its occurrences moved to another day. Months differ in
// length, so it can't move by a number of days: it takes the new day of the month (or weekday
// and week, with `by`), and moves by as many months as the occurrence did.
function moveByMonths(series: CalendarEvent, interval: number, from: Date, to: Date) {
  const recurrence = { ...series.recurrence! };
  // The last weekday stays the last while dropped on one, or else counts from the first
  if (monthDay(recurrence) === "lastWeekday" && !inLastWeek(to)) {
    (recurrence as MonthlyRecurrence | YearlyRecurrence).by = "weekday";
  }
  const by = monthDay(recurrence);
  const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  const dayIn = (date: Date, offset: number) =>
    dayInMonth(to, by, date.getFullYear(), date.getMonth() + offset);
  // The start has to have the new day, so pass over months that don't. `to` is in one that
  // does, which ends the search.
  let offset = months;
  let day = dayIn(series.start, offset);
  while (day === undefined) day = dayIn(series.start, (offset += interval));
  const start = new Date(series.start);
  start.setFullYear(start.getFullYear(), start.getMonth() + offset, day);
  const pattern = patternOf(series);
  // Dates the series didn't fall on go nowhere, or they could skip one that it now does
  const moveDate: MoveDate = (key) => {
    const date = parseDateKey(key);
    const days = daysBetween(series.start, date);
    const index = pattern.indexUpTo(days);
    const newDay = dayIn(date, months);
    if (index < 0 || pattern.dayAt(index) !== days || newDay === undefined) return undefined;
    return dateKey(new Date(date.getFullYear(), date.getMonth() + months, newDay));
  };
  recurrence.except = recurrence.except?.flatMap((date) => moveDate(date) ?? []);
  if (recurrence.until) {
    // Ends in the month the last occurrence moved to
    const last = addDays(series.start, pattern.dayAt(lastIndex(series, pattern))!);
    const year = last.getFullYear();
    const month = last.getMonth() + months;
    const lastDay = dayIn(last, months);
    recurrence.until =
      lastDay === undefined ? new Date(year, month + 1, 0) : new Date(year, month, lastDay);
  }
  return { start, recurrence: copyRecurrence(recurrence)!, moveDate };
}

// Applies an occurrence's new times to its whole series. `occurrence` is as the series has it,
// before any change of its own.
function seriesPatch(
  series: CalendarEvent,
  occurrence: CalendarEvent,
  patch: CalendarEventPatch,
): { patch: CalendarEventPatch; moveDate: MoveDate } {
  if (!patch.start && !patch.end) return { patch, moveDate: (date) => date };
  const from = patch.start ?? occurrence.start;
  const to = patch.end ?? occurrence.end;
  const allDay = patch.allDay ?? series.allDay;
  const days = daysBetween(occurrence.start, from);
  const minutes = minutesOfDay(from) - minutesOfDay(occurrence.start);
  const interval = series.recurrence && monthInterval(series.recurrence);
  const byMonths =
    days && interval && !("recurrence" in patch)
      ? moveByMonths(series, interval, occurrence.start, from)
      : undefined;
  const start = byMonths?.start ?? new Date(series.start);
  if (days && !byMonths) start.setDate(start.getDate() + days);
  if (minutes) start.setMinutes(start.getMinutes() + minutes);
  const end = allDay
    ? addDays(start, daysBetween(from, to))
    : new Date(start.valueOf() + to.valueOf() - from.valueOf());
  const next: CalendarEventPatch = { ...patch, start, end };
  // The days and end of the series move with it, so it keeps every occurrence
  if (days && series.recurrence && !("recurrence" in patch)) {
    const recurrence = byMonths?.recurrence ?? shiftRecurrence(series.recurrence, days);
    if (!sameRecurrence(recurrence, series.recurrence)) next.recurrence = recurrence;
  }
  const moveDate: MoveDate = (date) =>
    "recurrence" in patch ? date : dateKey(addDays(parseDateKey(date), days));
  return { patch: next, moveDate: byMonths?.moveDate ?? moveDate };
}

function sameSpan(a: CalendarEvent, b: CalendarEvent) {
  return (
    a.allDay === b.allDay &&
    a.start.valueOf() === b.start.valueOf() &&
    a.end.valueOf() === b.end.valueOf()
  );
}

// What becomes of a series' changed occurrences when `edit` is applied to all of it. They move
// with the occurrences they replace. One still at its occurrence's time takes the new time, as
// does the edited one, whose time the series took. The others keep their time of day.
function changedOccurrenceChanges(
  changed: CalendarEvent[],
  series: CalendarEvent,
  edit: EventChangeIntentDetail["changes"][number],
  seriesPatch: CalendarEventPatch,
  moveDate: MoveDate,
) {
  const next: CalendarEvent = Object.assign(
    Object.create(Object.getPrototypeOf(series)),
    series,
    seriesPatch,
  );
  const { start, end, allDay, recurrence, series: _, ...fields } = edit.patch;
  const changes: EventChangeIntentDetail["changes"] = [];
  let later = false;
  for (const event of changed) {
    const from = event.series!.date;
    const date = moveDate(from);
    if (date === undefined) continue; // hidden from now on
    const patch: CalendarEventPatch = { ...fields };
    if (date !== from) patch.series = { id: series.id, date };
    if (date > from) later = true;
    if (start || end) {
      const before = occurrenceOn(series, from);
      const after = occurrenceOn(next, date);
      if (before && after && (event.id === edit.id || sameSpan(event, before))) {
        patch.start = after.start;
        patch.end = after.end;
        patch.allDay = after.allDay;
      } else if (date !== from) {
        const days = daysBetween(parseDateKey(from), parseDateKey(date));
        Object.assign(patch, shiftSpan(event, { days, minutes: 0 }));
      }
    }
    if (Object.keys(patch).length) changes.push({ id: event.id, source: event.source, patch });
  }
  // Each has to leave its date before the next one takes it
  return later ? changes.reverse() : changes;
}

// Turns the changes of a change intent into changes to stored events, applying an edit of one
// occurrence to its whole series. Other events pass through. When several occurrences of a
// series changed together (a multi-selection drag), the first stands for all of them. Includes
// changes to the series' changed occurrences; apply them in order.
export function wholeSeriesChanges(
  db: EventDB,
  changes: EventChangeIntentDetail["changes"],
): EventChangeIntentDetail["changes"] {
  const seen = new Set<string>();
  const result: EventChangeIntentDetail["changes"] = [];
  for (const change of changes) {
    if (!change.series) {
      result.push(change);
      continue;
    }
    const { id } = change.series;
    const series = db.get(id);
    const event = db.get(change.id);
    const occurrence = series?.recurrence && occurrenceOn(series, change.series.date);
    if (seen.has(id) || !series || !event || !occurrence) continue;
    seen.add(id);
    // A changed occurrence brings its own times, so the series ends up where it was dropped
    const edit = { ...change.patch };
    if (edit.start || edit.end) {
      edit.start ??= event.start;
      edit.end ??= event.end;
      if (event.allDay !== series.allDay) edit.allDay ??= event.allDay;
    }
    const { patch, moveDate } = seriesPatch(series, occurrence, edit);
    result.push({ id, source: change.source, patch });
    const changed = db.changedOccurrences(id);
    if (changed.length) {
      result.push(...changedOccurrenceChanges(changed, series, change, patch, moveDate));
    }
  }
  return result;
}

// The events of a change intent with its changes applied, to upsert. An occurrence of a series
// becomes a changed occurrence: a stored event that replaces it, leaving the rest as they are.
export function changeOccurrences(
  db: EventDB,
  changes: EventChangeIntentDetail["changes"],
): CalendarEventConstructorProps[] {
  return changes.flatMap(({ id, patch }) => {
    const event = db.get(id);
    if (!event) return [];
    // Like EventDB.update, undefined fields change nothing
    const fields = Object.entries(patch).filter(([, value]) => value !== undefined);
    return { ...event.toJSON(), ...Object.fromEntries(fields) };
  });
}

// Changes to stored events that remove single occurrences from their series, e.g. the `events`
// of a delete intent. Refs to events that aren't occurrences are ignored.
export function skipOccurrences(
  db: EventDB,
  refs: { series?: SeriesRef }[],
): { id: string; patch: CalendarEventPatch }[] {
  const dates = new Map<string, string[]>();
  for (const { series } of refs) {
    if (series) dates.set(series.id, [...(dates.get(series.id) ?? []), series.date]);
  }
  return [...dates].flatMap(([id, skipped]) => {
    const recurrence = db.get(id)?.recurrence;
    if (!recurrence) return [];
    const except = [...(recurrence.except ?? []), ...skipped];
    return { id, patch: { recurrence: copyRecurrence({ ...recurrence, except }) } };
  });
}
