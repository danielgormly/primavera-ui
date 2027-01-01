import { PrimaveraCal } from "../cal";
import { addDays, atLocalMinutes, getTimeRange, oneDayMs } from "../time";
import { EVENT_COMPACT_BELOW_PX } from "../css";
import { EdgeScroll } from "./autoscroll";
import { gridPoint, SNAP_MIN, SNAP_MS, timedTargets } from "./drag";
import {
  dispatchIntent,
  EVENT_CREATE_INTENT,
  type EventCreateIntentDetail,
} from "./intents";

export const DRAFT_CHANGE_EVENT = "cal-draft-change";

const TAP_MIN = 30; // length of a timed draft made by a double-click; a drag stretches by slots
const CREATE_THRESHOLD_PX = 4; // movement before a press on empty grid becomes a drag
// Longest a timed draft can be: at a day or more it would belong in the all-day row
const MAX_DURATION_MS = oneDayMs - SNAP_MS;

export interface Draft {
  start: Date;
  end: Date;
  allDay: boolean;
}

export interface DraftChangeDetail {
  draft: Draft | null;
}

// Fields the consumer supplies when committing a draft (e.g. the title typed into its editor)
export type DraftCommitFields = Omit<
  EventCreateIntentDetail,
  "start" | "end" | "allDay"
>;

type Area = "grid" | "all-day";

// Local midnight of the day column under scroll content x
export function dayAt(cal: PrimaveraCal, x: number) {
  const key = new Date(
    cal.transform.originDate + Math.floor(x / cal.transform.dayPx) * oneDayMs,
  );
  return new Date(key.getUTCFullYear(), key.getUTCMonth(), key.getUTCDate());
}

