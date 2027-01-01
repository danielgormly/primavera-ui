import {
  CalendarEvent,
  CalendarEventConstructorProps,
  CalendarEventPatch,
} from "./model";
import {
  checkSeriesStart,
  copyRecurrence,
  copySeriesRef,
  occurrenceOn,
  occurrencesBetween,
  occurrenceId,
  parseOccurrenceId,
  type Recurrence,
  sameRecurrence,
  seriesEnd,
  type SeriesRef,
} from "./recurrence";
import IntervalTree from "@flatten-js/interval-tree";

type Range = [number, number];

// Emitted once per mutation (or once per outermost batch)
export interface EventDBChange {
  // Half-open [start, end) ms spans whose rendering may have changed: both where
  // changed events were and where they are now. An endless series' span ends at Infinity.
  ranges: Range[];
  ids: string[]; // created or updated (excludes deleted)
  deleted: string[];
}

export type EventDBListener = (change: EventDBChange) => void;

const FIELDS = [
  "source",
  "title",
  "start",
  "end",
  "allDay",
  "color",
  "done",
  "recurrence",
  "series",
] as const;

function same(field: (typeof FIELDS)[number], a: unknown, b: unknown) {
  if (field === "recurrence") return sameRecurrence(a as Recurrence, b as Recurrence);
  if (field === "series") {
    const [x, y] = [a, b] as (SeriesRef | undefined)[];
    return x?.id === y?.id && x?.date === y?.date;
  }
  if (a instanceof Date && b instanceof Date) return a.valueOf() === b.valueOf();
  return a === b;
}

function endOf(event: CalendarEvent) {
  return event.recurrence ? seriesEnd(event) : event.end.valueOf();
}

// Span an event occupies on screen (a series: first occurrence to last); zero-length events
// still occupy their start
function spanOf(event: CalendarEvent): Range {
  const start = event.start.valueOf();
  return [start, Math.max(start + 1, endOf(event))];
}

