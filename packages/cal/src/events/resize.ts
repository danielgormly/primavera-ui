import { PrimaveraCal } from "../cal";
import { CalendarEvent } from "../model";
import {
  addDays,
  atLocalMinutes,
  getTimeRange,
  minutesOfDay,
  oneDayMs,
  utcZeroDate,
} from "../time";
import { EdgeScroll } from "./autoscroll";
import { gridPoint, SNAP_MS, snapToGrid, timedTargets } from "./drag";
import { dispatchIntent, EVENT_CHANGE_INTENT, eventRefs } from "./intents";

const RESIZE_THRESHOLD_PX = 2; // movement before a press on a handle becomes a resize
// Longest a resize can make an event: at a day or more it would jump to the all-day row
const MAX_DURATION_MS = oneDayMs - SNAP_MS;

type Edge = "start" | "end";

// Whole-day resize of an event in the all-day row. The grabbed edge moves by calendar days,
// keeping its wall-clock time. It stops at the shortest length that keeps the event in the
// row: one day for all-day events, 24 hours for timed ones (any less and it drops into the grid).
export function rowResize(event: CalendarEvent, edge: Edge, days: number) {
  const tooShort = (start: Date, end: Date) =>
    event.allDay ? end <= start : end.valueOf() - start.valueOf() < oneDayMs;
  if (edge === "start") {
    let start = addDays(event.start, days);
    while (tooShort(start, event.end)) start = addDays(start, -1);
    return { start: start.valueOf(), end: event.end.valueOf() };
  }
  let end = addDays(event.end, days);
  while (tooShort(event.start, end)) end = addDays(end, 1);
  return { start: event.start.valueOf(), end: end.valueOf() };
}

