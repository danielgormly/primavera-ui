import { Pane } from "tweakpane";
import * as EssentialsPlugin from "@tweakpane/plugin-essentials";
import {
  RANGE_CHANGE_EVENT,
  ALL_DAY_TOGGLE_EVENT,
  PrimaveraCal,
  EventDB,
  EVENT_CHANGE_INTENT,
  EVENT_CREATE_INTENT,
  EVENT_DELETE_INTENT,
  DRAFT_CHANGE_EVENT,
  EVENT_CONTEXT_MENU_EVENT,
  CONTEXT_MENU_EVENT,
  EVENT_PASTE_INTENT,
  changeOccurrences,
  skipOccurrences,
  wholeSeriesChanges,
} from "../src";
import type {
  VisibleRange,
  AllDayToggleDetail,
  CalendarEventConstructorProps,
  DraftChangeDetail,
  EventCreateIntentDetail,
  EventChangeIntentDetail,
  EventDeleteIntentDetail,
  SeriesRef,
  EventContextMenuDetail,
  ContextMenuDetail,
  EventPasteIntentDetail,
} from "../src";
import { eventColours } from "../src/colours";
import { addDays } from "../src/time";

// Generated event count and seed live in the URL so a reload reproduces the same data
const url = new URL(location.href);
const eventCount = Number(url.searchParams.get("events") ?? 0);
const seed = Number(url.searchParams.get("seed") ?? 1);
// "all" spreads events across the palette; a colour's name previews a single-colour calendar
type Colour = (typeof eventColours)[number];
const colourParam = url.searchParams.get("colours") as Colour;
const colourMode: "all" | Colour = eventColours.includes(colourParam) ? colourParam : "all";
const colours = colourMode === "all" ? eventColours : [colourMode];
const pick = (c: Colour) => (colourMode === "all" ? c : colourMode);

const db = new EventDB();
const today = new Date();
today.setHours(0, 0, 0, 0);
const dayAt = (days: number, hours = 0) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, 0, hours * 60);
// The last Friday of last month
const lastFriday = (hours: number) => {
  const date = new Date(today.getFullYear(), today.getMonth(), 0, hours);
  date.setDate(date.getDate() - ((date.getDay() + 2) % 7));
  return date;
};
// Deletes occurrences alone or with their whole series, as set in the controls
const deleteEvents = (refs: { id: string; series?: SeriesRef }[]) =>
  db.batch(() => {
    if (params.seriesEdits === "all") return db.delete(refs.map((ref) => ref.series?.id ?? ref.id));
    for (const { id, patch } of skipOccurrences(db, refs)) db.update(id, patch);
    db.delete(refs.filter((ref) => !ref.series).map((ref) => ref.id));
  });
const deleteSelected = () =>
  deleteEvents([...cal.selection.ids].flatMap((id) => db.get(id) ?? []));

