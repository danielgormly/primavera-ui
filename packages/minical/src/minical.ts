import { ROW_PX, SLIDE_EASING, SLIDE_MS, createMiniCalStyleTag } from "./css";
import {
  type DateShift,
  dayStamp,
  daysInMonth,
  daysIntoWeek,
  monthWeeks,
  nearestEnabledDay,
  parseDayStamp,
  sameMonth,
  shiftDate,
  startOfDay,
  startOfMonth,
  weeksBetween,
} from "./dates";
import { COLLAPSE_CHANGE_EVENT, DAY_PICK_EVENT, MONTH_CHANGE_EVENT } from "./events";
import {
  type MiniCalLabels,
  type MonthFormat,
  defaultLabels,
  getDateLabel,
  getMonthLabel,
  getWeekdayLabels,
} from "./locale";

export type Theme = "light" | "dark";

export interface MiniCalOptions {
  month?: Date; // any day in the month to show first; this month if left out
  weekStart?: number; // first day of the week, 0 (Sunday) to 6 (Saturday); Monday if left out
  fixedWeeks?: boolean; // always draw six weeks so the height holds as months page by; default true
  monthFormat?: MonthFormat; // "Nov 2026" (short, the default) or "November 2026" (long)
  collapsed?: boolean; // start collapsed to just today's date, see setCollapsed(); default false
}

// Days to shade as one band. Same shape as @primavera-ui/cal's VisibleRange, so a
// `cal-range-change` detail can be passed straight in.
export interface MiniCalRange {
  start: Date; // first day
  end: Date; // the day after the last (exclusive)
}

const SVG_NS = "http://www.w3.org/2000/svg";
// A move of up to this many weeks slides through every week on the way. A longer one (a year,
// a jump to a far date) slides the new month in straight after the old, skipping the weeks between.
const MAX_SLIDE_WEEKS = 14;

// A week in the strip. Its days never change, only their marks.
interface WeekRow {
  stamp: string; // of the week's first day
  date: Date; // the week's first day
  el: HTMLDivElement;
  days: { cell: HTMLDivElement; button: HTMLButtonElement; stamp: string; date: Date }[];
}

interface Slide {
  weeks: Date[]; // first days of the rows to hold while sliding, top to bottom
  contiguous: boolean; // whether those rows are one unbroken run of weeks
  from: number; // px of the strip above the viewport's top edge at the start
  to: number; // and at the end
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function icon(size: number, viewBox: string, d: string, stroked: boolean) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", d);
  if (stroked) {
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.5");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
  } else {
    path.setAttribute("fill", "currentColor");
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("clip-rule", "evenodd");
  }
  svg.appendChild(path);
  return svg;
}

const CHEVRON_UP = "M2 6.5 5 3.5 8 6.5";
const CHEVRON_DOWN = "M2 3.5 5 6.5 8 3.5";
const MINUS = "M2 5H8";
const PLUS = "M2 5H8M5 2V8";
// Radix Icons' `reset` (MIT): a return arrow
const RESET =
  "M4.85355 2.14645C5.04882 2.34171 5.04882 2.65829 4.85355 2.85355L3.70711 4H9C11.4853 4 13.5 6.01472 13.5 8.5C13.5 10.9853 11.4853 13 9 13H5C4.72386 13 4.5 12.7761 4.5 12.5C4.5 12.2239 4.72386 12 5 12H9C10.933 12 12.5 10.433 12.5 8.5C12.5 6.567 10.933 5 9 5H3.70711L4.85355 6.14645C5.04882 6.34171 5.04882 6.65829 4.85355 6.85355C4.65829 7.04882 4.34171 7.04882 4.14645 6.85355L2.14645 4.85355C1.95118 4.65829 1.95118 4.34171 2.14645 4.14645L4.14645 2.14645C4.34171 1.95118 4.65829 1.95118 4.85355 2.14645Z";

function button(className: string, child: Element) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.appendChild(child);
  return el;
}

let globalIndex = 0;