// Creates events from empty space. Double-clicking the time grid drafts half an hour,
// double-clicking the all-day row a whole day; dragging stretches a draft across slots (or
// days). Releasing leaves the draft highlighted and emits DRAFT_CHANGE_EVENT, so the consumer
// can open an editor beside it (see `rect()`). The consumer then calls `commit()`, which
// dispatches a create intent, or `discard()`. Escape and clicks elsewhere discard it too.
//
// A single click never drafts: it only dismisses an open draft (and, in cal.click, clears
// the selection and focuses the time).
export class EventCreate {
  cal: PrimaveraCal;
  draft: Draft | null = null; // shown, awaiting commit/discard
  private pending: {
    area: Area;
    x: number;
    y: number;
  } | null = null;
  private tapped = false; // the last press on empty space was released without dragging
  private dragging = false;
  private area: Area = "grid";
  private anchor = { start: 0, end: 0 }; // slot (or day) pressed, ms
  private client = { x: 0, y: 0 }; // last pointer position
  private gridLayer?: HTMLDivElement;
  private allDayLayer?: HTMLDivElement;
  suppressClick = false; // the click that ends a drag shouldn't change the selection
  private edgeScroll: EdgeScroll;
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
    this.edgeScroll = new EdgeScroll(cal);
  }
  get active() {
    return this.dragging;
  }
  // Primary button press on empty grid or all-day row arms a create.
  // Returns whether it claimed the press.
  mouseDown(event: MouseEvent) {
    this.suppressClick = false;
    if (event.button !== 0 || this.dragging) return false;
    // Modifiers are left for selection (shift is reserved for a marquee)
    if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return false;
    const target = event.target as Element | null;
    if (!target || target.closest("[data-event-id], .all-day-event-count")) return false;
    let area: Area;
    if (target.closest(".day-events")) area = "grid";
    else if (target.closest(".all-day, .all-day-events")) area = "all-day";
    else return false;
    this.pending = { area, x: event.clientX, y: event.clientY };
    window.addEventListener("mousemove", this.onMove);
    window.addEventListener("mouseup", this.onUp);
    return true;
  }
  private onMove = (event: MouseEvent) => {
    this.client = { x: event.clientX, y: event.clientY };
    if (this.pending) {
      const { x, y } = this.pending;
      if (Math.hypot(event.clientX - x, event.clientY - y) < CREATE_THRESHOLD_PX) {
        return;
      }
      this.begin();
    }
    if (this.dragging) {
      this.edgeScroll.move(event.clientX, event.clientY);
      this.update();
    }
  };
  private onUp = (event: MouseEvent) => {
    const pending = this.pending;
    if (pending) {
      // A single click only dismisses an open draft (the click clears the selection). The
      // second of a double-click drafts the default length (all-day: the day). Both presses
      // must be clicks: one that follows a drag's release closely isn't a double-click.
      this.stopListening();
      this.discard();
      const double = event.detail >= 2 && this.tapped;
      this.tapped = true;
      if (!double) return;
      this.client = { x: pending.x, y: pending.y };
      this.area = pending.area;
      this.anchor = this.slotAt(this.client.x, this.client.y, TAP_MIN);
      this.show(new Date(this.anchor.start), new Date(this.anchor.end));
      return;
    }
    if (this.dragging) {
      this.suppressClick = true;
      this.dragging = false;
      this.cal.container?.classList.remove("creating-events");
      this.stopListening();
      if (this.draft) this.emit();
    }
  };
  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation(); // don't also clear the selection
    this.suppressClick = true; // releasing the button afterwards still clicks
    this.cancel();
  };
  // Scrolling mid-drag moves the grid under a still pointer
  private onScroll = () => {
    if (this.dragging) this.update();
  };
  private begin() {
    const pending = this.pending!;
    this.pending = null;
    this.tapped = false;
    this.dragging = true;
    this.area = pending.area;
    this.client = { x: pending.x, y: pending.y };
    this.anchor = this.slotAt(pending.x, pending.y);
    this.cal.selection.clear();
    this.cal.timeFocus.clear();
    this.discard(); // replaced; the release emits the new one
    this.cal.container?.classList.add("creating-events");
    window.addEventListener("keydown", this.onKeyDown, true);
    this.cal.scrollable?.addEventListener("scroll", this.onScroll);
    this.edgeScroll.start(pending.x, pending.y, pending.area === "grid");
  }
  // The slot (time grid) or day (all-day row) under a client point, as ms
  // A timed slot starts on the snap grid and runs `length` minutes, pulled back to end by midnight
  private slotAt(clientX: number, clientY: number, length = SNAP_MIN) {
    const { hourPx } = this.cal.transform;
    const point = gridPoint(this.cal, clientX, clientY);
    const day = dayAt(this.cal, point.x);
    if (this.area === "all-day") {
      return { start: day.valueOf(), end: addDays(day, 1).valueOf() };
    }
    // Wall-clock minutes, floored to the slot the pointer is in and kept within the day
    const y = Math.min(Math.max(point.y, 0), 24 * hourPx - 1);
    const slot = Math.floor((y / hourPx) * 60 / SNAP_MIN) * SNAP_MIN;
    const minutes = Math.min(slot, 24 * 60 - length);
    return {
      start: atLocalMinutes(day, 0, minutes).valueOf(),
      end: atLocalMinutes(day, 0, minutes + length).valueOf(),
    };
  }
  // The draft spans the pressed slot and the slot under the pointer, whichever way it's dragged
  private update() {
    const slot = this.slotAt(this.client.x, this.client.y);
    let start = Math.min(this.anchor.start, slot.start);
    let end = Math.max(this.anchor.end, slot.end);
    if (this.area === "grid" && end - start > MAX_DURATION_MS) {
      // Capped on the side being dragged
      if (slot.start < this.anchor.start) start = end - MAX_DURATION_MS;
      else end = start + MAX_DURATION_MS;
    }
    if (this.draft?.start.valueOf() === start && this.draft.end.valueOf() === end) return;
    this.draft = {
      start: new Date(start),
      end: new Date(end),
      allDay: this.area === "all-day",
    };
    this.render();
  }
  private show(start: Date, end: Date) {
    this.draft = { start, end, allDay: this.area === "all-day" };
    this.cal.timeFocus.clear();
    this.render();
    this.emit();
  }
  // Highlights the draft; also re-run when the grid is resized
  render() {
    const { cal, draft } = this;
    if (!draft) {
      this.gridLayer?.remove();
      this.allDayLayer?.remove();
      this.gridLayer = this.allDayLayer = undefined;
      return;
    }
    if (draft.allDay) {
      this.gridLayer?.replaceChildren();
      if (!this.allDayLayer) {
        this.allDayLayer = document.createElement("div");
        this.allDayLayer.className = "all-day-drag-targets";
        cal.header?.appendChild(this.allDayLayer);
      }
      const div = document.createElement("div");
      div.className = "drag-target all-day-drag-target draft-target";
      const days = Math.round(
        (draft.end.valueOf() - draft.start.valueOf()) / oneDayMs,
      ); // DST days are 23/25h; rounding absorbs it
      const key = Date.UTC(
        draft.start.getFullYear(),
        draft.start.getMonth(),
        draft.start.getDate(),
      );
      div.style.transform = `translate(${cal.transform.dateToX(key)}px)`;
      div.style.width = `${cal.transform.dayPx * days - 3}px`;
      this.allDayLayer.replaceChildren(div);
      return;
    }
    this.allDayLayer?.replaceChildren();
    if (!this.gridLayer) {
      this.gridLayer = document.createElement("div");
      this.gridLayer.className = "drag-targets";
      cal.eventsContainer?.appendChild(this.gridLayer);
    }
    const targets = timedTargets(cal, draft.start, draft.end);
    for (const target of targets) {
      target.classList.add("draft-target");
      // Too short for the padded time label, see css.ts
      if (parseFloat(target.style.height) < EVENT_COMPACT_BELOW_PX) target.classList.add("compact");
    }
    const label = document.createElement("div");
    label.className = "draft-time";
    label.innerText = getTimeRange(draft.start.valueOf(), draft.end.valueOf(), cal.hour12);
    targets[0]?.appendChild(label);
    this.gridLayer.replaceChildren(...targets);
  }
  // Client rect of the draft highlight (its first day), for positioning an editor beside it
  rect(): DOMRect | null {
    const layer = this.draft?.allDay ? this.allDayLayer : this.gridLayer;
    return layer?.firstElementChild?.getBoundingClientRect() ?? null;
  }
  // Dispatches a create intent for the draft and clears it
  commit(fields: DraftCommitFields = {}) {
    const { draft } = this;
    if (!draft) return;
    this.clear();
    dispatchIntent(this.cal, EVENT_CREATE_INTENT, { ...fields, ...draft });
  }
  discard() {
    if (this.draft) this.clear();
  }
  private clear() {
    this.draft = null;
    this.render();
    this.emit();
  }
  // Escape mid-drag: drops an armed press or the draft being drawn (an open draft is kept)
  cancel() {
    this.stopListening();
    this.pending = null;
    if (!this.dragging) return;
    this.dragging = false;
    this.cal.container?.classList.remove("creating-events");
    this.draft = null;
    this.render(); // nothing was emitted for it yet
  }
  private stopListening() {
    this.pending = null;
    window.removeEventListener("mousemove", this.onMove);
    window.removeEventListener("mouseup", this.onUp);
    window.removeEventListener("keydown", this.onKeyDown, true);
    this.cal.scrollable?.removeEventListener("scroll", this.onScroll);
    this.edgeScroll.stop();
  }
  // Tears down an armed or active create and any open draft
  end() {
    this.cancel();
    this.discard();
  }
  private emit() {
    this.cal.container?.dispatchEvent(
      new CustomEvent<DraftChangeDetail>(DRAFT_CHANGE_EVENT, {
        detail: { draft: this.draft },
        bubbles: true,
      }),
    );
  }
}
