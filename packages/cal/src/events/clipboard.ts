import { PrimaveraCal } from "../cal";
import {
  atLocalMinutes,
  oneDayMs,
  pasteDelta,
  shiftSpan,
  utcZeroDate,
  type PastePoint,
} from "../time";
import { dayAt } from "./create";
import { gridPoint, isAllDayRow, SNAP_MIN, timedTargets } from "./drag";
import { dispatchIntent, EVENT_PASTE_INTENT, eventRef, type EventRef } from "./intents";

// An event as it was when copied: pasting still works after the original changes or is deleted
export interface CopiedEvent extends EventRef {
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  color: string;
  done?: boolean;
}

// The point under a context menu press on empty space: the start of the 15-minute slot under
// the pointer on the time grid, or the day in the all-day row. Null anywhere else.
export function pastePointAt(
  cal: PrimaveraCal,
  target: Element | null,
  clientX: number,
  clientY: number,
): PastePoint | null {
  if (!target || !cal.scrollable) return null;
  const grid = !!target.closest(".day-events");
  if (!grid && !target.closest(".all-day, .all-day-events")) return null;
  const point = gridPoint(cal, clientX, clientY);
  const day = dayAt(cal, point.x);
  if (!grid) return { date: day, allDay: true };
  const { hourPx } = cal.transform;
  const y = Math.min(Math.max(point.y, 0), 24 * hourPx - 1);
  const minutes = Math.floor(((y / hourPx) * 60) / SNAP_MIN) * SNAP_MIN;
  return { date: atLocalMinutes(day, 0, minutes), allDay: false };
}

// Copy and paste. The calendar draws no menu and binds no keys: the consumer calls `copy()`
// (from its event menu, say) and later `paste()`, usually from its menu for a context menu
// press on empty space. That press marks its point: a line at the time (or the day, in the
// all-day row) plus dashed outlines of where the copied events would land. `paste()` shifts
// the copies so the earliest starts at the point, the rest keeping their offsets from it,
// and dispatches a paste intent. Like every intent, the consumer creates the events.
//
// The mark stays until `paste()`, `dismiss()`, Escape or the next press on the calendar, so
// a consumer whose menu closes without pasting calls `dismiss()`.
export class EventClipboard {
  cal: PrimaveraCal;
  events: CopiedEvent[] = [];
  point: PastePoint | null = null; // marked on the calendar
  private gridLayer?: HTMLDivElement;
  private allDayLayer?: HTMLDivElement;
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
  }
  get size() {
    return this.events.length;
  }
  // Copies events (the selection by default), replacing what was copied before. Copying
  // nothing keeps it. Returns how many were copied.
  copy(ids: Iterable<string> = this.cal.selection.ids) {
    const events: CopiedEvent[] = [];
    for (const id of new Set(ids)) {
      const event = this.cal.db.get(id);
      if (!event) continue;
      events.push({
        ...eventRef(event),
        title: event.title,
        start: new Date(event.start),
        end: new Date(event.end),
        allDay: event.allDay,
        color: event.color,
        done: event.done,
      });
    }
    if (!events.length) return 0;
    this.events = events;
    this.render();
    return events.length;
  }
  clear() {
    this.events = [];
    this.render();
  }
  // Where each copied event would land if pasted at the point
  pasted(at: PastePoint) {
    const delta = pasteDelta(this.events, at);
    return this.events.map((event) => {
      const { id, source, series, ...fields } = event;
      const from: EventRef = series ? { id, source, series } : { id, source };
      return { ...fields, ...shiftSpan(event, delta), from };
    });
  }
  // Dispatches a paste intent for the copied events at a point (the marked one by default)
  // and clears the mark. The copies are kept, to paste again. Returns whether anything was
  // pasted.
  paste(at: PastePoint | null = this.point) {
    if (!at || !this.events.length) {
      this.dismiss();
      return false;
    }
    const events = this.pasted(at);
    this.dismiss();
    dispatchIntent(this.cal, EVENT_PASTE_INTENT, { events });
    return true;
  }
  mark(point: PastePoint) {
    this.point = point;
    this.render();
  }
  dismiss() {
    if (!this.point) return;
    this.point = null;
    this.render();
  }
  // Draws the mark; also re-run when the grid is resized
  render() {
    const { cal, point } = this;
    if (!point) {
      this.gridLayer?.remove();
      this.allDayLayer?.remove();
      this.gridLayer = this.allDayLayer = undefined;
      return;
    }
    const { dayPx } = cal.transform;
    const grid: HTMLDivElement[] = [];
    const allDay: HTMLDivElement[] = [];
    const dayBox = (start: Date, end: Date) => {
      const startDay = utcZeroDate(start).valueOf();
      const lastDay = utcZeroDate(
        new Date(Math.max(start.valueOf(), end.valueOf() - 1)),
      ).valueOf();
      const div = document.createElement("div");
      div.className = "drag-target all-day-drag-target";
      div.style.transform = `translate(${cal.transform.dateToX(startDay)}px)`;
      div.style.width = `${dayPx * (Math.round((lastDay - startDay) / oneDayMs) + 1) - 3}px`;
      return div;
    };
    // The point itself
    if (point.allDay) {
      allDay.push(dayBox(point.date, point.date));
    } else {
      const line = document.createElement("div");
      line.className = "paste-line";
      const x = cal.transform.dateToX(utcZeroDate(point.date).valueOf());
      line.style.transform = `translate(${x}px, ${cal.transform.timeToY(point.date)}px)`;
      line.style.width = `calc(${dayPx}px - var(--day-gap-right))`;
      grid.push(line);
    }
    // Where the copies would land
    for (const event of this.pasted(point)) {
      const targets = isAllDayRow(event)
        ? [dayBox(event.start, event.end)]
        : timedTargets(cal, event.start, event.end);
      for (const target of targets) target.classList.add("paste-target");
      (isAllDayRow(event) ? allDay : grid).push(...targets);
    }
    if (!this.gridLayer) {
      this.gridLayer = document.createElement("div");
      this.gridLayer.className = "drag-targets";
      cal.eventsContainer?.appendChild(this.gridLayer);
    }
    if (!this.allDayLayer) {
      this.allDayLayer = document.createElement("div");
      this.allDayLayer.className = "all-day-drag-targets";
      cal.header?.appendChild(this.allDayLayer);
    }
    this.gridLayer.replaceChildren(...grid);
    this.allDayLayer.replaceChildren(...allDay);
  }
}