// Mini calendar: a month at a glance, mounts to a DOM element. See spec.md.
export class PrimaveraMiniCal {
  id: string;
  container?: HTMLElement;
  root?: HTMLDivElement;
  theme: Theme = "dark";
  locale?: string; // BCP 47 tag, see setLocale()
  labels: MiniCalLabels = defaultLabels;
  weekStart: number;
  fixedWeeks: boolean;
  monthFormat: MonthFormat;
  month: Date; // first day of the month shown
  collapsed: boolean; // only the header showing, with today's date, see setCollapsed()
  focusedDay: Date; // the grid's one tabbable day, which the arrow keys move
  markedDay: string | null = null; // day stamp
  selectedDay: string | null = null; // day stamp
  previewDay: string | null = null; // day stamp
  eventDays: ReadonlySet<string> = new Set(); // day stamps, see setEventDays()
  isDisabled: ((date: Date) => boolean) | null = null; // see setDisabledDays()
  range: { from: string; to: string } | null = null; // day stamps, inclusive
  destroyed = false;
  private styleTag?: HTMLStyleElement;
  private label?: HTMLDivElement;
  private todayButton?: HTMLButtonElement;
  private prevButton?: HTMLButtonElement;
  private nextButton?: HTMLButtonElement;
  private collapseButton?: HTMLButtonElement;
  private grid?: HTMLDivElement;
  private viewport?: HTMLDivElement;
  private strip?: HTMLDivElement;
  private headCells: HTMLDivElement[] = [];
  // The week rows in the strip, top to bottom: the month's own at rest, and during a slide
  // those of the month being left as well
  private rows: WeekRow[] = [];
  private contiguous = true; // whether `rows` is one unbroken run of weeks
  private windowKey = ""; // the weeks the viewport is on, or heading to
  private viewRows = 0; // week rows the viewport is tall
  private slide: Animation | null = null;
  private today = ""; // day stamp at the last render
  private midnightTimeout?: ReturnType<typeof setTimeout>;
  // Where the calendar was before a preview paged it away, to go back to when the preview clears
  private previewReturn: { month: Date; focusedDay: Date } | null = null;

  constructor(options: MiniCalOptions = {}) {
    this.id = `primavera-minical-${globalIndex}`;
    globalIndex++;
    const weekStart = options.weekStart ?? 1;
    if (!Number.isInteger(weekStart) || weekStart < 0 || weekStart > 6) {
      throw new RangeError(`weekStart must be an integer from 0 to 6, got ${weekStart}`);
    }
    this.weekStart = weekStart;
    this.fixedWeeks = options.fixedWeeks ?? true;
    this.monthFormat = options.monthFormat ?? "short";
    const now = new Date();
    this.month = startOfMonth(options.month ?? now);
    // Today when its month is the one shown, else the month's first day
    this.focusedDay = sameMonth(now, this.month) ? startOfDay(now) : this.month;
    this.collapsed = options.collapsed ?? false;
  }

  mount = (container: HTMLElement) => {
    if (this.destroyed) throw new Error("PrimaveraMiniCal can't be mounted after cleanUp()");
    if (this.root) throw new Error("PrimaveraMiniCal is already mounted");
    this.container = container;
    this.styleTag = createMiniCalStyleTag(this.id);
    document.head.appendChild(this.styleTag);

    const root = document.createElement("div");
    root.id = this.id;
    root.className = `primavera-minical ${this.theme}`;
    root.toggleAttribute("data-collapsed", this.collapsed);
    this.root = root;

    // Header
    const header = document.createElement("div");
    header.className = "minical-header";
    const labelGroup = document.createElement("div");
    labelGroup.className = "minical-label-group";
    const label = document.createElement("div");
    label.id = `${this.id}-label`;
    label.className = "minical-label";
    label.setAttribute("aria-live", "polite");
    this.label = label;
    this.todayButton = button("minical-today", icon(13, "0 0 15 15", RESET, false));
    this.todayButton.addEventListener("click", this.onTodayClick);
    labelGroup.append(label, this.todayButton);
    const navGroup = document.createElement("div");
    navGroup.className = "minical-nav-group";
    this.prevButton = button("minical-nav", icon(10, "0 0 10 10", CHEVRON_UP, true));
    this.prevButton.addEventListener("click", () => this.page(-1));
    this.nextButton = button("minical-nav", icon(10, "0 0 10 10", CHEVRON_DOWN, true));
    this.nextButton.addEventListener("click", () => this.page(1));
    // Minus to collapse, plus (in the same spot) to open back out
    this.collapseButton = button("minical-nav minical-collapse", icon(10, "0 0 10 10", MINUS, true));
    this.collapseButton.setAttribute("aria-controls", `${this.id}-grid`);
    this.collapseButton.addEventListener("click", () => this.setCollapsed(!this.collapsed));
    navGroup.append(this.prevButton, this.nextButton, this.collapseButton);
    header.append(labelGroup, navGroup);

    // Grid: a head row over a viewport that clips the strip of week rows
    const grid = document.createElement("div");
    grid.id = `${this.id}-grid`;
    grid.className = "minical-grid";
    grid.setAttribute("role", "grid");
    grid.setAttribute("aria-labelledby", label.id);
    this.grid = grid;
    const head = document.createElement("div");
    head.className = "minical-head";
    head.setAttribute("role", "row");
    for (let d = 0; d < 7; d++) {
      const cell = document.createElement("div");
      cell.className = "minical-headcell";
      cell.setAttribute("role", "columnheader");
      this.headCells.push(cell);
      head.appendChild(cell);
    }
    const viewport = document.createElement("div");
    viewport.className = "minical-viewport";
    viewport.setAttribute("role", "presentation");
    this.viewport = viewport;
    const strip = document.createElement("div");
    strip.className = "minical-strip";
    strip.setAttribute("role", "rowgroup");
    this.strip = strip;
    viewport.appendChild(strip);
    grid.append(head, viewport);
    grid.addEventListener("click", this.onGridClick);
    grid.addEventListener("keydown", this.onGridKeyDown);
    // Clipped overflow can still be scrolled by the browser (focus, find in page): undo it
    viewport.addEventListener("scroll", () => {
      viewport.scrollTop = 0;
    });

    root.append(header, grid);
    container.appendChild(root);
    this.renderLabels();
    this.layout(false);
    this.render();
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.scheduleMidnight();
  };