// In-memory event index the calendar renders from. Mutations are idempotent: writing
// values an event already has is a no-op and notifies nobody, so a store (Loro, a sync
// engine, a Google Calendar adapter) can replay its state into the db freely.
// Events are owned by the db: change them via update/upsert, not by mutating in place.
// A series is one stored event, indexed by its whole span. Its occurrences are derived when
// read, and can't be written: update/delete ignore their ids. A changed occurrence is a stored
// event with `series`, which replaces the derived one. It is hidden while its series isn't
// stored or doesn't fall on its date, so the two can be written in any order.
export class EventDB {
  idMap = new Map<string, CalendarEvent>();
  tree = new IntervalTree<string>();
  ready = false; // Currently manually controlled
  // Tree key per id, so re-indexing never depends on the event's current fields
  private indexed = new Map<string, Range>();
  // Ids of stored changed occurrences by series id
  private changed = new Map<string, Set<string>>();
  private listeners = new Set<EventDBListener>();
  private batchDepth = 0;
  private pending: {
    ranges: Range[];
    ids: Set<string>;
    deleted: Set<string>;
  } | null = null;
  constructor() {}
  get size() {
    return this.idMap.size;
  }
  // A stored event (for a series, the series itself), or an occurrence by its id
  get(id: string): CalendarEvent | undefined {
    const event = this.idMap.get(id);
    if (event) return this.hidden(event) ? undefined : event;
    const ref = parseOccurrenceId(id);
    const series = ref && this.idMap.get(ref.id);
    return series?.recurrence ? occurrenceOn(series, ref!.date) : undefined;
  }
  has(id: string) {
    return this.get(id) !== undefined;
  }
  // The stored changed occurrences of a series by date, including hidden ones
  changedOccurrences(seriesId: string): CalendarEvent[] {
    return [...(this.changed.get(seriesId) ?? [])].sort().map((id) => this.idMap.get(id)!);
  }
  // Notified after each mutation, or once at the end of a batch. Returns unsubscribe.
  subscribe(listener: EventDBListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  // Groups mutations into a single change notification. Nestable.
  batch(fn: () => void) {
    this.batchDepth++;
    try {
      fn();
    } finally {
      this.batchDepth--;
      if (this.batchDepth === 0) this.flush();
    }
  }
  // Creates events, or replaces the fields of existing ones with the same id.
  // CalendarEvent instances (incl. subclasses) are stored as-is when new.
  upsert(
    input:
      | CalendarEventConstructorProps
      | CalendarEvent
      | (CalendarEventConstructorProps | CalendarEvent)[],
  ) {
    const inputs = Array.isArray(input) ? input : [input];
    this.batch(() => {
      for (const props of inputs) this.upsertOne(props);
    });
  }
  // Applies a partial patch; undefined fields are ignored. Returns whether anything changed.
  update(id: string, patch: CalendarEventPatch) {
    const event = this.idMap.get(id);
    if (!event) return false;
    if (patch.series && !same("series", event.series, patch.series)) {
      this.redate(event, patch);
      return true;
    }
    let changed = false;
    this.batch(() => {
      changed = this.applyPatch(event, patch, false);
    });
    return changed;
  }
  // Deleting unknown ids is a no-op. Deleting a series also deletes its changed occurrences;
  // deleting one of those brings back the occurrence it replaced.
  delete(ids: string | string[]) {
    const list = Array.isArray(ids) ? ids : [ids];
    this.batch(() => {
      for (const id of list) {
        const event = this.idMap.get(id);
        if (!event) continue;
        for (const { id } of this.changedOccurrences(event.id)) this.remove(id);
        this.remove(id);
      }
    });
  }
  clear() {
    this.delete([...this.idMap.keys()]);
  }
  /** @deprecated use upsert */
  loadEvents(sEvents: CalendarEventConstructorProps[]) {
    this.upsert(sEvents);
  }
  // Events intersecting startDate (inclusive) to endDate (exclusive), by start. Series are
  // replaced by their occurrences in the range.
  getEvents(startDate: Date, endDate: Date) {
    const range: Range = [startDate.valueOf(), endDate.valueOf() - 1];
    const ids = this.tree.search(range);
    const arr: CalendarEvent[] = [];
    let recurring = false;
    ids.forEach((id) => {
      const event = this.idMap.get(id);
      if (!event || this.hidden(event)) return;
      if (event.recurrence) {
        recurring = true;
        for (const occurrence of occurrencesBetween(event, startDate, endDate)) {
          if (!this.idMap.has(occurrence.id)) arr.push(occurrence);
        }
      } else arr.push(event);
    });
    // The tree orders a series by its first occurrence, but layout needs chronological order
    if (recurring) {
      arr.sort(
        (a, b) => a.start.valueOf() - b.start.valueOf() || a.end.valueOf() - b.end.valueOf(),
      );
    }
    return arr;
  }
  // The occurrence a changed one replaces, if its series has it
  private replaced({ series: ref }: CalendarEvent) {
    const series = ref && this.idMap.get(ref.id);
    return series?.recurrence ? occurrenceOn(series, ref!.date) : undefined;
  }
  private hidden(event: CalendarEvent) {
    return !!event.series && !this.replaced(event);
  }
  private remove(id: string) {
    const event = this.idMap.get(id);
    if (!event) return;
    this.recordEvent(event, true);
    this.unindex(id);
    this.unlink(event);
    this.idMap.delete(id);
  }
  private link({ id, series }: CalendarEvent) {
    if (!series) return;
    const ids = this.changed.get(series.id);
    if (ids) ids.add(id);
    else this.changed.set(series.id, new Set([id]));
  }
  private unlink({ id, series }: CalendarEvent) {
    const ids = series && this.changed.get(series.id);
    if (ids?.delete(id) && !ids.size) this.changed.delete(series!.id);
  }
  // Moves a changed occurrence to another date of its series, along with the rest of a patch
  private redate(event: CalendarEvent, patch: CalendarEventPatch) {
    const ref = patch.series!;
    if (event.series?.id !== ref.id) {
      throw new RangeError("Only a changed occurrence can get another series date");
    }
    const id = occurrenceId(ref);
    const series = copySeriesRef({ id, series: ref, recurrence: patch.recurrence });
    const next: CalendarEvent = Object.assign(
      Object.create(Object.getPrototypeOf(event)),
      event,
      { id, series },
    );
    this.batch(() => {
      this.remove(event.id);
      this.remove(id);
      this.insert(next);
      this.applyPatch(next, { ...patch, series }, false);
    });
  }
  private insert(event: CalendarEvent) {
    this.idMap.set(event.id, event);
    this.index(event);
    this.link(event);
    this.recordEvent(event);
  }
  private upsertOne(props: CalendarEventConstructorProps | CalendarEvent) {
    // A changed occurrence may leave out its id, which follows from its series
    const id = props.id || (props.series && occurrenceId(props.series));
    const existing = id ? this.idMap.get(id) : undefined;
    if (!existing) {
      const event =
        props instanceof CalendarEvent ? props : new CalendarEvent(props);
      this.insert(event);
      return;
    }
    // Normalise through the constructor so omitted fields get their defaults
    const next =
      props instanceof CalendarEvent ? props : new CalendarEvent(props);
    const patch: CalendarEventPatch = {};
    for (const field of FIELDS) {
      (patch as Record<string, unknown>)[field] = next[field];
    }
    this.applyPatch(existing, patch, true);
  }
  // `full` also applies undefined values (an upsert replaces the whole event)
  private applyPatch(
    event: CalendarEvent,
    patch: CalendarEventPatch,
    full: boolean,
  ) {
    // These throw before anything changes
    const recurrence = copyRecurrence(patch.recurrence);
    checkSeriesStart(recurrence ?? (full ? undefined : event.recurrence), patch.start ?? event.start);
    const series = copySeriesRef({
      id: event.id,
      series: patch.series ?? (full ? undefined : event.series),
      recurrence,
    });
    const before = spanOf(event);
    let changed = false;
    let moved = false;
    for (const field of FIELDS) {
      if (!(field in patch)) continue;
      let value: unknown = patch[field];
      if (field === "recurrence") value = recurrence;
      if (field === "series") value = series;
      if (value === undefined && !full) continue;
      if (same(field, event[field], value)) continue;
      if (value instanceof Date) value = new Date(value); // don't alias the caller's Date
      if (field === "series") this.unlink(event);
      (event as unknown as Record<string, unknown>)[field] = value;
      if (field === "series") this.link(event);
      changed = true;
      if (field === "start" || field === "end" || field === "recurrence") moved = true;
      if (field === "series") moved = true; // may show or hide it
      // All-day and timed occurrences of a series end at different moments across DST
      if (field === "allDay" && event.recurrence) moved = true;
    }
    if (!changed) return false;
    if (moved) {
      this.unindex(event.id);
      this.index(event);
    }
    this.record(before, event.id, false);
    if (moved) this.recordEvent(event);
    return true;
  }
  private index(event: CalendarEvent) {
    // The tree's intervals are closed, but an event's end is exclusive:
    // one ending at midnight shouldn't touch the following day
    const start = event.start.valueOf();
    const range: Range = [start, Math.max(start, endOf(event) - 1)];
    this.tree.insert(range, event.id);
    this.indexed.set(event.id, range);
  }
  private unindex(id: string) {
    const range = this.indexed.get(id);
    if (!range) return;
    this.tree.remove(range, id);
    this.indexed.delete(id);
  }
  // Records an event's span, and those of the events it may show or hide
  private recordEvent(event: CalendarEvent, deleted = false) {
    this.record(spanOf(event), event.id, deleted);
    const replaced = this.replaced(event);
    if (replaced) this.pending!.ranges.push(spanOf(replaced));
    for (const id of this.changed.get(event.id) ?? []) {
      this.pending!.ranges.push(spanOf(this.idMap.get(id)!));
    }
  }
  private record(range: Range, id: string, deleted: boolean) {
    if (!this.pending) {
      this.pending = { ranges: [], ids: new Set(), deleted: new Set() };
    }
    this.pending.ranges.push(range);
    if (deleted) {
      this.pending.ids.delete(id);
      this.pending.deleted.add(id);
    } else {
      this.pending.deleted.delete(id); // deleted then re-created within a batch
      this.pending.ids.add(id);
    }
  }
  private flush() {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    const change: EventDBChange = {
      ranges: pending.ranges,
      ids: [...pending.ids],
      deleted: [...pending.deleted],
    };
    this.listeners.forEach((listener) => listener(change));
  }
}
