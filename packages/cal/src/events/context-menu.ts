import { EventRef } from "./intents";

// Right-click (or ctrl+click on macOS, or the menu key) on an event, see spec.md "Context menu"

export const EVENT_CONTEXT_MENU_EVENT = "cal-event-contextmenu";

export interface EventContextMenuDetail extends EventRef {
  clientX: number; // pointer position, for placing a menu
  clientY: number;
}
