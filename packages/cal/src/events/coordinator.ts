import { PrimaveraCal } from "../cal";
import { CalendarEvent } from "../model";
import { EventDBChange } from "../state";
import { addDays, localZeroDate } from "../time";
import { DayLayout } from "./layout";
import { CacheEntry } from "../utils/cache";
import { renderDayLayout, CalHeaderCol, DayEl } from "./dom";
import WorkerInstance from "./worker-instance.ts?worker&inline";

function optimalWorkerCount() {
  const min = 2;
  const max = 8;
  const cpuCount = navigator.hardwareConcurrency || 4;
  let workerCount = Math.floor(cpuCount * 0.75);
  workerCount = Math.max(min, workerCount);
  workerCount = Math.min(max, workerCount);
  return workerCount;
}

export class UIWorker {
  id: number;
  worker: Worker;
  busy: boolean = false;
  coordinator: EventRenderCoordinator;
  constructor(id: number, coordinator: EventRenderCoordinator) {
    this.coordinator = coordinator;
    this.id = id;
    this.worker = new WorkerInstance();
    this.worker.addEventListener("error", (error) => {
      console.error("Worker error:", error);
    });
    this.worker.addEventListener("message", (message) => this.receive(message));
    this.coordinator.idleWorkers.add(this);
  }
  send(workload: Workload) {
    if (this.busy) {
      console.warn("Worker busy, cannot complete work");
      return;
    }
    this.busy = true;
    this.coordinator.idleWorkers.delete(this);
    this.worker.postMessage(workload);
  }
  receive(message: any) {
    this.busy = false;
    this.coordinator.idleWorkers.add(this);
    this.coordinator.processMessage(message);
  }
}

type UIEvent =
  | {
      // A single day's data or layout (e.g. time height) changed
      type: "data" | "layout";
      utcDay: number;
    }
  | {
      // EventDB change: anything cached intersecting these [start, end) ms spans is stale
      type: "ranges";
      ranges: [number, number][];
    };

interface Workload {
  type: string;
}

interface DayWorkload extends Workload {
  type: "day";
  date: Date;
  version: number;
  events: any;
  transform: any;
}

interface AllDaySmlWorkload extends Workload {
  type: "all-day-sml";
  version: number;
  dates: Date[];
  cache: Map<number, Set<CalendarEvent>>;
}

interface AllDayLrgWorkload extends Workload {
  type: "all-day-lrg";
  version: number;
  events: CalendarEvent[];
}