db.upsert([
  {
    id: "1",
    title: "Standup",
    start: new Date(today.valueOf() + 9 * 3600_000),
    end: new Date(today.valueOf() + 9.5 * 3600_000),
    allDay: false,
    color: pick("purple"),
  },
  {
    id: "2",
    title: "Conference",
    start: today,
    end: new Date(today.valueOf() + 2 * 86400_000),
    allDay: true,
    color: pick("yellow"),
  },
  {
    id: "3",
    title: "Offsite",
    start: new Date(today.valueOf() + (3 * 24 + 10) * 3600_000), // timed, 28h: in the all-day row
    end: new Date(today.valueOf() + (4 * 24 + 14) * 3600_000),
    allDay: false,
    color: pick("green"),
  },
  // Tasks: timed, timed (done), all-day, all-day (done)
  {
    id: "task-1",
    title: "Send invoice to the agency for November work",
    start: new Date(today.valueOf() + 16 * 3600_000),
    end: new Date(today.valueOf() + 17 * 3600_000),
    allDay: false,
    color: pick("cornflower"),
    done: false,
  },
  {
    id: "task-2",
    title: "Review PR",
    start: new Date(today.valueOf() + (24 + 8) * 3600_000),
    end: new Date(today.valueOf() + (24 + 8.25) * 3600_000),
    allDay: false,
    color: pick("red"),
    done: true,
  },
  {
    id: "task-3",
    title: "Renew passport",
    start: new Date(today.valueOf() + 86400_000),
    end: new Date(today.valueOf() + 2 * 86400_000),
    allDay: true,
    color: pick("orange"),
    done: false,
  },
  {
    id: "task-4",
    title: "Book flights",
    start: new Date(today.valueOf() + 2 * 86400_000),
    end: new Date(today.valueOf() + 3 * 86400_000),
    allDay: true,
    color: pick("green"),
    done: true,
  },
  // Series: endless since last year, ending in 10 days, overnight, all-day, every 3 days,
  // some days of the week, every other week, monthly, yearly, an nth and a last weekday
  {
    id: "daily-1",
    title: "Morning pages",
    start: new Date(today.getFullYear() - 1, 0, 1, 7),
    end: new Date(today.getFullYear() - 1, 0, 1, 7, 45),
    allDay: false,
    color: pick("cornflower"),
    recurrence: { freq: "daily" },
  },
  {
    id: "daily-2",
    title: "Physio exercises",
    start: dayAt(0, 18),
    end: dayAt(0, 18.5),
    allDay: false,
    color: pick("orange"),
    recurrence: { freq: "daily", until: dayAt(10) },
  },
  {
    id: "daily-3",
    title: "Backup window",
    start: dayAt(0, 23),
    end: dayAt(1, 1),
    allDay: false,
    color: pick("green"),
    recurrence: { freq: "daily", until: dayAt(4) },
  },
  {
    id: "daily-4",
    title: "On call",
    start: dayAt(4),
    end: dayAt(5),
    allDay: true,
    color: pick("red"),
    recurrence: { freq: "daily", until: dayAt(8) },
  },
  {
    id: "daily-5",
    title: "Water the plants",
    start: dayAt(0, 8),
    end: dayAt(0, 8.5),
    allDay: false,
    color: pick("green"),
    recurrence: { freq: "daily", interval: 3 },
  },
  {
    id: "weekly-1",
    title: "Gym",
    start: dayAt(-7, 6),
    end: dayAt(-7, 7),
    allDay: false,
    color: pick("red"),
    recurrence: { freq: "weekly", byDay: ["mo", "we", "fr"] },
  },
  {
    id: "weekly-2",
    title: "Sprint planning",
    start: dayAt(-7, 16),
    end: dayAt(-7, 17),
    allDay: false,
    color: pick("purple"),
    recurrence: { freq: "weekly", interval: 2, byDay: ["tu"] },
  },
  {
    id: "monthly-1",
    title: "Pay rent",
    start: dayAt(1, 10),
    end: dayAt(1, 10.5),
    allDay: false,
    color: pick("orange"),
    recurrence: { freq: "monthly" },
  },
  {
    id: "yearly-1",
    title: "Sam's birthday",
    start: new Date(today.getFullYear() - 1, today.getMonth(), today.getDate() + 2),
    end: new Date(today.getFullYear() - 1, today.getMonth(), today.getDate() + 3),
    allDay: true,
    color: pick("purple"),
    recurrence: { freq: "yearly" },
  },
  {
    id: "monthly-2",
    title: "Book club",
    start: dayAt(2, 19),
    end: dayAt(2, 20.5),
    allDay: false,
    color: pick("cornflower"),
    recurrence: { freq: "monthly", by: "weekday" },
  },
  {
    id: "monthly-3",
    title: "Month-end drinks",
    start: lastFriday(17),
    end: lastFriday(18),
    allDay: false,
    color: pick("yellow"),
    recurrence: { freq: "monthly", by: "lastWeekday" },
  },
  // Long titles at a range of durations, to show how event text fits the lines available
  ...(
    [
      [0, 11, 0.5, "Quarterly planning review with the product and design teams", "cornflower"],
      [0, 13, 0.75, "Lunch with Alex to talk about the onboarding redesign", "orange"],
      [0, 15, 1, "Customer interview: enterprise billing pain points and renewals", "red"],
      [1, 10, 1.5, "Architecture deep dive on the sync engine and offline conflict resolution", "green"],
      [1, 14, 2, "Hiring panel debrief for the senior frontend engineer role, plus next steps for the pipeline", "purple"],
      [2, 9, 0.25, "Quick check-in about the release candidate before it goes out", "green"],
    ] as const
  ).map(([day, hour, hours, title, color], i) => ({
    id: `long-${i}`,
    title,
    start: new Date(today.valueOf() + (day * 24 + hour) * 3600_000),
    end: new Date(today.valueOf() + (day * 24 + hour + hours) * 3600_000),
    allDay: false,
    color: pick(color),
  })),
  ...generateEvents(eventCount, seed),
]);
db.ready = true;