  // --- API ---

  // Shows the month `date` falls in
  setMonth(date: Date) {
    this.showMonth(date);
  }
  // Collapses the calendar to its header alone, the label reading today's date, or opens it
  // back out. The grid is only hidden: the month, marks and range carry on underneath, and
  // opening out shows the month as it was left (or as the host has since set it).
  setCollapsed(collapsed: boolean) {
    if (collapsed === this.collapsed) return;
    this.collapsed = collapsed;
    this.root?.toggleAttribute("data-collapsed", collapsed);
    this.renderLabels();
    this.render();
    this.root?.dispatchEvent(
      new CustomEvent(COLLAPSE_CHANGE_EVENT, { detail: { collapsed }, bubbles: true }),
    );
  }
  // Marks a day as related without selecting it (a ring), paging to its month if it isn't
  // the one shown. Null clears the mark and leaves the month where it is.
  setMarkedDay(date: Date | null) {
    const stamp = date ? dayStamp(date) : null;
    if (stamp === this.markedDay) return;
    this.markedDay = stamp;
    if (date) this.reveal(date);
    this.render();
  }
  // Shows a day as the chosen one (filled), paging to its month if it isn't the one shown and
  // making it the tabbable day. Null clears it and leaves the month where it is. Picking a day
  // doesn't select it: the host decides, and calls this.
  setSelectedDay(date: Date | null) {
    const stamp = date ? dayStamp(date) : null;
    if (stamp === this.selectedDay) return;
    this.selectedDay = stamp;
    if (date) {
      this.focusedDay = startOfDay(date);
      this.reveal(date);
    }
    this.render();
  }
  // Highlights a day in passing, e.g. the date a suggestion under the cursor would set, paging
  // to its month if it isn't the one shown. Null clears it and pages back to where the
  // calendar was before previews took it away, unless the month has been changed since.
  setPreviewDay(date: Date | null) {
    const stamp = date ? dayStamp(date) : null;
    if (stamp === this.previewDay) return;
    this.previewDay = stamp;
    if (date) {
      if (!sameMonth(date, this.month)) {
        const back = this.previewReturn ?? { month: this.month, focusedDay: this.focusedDay };
        this.showMonth(date);
        this.previewReturn = back;
      }
    } else if (this.previewReturn) {
      const back = this.previewReturn;
      this.focusedDay = back.focusedDay;
      this.showMonth(back.month);
    }
    this.render();
  }
  // Underlines days that have something on. Replaces the days set before; null (or none)
  // clears them. Repeats are fine, so the dates of a list of events can be passed as they are.
  // Never pages: these are background information, not a day being pointed at.
  setEventDays(dates: Iterable<Date> | null) {
    this.eventDays = new Set(Array.from(dates ?? [], dayStamp));
    this.render();
  }
  // Days `isDisabled` returns true for are dimmed, can't be picked and are skipped by the
  // keys; null enables every day again. It is called with local midnights, often: keep it
  // cheap. Call this again when what it decides by has changed.
  setDisabledDays(isDisabled: ((date: Date) => boolean) | null) {
    this.isDisabled = isDisabled;
    this.settleFocus();
    this.render();
  }
  // Shades `start` up to (not including) `end` as one band; null clears it. When the band's
  // first day changes to one outside the month shown, pages to its month, so a month paged
  // to by hand holds until then. While a range is set, today's week isn't banded.
  setRange(range: MiniCalRange | null) {
    const previous = this.range?.from ?? null;
    if (!range) {
      this.range = null;
      this.render();
      return;
    }
    const from = dayStamp(range.start);
    const last = dayStamp(shiftDate(startOfDay(range.end), { day: -1 }));
    this.range = { from, to: last < from ? from : last };
    if (from !== previous) this.reveal(range.start);
    this.render();
  }
  changeTheme = (theme: Theme) => {
    this.root?.classList.remove(this.theme);
    this.theme = theme;
    this.root?.classList.add(theme);
  };
  // Switches language: `locale` (a BCP 47 tag e.g. "fr", "pt-BR") words the month and weekday
  // headings, and `labels` supplies the buttons' accessible names in that language. Labels left
  // out are English. No arguments restores the default: English throughout.
  setLocale(locale?: string, labels: Partial<MiniCalLabels> = {}) {
    if (locale !== undefined) Intl.DateTimeFormat.supportedLocalesOf(locale); // throws if malformed
    this.locale = locale;
    this.labels = { ...defaultLabels, ...labels };
    this.renderLabels();
    this.render();
  }
  cleanUp = () => {
    if (this.destroyed) return;
    this.destroyed = true;
    clearTimeout(this.midnightTimeout);
    this.midnightTimeout = undefined;
    if (this.slide) this.slide.onfinish = null;
    this.slide?.cancel();
    this.slide = null;
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.styleTag?.remove();
    this.styleTag = undefined;
    this.root?.remove();
    this.root = undefined;
    this.container = undefined;
    this.label = undefined;
    this.todayButton = undefined;
    this.prevButton = undefined;
    this.nextButton = undefined;
    this.collapseButton = undefined;
    this.grid = undefined;
    this.viewport = undefined;
    this.strip = undefined;
    this.headCells = [];
    this.rows = [];
  };

