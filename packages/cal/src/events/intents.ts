import { PrimaveraCal } from "../cal";
import { CalendarEventPatch } from "../model";

// User intents. The calendar never writes to its EventDB in response to user input:
// it dispatches these (bubbling, on the cal's container) and the consumer applies
// them to its store (Loro, a server, Google Calendar...). The store's changes then
// flow back into the db, and from there onto the screen.

export const EVENT_CREATE_INTENT = "cal-event-create";
export const EVENT_CHANGE_INTENT = "cal-event-change";
export const EVENT_DELETE_INTENT = "cal-event-delete";

export interface EventRef {
  id: string;
  source?: string;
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

export interface CalIntentEventMap {
  [EVENT_CREATE_INTENT]: CustomEvent<EventCreateIntentDetail>;
  [EVENT_CHANGE_INTENT]: CustomEvent<EventChangeIntentDetail>;
  [EVENT_DELETE_INTENT]: CustomEvent<EventDeleteIntentDetail>;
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
    if (event) refs.push({ id, source: event.source });
  }
  return refs;
}
