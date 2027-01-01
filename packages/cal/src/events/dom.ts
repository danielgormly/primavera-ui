import { getDayLabel, getDayTitle } from "../locale";
import { PrimaveraCal } from "../cal";
import { CalendarEvent } from "../model";
import {
  getHourLabel,
  getTime,
  getTimeRange,
  getTimeZoneName,
  isTodayUTC,
  isWeekend,
  utcZeroDate,
} from "../time";
import { AllDayEvents } from "./all-day";
import { DayLayout, EventLayout } from "./layout";
import { EventSelection } from "./selection";
import { EventDrag } from "./drag";
import { EventResize } from "./resize";
import expandIcon from "../icons/expand.svg?raw";
import collapseIcon from "../icons/collapse.svg?raw";
import { EVENT_COMPACT_BELOW_PX, EVENT_LINE_PX, EVENT_PAD_Y_PX } from "../css";
import { isTask, TaskCheck, taskClasses } from "./task";

// Whole text lines that fit in a timed event of the given height (at least 1)
function eventLines(height: number) {
  const inner = height - 2 - 2 * EVENT_PAD_Y_PX; // 1px border each side
  return Math.max(1, Math.floor(inner / EVENT_LINE_PX));
}

// An event too short for one padded line (under 25 min) is compact: it keeps its true height
// by dropping the vertical padding and fitting its one line to it, at the usual text size

function EventEl(
  layout: EventLayout,
  event: CalendarEvent,
  selected: boolean,
  dragging: boolean,
  resizing: boolean,
  hour12: boolean,
  taskLabel: string,
) {
  const div = document.createElement("div");
  div.classList.add("event", `col_${event.color}`);
  if (selected) div.classList.add("selected");
  if (dragging) div.classList.add("dragging");
  if (resizing) div.classList.add("resizing");
  taskClasses(div, event);
  if (event.series) div.classList.add("recurring");
  div.dataset.eventId = event.id;
  div.style.top = `${layout.y}px`;
  div.style.setProperty("--x", layout.x.toString()); // left/width, see css.ts
  div.style.height = `${layout.height}px`;
  div.style.setProperty("--w", layout.width.toString());
  div.style.setProperty("--segment", layout.segment.toString()); // z-index, see css.ts
  if (!layout.startsToday) {
    div.style.borderRadius = "0 0 2px 2px";
  }
  if (layout.height < EVENT_COMPACT_BELOW_PX) {
    const line = Math.max(layout.height - 2, 1); // inside the 1px borders
    div.classList.add("compact");
    div.style.setProperty("--compact-line", `${line}px`); // see css.ts
  }
  if (layout.startsToday) {
    const title = document.createElement("div");
    title.className = "event-title";
    title.innerText = event.title;
    // Inline, so they wrap and clamp with the title
    if (event.series) title.prepend(RepeatMark());
    if (isTask(event)) title.prepend(TaskCheck(event, taskLabel));
    const time = document.createElement("div");
    time.className = "event-time";
    time.innerText = getTimeRange(event.start.valueOf(), event.end.valueOf(), hour12); // TODO: Consider caching
    const text = document.createElement("div");
    const lines = eventLines(layout.height);
    text.className = lines === 1 ? "event-text single" : "event-text";
    text.style.setProperty("--lines", lines.toString()); // see css.ts
    if (lines > 1) title.style.webkitLineClamp = (lines - 1).toString();
    text.append(title, time);
    div.append(text);
  }
  // Grab zones along the edges this segment owns (see resize.ts)
  if (layout.startsToday) div.appendChild(ResizeHandle("start"));
  if (layout.endsToday) div.appendChild(ResizeHandle("end"));
  return div;
}

// Repeat symbol before an occurrence's title, drawn in css.ts
export function RepeatMark() {
  const mark = document.createElement("span");
  mark.className = "event-repeat";
  return mark;
}