const cal = new PrimaveraCal(db);
cal.setDaysVisible(7);
cal.mount(document.getElementById("cal")! as HTMLDivElement);

cal.container!.addEventListener(RANGE_CHANGE_EVENT, (e) => {
  const { start, end, days } = (e as CustomEvent<VisibleRange>).detail;
  console.log("range", start.toDateString(), "→", end.toDateString(), `(${days}d)`);
});

cal.container!.addEventListener(ALL_DAY_TOGGLE_EVENT, (e) => {
  console.log("all-day", (e as CustomEvent<AllDayToggleDetail>).detail.expanded ? "expanded" : "collapsed");
});

// Stands in for the app's store: intents are applied and flow back into the db
cal.container!.addEventListener(EVENT_DELETE_INTENT, (e) => {
  deleteEvents((e as CustomEvent<EventDeleteIntentDetail>).detail.events);
});
cal.container!.addEventListener(EVENT_CHANGE_INTENT, (e) => {
  const { changes } = (e as CustomEvent<EventChangeIntentDetail>).detail;
  if (params.seriesEdits === "one") return db.upsert(changeOccurrences(db, changes));
  db.batch(() => {
    for (const { id, patch } of wholeSeriesChanges(db, changes)) db.update(id, patch);
  });
});
cal.container!.addEventListener(EVENT_CREATE_INTENT, (e) => {
  const { start, end, allDay, title } = (e as CustomEvent<EventCreateIntentDetail>).detail;
  db.upsert({ id: crypto.randomUUID(), title: title ?? "", start, end, allDay, color: pick("purple") });
});
// Pasted copies become new events, which are then selected
cal.container!.addEventListener(EVENT_PASTE_INTENT, (e) => {
  const { events } = (e as CustomEvent<EventPasteIntentDetail>).detail;
  const created = events.map(({ from, ...fields }) => ({ ...fields, id: crypto.randomUUID() }));
  db.upsert(created);
  cal.selection.set(created.map((event) => event.id));
});
// Copy and cut the selection, paste at the focused time (click empty space)
cal.container!.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
  if (e.key === "c") cal.clipboard.copy();
  else if (e.key === "x" && cal.clipboard.copy()) deleteSelected();
  else if (e.key === "v") cal.clipboard.paste();
});
// Stand-in menus: copy (or cut) from an event, paste from empty space
cal.container!.addEventListener(EVENT_CONTEXT_MENU_EVENT, (e) => {
  const { id, series, clientX, clientY } = (e as CustomEvent<EventContextMenuDetail>).detail;
  e.preventDefault();
  const count = cal.selection.ids.size;
  const label = count > 1 ? ` ${count} events` : "";
  showMenu(clientX, clientY, [
    { label: `Copy${label}`, run: () => cal.clipboard.copy() },
    {
      label: `Cut${label}`,
      run: () => {
        cal.clipboard.copy();
        deleteSelected();
      },
    },
    { label: `Delete${label}`, run: deleteSelected },
    ...(series
      ? [
          {
            label: "Delete only this one",
            run: () =>
              skipOccurrences(db, [{ series }]).forEach(({ id, patch }) => db.update(id, patch)),
          },
          {
            label: "Rename only this one",
            run: () => {
              const title = prompt("Title", db.get(id)!.title);
              if (title !== null) db.upsert(changeOccurrences(db, [{ id, patch: { title } }]));
            },
          },
          {
            label: "Undo changes to this one",
            disabled: !db.changedOccurrences(series.id).some((event) => event.id === id),
            run: () => db.delete(id),
          },
          {
            label: "Stop repeating after this",
            run: () =>
              db.update(series.id, {
                recurrence: { ...db.get(series.id)!.recurrence!, count: undefined, until: new Date(`${series.date}T00:00`) },
              }),
          },
        ]
      : [
          {
            label: "Repeat daily",
            run: () => db.update(id, { recurrence: { freq: "daily" } }),
          },
          {
            label: "Repeat every 3 days",
            run: () => db.update(id, { recurrence: { freq: "daily", interval: 3 } }),
          },
          {
            label: "Repeat daily, 5 times",
            run: () => db.update(id, { recurrence: { freq: "daily", count: 5 } }),
          },
          {
            label: "Repeat weekly",
            run: () => db.update(id, { recurrence: { freq: "weekly" } }),
          },
          {
            label: "Repeat monthly",
            run: () => db.update(id, { recurrence: { freq: "monthly" } }),
          },
          {
            label: "Repeat monthly on this weekday",
            run: () => db.update(id, { recurrence: { freq: "monthly", by: "weekday" } }),
          },
          {
            label: "Repeat monthly on the last of this weekday",
            disabled: addDays(db.get(id)!.start, 7).getMonth() === db.get(id)!.start.getMonth(),
            run: () => db.update(id, { recurrence: { freq: "monthly", by: "lastWeekday" } }),
          },
          {
            label: "Repeat yearly",
            run: () => db.update(id, { recurrence: { freq: "yearly" } }),
          },
          {
            label: "Repeat on weekdays",
            run: () =>
              db.update(id, {
                recurrence: { freq: "weekly", byDay: ["mo", "tu", "we", "th", "fr"] },
              }),
          },
        ]),
  ]);
});
cal.container!.addEventListener(CONTEXT_MENU_EVENT, (e) => {
  const { clientX, clientY } = (e as CustomEvent<ContextMenuDetail>).detail;
  e.preventDefault(); // the calendar marks the point until paste() or dismiss()
  const count = cal.clipboard.size;
  showMenu(
    clientX,
    clientY,
    [
      {
        label: count > 1 ? `Paste ${count} events` : "Paste",
        disabled: !count,
        run: () => cal.clipboard.paste(),
      },
    ],
    () => cal.clipboard.dismiss(),
  );
});
draftEditor();
(window as any).cal = cal;
(window as any).db = db; // poke at live updates from the console

