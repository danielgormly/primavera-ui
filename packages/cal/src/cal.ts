import { CalendarTransform } from "./transform";
import {
  lightScheme,
  darkScheme,
  Theme,
  lightEventSchemes,
  darkEventSchemes,
} from "./colours";
import { EventDB } from "./state";
import {
  getHourLabel,
  getStartOfWeek,
  getTimeZoneName,
  localZeroDate,
  utcZeroDate,
} from "./time";
import { type CalLabels, defaultLabels } from "./locale";
import { EventRenderCoordinator } from "./events/coordinator";
import { createCalStyleTag, createColoursStyleTag } from "./css";
import {
  AllDayLabel,
  AnchorEl,
  CalHeader,
  EventsContainer,
  setDateLabel,
  NowMarker,
  TimesEl,
} from "./events/dom";
import { AllDayEvents } from "./events/all-day";
import { EventSelection } from "./events/selection";
import { EventDrag } from "./events/drag";
import { EventResize } from "./events/resize";
import { EventCreate } from "./events/create";
import { EventClipboard, pastePointAt } from "./events/clipboard";
import { TimeFocus } from "./events/time-focus";
import { TASK_CHECK_SELECTOR, taskCheckClick } from "./events/task";
import {
  dispatchIntent,
  EVENT_DELETE_INTENT,
  eventRef,
  eventRefs,
} from "./events/intents";
import { RANGE_CHANGE_EVENT, type VisibleRange } from "./events/range";
import {
  CONTEXT_MENU_EVENT,
  EVENT_CONTEXT_MENU_EVENT,
  type ContextMenuDetail,
  type EventContextMenuDetail,
} from "./events/context-menu";

export type TimeFormat = "24hr" | "12hr";

let globalIndex = 0; // track id

// Snapping leans in the direction of travel: with 0.3, a scroll that stops
// more than 0.2 of a day past a date line carries on to the next one
const SNAP_BIAS = 0.3;

// Snap/arrow key scroll time grows with the distance travelled, within these bounds
const SCROLL_MIN_MS = 100;
const SCROLL_MAX_MS = 400;
const SCROLL_MS_PER_PX = 1.2;

// Primary Calendar component, mounts to a DOM element
const OVERLAY_SCROLLBAR_PX = 20; // covers Firefox/Safari overlay scrollbars incl. hover-expanded