  // --- Month & focus ---

  // Shows `date`'s month. The focused day is carried into it when it isn't already there
  // (same day of the month, clamped), so the grid always has a tabbable day in the month.
  private showMonth(date: Date) {
    const month = startOfMonth(date);
    const changed = !sameMonth(month, this.month);
    this.month = month;
    if (!sameMonth(this.focusedDay, month)) {
      const day = Math.min(
        this.focusedDay.getDate(),
        daysInMonth(month.getFullYear(), month.getMonth()),
      );
      this.focusedDay = new Date(month.getFullYear(), month.getMonth(), day);
    }
    this.previewReturn = null;
    this.settleFocus();
    this.layout(true);
    this.render();
    if (changed) {
      this.root?.dispatchEvent(
        new CustomEvent(MONTH_CHANGE_EVENT, { detail: { month: new Date(month) }, bubbles: true }),
      );
    }
  }
  private page(by: number) {
    this.showMonth(shiftDate(this.month, { month: by }));
  }
  // Moves the tabbable day, paging to its month when it leaves the one shown
  private moveFocus(day: Date) {
    this.focusedDay = day;
    this.showMonth(day);
  }
  // Brings the month of a day the host pointed at into view, if it isn't
  private reveal(date: Date) {
    this.previewReturn = null; // the host has pointed somewhere for good
    if (!sameMonth(date, this.month)) this.showMonth(date);
  }
  private dayDisabled(date: Date) {
    return !!this.isDisabled?.(new Date(date));
  }
  // The tabbable day shouldn't be a disabled one: moves it to the nearest enabled day of the
  // month, if the month has any
  private settleFocus() {
    if (!this.dayDisabled(this.focusedDay)) return;
    const year = this.month.getFullYear();
    const month = this.month.getMonth();
    const from = this.focusedDay.getDate();
    let best: Date | undefined;
    for (let d = 1; d <= daysInMonth(year, month); d++) {
      const day = new Date(year, month, d);
      if (this.dayDisabled(day)) continue;
      if (!best || Math.abs(d - from) < Math.abs(best.getDate() - from)) best = day;
    }
    if (best) this.focusedDay = best;
  }
  private focusCell() {
    // The viewport would otherwise scroll a day that is still sliding in into view
    this.strip
      ?.querySelector<HTMLElement>(`[data-date="${dayStamp(this.focusedDay)}"]`)
      ?.focus({ preventScroll: true });
  }

