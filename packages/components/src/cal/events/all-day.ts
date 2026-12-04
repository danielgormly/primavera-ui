import { PrimaveraCal } from "../cal";
import { CalendarEvent } from "../model";
import { utcZeroDate } from "../time";
import { ExpandedEventLayoutSet } from "./layout";

const defaultExpandedState = false;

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
  // TODO: Consider using an allDay idCache to access events, rather than passing everything between workers
  renderExpanded(layout: ExpandedEventLayoutSet) {
    this.renderedExpanded = true;
    // render expanded layout
    const divs: HTMLDivElement[] = [];
    layout.forEach((lane, laneIndex) => {
      lane.forEach((event) => {
        const x = this.cal.transform.dateToX(event.startZero);
        const y = laneIndex * 26;
        const div = document.createElement("div");
        div.classList.add("all-day-event", `col_${event.color}`);
        div.dataset.eventId = event.id;
        if (this.cal.selection.has(event.id)) div.classList.add("selected");
        if (this.cal.drag.has(event.id)) div.classList.add("dragging");
        div.dataset.x = String(event.startZero);
        div.dataset.y = String(y);
        div.dataset.days = String(event.durationDays);
        div.style.transform = `translate(${x}px) translateY(${y}px)`;
        div.style.width = `${this.cal.transform.dayPx * event.durationDays - 3}px`; // TODO: We need to actually vary it!
        div.innerText = event.title;
        divs.push(div);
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
    const divs = events.map((event) => {
      const startZero = utcZeroDate(event.start).valueOf();
      const x = this.cal.transform.dateToX(startZero);
      const div = document.createElement("div");
      div.classList.add("all-day-event", `col_${event.color}`);
      div.dataset.eventId = event.id;
      if (this.cal.selection.has(event.id)) div.classList.add("selected");
      if (this.cal.drag.has(event.id)) div.classList.add("dragging");
      div.dataset.x = String(startZero);
      div.dataset.days = String(event.dayLength);
      div.style.transform = `translate(${x}px)`;
      div.style.width = `${this.cal.transform.dayPx * event.dayLength - 3}px`; // TODO: We need to actually vary it!
      div.innerText = event.title;
      return div;
    });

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
        const text = `${count} event${count > 1 ? "s" : ""}`;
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
    this.expanded = true;
    this.syncLabel();
    this.cal.act();
  }
  collapse() {
    this.expanded = false;
    this.syncLabel();
    this.updateRowCount(1);
    this.cal.act();
  }
}