// Resizes a timed event by dragging the handle along its top (start) or bottom (end) edge.
// The edge follows the pointer, snapping to quarter hours, and can cross the other edge to
// invert the event. The original stays put, faded, with a blue outline marking its new extent.
// Releasing dispatches a change intent, like EventDrag. Escape cancels.
// In the all-day row the handles sit on the left/right edges and move whole days (rowResize).
export class EventResize {
  cal: PrimaveraCal;
  id: string | null = null; // event being resized (null when idle)
  private pending: {
    id: string;
    edge: Edge;
    x: number;
    y: number;
    el: HTMLElement;
  } | null = null;
  private row = false; // resizing a pill in the all-day row
  private laneTop = 0; // y of the pill's lane in the all-day row
  private event?: CalendarEvent;
  private edge: Edge = "end";
  private origin = { x: 0, y: 0 }; // pointer at resize start, in grid px
  private client = { x: 0, y: 0 }; // last pointer position
  private range = { start: 0, end: 0 }; // proposed start/end, ms
  private targets?: HTMLDivElement;
  suppressClick = false; // the click that ends a resize shouldn't change the selection
  private edgeScroll: EdgeScroll;
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
    this.edgeScroll = new EdgeScroll(cal);
  }
  get active() {
    return this.id !== null;
  }
  has(id: string) {
    return this.id === id;
  }
  // Primary button press on a resize handle arms a resize. Returns whether it claimed the press.
  mouseDown(event: MouseEvent) {
    this.suppressClick = false;
    if (event.button !== 0 || this.active || this.cal.drag.active) return false;
    const handle = (event.target as Element | null)?.closest<HTMLElement>(
      ".resize-handle",
    );
    const el = handle?.closest<HTMLElement>("[data-event-id]");
    const id = el?.dataset.eventId;
    if (!handle || !el || !id || !this.cal.db.has(id)) return false;
    this.pending = {
      id,
      edge: handle.classList.contains("resize-start") ? "start" : "end",
      x: event.clientX,
      y: event.clientY,
      el,
    };
    window.addEventListener("mousemove", this.onMove);
    window.addEventListener("mouseup", this.onUp);
    return true;
  }
  private onMove = (event: MouseEvent) => {
    this.client = { x: event.clientX, y: event.clientY };
    if (this.pending) {
      const { x, y } = this.pending;
      if (Math.hypot(event.clientX - x, event.clientY - y) < RESIZE_THRESHOLD_PX) {
        return;
      }
      this.start();
    }
    if (this.active) {
      this.edgeScroll.move(event.clientX, event.clientY);
      this.update();
    }
  };
  private onUp = () => {
    if (this.active) {
      this.drop();
      this.suppressClick = true;
    }
    this.end();
  };
  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation(); // don't also clear the selection
    this.suppressClick = true; // releasing the button afterwards still clicks
    this.end();
  };
  // Scrolling mid-resize moves the grid under a still pointer
  private onScroll = () => {
    if (this.active) this.update();
  };
  private start() {
    const pending = this.pending!;
    this.pending = null;
    const { cal } = this;
    const event = cal.db.get(pending.id);
    if (!event || !cal.container) return;
    this.id = event.id;
    this.event = event;
    this.edge = pending.edge;
    this.origin = gridPoint(cal, pending.x, pending.y);
    this.range = { start: event.start.valueOf(), end: event.end.valueOf() };
    this.row = !!pending.el.closest(".all-day-events");
    this.targets = document.createElement("div");
    if (this.row) {
      const rowTop = cal.allDayEvents?.container.getBoundingClientRect().top ?? 0;
      this.laneTop = pending.el.getBoundingClientRect().top - rowTop;
      this.targets.className = "all-day-drag-targets";
      cal.header?.appendChild(this.targets);
    } else {
      this.targets.className = "drag-targets";
      cal.eventsContainer?.appendChild(this.targets);
    }
    this.syncDom(true);
    cal.container.classList.add(this.row ? "resizing-days" : "resizing-events");
    window.addEventListener("keydown", this.onKeyDown, true);
    cal.scrollable?.addEventListener("scroll", this.onScroll);
    this.edgeScroll.start(pending.x, pending.y, !this.row);
  }
  private update() {
    const { cal, event } = this;
    if (!event) return;
    // The grabbed edge moves by the day columns crossed and the snapped vertical travel
    const { dayPx, hourPx } = cal.transform;
    const now = gridPoint(cal, this.client.x, this.client.y);
    const days = Math.floor(now.x / dayPx) - Math.floor(this.origin.x / dayPx);
    if (this.row) {
      const { start, end } = rowResize(event, this.edge, days);
      if (start === this.range.start && end === this.range.end && this.targets!.hasChildNodes()) {
        return;
      }
      this.range = { start, end };
      return this.render();
    }
    const grabbed = this.edge === "start" ? event.start : event.end;
    // Wall-clock minutes, so the edge stays under the pointer on DST days. An end at 00:00
    // sits at the bottom of the previous column; negative minutes roll back into it.
    const minutes = snapToGrid(minutesOfDay(grabbed), now.y - this.origin.y, hourPx);
    const moving = atLocalMinutes(grabbed, days, minutes).valueOf();
    const fixed = (this.edge === "start" ? event.end : event.start).valueOf();
    // Crossing the fixed edge inverts the event; it never collapses below one snap
    let start: number, end: number;
    if (moving < fixed) {
      start = Math.max(moving, fixed - MAX_DURATION_MS);
      end = fixed;
    } else if (moving > fixed) {
      start = fixed;
      end = Math.min(moving, fixed + MAX_DURATION_MS);
    } else if (this.edge === "start") {
      start = fixed - SNAP_MS;
      end = fixed;
    } else {
      start = fixed;
      end = fixed + SNAP_MS;
    }
    if (start === this.range.start && end === this.range.end && this.targets!.hasChildNodes()) {
      return;
    }
    this.range = { start, end };
    this.render();
  }
  // Outline over the new extent; the original's time label shows the new times
  private render() {
    const { start, end } = this.range;
    this.targets?.replaceChildren(
      ...(this.row
        ? [this.rowTarget(start, end)]
        : timedTargets(this.cal, new Date(start), new Date(end))),
    );
    this.setTimeLabels(getTimeRange(start, end, this.cal.hour12));
  }
  // Outline across the days start-end covers, in the pill's lane
  private rowTarget(start: number, end: number) {
    const { transform } = this.cal;
    const startDay = utcZeroDate(new Date(start)).valueOf();
    const lastDay = utcZeroDate(new Date(end - 1)).valueOf(); // end is exclusive
    const days = Math.round((lastDay - startDay) / oneDayMs) + 1;
    const div = document.createElement("div");
    div.className = "drag-target all-day-drag-target";
    div.style.transform = `translate(${transform.dateToX(startDay)}px, ${this.laneTop}px)`;
    div.style.width = `${transform.dayPx * days - 3}px`;
    return div;
  }
  private setTimeLabels(text: string) {
    if (!this.id) return;
    this.cal.container
      ?.querySelectorAll<HTMLElement>(
        `[data-event-id="${CSS.escape(this.id)}"] .event-time`,
      )
      .forEach((el) => (el.innerText = text));
  }
  private drop() {
    const { event } = this;
    if (!event) return;
    const { start, end } = this.range;
    if (start === event.start.valueOf() && end === event.end.valueOf()) return;
    const changes = eventRefs(this.cal, [event.id]).map((ref) => ({
      ...ref,
      patch: { start: new Date(start), end: new Date(end) },
    }));
    if (changes.length) dispatchIntent(this.cal, EVENT_CHANGE_INTENT, { changes });
  }
  // Tears down an armed or active resize
  end() {
    this.pending = null;
    window.removeEventListener("mousemove", this.onMove);
    window.removeEventListener("mouseup", this.onUp);
    window.removeEventListener("keydown", this.onKeyDown, true);
    this.cal.scrollable?.removeEventListener("scroll", this.onScroll);
    this.edgeScroll.stop();
    if (!this.active) return;
    // Put back the original times; an applied change re-renders with the new ones
    const event = this.cal.db.get(this.id!);
    if (event) {
      this.setTimeLabels(
        getTimeRange(event.start.valueOf(), event.end.valueOf(), this.cal.hour12),
      );
    }
    this.targets?.remove();
    this.targets = undefined;
    this.syncDom(false);
    this.id = null;
    this.event = undefined;
    this.cal.container?.classList.remove("resizing-events", "resizing-days");
  }
  // Fades the original; elements rendered mid-resize pick it up on creation
  private syncDom(resizing: boolean) {
    if (!this.id) return;
    this.cal.container
      ?.querySelectorAll(`[data-event-id="${CSS.escape(this.id)}"]`)
      .forEach((el) => el.classList.toggle("resizing", resizing));
  }
}
