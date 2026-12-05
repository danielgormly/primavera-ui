import { PrimaveraCal } from "../cal";
import { CalendarEvent } from "../model";
import {
  addDays,
  getTimeRange,
  gridY,
  minutesOfDay,
  oneDayMs,
  utcZeroDate,
} from "../time";
import { EdgeScroll } from "./autoscroll";
import { dispatchIntent, EVENT_CHANGE_INTENT, eventRefs } from "./intents";

const DRAG_THRESHOLD_PX = 4; // movement before a press on an event becomes a drag
export const SNAP_MIN = 15; // the grabbed event's start snaps to quarter hours (wall clock)
export const SNAP_MS = SNAP_MIN * 60_000;
const STACK_MAX = 3; // events stacked beneath the grabbed one in the preview
const STACK_OFFSET_PX = 4;
const MIN_TIMED_HEIGHT = 22; // matches calcDayLayout

interface Delta {
  days: number; // calendar days, so moves keep wall-clock time across DST
  minutes: number; // wall-clock minutes added after the day shift; timed events only
}

// Rendered in the all-day row rather than the time grid (see coordinator.tick)
function isAllDayRow(event: CalendarEvent) {
  return (
    event.allDay || event.end.valueOf() - event.start.valueOf() >= oneDayMs
  );
}

// Where an event lands for a given delta. All-day events only move by whole days.
function moved(event: CalendarEvent, delta: Delta) {
  if (event.allDay) {
    return {
      start: addDays(event.start, delta.days),
      end: addDays(event.end, delta.days),
    };
  }
  const start = addDays(event.start, delta.days);
  start.setMinutes(start.getMinutes() + delta.minutes); // wall clock, like the grid
  const end = new Date(start.valueOf() + event.end.valueOf() - event.start.valueOf());
  return { start, end };
}

// Pointer in scroll content px, with y measured from the top of the time grid
export function gridPoint(cal: PrimaveraCal, clientX: number, clientY: number) {
  const scrollable = cal.scrollable!;
  const x =
    clientX - scrollable.getBoundingClientRect().left + scrollable.scrollLeft;
  // .day-events sits below the (animated) all-day row; measure rather than recompute
  const grid = cal.eventsContainer?.querySelector(".day-events");
  const top = grid
    ? grid.getBoundingClientRect().top
    : scrollable.getBoundingClientRect().top - scrollable.scrollTop;
  return { x, y: clientY - top };
}

// Snaps a vertical grid drag from a wall-clock time: the grid is laid out in clock hours,
// so travel is converted to clock minutes (not elapsed ms) and snapped on the local clock.
// On DST days the result then lands where the pointer is.
export function snapToGrid(minutes: number, dy: number, hourPx: number) {
  return Math.round((minutes + (dy / hourPx) * 60) / SNAP_MIN) * SNAP_MIN;
}

// Blue outlines for a timed event spanning start-end: one per day it touches (e.g. crossing
// midnight). Positioned for a .drag-targets layer in the events container.
export function timedTargets(cal: PrimaveraCal, start: Date, end: Date) {
  const { dayPx, hourPx } = cal.transform;
  const startDay = utcZeroDate(start).valueOf();
  const lastDay = utcZeroDate(new Date(Math.max(start.valueOf(), end.valueOf() - 1))).valueOf();
  const targets: HTMLDivElement[] = [];
  for (let day = startDay; day <= lastDay; day += oneDayMs) {
    const date = new Date(day);
    const localStart = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const localEnd = addDays(localStart, 1);
    const from = Math.max(start.valueOf(), localStart.valueOf());
    const to = Math.min(end.valueOf(), localEnd.valueOf());
    const y = gridY(from, localEnd.valueOf(), hourPx);
    const div = document.createElement("div");
    div.className = "drag-target";
    div.style.transform = `translate(${cal.transform.dateToX(day)}px, ${y}px)`;
    div.style.width = `calc(${dayPx}px - var(--day-gap-right))`;
    const height = gridY(to, localEnd.valueOf(), hourPx) - y; // clock hours, as calcDayLayout
    div.style.height = `${Math.max(height, MIN_TIMED_HEIGHT)}px`;
    targets.push(div);
  }
  return targets;
}