// A bare-bones context menu. Closes on a pick, a press elsewhere, Escape or scroll.
let closeMenu = () => {};
function showMenu(
  x: number,
  y: number,
  items: { label: string; disabled?: boolean; run: () => void }[],
  onClose = () => {},
) {
  closeMenu();
  const menu = document.createElement("div");
  menu.style.cssText =
    `position:fixed;z-index:1000;left:${x}px;top:${y}px;min-width:140px;padding:4px;` +
    "font:13px system-ui;border-radius:6px;box-shadow:0 4px 12px rgb(0 0 0 / 0.25);" +
    `border:1px solid ${params.theme === "dark" ? "#333" : "#ddd"};` +
    `background:${params.theme === "dark" ? "#1a1a1a" : "#fff"};`;
  const close = () => {
    menu.remove();
    removeEventListener("mousedown", onDown, true);
    removeEventListener("keydown", onKey, true);
    removeEventListener("scroll", close, true);
    closeMenu = () => {};
    onClose();
  };
  const onDown = (e: MouseEvent) => !menu.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
  for (const item of items) {
    const button = document.createElement("button");
    button.textContent = item.label;
    button.disabled = !!item.disabled;
    button.style.cssText =
      "display:block;width:100%;padding:5px 8px;border:0;border-radius:4px;background:none;" +
      `color:inherit;font:inherit;text-align:left;${item.disabled ? "opacity:0.4;" : "cursor:pointer;"}`;
    button.addEventListener("click", () => {
      item.run();
      close();
    });
    menu.appendChild(button);
  }
  document.body.appendChild(menu);
  closeMenu = close;
  addEventListener("mousedown", onDown, true);
  addEventListener("keydown", onKey, true);
  addEventListener("scroll", close, true);
}

