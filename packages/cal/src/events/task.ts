import { PrimaveraCal } from "../cal";
import { CalendarEvent } from "../model";
import { dispatchIntent, EVENT_CHANGE_INTENT } from "./intents";

// Tasks (events with `done` set) show a checkbox before their title. See spec.md "Tasks".

export const TASK_CHECK_SELECTOR = ".event-check";

export function isTask(event: CalendarEvent) {
  return event.done !== undefined;
}

// Classes for the event element, for consumer styling
export function taskClasses(el: HTMLElement, event: CalendarEvent) {
  if (!isTask(event)) return;
  el.classList.add("task");
  if (event.done) el.classList.add("done");
}

export function TaskCheck(event: CalendarEvent, untitledLabel: string) {
  const check = document.createElement("span");
  check.className = "event-check";
  check.setAttribute("role", "checkbox");
  check.setAttribute("aria-checked", String(!!event.done));
  check.setAttribute("aria-label", event.title || untitledLabel);
  return check;
}

// Toggles the task whose checkbox was clicked. Returns whether the click was on a checkbox.
export function taskCheckClick(cal: PrimaveraCal, target: Element) {
  const check = target.closest(TASK_CHECK_SELECTOR);
  if (!check) return false;
  const id = check.closest<HTMLElement>("[data-event-id]")?.dataset.eventId;
  const event = id ? cal.db.get(id) : undefined;
  if (event && isTask(event)) {
    dispatchIntent(cal, EVENT_CHANGE_INTENT, {
      changes: [{ id: event.id, source: event.source, patch: { done: !event.done } }],
    });
  }
  return true;
}
