import { EventRef } from "./intents";

// Right-click (or ctrl+click on macOS, or the menu key) on an event or on empty space, see
// spec.md "Context menu"

export const EVENT_CONTEXT_MENU_EVENT = "cal-event-contextmenu";

export interface EventContextMenuDetail extends EventRef {
  clientX: number; // pointer position, for placing a menu
  clientY: number;
}

export const CONTEXT_MENU_EVENT = "cal-contextmenu";

// A press on empty space: the time grid (`date` is the start of the 15-minute slot under the
// pointer) or the all-day row (`allDay`, `date` is local midnight of the day)
export interface ContextMenuDetail {
  date: Date;
  allDay: boolean;
  clientX: number;
  clientY: number;
}