export class PrimaveraCal {
  id: string;
  container?: HTMLDivElement;
  scrollable?: HTMLDivElement;
  scrollChild?: HTMLDivElement;
  eventsContainer?: HTMLDivElement;
  header?: HTMLDivElement;
  dayHeader?: HTMLDivElement;
  nowMarker?: NowMarker;
  allDayEvents?: AllDayEvents;
  anchor?: HTMLDivElement;
  theme: Theme = "dark";
  db: EventDB;
  transform: CalendarTransform;
  timeFormat: TimeFormat = "24hr";
  locale?: string; // BCP 47 tag, see setLocale()
  labels: CalLabels = defaultLabels;
  resized = false;
  scrollbarXHidden = false;
  pills = true; // the colour bar on each event's left edge, see setPills
  TIME_FONT_SIZE = 11;
  lastAction: number = performance.now();
  autoscrolling = false;
  snapTarget: number | null = null; // day (x index) a keyboard scroll is heading to
  snapTimeout?: ReturnType<typeof setTimeout>;
  scrollDir = 0; // sign of the last horizontal scroll movement
  scrollAnim: number | null = null; // rAF id of an in-flight snap/arrow key scroll
  touching = false;
  // current scene objects
  coordinator = new EventRenderCoordinator(this);
  selection = new EventSelection(this);
  drag = new EventDrag(this);
  resize = new EventResize(this);
  create = new EventCreate(this);
  clipboard = new EventClipboard(this);
  timeFocus = new TimeFocus(this);
  stats?: { begin: () => void; end: () => void };
  // Interactions
  dragSelect = false;
  suppressClick = false; // the click that follows a context menu press (ctrl+click on macOS)
  unsubscribeDB: () => void;
  styleTags: HTMLStyleElement[];
  resizeObserver?: ResizeObserver;
  frameId: number | null = null; // rAF id of the draw loop
  lastRangeKey = ""; // start + days of the last emitted cal-range-change
  destroyed = false;
  constructor(db: EventDB) {
    this.id = `primavera-cal-${globalIndex}`;
    globalIndex++;
    this.styleTags = [
      createCalStyleTag(this.id),
      createColoursStyleTag(this.id, lightEventSchemes, darkEventSchemes),
    ];
    this.transform = new CalendarTransform(this);
    this.db = db;
    this.unsubscribeDB = db.subscribe((change) => {
      this.coordinator.dataChanged(change);
      this.selection.reconcile(change);
    });
  }
  mount = (container: HTMLDivElement) => {
    if (this.destroyed) throw new Error("PrimaveraCal can't be mounted after cleanUp()");
    this.container = container;
    // Scrollable area
    container.id = this.id;
    container.classList.add(this.theme);
    container.toggleAttribute("data-no-pills", !this.pills);
    const scrollable = document.createElement("div");
    scrollable.className = "scrollable";
    // Scrolling content (empty)
    const scrollChild = document.createElement("div");
    scrollChild.className = "scroll-child";
    scrollChild.style.width = `${this.transform.scrollChildWidth}px`;
    // Events container
    const { header, dayHeader } = CalHeader();
    this.header = header;
    this.dayHeader = dayHeader;
    this.eventsContainer = EventsContainer();
    // All day events container (TODO: Move to DOM.ts)
    const allDayEvents = new AllDayEvents(this);
    this.allDayEvents = allDayEvents;
    // Now label (the line itself is drawn per day, see css.ts)
    const nowMarker = new NowMarker(this);
    this.nowMarker = nowMarker;
    // Attach everything
    const labels = TimesEl(this);
    const anchor = AnchorEl(this);
    this.anchor = anchor;
    const allDayLabel = AllDayLabel(this.allDayEvents);
    this.anchor.appendChild(allDayLabel);
    scrollable.appendChild(anchor);
    scrollable.append(scrollChild);
    container.appendChild(scrollable);
    labels.appendChild(nowMarker.label);
    nowMarker.lastKey = ""; // re-run now that the label has hour labels as siblings
    header.appendChild(allDayEvents.container);
    scrollChild.appendChild(this.header);
    scrollChild.appendChild(this.eventsContainer);
    scrollable.appendChild(labels);
    this.scrollable = scrollable;
    this.scrollChild = scrollChild;
    this.scrollChild.style.height = `${this.scrollHeight}px`; // Additional px to display 24:00
    this.resizeCal();
    this.transform.originDate = this.transform.calcOriginDate(); // TODO: Note that this is necessary
    this.resizeObserver = new ResizeObserver(() => {
      this.resized = true;
      this.act();
    });
    this.resizeObserver.observe(scrollable);
    scrollable.tabIndex = 0; // focusable so arrow keys reach keyDown
    // Snap once scrolling (incl. momentum) settles; debounce where scrollend is unsupported
    const supportsScrollEnd = "onscrollend" in window;
    if (supportsScrollEnd) {
      scrollable.addEventListener("scrollend", this.snapToDay);
    }
    scrollable.addEventListener("scroll", (event: Event) => {
      if (!supportsScrollEnd || this.snapTimeout !== undefined) {
        this.queueSnap();
      }
      const dx = scrollable.scrollLeft - this.transform.offset[0];
      if (dx !== 0) this.scrollDir = Math.sign(dx);
      // delta between each scroll event / time = velocity
      // current spot = limit of movement
      // this would introduce a slight lag but may look much better on safari ios for example, where the scroll event is fired at a slow rate.
      // while scrolling calculate
      // TODO: not really a problem on desktop: so consider listening to touchstart/touchmove events directly on iOS before implementing this!
      event.preventDefault();
      if (!event.target) return; // TODO: Why no dom event on event.target
      const target = event.target as typeof scrollable;
      this.transform.offset[1] = target.scrollTop;
      this.transform.offset[0] = target.scrollLeft;
      if (target.scrollTop < 10) {
        target.style.overscrollBehaviorY = "none";
      } else {
        // TODO: Don't set this so frequently (does the browser optimise for this?)
        target.style.overscrollBehaviorY = "auto";
      }
      this.act();
    });
    scrollable.addEventListener("mousemove", (event: MouseEvent) => {
      this.mouseMove(event);
    });
    scrollable.addEventListener("mousedown", (event: MouseEvent) => {
      this.mouseDown(event);
    });
    scrollable.addEventListener("click", (event: MouseEvent) => {
      this.click(event);
    });
    scrollable.addEventListener("contextmenu", (event: MouseEvent) => {
      this.contextMenu(event);
    });
    scrollable.addEventListener("keydown", (event: KeyboardEvent) => {
      this.keyDown(event);
    });
    // Wheel/touch scrolling takes over from any in-flight snap/arrow key scroll
    scrollable.addEventListener(
      "wheel",
      () => {
        if (this.scrollAnim === null) return;
        this.cancelScrollAnim();
        this.queueSnap(); // the wheel may not scroll anything, so can't rely on scrollend
      },
      { passive: true },
    );
    scrollable.addEventListener(
      "touchstart",
      () => {
        this.touching = true;
        this.cancelScrollAnim();
      },
      { passive: true },
    );
    const touchEnd = (event: TouchEvent) => {
      if (event.touches.length > 0) return;
      this.touching = false;
      this.queueSnap();
    };
    scrollable.addEventListener("touchend", touchEnd, { passive: true });
    scrollable.addEventListener("touchcancel", touchEnd, { passive: true });
    this.frame();
    this.resizeCal();
    this.scrollTo(getStartOfWeek(new Date()));
    this.scrollToTime(new Date());
  };
  // Scrolls vertically so `date`'s time of day sits in the middle of the visible time grid
  // (the area below the sticky header), or as close as the scroll range allows
  scrollToTime(date: Date) {
    const scrollable = this.scrollable;
    if (!scrollable) return;
    const headerPx = 26 * ((this.allDayEvents?.rows ?? 1) + 1); // matches css.ts
    const gridPx = scrollable.clientHeight - headerPx;
    const y = this.transform.timeToY(date) - gridPx / 2;
    scrollable.scrollTo(scrollable.scrollLeft, Math.max(0, y));
  }
  // Scrolls the local calendar day of `date` flush against the time column
  scrollTo(date: Date) {
    const x =
      this.transform.dateToX(utcZeroDate(date).valueOf()) -
      this.transform.timeColWidth;
    this.cancelScrollAnim();
    this.scrollable?.scrollTo(x, this.scrollable.scrollTop);
  }
  // Animates a day's leading date line flush against the time column.
  // Hand-rolled as native smooth scrolling can't take a duration.
  animateScrollToDay(day: number) {
    const scrollable = this.scrollable;
    if (!scrollable) return;
    if (this.scrollAnim !== null) cancelAnimationFrame(this.scrollAnim);
    const from = scrollable.scrollLeft;
    const to = day * this.transform.dayPx - this.transform.timeColWidth;
    const duration = Math.min(
      SCROLL_MAX_MS,
      SCROLL_MIN_MS + Math.abs(to - from) * SCROLL_MS_PER_PX,
    );
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      // Ease out, so retargeting mid-flight (held arrow key) doesn't stall
      scrollable.scrollLeft = from + (to - from) * (1 - (1 - t) ** 3);
      if (t < 1) {
        this.scrollAnim = requestAnimationFrame(step);
      } else {
        this.scrollAnim = null;
        this.snapTarget = null;
      }
    };
    this.scrollAnim = requestAnimationFrame(step);
  }
  cancelScrollAnim() {
    this.snapTarget = null;
    if (this.scrollAnim === null) return;
    cancelAnimationFrame(this.scrollAnim);
    this.scrollAnim = null;
  }
  // Snaps once scroll events have stopped arriving
  queueSnap() {
    clearTimeout(this.snapTimeout);
    this.snapTimeout = setTimeout(() => {
      this.snapTimeout = undefined;
      this.snapToDay();
    }, 150);
  }
  snapToDay = () => {
    // Our own animation's scrolls fire scrollend too
    if (!this.scrollable || this.scrollAnim !== null || this.touching) return;
    this.snapTarget = null;
    const { dayPx, timeColWidth } = this.transform;
    const pos = (this.scrollable.scrollLeft + timeColWidth) / dayPx;
    const day = Math.round(pos + this.scrollDir * SNAP_BIAS);
    const x = day * dayPx - timeColWidth;
    if (Math.abs(x - this.scrollable.scrollLeft) < 1) return; // already on a line (subpixel tolerance)
    this.animateScrollToDay(day);
  };
  keyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && this.clipboard.point) {
      this.clipboard.dismiss();
      return;
    }
    if (event.key === "Escape" && this.create.draft) {
      this.create.discard();
      return;
    }
    if (event.key === "Escape" && this.selection.ids.size) {
      this.selection.clear();
      return;
    }
    if (event.key === "Escape" && this.timeFocus.point) {
      this.timeFocus.clear();
      return;
    }
    if (
      (event.key === "Delete" || event.key === "Backspace") &&
      this.selection.ids.size
    ) {
      event.preventDefault();
      const events = eventRefs(this, this.selection.ids);
      if (events.length) dispatchIntent(this, EVENT_DELETE_INTENT, { events });
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!this.scrollable) return;
    // Native arrow scrolling moves a fixed few px, which would just snap back to the same day
    event.preventDefault();
    const dir = event.key === "ArrowRight" ? 1 : -1;
    const { dayPx, timeColWidth } = this.transform;
    const pos = (this.scrollable.scrollLeft + timeColWidth) / dayPx;
    if (this.snapTarget === null) {
      // Next date line in the direction of travel
      const slop = 1 / dayPx;
      this.snapTarget =
        dir > 0 ? Math.floor(pos + slop) + 1 : Math.ceil(pos - slop) - 1;
    } else {
      // Taps accumulate, but a held key shouldn't queue days faster than they scroll
      if (event.repeat && Math.abs(this.snapTarget - pos) > 1) return;
      this.snapTarget += dir;
    }
    this.animateScrollToDay(this.snapTarget);
  }
  enableStats(stats: { begin: () => void; end: () => void }) {
    this.stats = stats;
  }
  get colourScheme() {
    if (this.theme === "light") return lightScheme;
    else return darkScheme;
  }
  mouseMove(_: MouseEvent) {
    this.act();
  }
  // Click selects an event; shift/cmd/ctrl-click adds or removes it. Clicking empty
  // space clears the selection and focuses the time there.
  click(event: MouseEvent) {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    if (this.drag.suppressClick || this.resize.suppressClick || this.create.suppressClick) {
      this.drag.suppressClick = this.resize.suppressClick = this.create.suppressClick = false;
      return;
    }
    const target = event.target as Element | null;
    if (!target) return;
    if (taskCheckClick(this, target)) return; // toggles; leaves the selection alone
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const eventEl = target.closest<HTMLElement>("[data-event-id]");
    const id = eventEl?.dataset.eventId;
    if (id) {
      if (additive) this.selection.toggle(id);
      else this.selection.set([id]);
      return;
    }
    if (additive) return;
    if (target.closest(".day-events, .all-day, .all-day-events")) {
      if (target.closest(".all-day-event-count")) return; // expands instead
      this.selection.clear();
      if (this.create.draft) return; // a double-click: the draft takes the time's place
      const point = pastePointAt(this, target, event.clientX, event.clientY);
      if (point) this.timeFocus.set(point);
    }
  }
  // A context menu press isn't a click or the start of a drag. On macOS ctrl+click is a primary
  // button press, so it arms a drag (or resize) before `contextmenu` fires, and with a native
  // menu open the mouseup never arrives. Whatever was armed or underway is dropped, and the
  // click that may follow is swallowed. The consumer is told where to put a menu: for an event,
  // or for the point pressed on empty space (which is marked while the consumer's menu is up).
  contextMenu(event: MouseEvent) {
    this.clipboard.dismiss();
    this.drag.end();
    this.resize.end();
    this.create.cancel();
    this.suppressClick = true;
    const id = (event.target as Element | null)?.closest<HTMLElement>("[data-event-id]")
      ?.dataset.eventId;
    const calEvent = id ? this.db.get(id) : undefined;
    if (!calEvent) {
      if (!id) this.emptyContextMenu(event);
      return;
    }
    this.create.discard(); // like any other press on an event
    // The menu acts on the selection: an unselected event replaces it, a selected one keeps it
    if (!this.selection.has(calEvent.id)) this.selection.set([calEvent.id]);
    const shown = this.container?.dispatchEvent(
      new CustomEvent<EventContextMenuDetail>(EVENT_CONTEXT_MENU_EVENT, {
        detail: {
          ...eventRef(calEvent),
          clientX: event.clientX,
          clientY: event.clientY,
        },
        bubbles: true,
        cancelable: true,
      }),
    );
    if (shown === false) event.preventDefault(); // the consumer's menu replaces the native one
  }
  emptyContextMenu(event: MouseEvent) {
    const point = pastePointAt(this, event.target as Element | null, event.clientX, event.clientY);
    if (!point) return;
    const shown = this.container?.dispatchEvent(
      new CustomEvent<ContextMenuDetail>(CONTEXT_MENU_EVENT, {
        detail: { ...point, clientX: event.clientX, clientY: event.clientY },
        bubbles: true,
        cancelable: true,
      }),
    );
    if (shown !== false) return; // native menu: no telling when it closes, so nothing is marked
    event.preventDefault();
    this.timeFocus.clear(); // one marked point at a time
    this.clipboard.mark(point);
  }
  mouseDown(event: MouseEvent) {
    this.suppressClick = false;
    this.clipboard.dismiss();
    // A task's checkbox only toggles (on click): no drag, resize or draft, draft kept
    if ((event.target as Element | null)?.closest(TASK_CHECK_SELECTOR)) {
      this.drag.suppressClick = this.resize.suppressClick = this.create.suppressClick = false;
      return;
    }
    // Edge handles resize; anywhere else on an event drags it; empty space drafts a new event
    if (this.resize.mouseDown(event)) return this.create.discard();
    if (this.create.mouseDown(event)) return;
    this.drag.mouseDown(event);
    if (this.drag.pending) this.create.discard();
    // TODO: This may have to go in interactions/ui-objects - or just check if we've hit something
    if (event.shiftKey) {
      // TODO: Start drag select
      this.dragSelect = true;
      // we need to place an origin for the selection box, after a few px movement we can start a 1x1 outlined box
      // and update with each frame from origin
      // add a mouse up event here too (or maybe it's just active all the time) and kill the dragSelect when finished
    }
    if (!event.shiftKey) {
      // && event!
      // Regular drag of event (everything internal, except the edges!)
      // Regular drag of event internal adjacent to top edge - drag start of event (can invert to end of event)
      // Regular drag of event internal adjacent to bottom edge - drag end of event (can invert to start of event)
      // - nb. ghost event stays in place, while opaque event gets dragged
    }
  }
  get hour12() {
    return this.timeFormat === "12hr";
  }
  // Relabels everything showing a time; layouts don't change, so no worker round trip
  setTimeFormat(format: TimeFormat) {
    if (format === this.timeFormat) return;
    this.timeFormat = format;
    this.container
      ?.querySelectorAll<HTMLElement>(".time-grid-label")
      .forEach((el, i) => (el.textContent = getHourLabel(i + 1, this.hour12)));
    if (this.nowMarker) this.nowMarker.lastKey = "";
    this.coordinator.relabel();
    this.create.render();
    this.act();
  }
  // Switches language: `locale` (a BCP 47 tag e.g. "fr", "pt-BR") words the day headings and
  // time zone, and `labels` supplies the calendar's own words in that language. Labels left
  // out are English, whatever was set before; no locale restores the default look. Works
  // before or after mount. Throws a RangeError for a malformed tag. The time format is
  // separate, see setTimeFormat().
  setLocale(locale?: string, labels: Partial<CalLabels> = {}) {
    if (locale !== undefined) Intl.DateTimeFormat.supportedLocalesOf(locale); // throws if malformed
    this.locale = locale;
    this.labels = { ...defaultLabels, ...labels };
    const { container } = this;
    if (!container) return;
    this.dayHeader?.querySelectorAll<HTMLElement>(".cal-header-col").forEach((col) => {
      const label = col.querySelector<HTMLElement>(".date-label");
      if (label) setDateLabel(label, new Date(Number(col.dataset.date)), locale);
    });
    const tz = container.querySelector<HTMLElement>(".tz-button");
    if (tz) tz.innerText = getTimeZoneName(new Date(), locale);
    container
      .querySelector(".all-day-label")
      ?.setAttribute("aria-label", this.labels.allDayEvents);
    const allDayText = container.querySelector<HTMLElement>(".all-day-label-text");
    if (allDayText) allDayText.innerText = this.labels.allDay;
    this.coordinator.relabel(); // task checkbox names, all-day counts
    this.act();
  }
  changeTheme = (theme: Theme) => {
    this.container?.classList.remove(this.theme);
    this.theme = theme;
    this.container?.classList.add(theme);
    this.act();
  };
  setDaysVisible(count = 7) {
    if (count > 100) {
      console.warn(`Count cannot be greater than 100, count=${count}`);
      return;
    }
    this.transform.daysVisible = count;
    this.resized = true;
    this.act();
  }
  // Shows or hides the pill: the colour bar on each event's left edge. Before or after mount.
  setPills(visible: boolean) {
    this.pills = visible;
    this.container?.toggleAttribute("data-no-pills", !visible);
  }
  // Hides the horizontal scrollbar while keeping horizontal scrolling. Per-axis scrollbar CSS isn't
  // cross-browser, so the scrollable is made taller by the scrollbar's height and the overflow clipped.
  setScrollbarXHidden(hidden: boolean) {
    this.scrollbarXHidden = hidden;
    this.container?.toggleAttribute("data-hide-scrollbar-x", hidden);
    this.measureScrollbarX();
  }
  measureScrollbarX() {
    if (!this.container || !this.scrollable) return;
    // Classic scrollbars take layout space and can be measured. Overlay scrollbars (macOS default)
    // measure 0 but still draw over the bottom edge, so clip a fixed amount and pad the vertical
    // scroll range by the same so the bottom of the day stays reachable.
    const measured = this.scrollable.offsetHeight - this.scrollable.clientHeight;
    const clip = measured > 0 ? measured : OVERLAY_SCROLLBAR_PX;
    this.container.style.setProperty("--scrollbar-x", `${clip}px`);
    this.container.style.setProperty("--scrollbar-x-pad", `${clip - measured}px`);
  }
  // The days in view: local midnight of the first visible day, up to (excluding) local
  // midnight after the last. Mid-scroll, the first day is the one a snap would land on.
  get visibleRange(): VisibleRange | null {
    if (!this.scrollable) return null;
    const { dayPx, timeColWidth, originDate, daysVisible } = this.transform;
    const day = Math.round((this.scrollable.scrollLeft + timeColWidth) / dayPx);
    const start = localZeroDate(new Date(originDate + day * 864e5));
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + daysVisible);
    return { start, end, days: daysVisible };
  }
  emitRangeChange() {
    const range = this.visibleRange;
    if (!range) return;
    const key = `${range.start.valueOf()}:${range.days}`;
    if (key === this.lastRangeKey) return;
    this.lastRangeKey = key;
    this.container?.dispatchEvent(
      new CustomEvent<VisibleRange>(RANGE_CHANGE_EVENT, { detail: range, bubbles: true }),
    );
  }
  get scrollHeight() {
    return this.transform.hourPx * 24;
  }
  act = () => (this.lastAction = performance.now());
  resizeCal = () => {
    // Taking initial scroll position into account
    if (!this.scrollable || !this.scrollChild) return;
    this.cancelScrollAnim(); // its target px is stale once dayPx changes
    const nearestDayX = this.transform.getNearestDay();
    this.transform.refitCal(
      this.scrollable.offsetWidth - this.transform.timeColWidth,
    );
    this.scrollChild.style.width = `${this.transform.scrollChildWidth}px`;
    this.scrollable.scrollTo(
      nearestDayX * this.transform.dayPx - this.transform.timeColWidth,
      this.scrollable.scrollTop,
    );
    if (this.scrollbarXHidden) this.measureScrollbarX(); // size can change with zoom
    this.resized = false;
  };
  // Main draw loop; run inside a request animation frame
  draw() {
    if (this.resized) {
      this.resizeCal();
      this.coordinator.resize();
      this.create.render(); // dayPx changed
      this.clipboard.render();
      this.timeFocus.render();
    }
    this.transform.updateClipspace();
    this.coordinator.tick();
    this.emitRangeChange();
  }
  frame() {
    if (this.destroyed) return;
    this.frameId = requestAnimationFrame(() => {
      this.stats?.begin();
      if (performance.now() - this.lastAction < 100) {
        this.draw();
      }
      this.nowMarker?.update(); // keeps ticking while idle; no-op unless the minute changes
      this.frame();
      this.stats?.end();
    });
  }
  // Tears down everything the constructor and mount() set up: the draw loop, listeners,
  // timers, workers, style tags and DOM. The instance can't be mounted again afterwards.
  cleanUp() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
    this.cancelScrollAnim();
    clearTimeout(this.snapTimeout);
    this.snapTimeout = undefined;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.drag.end();
    this.resize.end();
    this.clipboard.dismiss();
    this.timeFocus.clear();
    this.create.end(); // emits a null draft if one was open, so the consumer can close its editor
    this.unsubscribeDB();
    this.coordinator.destroy();
    for (const tag of this.styleTags) tag.remove();
    this.styleTags = [];
    this.scrollable?.remove();
    if (this.container) {
      this.container.classList.remove(this.theme);
      if (this.container.id === this.id) this.container.removeAttribute("id");
    }
  }
}