  // --- Sliding ---

  // Puts the month's weeks in the viewport. With `animate`, the strip slides from wherever it
  // is now (mid-slide included) to them, holding the weeks it passes until it lands; nothing
  // happens if it is already on them or heading there.
  private layout(animate: boolean) {
    const { strip, viewport } = this;
    if (!strip || !viewport) return;
    const target = monthWeeks(this.month, this.weekStart, this.fixedWeeks).map((week) => week[0]);
    const key = target.map(dayStamp).join();
    if (animate && key === this.windowKey) return;
    this.windowKey = key;
    let offset = 0;
    if (this.slide) {
      offset = -new DOMMatrixReadOnly(getComputedStyle(strip).transform).m42;
      this.slide.onfinish = null;
      this.slide.cancel();
      this.slide = null;
    }
    const plan = animate && this.canSlide() ? this.planSlide(target, offset) : null;
    this.viewRows = target.length;
    viewport.style.height = `${target.length * ROW_PX}px`;
    const settle = () => {
      this.slide = null;
      this.root?.removeAttribute("data-sliding");
      this.setRows(target);
      this.contiguous = true;
      strip.style.transform = "";
    };
    if (!plan) return settle();
    this.root?.setAttribute("data-sliding", ""); // lets the days fade as they dim, see css.ts
    this.setRows(plan.weeks);
    this.contiguous = plan.contiguous;
    strip.style.transform = `translateY(${-plan.to}px)`;
    this.slide = strip.animate(
      [{ transform: `translateY(${-plan.from}px)` }, { transform: `translateY(${-plan.to}px)` }],
      { duration: SLIDE_MS, easing: SLIDE_EASING },
    );
    this.slide.onfinish = settle;
  }
  private canSlide() {
    return (
      this.rows.length > 0 &&
      !this.collapsed && // nothing to see
      typeof this.strip?.animate === "function" &&
      document.visibilityState === "visible" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }
  // Works out the rows to hold and the distance to travel to bring `target` (the first days
  // of the month's weeks) to the top, from `offset` px into the current rows. Null: don't slide.
  private planSlide(target: Date[], offset: number): Slide | null {
    const { rows } = this;
    const last = rows.length - 1;
    // Turning back mid-slide to a month whose rows are all still held: slide back over them
    const held = rows.findIndex((row) => row.stamp === dayStamp(target[0]));
    if (held >= 0 && target.every((date, i) => rows[held + i]?.stamp === dayStamp(date))) {
      return {
        weeks: rows.map((row) => row.date),
        contiguous: this.contiguous,
        from: offset,
        to: held * ROW_PX,
      };
    }
    // What is on screen now
    const firstVisible = clamp(Math.floor(offset / ROW_PX), 0, last);
    const lastVisible = clamp(Math.ceil(offset / ROW_PX) + this.viewRows - 1, firstVisible, last);
    const into = offset - firstVisible * ROW_PX; // px of the first visible row already above the edge
    const top = rows[firstVisible].date;
    const bottom = rows[lastVisible].date;
    const first = target[0];
    const end = target[target.length - 1];
    const distance = weeksBetween(top, first);
    if (this.contiguous && Math.abs(distance) <= MAX_SLIDE_WEEKS) {
      // Every week from the earliest on screen or wanted to the latest
      const start = distance < 0 ? first : top;
      const stop = end > bottom ? end : bottom;
      const weeks = Array.from({ length: weeksBetween(start, stop) + 1 }, (_, i) =>
        shiftDate(start, { day: 7 * i }),
      );
      return {
        weeks,
        contiguous: true,
        from: weeksBetween(start, top) * ROW_PX + into,
        to: weeksBetween(start, first) * ROW_PX,
      };
    }
    // Too far: what is on screen, with the month straight after (or before) it
    const visible = rows.slice(firstVisible, lastVisible + 1).map((row) => row.date);
    const wanted = new Set(target.map(dayStamp));
    if (visible.some((date) => wanted.has(dayStamp(date)))) return null; // a week can't be in twice
    return distance > 0
      ? { weeks: [...visible, ...target], contiguous: false, from: into, to: visible.length * ROW_PX }
      : { weeks: [...target, ...visible], contiguous: false, from: target.length * ROW_PX + into, to: 0 };
  }
  // Makes the strip hold exactly these weeks, in this order. Rows already there are kept in
  // place (not re-inserted, which would drop focus from a day in them).
  private setRows(weeks: Date[]) {
    const strip = this.strip!;
    const have = new Map(this.rows.map((row) => [row.stamp, row]));
    const stamps = weeks.map(dayStamp);
    const wanted = new Set(stamps);
    let lostFocus = false;
    for (const row of this.rows) {
      if (wanted.has(row.stamp)) continue;
      if (row.el.contains(document.activeElement)) lostFocus = true;
      row.el.remove();
    }
    this.rows = weeks.map((date, i) => have.get(stamps[i]) ?? this.makeRow(date));
    let ref = strip.firstChild;
    for (const row of this.rows) {
      if (row.el === ref) ref = ref.nextSibling;
      else strip.insertBefore(row.el, ref);
    }
    // The day that had focus slid away: keep focus in the grid
    if (lostFocus) this.focusCell();
  }
  private makeRow(date: Date): WeekRow {
    const el = document.createElement("div");
    el.className = "minical-row";
    el.setAttribute("role", "row");
    const days: WeekRow["days"] = [];
    for (let d = 0; d < 7; d++) {
      const day = shiftDate(date, { day: d });
      const stamp = dayStamp(day);
      const cell = document.createElement("div");
      cell.className = "minical-cell";
      cell.setAttribute("role", "presentation");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "minical-day";
      button.setAttribute("role", "gridcell");
      button.tabIndex = -1;
      button.dataset.date = stamp;
      button.textContent = String(day.getDate());
      cell.appendChild(button);
      el.appendChild(cell);
      days.push({ cell, button, stamp, date: day });
    }
    return { stamp: dayStamp(date), date, el, days };
  }

  // --- Handlers ---

  private dayOf(target: EventTarget | null): Date | undefined {
    const el = target instanceof Element ? target.closest<HTMLElement>(".minical-day") : null;
    return el?.dataset.date ? parseDayStamp(el.dataset.date) : undefined;
  }
  private onGridClick = (e: MouseEvent) => {
    const day = this.dayOf(e.target);
    if (!day || this.dayDisabled(day)) return;
    this.moveFocus(day);
    this.root?.dispatchEvent(
      new CustomEvent(DAY_PICK_EVENT, { detail: { date: new Date(day) }, bubbles: true }),
    );
  };
  private onGridKeyDown = (e: KeyboardEvent) => {
    const day = this.dayOf(e.target);
    if (!day || e.altKey || e.ctrlKey || e.metaKey) return;
    let by: DateShift;
    let withinWeek = false;
    switch (e.key) {
      case "ArrowLeft":
        by = { day: -1 };
        break;
      case "ArrowRight":
        by = { day: 1 };
        break;
      case "ArrowUp":
        by = { day: -7 };
        break;
      case "ArrowDown":
        by = { day: 7 };
        break;
      case "Home":
        by = { day: -daysIntoWeek(day, this.weekStart) };
        withinWeek = true;
        break;
      case "End":
        by = { day: 6 - daysIntoWeek(day, this.weekStart) };
        withinWeek = true;
        break;
      case "PageUp":
        by = e.shiftKey ? { year: -1 } : { month: -1 };
        break;
      case "PageDown":
        by = e.shiftKey ? { year: 1 } : { month: 1 };
        break;
      default:
        return;
    }
    e.preventDefault();
    const to = nearestEnabledDay(day, shiftDate(day, by), (d) => this.dayDisabled(d), !withinWeek);
    if (!to) return; // nowhere enabled to go
    this.moveFocus(to);
    this.focusCell();
  };
  private onTodayClick = () => {
    const hadFocus = document.activeElement === this.todayButton;
    const today = startOfDay(new Date());
    this.focusedDay = today;
    this.showMonth(today);
    // The button hides once this month is shown; don't drop focus on the floor
    if (hadFocus) this.focusCell();
  };

  // --- Today rollover ---

  private scheduleMidnight() {
    clearTimeout(this.midnightTimeout);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    this.midnightTimeout = setTimeout(() => {
      this.render();
      this.scheduleMidnight();
    }, next.valueOf() - now.valueOf() + 50);
  }
  // Timers stall while a machine sleeps: catch up when the page is looked at again
  private onVisibilityChange = () => {
    if (document.visibilityState !== "visible") return;
    if (dayStamp(new Date()) !== this.today) this.render();
    this.scheduleMidnight();
  };

  // --- Drawing ---

  // The words that only change with the language
  private renderLabels() {
    if (!this.root) return;
    this.prevButton!.setAttribute("aria-label", this.labels.prevMonth);
    this.nextButton!.setAttribute("aria-label", this.labels.nextMonth);
    this.todayButton!.setAttribute("aria-label", this.labels.today);
    this.todayButton!.title = this.labels.today;
    const toggle = this.collapseButton!;
    const toggleLabel = this.collapsed ? this.labels.expand : this.labels.collapse;
    toggle.setAttribute("aria-label", toggleLabel);
    toggle.title = toggleLabel;
    toggle.setAttribute("aria-expanded", String(!this.collapsed));
    toggle.replaceChildren(icon(10, "0 0 10 10", this.collapsed ? PLUS : MINUS, true));
    this.headCells.forEach((th, i) => {
      // 4 Jan 1970 was a Sunday
      const { short, long } = getWeekdayLabels(
        new Date(1970, 0, 4 + ((i + this.weekStart) % 7)),
        this.locale,
      );
      th.textContent = short;
      th.setAttribute("aria-label", long);
    });
  }
  private render() {
    if (!this.root) return;
    const now = new Date();
    const today = dayStamp(now);
    this.today = today;
    const focused = dayStamp(this.focusedDay);
    const { range, markedDay, selectedDay, previewDay, eventDays } = this;
    // Collapsed, the label is all there is: today's date in place of the month
    this.label!.textContent = this.collapsed
      ? getDateLabel(now, this.monthFormat, this.locale)
      : getMonthLabel(this.month, this.monthFormat, this.locale);
    this.grid!.hidden = this.collapsed;
    // Collapsed there is nothing to page: only the toggle is left
    this.todayButton!.hidden = this.collapsed || sameMonth(this.month, now);
    this.prevButton!.hidden = this.collapsed;
    this.nextButton!.hidden = this.collapsed;

    // Every row in the strip, so the weeks sliding out keep their marks until they are gone
    for (const row of this.rows) {
      // Today's week band gives way to a range band: the two would read as one
      row.el.toggleAttribute(
        "data-current-week",
        !range && row.days.some((day) => day.stamp === today),
      );
      for (const { cell, button, stamp, date } of row.days) {
        const inRange = !!range && stamp >= range.from && stamp <= range.to;
        cell.toggleAttribute("data-in-range", inRange);
        cell.toggleAttribute("data-range-start", inRange && stamp === range!.from);
        cell.toggleAttribute("data-range-end", inRange && stamp === range!.to);
        button.tabIndex = stamp === focused ? 0 : -1;
        button.toggleAttribute("data-today", stamp === today);
        button.toggleAttribute("data-marked", stamp === markedDay);
        button.toggleAttribute("data-selected", stamp === selectedDay);
        button.toggleAttribute("data-preview", stamp === previewDay);
        const hasEvent = eventDays.has(stamp);
        button.toggleAttribute("data-event", hasEvent);
        if (hasEvent) button.setAttribute("aria-description", this.labels.hasEvent);
        else button.removeAttribute("aria-description");
        button.toggleAttribute("data-outside", !sameMonth(date, this.month));
        // aria-disabled rather than disabled: the tabbable day must stay focusable
        const disabled = this.dayDisabled(date);
        button.toggleAttribute("data-disabled", disabled);
        if (disabled) button.setAttribute("aria-disabled", "true");
        else button.removeAttribute("aria-disabled");
        if (stamp === selectedDay) button.setAttribute("aria-selected", "true");
        else button.removeAttribute("aria-selected");
        if (stamp === today) button.setAttribute("aria-current", "date");
        else button.removeAttribute("aria-current");
      }
    }
  }
}