// Floating title input beside a new event draft. Typing anything keeps the draft: Enter or
// clicking away creates it. Escape, or leaving it empty, discards it.
function draftEditor() {
  const input = document.createElement("input");
  input.placeholder = "New event";
  input.style.cssText =
    "position:fixed;z-index:1000;display:none;width:180px;padding:6px 8px;font:13px system-ui;" +
    "border:1px solid #3b82f6;border-radius:6px;box-shadow:0 4px 12px rgb(0 0 0 / 0.25);" +
    "background:var(--draft-bg,#fff);color:inherit;outline:none;";
  document.body.appendChild(input);
  const place = () => {
    const rect = cal.create.rect();
    if (!rect) return;
    // Beside the draft's first day, flipping left near the right edge; kept on screen
    const right = rect.right + 8 + 180 > innerWidth;
    input.style.left = `${right ? rect.left - 188 : rect.right + 8}px`;
    input.style.top = `${Math.min(Math.max(rect.top, 8), innerHeight - 40)}px`;
  };
  const close = (commit: boolean) => {
    if (input.style.display === "none") return;
    input.style.display = "none"; // before commit/discard: they re-emit a null draft
    const title = input.value.trim();
    input.value = "";
    if (commit && title) cal.create.commit({ title });
    else cal.create.discard();
  };
  cal.container!.addEventListener(DRAFT_CHANGE_EVENT, (e) => {
    const { draft } = (e as CustomEvent<DraftChangeDetail>).detail;
    if (!draft) {
      input.style.display = "none";
      input.value = "";
      return;
    }
    input.style.background = params.theme === "dark" ? "#1a1a1a" : "#fff";
    input.style.display = "block";
    place();
    input.focus();
  });
  cal.scrollable!.addEventListener("scroll", place);
  addEventListener("resize", place);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") close(true);
    if (e.key === "Escape") close(false);
  });
  input.addEventListener("blur", () => close(true));
}

// The cal only picks up its colours once a theme is set; follow the page theme like the docs demo
const root = document.documentElement;
const params = {
  theme: (root.getAttribute("data-theme") === "dark" ? "dark" : "light") as
    | "light"
    | "dark",
  daysVisible: cal.transform.daysVisible,
  hideScrollbarX: false,
  pills: true,
  timeFormat: cal.timeFormat,
  locale: "default",
  events: eventCount,
  seed,
  colours: colourMode,
  seriesEdits: "one" as "one" | "all",
};
function applyTheme(theme: "light" | "dark") {
  params.theme = theme;
  root.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);
  cal.changeTheme(theme);
  pane?.refresh();
}

// Controls
// Own fixed container: Tweakpane's default wrapper has no z-index and sits under the cal's layers
const paneContainer = document.createElement("div");
paneContainer.style.cssText =
  "position:fixed;top:8px;right:8px;width:256px;z-index:1000;max-height:calc(100vh - 16px);overflow-y:auto;";
document.body.appendChild(paneContainer);
const pane = new Pane({ title: "Controls", container: paneContainer });
pane.registerPlugin(EssentialsPlugin);
applyTheme(params.theme);

const fpsGraph = pane.addBlade({ view: "fpsgraph", label: "fps", rows: 2 }) as unknown as {
  begin(): void;
  end(): void;
};
cal.enableStats(fpsGraph);

const view = pane.addFolder({ title: "View" });
view
  .addBinding(params, "theme", { options: { light: "light", dark: "dark" } })
  .on("change", ({ value }) => applyTheme(value));
view
  .addBinding(params, "daysVisible", { label: "days", min: 1, max: 31, step: 1 })
  .on("change", ({ value }) => cal.setDaysVisible(value));
view
  .addBinding(params, "timeFormat", { label: "time", options: { "24hr": "24hr", "12hr": "12hr" } })
  .on("change", ({ value }) => cal.setTimeFormat(value));
