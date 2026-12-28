import { Pane } from "tweakpane";
import {
  PrimaveraMiniCal,
  COLLAPSE_CHANGE_EVENT,
  DAY_PICK_EVENT,
  MONTH_CHANGE_EVENT,
} from "../src";
import type {
  CollapseChangeDetail,
  DayPickDetail,
  MiniCalLabels,
  MonthChangeDetail,
} from "../src";

const container = document.getElementById("minical")!;
const root = document.documentElement;

const minical = new PrimaveraMiniCal();
minical.mount(container);

const stamp = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const params = {
  theme: (root.getAttribute("data-theme") === "dark" ? "dark" : "light") as "light" | "dark",
  locale: "default",
  range: false,
  eventDays: false,
  rangeDays: 7,
  pickSelects: false,
  span: false,
  weekdaysOnly: false,
  log: "",
};
const say = (line: string) => {
  params.log = [line, ...params.log.split("\n")].slice(0, 5).join("\n");
};

function applyTheme(theme: "light" | "dark") {
  params.theme = theme;
  root.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);
  minical.changeTheme(theme);
  pane?.refresh();
}

// A stand-in for a week view: a picked day becomes the marked day and, with the range on,
// its first day
let rangeStart = new Date();
const applyRange = () => {
  if (!params.range) return minical.setRange(null);
  const end = new Date(
    rangeStart.getFullYear(),
    rangeStart.getMonth(),
    rangeStart.getDate() + params.rangeDays,
  );
  minical.setRange({ start: rangeStart, end });
};
const moveRange = (days: number) => {
  rangeStart = new Date(
    rangeStart.getFullYear(),
    rangeStart.getMonth(),
    rangeStart.getDate() + days,
  );
  applyRange();
};

container.addEventListener(DAY_PICK_EVENT, (e) => {
  const { date } = (e as CustomEvent<DayPickDetail>).detail;
  say(`day-pick ${stamp(date)}`);
  if (params.pickSelects) minical.setSelectedDay(date);
  else minical.setMarkedDay(date);
  rangeStart = date;
  applyRange();
});
container.addEventListener(MONTH_CHANGE_EVENT, (e) => {
  say(`month-change ${stamp((e as CustomEvent<MonthChangeDetail>).detail.month)}`);
});
container.addEventListener(COLLAPSE_CHANGE_EVENT, (e) => {
  say(`collapse-change ${(e as CustomEvent<CollapseChangeDetail>).detail.collapsed}`);
});

// Controls
// Own fixed container, as in cal's playground: it scrolls when the window is short
const paneContainer = document.createElement("div");
paneContainer.style.cssText =
  "position:fixed;top:8px;right:8px;width:256px;z-index:1000;max-height:calc(100vh - 16px);overflow-y:auto;";
document.body.appendChild(paneContainer);
const pane = new Pane({ title: "Controls", container: paneContainer });
applyTheme(params.theme);

const view = pane.addFolder({ title: "View" });
view
  .addBinding(params, "theme", { options: { light: "light", dark: "dark" } })
  .on("change", ({ value }) => applyTheme(value));
// Stand-ins for a consumer's translations
const labelSets: Record<string, Partial<MiniCalLabels>> = {
  fr: { prevMonth: "Mois précédent", nextMonth: "Mois suivant", today: "Aujourd’hui" },
  de: { prevMonth: "Vorheriger Monat", nextMonth: "Nächster Monat", today: "Heute" },
  ja: { prevMonth: "前の月", nextMonth: "次の月", today: "今日" },
};
view
  .addBinding(params, "locale", {
    label: "language",
    options: { default: "default", "en-US": "en-US", fr: "fr", de: "de", ja: "ja" },
  })
  .on("change", ({ value }) =>
    minical.setLocale(value === "default" ? undefined : value, labelSets[value]),
  );
view.addButton({ title: "Today" }).on("click", () => minical.setMonth(new Date()));
view.addButton({ title: "A year on" }).on("click", () => {
  const { month } = minical;
  minical.setMonth(new Date(month.getFullYear() + 1, month.getMonth(), 1));
});

const marks = pane.addFolder({ title: "Marks" });
marks.addBinding(params, "range").on("change", applyRange);
marks
  .addBinding(params, "rangeDays", { label: "range days", min: 1, max: 14, step: 1 })
  .on("change", applyRange);
marks.addButton({ title: "Range: back a week" }).on("click", () => moveRange(-7));
marks.addButton({ title: "Range: on a week" }).on("click", () => moveRange(7));
marks.addButton({ title: "Mark the 15th, three months on" }).on("click", () => {
  const now = new Date();
  minical.setMarkedDay(new Date(now.getFullYear(), now.getMonth() + 3, 15));
});
// Stand-ins for events: today, a few days around it (one twice) and some next month
marks.addBinding(params, "eventDays", { label: "event days" }).on("change", ({ value }) =>
  minical.setEventDays(value ? [-9, -2, 0, 1, 1, 5, 12, 33, 40].map(day) : null),
);
marks.addButton({ title: "Clear mark" }).on("click", () => minical.setMarkedDay(null));

// A stand-in for a date picker: picking selects, days outside a span are off, and the preview
// buttons play a suggestion list being moved over
const picker = pane.addFolder({ title: "Date picker" });
const day = (offset: number) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
};
const applyDisabled = () => {
  if (!params.span && !params.weekdaysOnly) return minical.setDisabledDays(null);
  const first = day(-3);
  const last = day(20);
  minical.setDisabledDays(
    (d) =>
      (params.span && (d < first || d > last)) ||
      (params.weekdaysOnly && (d.getDay() === 0 || d.getDay() === 6)),
  );
};
picker.addBinding(params, "pickSelects", { label: "pick selects" }).on("change", ({ value }) => {
  if (!value) minical.setSelectedDay(null);
});
picker.addBinding(params, "span", { label: "span -3..+20" }).on("change", applyDisabled);
picker.addBinding(params, "weekdaysOnly", { label: "weekdays only" }).on("change", applyDisabled);
picker.addButton({ title: "Preview: in 5 days" }).on("click", () => minical.setPreviewDay(day(5)));
picker.addButton({ title: "Preview: in 45 days" }).on("click", () => minical.setPreviewDay(day(45)));
picker.addButton({ title: "Clear preview" }).on("click", () => minical.setPreviewDay(null));

const events = pane.addFolder({ title: "Events" });
events.addBinding(params, "log", { readonly: true, multiline: true, rows: 5, label: undefined });

Object.assign(window, { minical });
