import type { CalendarEvent, CalendarEventPatch } from "./model";
import type { EventChangeIntentDetail } from "./events/intents";
import type { EventDB } from "./state";
import { addDays, minutesOfDay, oneDayMs, shiftSpan, utcZeroDate } from "./time";

// Recurring events, see spec.md "Repeating events". A series is stored as one event with a
// `recurrence`; its occurrences are worked out on demand and never stored.

export interface Recurrence {
  freq: "daily";
  // Last local day an occurrence may start on (inclusive; its time of day is ignored).
  // Left out, the series never ends.
  until?: Date;
}

// Identifies an occurrence within its series
export interface SeriesRef {
  id: string; // the stored event
  date: string; // local date the occurrence starts on, "2027-01-01"
}

// A checked copy, so the db never aliases the caller's object
export function copyRecurrence(recurrence?: Recurrence): Recurrence | undefined {
  if (!recurrence) return undefined;
  const { freq, until } = recurrence;
  if (freq !== "daily") throw new RangeError(`Unsupported recurrence freq: ${freq}`);
  if (until === undefined) return { freq };
  if (Number.isNaN(until.valueOf())) throw new RangeError("Invalid recurrence until");
  return { freq, until: new Date(until) };
}

export function sameRecurrence(a?: Recurrence, b?: Recurrence) {
  if (!a || !b) return a === b;
  return a.freq === b.freq && a.until?.valueOf() === b.until?.valueOf();
}

// Calendar days from a's local date to b's
function daysBetween(a: Date, b: Date) {
  return Math.round((utcZeroDate(b).valueOf() - utcZeroDate(a).valueOf()) / oneDayMs);
}

function dateKey(date: Date) {
  const pad = (n: number, length = 2) => n.toString().padStart(length, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const OCCURRENCE_ID = /^([^]+)@((\d{4})-(\d{2})-(\d{2}))$/;

// The series and date named by an occurrence id. Only the shape is checked: a stored event
// may have an id that looks like this.
export function parseOccurrenceId(id: string): SeriesRef | undefined {
  const match = OCCURRENCE_ID.exec(id);
  return match ? { id: match[1], date: match[2] } : undefined;
}

// Index of the last occurrence: Infinity without `until`, negative if it precedes the start
function lastIndex(series: CalendarEvent) {
  const until = series.recurrence?.until;
  return until ? daysBetween(series.start, until) : Infinity;
}

// Same wall-clock start as the series, `index` days on
function occurrenceSpan(series: CalendarEvent, index: number) {
  // The first is exactly the stored event: re-resolving its wall clock could move a start
  // in the repeated hour of a 25h day
  if (index === 0) return { start: new Date(series.start), end: new Date(series.end) };
  return shiftSpan(series, { days: index, minutes: 0 });
}

function occurrenceAt(series: CalendarEvent, index: number): CalendarEvent {
  const span = occurrenceSpan(series, index);
  const date = dateKey(span.start);
  // Keeps the prototype and extra fields of CalendarEvent subclasses
  return Object.assign(Object.create(Object.getPrototypeOf(series)), series, span, {
    id: `${series.id}@${date}`,
    recurrence: undefined,
    series: { id: series.id, date },
  });
}

// End of the last occurrence in ms, Infinity for an endless series
export function seriesEnd(series: CalendarEvent) {
  const last = lastIndex(series);
  if (last === Infinity) return Infinity;
  return occurrenceSpan(series, Math.max(0, last)).end.valueOf();
}

// Occurrences intersecting [from, to), in order. Costs the same however old the series is.
export function occurrencesBetween(series: CalendarEvent, from: Date, to: Date) {
  const found: CalendarEvent[] = [];
  // Reach back far enough for occurrences that started earlier and run into the range
  const length = Math.max(0, daysBetween(series.start, series.end)) + 1;
  const first = Math.max(0, daysBetween(series.start, from) - length);
  const last = Math.min(lastIndex(series), daysBetween(series.start, to));
  for (let index = first; index <= last; index++) {
    const { start, end } = occurrenceSpan(series, index);
    // Zero-length events still occupy their start
    if (start < to && Math.max(end.valueOf(), start.valueOf() + 1) > from.valueOf()) {
      found.push(occurrenceAt(series, index));
    }
  }
  return found;
}

// The occurrence starting on a local date ("2027-01-01"), if the series has one
export function occurrenceOn(series: CalendarEvent, date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const index = daysBetween(series.start, new Date(year, month - 1, day));
  if (!(index >= 0 && index <= lastIndex(series))) return undefined;
  const occurrence = occurrenceAt(series, index);
  return occurrence.series?.date === date ? occurrence : undefined; // e.g. not for Feb 31
}

export function firstOccurrence(series: CalendarEvent) {
  return lastIndex(series) >= 0 ? occurrenceAt(series, 0) : undefined;
}

// Applies an occurrence's new times to its whole series
function seriesPatch(
  series: CalendarEvent,
  occurrence: CalendarEvent,
  patch: CalendarEventPatch,
): CalendarEventPatch {
  if (!patch.start && !patch.end) return patch;
  const from = patch.start ?? occurrence.start;
  const to = patch.end ?? occurrence.end;
  const allDay = patch.allDay ?? series.allDay;
  const days = daysBetween(occurrence.start, from);
  const minutes = minutesOfDay(from) - minutesOfDay(occurrence.start);
  const start = new Date(series.start);
  if (days) start.setDate(start.getDate() + days);
  if (minutes) start.setMinutes(start.getMinutes() + minutes);
  const end = allDay
    ? addDays(start, daysBetween(from, to))
    : new Date(start.valueOf() + to.valueOf() - from.valueOf());
  const next: CalendarEventPatch = { ...patch, start, end };
  // The end of the series moves with it, so it keeps every occurrence
  const until = series.recurrence?.until;
  if (days && until && !("recurrence" in patch)) {
    next.recurrence = { ...series.recurrence!, until: addDays(until, days) };
  }
  return next;
}

// Turns the changes of a change intent into changes to stored events, applying an edit of one
// occurrence to its whole series. Other events pass through. When several occurrences of a
// series changed together (a multi-selection drag), the first stands for all of them.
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
    const occurrence = db.get(change.id);
    if (seen.has(id) || !series || !occurrence) continue;
    seen.add(id);
    result.push({ id, source: change.source, patch: seriesPatch(series, occurrence, change.patch) });
  }
  return result;
}
