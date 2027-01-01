import { PrimaveraCal } from "../cal";
import { CalendarEvent } from "../model";
import { getTimeRange, utcZeroDate } from "../time";
import { ExpandedEventLayoutSet } from "./layout";
import { isTask, TaskCheck, taskClasses } from "./task";

const defaultExpandedState = false;

// Fired on the container when the all-day row expands or collapses, see spec.md "The all-day row"
export const ALL_DAY_TOGGLE_EVENT = "cal-all-day-toggle";

export interface AllDayToggleDetail {
  expanded: boolean;
}

export class AllDayEvents {
  cal: PrimaveraCal;
  container: HTMLDivElement;
  expanded = defaultExpandedState;
  renderedExpanded = defaultExpandedState;
  rows = 1;
  label?: HTMLElement;
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
    const container = document.createElement("div");
    container.className = "all-day-events";
    this.updateRowCount(1);
    this.container = container;
    return this;
  }
  updateRowCount(count: number) {
    // TODO: Update row count
    this.rows = count || 1; // Ensure minimum is 1, even if no rows in layout
    this.cal.container?.style.setProperty("--rows", this.rows.toFixed());
  }
  // A pill spanning `days` columns from the day keyed `startZero`, in lane offset `y` (px)
  private eventEl(event: CalendarEvent, startZero: number, days: number, y?: number) {
    const { cal } = this;
    const div = document.createElement("div");
    div.classList.add("all-day-event", `col_${event.color}`);
    div.dataset.eventId = event.id;
    if (cal.selection.has(event.id)) div.classList.add("selected");
    if (cal.drag.has(event.id)) div.classList.add("dragging");
    if (cal.resize.has(event.id)) div.classList.add("resizing");
    taskClasses(div, event);
    if (event.series) div.classList.add("recurring"); // repeat symbol, see css.ts
    // Kept for reflow()
    div.dataset.x = String(startZero);
    div.dataset.days = String(days);
    if (y !== undefined) div.dataset.y = String(y);
    const x = cal.transform.dateToX(startZero);
    div.style.transform =
      y === undefined ? `translate(${x}px)` : `translate(${x}px) translateY(${y}px)`;
    div.style.width = `${cal.transform.dayPx * days - 3}px`;
    const title = document.createElement("span");
    title.className = "all-day-event-title";
    title.innerText = event.title;
    if (isTask(event)) div.appendChild(TaskCheck(event, cal.labels.task));
    div.appendChild(title);
    // Timed events here run a day or more: the columns show the days, this shows the hours
    if (!event.allDay) {
      const time = document.createElement("span");
      time.className = "event-time";
      time.innerText = getTimeRange(event.start.valueOf(), event.end.valueOf(), cal.hour12);
      div.appendChild(time);
    } else if (event.series) {
      const repeat = document.createElement("span");
      repeat.className = "event-repeat";
      div.appendChild(repeat);
    }
    // Grab zones along the left (start) and right (end) edges (see resize.ts)
    for (const edge of ["start", "end"]) {
      const handle = document.createElement("div");
      handle.className = `resize-handle resize-${edge}`;
      div.appendChild(handle);
    }
    return div;
  }
  // TODO: Consider using an allDay idCache to access events, rather than passing everything between workers
  renderExpanded(layout: ExpandedEventLayoutSet) {
    this.renderedExpanded = true;
    // render expanded layout
    const divs: HTMLDivElement[] = [];
    layout.forEach((lane, laneIndex) => {
      lane.forEach((event) => {
        divs.push(
          this.eventEl(event, event.startZero, event.durationDays, laneIndex * 26),
        );
      });
    });
    this.updateRowCount(layout.length);
    this.container.innerHTML = "";
    this.container.append(...divs);
  }
  // TODO: Test the shit out of this function
  // TODO: copy only necessary data
  renderContracted(
    events: (CalendarEvent & { dayLength: number })[],
    labels: Map<number, number>,
  ) {
    this.renderedExpanded = false;
    const divs = events.map((event) =>
      this.eventEl(event, utcZeroDate(event.start).valueOf(), event.dayLength),
    );

    // Render events:
    this.container.innerHTML = "";
    this.container.append(...divs);
    const countDivs: HTMLDivElement[] = [];
    this.cal.transform.dates.forEach((date) => {
      const count = labels.get(date.valueOf());
      if (count) {
        const div = document.createElement("div");
        div.classList.add("all-day-event-count");
        const x = this.cal.transform.dateToX(date.valueOf());
        div.dataset.x = String(date.valueOf());
        div.dataset.days = "1";
        div.dataset.inset = "0"; // count spans the full day, events leave a 3px gap
        div.style.transform = `translate(${x}px)`;
        // TODO: Consider slotting these into the day header slot to avoid having to manually assign width
        div.style.width = `${this.cal.transform.dayPx}px`;
        const text = this.cal.labels.eventCount(count);
        div.innerText = text;
        div.title = text;
        div.addEventListener("click", () =>
          this.cal.allDayEvents?.expand(),
        );
        countDivs.push(div);
      }
    });
    this.container.append(...countDivs);
  }
  // Repositions rendered pills/counts for a new dayPx without waiting on a worker relayout
  reflow() {
    const { transform } = this.cal;
    for (const el of this.container.children) {
      const div = el as HTMLElement;
      const { x, y, days, inset } = div.dataset;
      if (x === undefined || days === undefined) continue;
      const px = transform.dateToX(Number(x));
      div.style.transform = y
        ? `translate(${px}px) translateY(${y}px)`
        : `translate(${px}px)`;
      div.style.width = `${transform.dayPx * Number(days) - Number(inset ?? 3)}px`;
    }
  }
  setLabel(label: HTMLElement) {
    this.label = label;
    this.syncLabel();
  }
  syncLabel() {
    this.label?.setAttribute("aria-expanded", String(this.expanded));
  }
  expand() {
    if (this.expanded) return;
    this.expanded = true;
    this.syncLabel();
    this.cal.act();
    this.emit();
  }
  collapse() {
    if (!this.expanded) return;
    this.expanded = false;
    this.syncLabel();
    this.updateRowCount(1);
    this.cal.act();
    this.emit();
  }
  private emit() {
    this.cal.container?.dispatchEvent(
      new CustomEvent<AllDayToggleDetail>(ALL_DAY_TOGGLE_EVENT, {
        detail: { expanded: this.expanded },
        bubbles: true,
      }),
    );
  }
}