// Drags events. The grabbed event is copied into a preview following the cursor, with up to
// three more of the moving events stacked beneath it; the originals stay put, faded, and a blue
// outline marks where every moving event will land. Dropping dispatches a change intent: the
// consumer applies it to its store, and the db update moves the events for real.
// Escape cancels.
export class EventDrag {
  cal: PrimaveraCal;
  ids = new Set<string>(); // events being dragged (empty when idle)
  pending: {
    id: string;
    x: number;
    y: number;
    el: HTMLElement;
    additive: boolean;
  } | null = null;
  private grabbed?: CalendarEvent;
  private fromAllDayRow = false; // grabbed in the all-day row: the drag moves whole days only
  private origin = { x: 0, y: 0 }; // pointer at drag start, in scroll content px
  private client = { x: 0, y: 0 }; // last pointer position
  private grabOffset = { x: 0, y: 0 }; // pointer offset within the grabbed element
  private delta: Delta = { days: 0, minutes: 0 };
  private deltaKey = "";
  private allDayTops = new Map<string, number>(); // y of each all-day event's lane
  private preview?: HTMLDivElement;
  private cardTimes: { id: string; el: HTMLElement }[] = []; // preview time labels, kept on the drop time
  private gridTargets?: HTMLDivElement;
  private allDayTargets?: HTMLDivElement;
  private edgeScroll: EdgeScroll;
  suppressClick = false; // the click that ends a drag shouldn't change the selection
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
    this.edgeScroll = new EdgeScroll(cal);
  }
  get active() {
    return this.ids.size > 0;
  }
  has(id: string) {
    return this.ids.has(id);
  }
  // Primary button press on an event arms a drag; it starts once the pointer travels
  mouseDown(event: MouseEvent) {
    this.suppressClick = false;
    if (event.button !== 0 || this.active) return;
    const el = (event.target as Element | null)?.closest<HTMLElement>(
      "[data-event-id]",
    );
    const id = el?.dataset.eventId;
    if (!el || !id || !this.cal.db.has(id)) return;
    this.pending = {
      id,
      x: event.clientX,
      y: event.clientY,
      el,
      additive: event.shiftKey || event.metaKey || event.ctrlKey,
    };
    window.addEventListener("mousemove", this.onMove);
    window.addEventListener("mouseup", this.onUp);
  }
  private onMove = (event: MouseEvent) => {
    this.client = { x: event.clientX, y: event.clientY };
    if (this.pending) {
      const { x, y } = this.pending;
      if (Math.hypot(event.clientX - x, event.clientY - y) < DRAG_THRESHOLD_PX) {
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
  // Scrolling mid-drag moves the grid under a still pointer
  private onScroll = () => {
    if (this.active) this.update();
  };
  private start() {
    const pending = this.pending!;
    this.pending = null;
    const { cal } = this;
    const grabbed = cal.db.get(pending.id);
    if (!grabbed || !cal.container) return;
    // Dragging an unselected event drags it alone (or adds it, with a modifier held)
    if (!cal.selection.has(grabbed.id)) {
      if (pending.additive) cal.selection.toggle(grabbed.id);
      else cal.selection.set([grabbed.id]);
    }
    this.grabbed = grabbed;
    this.fromAllDayRow = !!pending.el.closest(".all-day-events");
    this.ids = new Set([grabbed.id]); // grabbed first: it tops the preview stack
    for (const id of cal.selection.ids) if (cal.db.has(id)) this.ids.add(id);
    this.origin = gridPoint(this.cal, pending.x, pending.y);
    const rect = pending.el.getBoundingClientRect();
    this.grabOffset = { x: pending.x - rect.left, y: pending.y - rect.top };
    this.delta = { days: 0, minutes: 0 };
    this.deltaKey = "";
    // Keep each all-day event's lane for its outline (lanes only exist in the rendered DOM)
    this.allDayTops.clear();
    const allDayRect = cal.allDayEvents?.container.getBoundingClientRect();
    if (allDayRect) {
      for (const el of cal.allDayEvents!.container.querySelectorAll<HTMLElement>(
        ".all-day-event[data-event-id]",
      )) {
        const id = el.dataset.eventId!;
        if (this.ids.has(id) && !this.allDayTops.has(id)) {
          this.allDayTops.set(id, el.getBoundingClientRect().top - allDayRect.top);
        }
      }
    }
    this.buildPreview(pending.el, rect);
    this.gridTargets = document.createElement("div");
    this.gridTargets.className = "drag-targets";
    cal.eventsContainer?.appendChild(this.gridTargets);
    this.allDayTargets = document.createElement("div");
    this.allDayTargets.className = "all-day-drag-targets";
    cal.header?.appendChild(this.allDayTargets);
    this.syncDom(true);
    cal.container.classList.add("dragging-events");
    window.addEventListener("keydown", this.onKeyDown, true);
    cal.scrollable?.addEventListener("scroll", this.onScroll);
    // Whole days only from the all-day row, so no vertical scrolling there
    this.edgeScroll.start(pending.x, pending.y, !this.fromAllDayRow);
  }
  // A copy of the grabbed element on top, with copies of up to STACK_MAX more events beneath
  private buildPreview(grabbedEl: HTMLElement, rect: DOMRect) {
    const container = this.cal.container!;
    const preview = document.createElement("div");
    preview.className = "drag-preview";
    const cards: HTMLElement[] = [];
    this.cardTimes = [];
    for (const id of this.ids) {
      if (cards.length > STACK_MAX) break;
      const source =
        id === this.grabbed!.id
          ? grabbedEl
          : container.querySelector<HTMLElement>(
              `[data-event-id="${CSS.escape(id)}"]`,
            );
      if (!source) continue; // not rendered (scrolled away); nothing to copy
      const card = source.cloneNode(true) as HTMLElement;
      card.classList.remove("dragging");
      card.classList.add("drag-card");
      delete card.dataset.eventId; // keep syncDom and click handling off it
      Object.assign(card.style, {
        transform: "none",
        left: `${cards.length * STACK_OFFSET_PX}px`,
        top: `${cards.length * STACK_OFFSET_PX}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        zIndex: `${STACK_MAX + 1 - cards.length}`,
      });
      const time = card.querySelector<HTMLElement>(".event-time");
      if (time) this.cardTimes.push({ id, el: time });
      cards.push(card);
    }
    preview.append(...cards);
    // Shown in the top layer, above everything on the page whatever its z-index, while staying
    // in the calendar's DOM so its styles and CSS vars still apply. Without popover support
    // it's position: fixed at --primavera-cal-drag-z-index (css.ts).
    preview.popover = "manual";
    container.appendChild(preview);
    if (typeof preview.showPopover === "function") preview.showPopover();
    this.preview = preview;
  }
  private update() {
    const { cal, grabbed } = this;
    if (!grabbed || !cal.container) return;
    // Preview follows the pointer, holding the grab point (it's fixed to the viewport)
    this.preview!.style.transform = `translate(${this.client.x - this.grabOffset.x}px, ${
      this.client.y - this.grabOffset.y
    }px)`;
    // Delta from day columns crossed and, for timed grabs, the snapped vertical travel
    const { dayPx, hourPx } = cal.transform;
    const now = gridPoint(this.cal, this.client.x, this.client.y);
    const days =
      Math.floor(now.x / dayPx) - Math.floor(this.origin.x / dayPx);
    let minutes = 0;
    if (!this.fromAllDayRow && !grabbed.allDay) {
      const from = minutesOfDay(grabbed.start);
      minutes = snapToGrid(from, now.y - this.origin.y, hourPx) - from;
    }
    const key = `${days}_${minutes}`;
    if (key === this.deltaKey) return;
    this.deltaKey = key;
    this.delta = { days, minutes };
    this.renderTargets();
  }
  // Blue outline wherever each moving event will land
  private renderTargets() {
    const { cal } = this;
    const { dayPx } = cal.transform;
    const grid: HTMLDivElement[] = [];
    const allDay: HTMLDivElement[] = [];
    for (const id of this.ids) {
      const event = cal.db.get(id);
      if (!event) continue;
      const { start, end } = moved(event, this.delta);
      const startDay = utcZeroDate(start).valueOf();
      const lastDay = utcZeroDate(new Date(Math.max(start.valueOf(), end.valueOf() - 1))).valueOf();
      if (isAllDayRow(event)) {
        const div = document.createElement("div");
        div.className = "drag-target all-day-drag-target";
        const days = Math.round((lastDay - startDay) / oneDayMs) + 1;
        div.style.transform = `translate(${cal.transform.dateToX(startDay)}px, ${
          this.allDayTops.get(id) ?? 0
        }px)`;
        div.style.width = `${dayPx * days - 3}px`;
        allDay.push(div);
        continue;
      }
      grid.push(...timedTargets(cal, start, end));
    }
    this.gridTargets?.replaceChildren(...grid);
    this.allDayTargets?.replaceChildren(...allDay);
    for (const { id, el } of this.cardTimes) {
      const event = cal.db.get(id);
      if (!event) continue;
      const { start, end } = moved(event, this.delta);
      el.innerText = getTimeRange(start.valueOf(), end.valueOf(), cal.hour12);
    }
  }
  private drop() {
    const { days, minutes } = this.delta;
    if (days === 0 && minutes === 0) return;
    const changes = eventRefs(this.cal, this.ids).map((ref) => {
      const event = this.cal.db.get(ref.id)!;
      return { ...ref, patch: moved(event, this.delta) };
    });
    if (changes.length) dispatchIntent(this.cal, EVENT_CHANGE_INTENT, { changes });
  }
  // Tears down an armed or active drag
  end() {
    this.pending = null;
    window.removeEventListener("mousemove", this.onMove);
    window.removeEventListener("mouseup", this.onUp);
    window.removeEventListener("keydown", this.onKeyDown, true);
    this.cal.scrollable?.removeEventListener("scroll", this.onScroll);
    this.edgeScroll.stop();
    if (!this.active) return;
    this.preview?.remove();
    this.gridTargets?.remove();
    this.allDayTargets?.remove();
    this.preview = this.gridTargets = this.allDayTargets = undefined;
    this.cardTimes = [];
    this.syncDom(false);
    this.ids = new Set();
    this.grabbed = undefined;
    this.cal.container?.classList.remove("dragging-events");
  }
  // Fades the originals; elements rendered mid-drag pick it up on creation
  private syncDom(dragging: boolean) {
    for (const id of this.ids) {
      this.cal.container
        ?.querySelectorAll(`[data-event-id="${CSS.escape(id)}"]`)
        .forEach((el) => el.classList.toggle("dragging", dragging));
    }
  }
}