// Processes UI events, manages workers, caches layouts
// TODO: Break days down into tiles
export class EventRenderCoordinator {
  cal: PrimaveraCal;
  events: UIEvent[] = []; // Event queue
  workers: UIWorker[] = [];
  idleWorkers: Set<UIWorker> = new Set();
  work: Workload[] = [];
  queueRunning = false;
  allDayCache = new CacheEntry<Map<number, Set<CalendarEvent>>>(new Map());
  dataCache = new Map<number, CacheEntry<Map<string, CalendarEvent>>>();
  // Each day's data is versioned: a layout is only rendered alongside the data it was
  // computed from, and late worker replies for superseded data are dropped
  dayVersion = new Map<number, number>();
  layoutCache = new Map<number, { version: number; layout: DayLayout }>();
  domCache = new Map<number, CacheEntry<HTMLDivElement>>(); // has the thing rendered or nah, also TODO: we need to clean up anything outside current vals!
  renderedCache = new Map<number, number>(); // day -> version rendered into its DOM
  lastView?: string;
  allDayDirty = false; // all-day data changed since the all-day row was last laid out
  allDayVersion = 0; // last all-day workload sent
  allDayRendered = 0; // last all-day reply rendered (replies may arrive out of order)
  // TODO: Keep track of cache data (layout, event) freshness per worker to avoid passing back and forth same cache (could go in CacheEntry)
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
    this.createWorkerPool();
  }
  createWorkerPool() {
    const count = optimalWorkerCount();
    for (let i = 0; i < count; i++) {
      this.workers.push(new UIWorker(i, this));
    }
  }
  // Stops the workers (dropping any in-flight replies) and empties every queue and cache
  destroy() {
    for (const worker of this.workers) worker.worker.terminate();
    this.workers = [];
    this.idleWorkers.clear();
    this.events = [];
    this.work = [];
    this.dataCache.clear();
    this.dayVersion.clear();
    this.layoutCache.clear();
    this.domCache.clear();
    this.renderedCache.clear();
    this.allDayCache = new CacheEntry(new Map());
  }
  addEvent(event: UIEvent) {
    this.events.push(event);
    this.cal.act();
  }
  dataChanged(change: EventDBChange) {
    if (change.ranges.length) {
      this.addEvent({ type: "ranges", ranges: change.ranges });
    }
  }
  // Marks cached days (on or off screen) intersecting any of the spans stale
  invalidateRanges(ranges: [number, number][]) {
    for (const [day, entry] of this.dataCache) {
      if (!entry.fresh) continue;
      const dayStart = localZeroDate(new Date(day));
      const start = dayStart.valueOf();
      const end = addDays(dayStart, 1).valueOf(); // DST days are 23/25h
      for (const range of ranges) {
        if (range[0] < end && range[1] > start) {
          entry.markStale();
          break;
        }
      }
    }
  }
  resize() {
    for (let entry of this.domCache.entries()) {
      const [date, cache] = entry;
      const x = this.cal.transform.dateToX(date);
      cache.data.style.transform = `translate(${x}px)`;
      cache.data.style.width = `${this.cal.transform.dayPx}px`;
    }
    // Header cells hold the all-day row's day backgrounds
    this.cal.dayHeader?.childNodes.forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      const x = this.cal.transform.dateToX(Number(node.dataset.date));
      node.style.transform = `translate(${x}px)`;
      node.style.width = `${this.cal.transform.dayPx}px`;
    });
    this.cal.allDayEvents?.reflow();
  }
  // Re-renders every event and all-day label (time format or language changed). Day layouts
  // are reused as is.
  relabel() {
    this.renderedCache.clear();
    this.allDayDirty = true;
  }
  // Designed to be run on an animation frame ticks, figures out which days are dirty, starting with the assumption that none are
  // TODO: Stinky code
  tick(maxMs = 16) {
    if (!this.cal.db.ready) return;
    // Process events
    const start = performance.now();
    while (this.events.length > 0) {
      if (performance.now() - start > maxMs) break;
      const event = this.events.shift() as UIEvent;
      switch (event.type) {
        case "data":
        case "layout":
          // Layout needs the day's events, so both re-run the data step; the old
          // DOM stays up until the new layout arrives
          this.dataCache.get(event.utcDay)?.markStale();
          break;
        case "ranges":
          this.invalidateRanges(event.ranges);
          break;
        default:
      }
    }

    // Setup containers
    for (let date of this.cal.transform.dates) {
      const dateVal = date.valueOf();
      const domPx = this.cal.transform.dateToX(date.valueOf());
      if (!this.domCache.get(dateVal)) {
        const dayEl = DayEl(this.cal, dateVal, domPx);
        // TODO: Clean up headerCell!
        const headerCell = CalHeaderCol(this.cal, dateVal, domPx);
        this.cal.dayHeader?.appendChild(headerCell); // TODO: append at once
        this.cal.eventsContainer?.appendChild(dayEl); // TODO: append at once
        this.domCache.set(dateVal, new CacheEntry(dayEl));
      }
    }
    // TODO: Start with internal regions, then buffer.
    // TODO: Consider cleaning up a little bit
    for (let date of this.cal.transform.dates) {
      const dateVal = date.valueOf();
      const data = this.dataCache.get(dateVal);
      if (!data || !data.fresh) {
        const localZero = localZeroDate(date);
        const events = this.cal.db.getEvents(localZero, addDays(localZero, 1)); // DST days are 23/25h
        const eventIdMap = new Map<string, CalendarEvent>();
        events.forEach((event) => {
          eventIdMap.set(event.id, event);
        });
        // Rebuilt from scratch so moved/deleted all-day events don't linger
        this.allDayCache.data.delete(dateVal);
        this.allDayDirty = true;
        const shortTermEvents = events.filter((event) => {
          // Duration alone misses all-day events on 23h DST days
          if (
            event.allDay ||
            event.end.valueOf() - event.start.valueOf() >= 24 * 60 * 60 * 1000
          ) {
            const day = this.allDayCache.data.get(dateVal);
            if (day) {
              day.add(event);
            } else {
              this.allDayCache.data.set(dateVal, new Set([event]));
            }
            return false;
          }
          return true;
        });
        this.dataCache.set(dateVal, new CacheEntry(eventIdMap));
        const version = (this.dayVersion.get(dateVal) ?? 0) + 1;
        this.dayVersion.set(dateVal, version);
        const work: DayWorkload = {
          type: "day",
          date,
          version,
          events: shortTermEvents.map((e) => e.transfer()),
          transform: [this.cal.transform.dayPx, this.cal.transform.hourPx],
        };
        this.assignWork(work);
        continue;
      }
      const version = this.dayVersion.get(dateVal);
      const layout = this.layoutCache.get(dateVal);
      // Waiting on the worker for the current data's layout
      if (!layout || layout.version !== version) continue;
      if (this.renderedCache.get(dateVal) === version) continue;
      const domData = this.domCache.get(dateVal);
      if (!domData) continue;
      renderDayLayout(
        domData.data.getElementsByClassName("day-events")[0] as HTMLElement, // TODO: eh enumeration/text match look up...
        layout.layout,
        data.data,
        this.cal.selection,
        this.cal.drag,
        this.cal.resize,
        this.cal.hour12,
        this.cal.labels.task,
      );
      this.renderedCache.set(dateVal, version);
    }
    const minDate = this.cal.transform.dates[0].valueOf();
    const maxDate =
      this.cal.transform.dates[
        this.cal.transform.dates.length - 1
      ].valueOf();
    // dom cache cleanup (TODO: evaluate need for dom cache cleanup)
    this.domCache.forEach((cache) => {
      const date = Number(cache.data.getAttribute("data-date"));
      if (date < minDate) {
        cache.data.parentNode?.removeChild(cache.data);
        this.domCache.delete(date);
        this.renderedCache.delete(date);
      }
      if (date > maxDate) {
        cache.data.parentNode?.removeChild(cache.data);
        this.domCache.delete(date);
        this.renderedCache.delete(date);
      }
    });
    // header cell cleanup
    this.cal.dayHeader?.childNodes.forEach((cell) => {
      if (!cell.ELEMENT_NODE) return;
      const typedCell = cell as Element;
      const date = Number(typedCell.getAttribute("data-date"));
      if (date < minDate) {
        typedCell.parentNode?.removeChild(typedCell);
        this.domCache.delete(date);
        this.renderedCache.delete(date);
      }
      if (date > maxDate) {
        typedCell.parentNode?.removeChild(typedCell);
        this.domCache.delete(date);
        this.renderedCache.delete(date);
      }
    });
    // All day events, rendered when view changes
    const view = `${this.cal.transform.dates[0]}_${this.cal.transform.dates.length}`;
    if (
      (this.cal.allDayEvents &&
        (this.lastView !== view || this.allDayDirty)) ||
      this.cal.allDayEvents?.expanded !==
        this.cal.allDayEvents?.renderedExpanded
    ) {
      this.allDayDirty = false;
      const version = ++this.allDayVersion;
      if (!this.cal.allDayEvents?.expanded) {
        const work: AllDaySmlWorkload = {
          type: "all-day-sml",
          version,
          dates: this.cal.transform.dates, // TODO: Just serialise first + length
          cache: this.allDayCache.data,
        };
        this.assignWork(work);
      } else {
        // Select all events within period, noting there will be many doubles
        // TODO: This is called eventIdMap2 as it conflicts with above eventIdMap2
        // TODO: This is very smelly code
        const eventIdMap2 = new Map<string, CalendarEvent>();
        for (let date of this.cal.transform.dates) {
          const set = this.allDayCache.data.get(date.valueOf());
          set?.forEach((event) => {
            if (eventIdMap2.get(event.id)) return;
            else eventIdMap2.set(event.id, event);
          });
        }
        const work: AllDayLrgWorkload = {
          type: "all-day-lrg",
          version,
          events: Array.from(eventIdMap2.values()),
        };
        this.assignWork(work);
      }
    }
    this.lastView = view;
  }
  processMessage(message: any) {
    // Processes incoming message (comprising layouts and or bitmaps)
    const type = message.data.type;
    if (type === "day") {
      const data = message.data;
      const day = data.date.valueOf();
      // Drop replies for data that has since changed
      if (data.layout && data.version === this.dayVersion.get(day)) {
        this.layoutCache.set(day, { version: data.version, layout: data.layout });
      }
    }
    if (type === "all-day-sml" || type === "all-day-lrg") {
      // Any newer reply is fine to show (each carries its own data), but never an older one
      if (message.data.version <= this.allDayRendered) {
        this.startWorkQueue();
        return;
      }
      this.allDayRendered = message.data.version;
    }
    if (type === "all-day-sml") {
      this.cal.allDayEvents?.renderContracted(
        message.data.events,
        message.data.labels,
      );
    }
    if (type === "all-day-lrg") {
      this.cal.allDayEvents?.renderExpanded(message.data.layout);
    }
    this.startWorkQueue();
    this.cal.act(); // TODO: A little blunt
  }
  startWorkQueue() {
    if (this.queueRunning) return;
    this.queueRunning = true;
    // TODO: We could stop the queue while all workers are busy
    while (this.work.length && this.idleWorkers.size) {
      for (let worker of this.idleWorkers) {
        if (worker.busy) continue;
        const work = this.work.shift();
        if (work) worker.send(work);
      }
    }
    this.queueRunning = false;
  }
  assignWork(work: Workload) {
    this.work.push(work);
    this.startWorkQueue();
  }
  // For immediate recalcs of layers
  mainThreadRender() {}
}