function ResizeHandle(edge: "start" | "end") {
  const handle = document.createElement("div");
  handle.className = `resize-handle resize-${edge}`;
  return handle;
}

export function GridLines(cal: PrimaveraCal) {
  const gridlines = document.createElement("div");
  gridlines.className = "time-gridlines";
  let pxOffset = 0;
  for (let i = 0; i <= 24; i++) {
    if (i >= 1 && i <= 24) {
      // Horizontal line for the hour
      const hz = document.createElement("div");
      hz.className = "time-grid-lines";
      hz.style.top = `${pxOffset}px`;
      gridlines.appendChild(hz);
    }
    pxOffset += cal.transform.hourPx;
  }
  return gridlines;
}

// function debugDate(date: Date) {
//   const debugLabel = document.createElement("div");
//   debugLabel.className = "debug-date";
//   debugLabel.innerText = date.toUTCString();
//   return debugLabel;
// }

export function DayEl(cal: PrimaveraCal, date: number, xPos: number) {
  const jsDate = new Date(date);
  const weekend = isWeekend(jsDate);
  // Setup theme
  const dayEl = document.createElement("div");
  dayEl.className = "day";
  dayEl.setAttribute("data-date", date.toString());
  dayEl.style.transform = `translate(${xPos}px)`;
  dayEl.style.width = `${cal.transform.dayPx}px`;
  if (weekend) dayEl.classList.add("weekend");
  if (isTodayUTC(jsDate)) dayEl.classList.add("today");
  // Event container
  const dayEventsEl = document.createElement("div");
  dayEventsEl.className = "day-events";
  dayEl.appendChild(dayEventsEl);
  // GridLines
  const gridLines = GridLines(cal);
  dayEl.appendChild(gridLines);
  return dayEl;
}

export function CalHeader() {
  const header = document.createElement("div");
  header.className = "cal-header";
  const dayHeader = document.createElement("div");
  dayHeader.className = "day-header";
  header.appendChild(dayHeader);
  return { header, dayHeader };
}

export function EventsContainer() {
  const container = document.createElement("div");
  container.className = "events-container";
  return container;
}

export function setDateLabel(el: HTMLElement, date: Date, locale?: string) {
  el.innerText = getDayLabel(date, locale);
  el.title = getDayTitle(date, locale);
}

export function CalHeaderCol(cal: PrimaveraCal, date: number, xPos: number) {
  const jsDate = new Date(date);
  const weekend = isWeekend(jsDate); // TODO: Consider pulling this up to renderer controller
  const col = document.createElement("div");
  col.style.width = `${cal.transform.dayPx}px`;
  col.className = "cal-header-col";
  if (weekend) col.classList.add("weekend");
  if (isTodayUTC(jsDate)) {
    col.classList.add("today");
  }
  col.setAttribute("data-date", date.toString());
  col.style.transform = `translate(${xPos}px)`;
  // Date Label
  const dateLabel = document.createElement("div");
  dateLabel.className = "date-label";
  setDateLabel(dateLabel, jsDate, cal.locale);
  col.appendChild(dateLabel);
  // All day area
  const allDay = document.createElement("div");
  allDay.className = "all-day";
  col.appendChild(allDay);
  return col;
}

// Replaces a day's rendered events
export function renderDayLayout(
  container: HTMLElement,
  layout: DayLayout,
  data: Map<string, CalendarEvent>,
  selection: EventSelection,
  drag: EventDrag,
  resize: EventResize,
  hour12: boolean,
  taskLabel: string,
) {
  // Create events
  const events: HTMLDivElement[] = [];
  layout.map.forEach((eventLayout) => {
    const event = data.get(eventLayout.id);
    if (event) {
      events.push(
        EventEl(
          eventLayout,
          event,
          selection.has(event.id),
          drag.has(event.id),
          resize.has(event.id),
          hour12,
          taskLabel,
        ),
      );
    } else {
      console.warn(`Event ${eventLayout.id} not found in data cache`);
    }
  });
  container.replaceChildren(...events);
}