// Stand-ins for a consumer's translations
const labelSets: Record<string, Parameters<typeof cal.setLocale>[1]> = {
  fr: {
    allDay: "Journée",
    allDayEvents: "Événements sur la journée",
    task: "Tâche",
    eventCount: (n) => `${n} événement${n > 1 ? "s" : ""}`,
  },
  de: {
    allDay: "Ganztägig",
    allDayEvents: "Ganztägige Termine",
    task: "Aufgabe",
    eventCount: (n) => `${n} Termin${n > 1 ? "e" : ""}`,
  },
  ja: { allDay: "終日", allDayEvents: "終日の予定", task: "タスク", eventCount: (n) => `${n}件` },
};
view
  .addBinding(params, "locale", {
    label: "language",
    options: { default: "default", "en-US": "en-US", fr: "fr", de: "de", ja: "ja" },
  })
  .on("change", ({ value }) =>
    cal.setLocale(value === "default" ? undefined : value, labelSets[value]),
  );
view.addBinding(params, "pills").on("change", ({ value }) => cal.setPills(value));
view
  .addBinding(params, "hideScrollbarX", { label: "hide x scroll" })
  .on("change", ({ value }) => cal.setScrollbarXHidden(value));
view.addButton({ title: "This week" }).on("click", () => {
  const start = new Date();
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // Monday
  cal.scrollTo(start);
});
view.addButton({ title: "Today" }).on("click", () => cal.scrollTo(new Date()));

const data = pane.addFolder({ title: "Data" });
data
  .addBinding(params, "colours", {
    options: Object.fromEntries(["all", ...eventColours].map((c) => [c, c])),
  })
  .on("change", ({ value }) => {
    url.searchParams.set("colours", value);
    location.href = url.toString();
  });
data.addBinding(params, "events", { label: "random", min: 0, max: 5000, step: 50 });
data.addBinding(params, "seed", { min: 1, max: 999, step: 1 });
data.addButton({ title: "Regenerate (reload)" }).on("click", () => {
  url.searchParams.set("events", String(params.events));
  url.searchParams.set("seed", String(params.seed));
  location.href = url.toString();
});
data.addButton({ title: "New seed" }).on("click", () => {
  params.seed = Math.floor(Math.random() * 999) + 1;
  pane.refresh();
});

data.addBinding(params, "seriesEdits", {
  label: "edit series",
  options: { "only this one": "one", "all occurrences": "all" },
});

const live = pane.addFolder({ title: "Live updates" });
live.addButton({ title: "Delete selected" }).on("click", deleteSelected);

// Random events spread over ±6 weeks from today; ~15% all-day
function generateEvents(count: number, seed: number): CalendarEventConstructorProps[] {
  const rand = mulberry32(seed);
  const colors = colours;
  const titles = [
    "Sync",
    "Review",
    "Lunch",
    "Planning",
    "1:1",
    "Focus",
    "Retro",
    "Call",
    "Demo",
    "Design review: new settings and account management flows",
    "Weekly sync with the platform infrastructure team",
    "Focus time — finish the migration plan and write it up",
  ];
  const events: CalendarEventConstructorProps[] = [];
  for (let i = 0; i < count; i++) {
    const day = new Date(today);
    day.setDate(day.getDate() + Math.floor(rand() * 84) - 42);
    const allDay = rand() < 0.15;
    let start: Date, end: Date;
    if (allDay) {
      start = day;
      end = new Date(day);
      end.setDate(end.getDate() + 1 + Math.floor(rand() * 3));
    } else {
      const startMin = (6 * 4 + Math.floor(rand() * 15 * 4)) * 15; // 06:00–20:45
      const durMin = (1 + Math.floor(rand() * 12)) * 15; // 15m–3h
      start = new Date(day.valueOf() + startMin * 60_000);
      end = new Date(start.valueOf() + durMin * 60_000);
    }
    events.push({
      id: `gen-${i}`,
      title: titles[Math.floor(rand() * titles.length)],
      start,
      end,
      allDay,
      color: colors[Math.floor(rand() * colors.length)],
    });
  }
  return events;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
