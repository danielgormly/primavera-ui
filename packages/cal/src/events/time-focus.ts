import { PrimaveraCal } from "../cal";
import { oneDayMs, utcZeroDate, type PastePoint } from "../time";

export const TIME_FOCUS_CHANGE_EVENT = "cal-time-focus-change";

export interface TimeFocusChangeDetail {
  point: PastePoint | null;
}

// Outline over the all-day row's cells for the days start-end touches
export function dayBox(cal: PrimaveraCal, start: Date, end: Date) {
  const startDay = utcZeroDate(start).valueOf();
  const lastDay = utcZeroDate(
    new Date(Math.max(start.valueOf(), end.valueOf() - 1)),
  ).valueOf();
  const days = Math.round((lastDay - startDay) / oneDayMs) + 1;
  const div = document.createElement("div");
  div.className = "drag-target all-day-drag-target";
  div.style.transform = `translate(${cal.transform.dateToX(startDay)}px)`;
  div.style.width = `${cal.transform.dayPx * days - 3}px`;
  return div;
}

// Line across a day at a time. Positioned for a .drag-targets layer in the events container.
export function timeLine(cal: PrimaveraCal, date: Date) {
  const line = document.createElement("div");
  line.className = "paste-line";
  const x = cal.transform.dateToX(utcZeroDate(date).valueOf());
  line.style.transform = `translate(${x}px, ${cal.transform.timeToY(date)}px)`;
  line.style.width = `${cal.transform.dayPx}px`;
  return line;
}

// The focused time: the point last clicked on empty space, shown as a muted line (or the day's
// cell in the all-day row). It's where `cal.clipboard.paste()` lands by default, so a consumer
// can bind paste to a key. Either a time is focused or events are selected, never both:
// focusing clears the selection, and selecting clears the focus.
export class TimeFocus {
  cal: PrimaveraCal;
  point: PastePoint | null = null;
  private layer?: HTMLDivElement;
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
  }
  set(point: PastePoint) {
    this.cal.selection.clear();
    const { point: prev } = this;
    if (prev?.allDay === point.allDay && prev.date.valueOf() === point.date.valueOf()) return;
    this.point = { date: new Date(point.date), allDay: point.allDay };
    this.render();
    this.emit();
  }
  clear() {
    if (!this.point) return;
    this.point = null;
    this.render();
    this.emit();
  }
  // Draws the marker; also re-run when the grid is resized
  render() {
    const { cal, point } = this;
    this.layer?.remove();
    this.layer = undefined;
    if (!point) return;
    const mark = point.allDay ? dayBox(cal, point.date, point.date) : timeLine(cal, point.date);
    mark.classList.add("time-focus");
    this.layer = document.createElement("div");
    this.layer.className = point.allDay ? "all-day-drag-targets" : "drag-targets";
    this.layer.appendChild(mark);
    (point.allDay ? cal.header : cal.eventsContainer)?.appendChild(this.layer);
  }
  private emit() {
    this.cal.container?.dispatchEvent(
      new CustomEvent<TimeFocusChangeDetail>(TIME_FOCUS_CHANGE_EVENT, {
        detail: { point: this.point },
        bubbles: true,
      }),
    );
  }
}