export function AllDayLabel(ctrler: AllDayEvents) {
  const allDay = document.createElement("button");
  allDay.className = "all-day-label";
  allDay.setAttribute("aria-label", ctrler.cal.labels.allDayEvents);
  const text = document.createElement("span");
  text.className = "all-day-label-text";
  text.innerText = ctrler.cal.labels.allDay;
  const expand = document.createElement("span");
  expand.className = "all-day-label-icon icon-expand";
  expand.innerHTML = expandIcon;
  const collapse = document.createElement("span");
  collapse.className = "all-day-label-icon icon-collapse";
  collapse.innerHTML = collapseIcon;
  allDay.append(text, expand, collapse);
  allDay.addEventListener("click", () => {
    if (ctrler.expanded) ctrler.collapse();
    else ctrler.expand();
  });
  ctrler.setLabel(allDay);
  return allDay;
}

export function AnchorEl(cal: PrimaveraCal) {
  const anchor = document.createElement("div");
  anchor.className = "top-left-anchor";
  const tz = document.createElement("div");
  tz.className = "tz-button";
  tz.innerText = getTimeZoneName(new Date(), cal.locale);
  anchor.appendChild(tz);
  return anchor;
}

export function TimesEl(cal: PrimaveraCal) {
  const labels = document.createElement("div");
  labels.className = "time-label-col";

  let pxOffset = 0;
  for (let i = 0; i <= 24; i++) {
    if (i >= 1 && i <= 24) {
      const label = document.createElement("div");
      label.className = "time-grid-label";
      label.textContent = getHourLabel(i, cal.hour12);
      label.style.right = `${cal.transform.margin}px`;
      label.style.top = `${pxOffset}px`;
      labels.appendChild(label);
    }
    pxOffset += cal.transform.hourPx;
  }
  return labels;
}

// Hidden (container gets .now-hidden) while today's column is scrolled fully out of view
export class NowMarker {
  cal: PrimaveraCal;
  label: HTMLDivElement;
  lastKey = ""; // minute + hourPx + visibility last rendered; skips DOM writes when unchanged
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
    const label = document.createElement("div");
    label.className = "now-label";
    this.label = label;
    this.update();
    return this;
  }
  // Cheap enough to call every frame
  update() {
    const now = new Date();
    const time = getTime(now.valueOf(), this.cal.hour12);
    const { hourPx } = this.cal.transform;
    const visible = this.todayInView(now);
    const key = `${time}_${hourPx}_${visible}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.cal.container?.classList.toggle("now-hidden", !visible);
    this.label.innerText = time;
    const y = this.cal.transform.timeToY(now);
    this.label.style.top = `${y}px`;
    this.cal.container?.style.setProperty("--now-y", `${y}px`); // per-day now line (css.ts)
    // Hide hour labels obscured by the now label
    const hourLabels = this.label.parentElement?.getElementsByClassName(
      "time-grid-label",
    );
    if (!hourLabels) return;
    for (let i = 0; i < hourLabels.length; i++) {
      const el = hourLabels[i] as HTMLElement;
      const labelY = (i + 1) * hourPx;
      el.style.visibility =
        visible && Math.abs(labelY - y) < this.cal.TIME_FONT_SIZE ? "hidden" : "";
    }
  }
  // Whether any part of today's column overlaps the viewport (right of the time column)
  todayInView(now: Date) {
    const { scrollable } = this.cal;
    if (!scrollable) return true;
    const { dayPx, timeColWidth } = this.cal.transform;
    const x = this.cal.transform.dateToX(utcZeroDate(now).valueOf());
    const left = scrollable.scrollLeft + timeColWidth;
    const right = scrollable.scrollLeft + scrollable.clientWidth;
    return x + dayPx > left && x < right;
  }
}
