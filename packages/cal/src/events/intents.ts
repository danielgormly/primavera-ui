import { PrimaveraCal } from "../cal";
import { CalendarEvent, CalendarEventPatch } from "../model";
import type { SeriesRef } from "../recurrence";

// User intents. The calendar never writes to its EventDB in response to user input:
// it dispatches these (bubbling, on the cal's container) and the consumer applies
// them to its store (Loro, a server, Google Calendar...). The store's changes then
// flow back into the db, and from there onto the screen.

export const EVENT_CREATE_INTENT = "cal-event-create";
export const EVENT_CHANGE_INTENT = "cal-event-change";
export const EVENT_DELETE_INTENT = "cal-event-delete";
export const EVENT_PASTE_INTENT = "cal-event-paste";

export interface EventRef {
  id: string;
  source?: string;
  // Set when the event is an occurrence of a series. `id` is then the occurrence's, which
  // the db only stores once changed: see wholeSeriesChanges, changeOccurrences, skipOccurrences.
  series?: SeriesRef;
}

export function eventRef({ id, source, series }: CalendarEvent): EventRef {
  return series ? { id, source, series } : { id, source };
}

// A new event proposed by the user (a committed draft, see create.ts); the consumer
// assigns the id (and source). Title and colour are whatever the consumer passed to commit().
export interface EventCreateIntentDetail {
  start: Date;
  end: Date;
  allDay: boolean;
  title?: string;
  color?: string;
}

export interface EventChangeIntentDetail {
  changes: (EventRef & { patch: CalendarEventPatch })[];
}

export interface EventDeleteIntentDetail {
  events: EventRef[];
}

// Copied events pasted at a point (see clipboard.ts): new events for the consumer to create,
// with the copied fields and their shifted times. `from` is the event each was copied from
// (which may since have been deleted), for carrying over fields the calendar doesn't hold.
export interface EventPasteIntentDetail {
  events: (EventCreateIntentDetail & {
    title: string;
    color: string;
    done?: boolean;
    from: EventRef;
  })[];
}

export interface CalIntentEventMap {
  [EVENT_CREATE_INTENT]: CustomEvent<EventCreateIntentDetail>;
  [EVENT_CHANGE_INTENT]: CustomEvent<EventChangeIntentDetail>;
  [EVENT_DELETE_INTENT]: CustomEvent<EventDeleteIntentDetail>;
  [EVENT_PASTE_INTENT]: CustomEvent<EventPasteIntentDetail>;
}

export function dispatchIntent<K extends keyof CalIntentEventMap>(
  cal: PrimaveraCal,
  type: K,
  detail: CalIntentEventMap[K]["detail"],
) {
  cal.container?.dispatchEvent(
    new CustomEvent(type, { detail, bubbles: true }),
  );
}

// Resolves ids to refs carrying their source, skipping ids no longer in the db
export function eventRefs(cal: PrimaveraCal, ids: Iterable<string>) {
  const refs: EventRef[] = [];
  for (const id of ids) {
    const event = cal.db.get(id);
    if (event) refs.push(eventRef(event));
  }
  return refs;
}
