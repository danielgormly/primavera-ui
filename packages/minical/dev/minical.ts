import { PrimaveraMiniCal, DAY_PICK_EVENT, MONTH_CHANGE_EVENT } from "../src";
import type { MiniCalLabels } from "../src";

const container = document.getElementById("minical")!;
const log = document.getElementById("log")!;
const root = document.documentElement;

const minical = new PrimaveraMiniCal();
minical.changeTheme(root.getAttribute("data-theme") === "dark" ? "dark" : "light");
minical.mount(container);

const stamp = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const say = (line: string) => {
  log.textContent = `${line}\n${log.textContent}`.split("\n").slice(0, 12).join("\n");
};

// A stand-in for a week view: a picked day becomes the marked day and starts the range
const RANGE_DAYS = 7;
let rangeStart: Date | null = null;
const rangeFrom = (start: Date) => ({
  start,
  end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + RANGE_DAYS),
});

container.addEventListener(DAY_PICK_EVENT, (e) => {
  const { date } = (e as CustomEvent<{ date: Date }>).detail;
  say(`${DAY_PICK_EVENT} ${stamp(date)}`);
  minical.setMarkedDay(date);
  if (rangeStart) {
    rangeStart = date;
    minical.setRange(rangeFrom(date));
  }
});
container.addEventListener(MONTH_CHANGE_EVENT, (e) => {
  say(`${MONTH_CHANGE_EVENT} ${stamp((e as CustomEvent<{ month: Date }>).detail.month)}`);
});

const labelSets: Record<string, Partial<MiniCalLabels>> = {
  fr: {
    prevMonth: "Mois précédent",
    nextMonth: "Mois suivant",
    prevWeek: "Semaine précédente",
    nextWeek: "Semaine suivante",
    today: "Aujourd’hui",
  },
  es: { prevMonth: "Mes anterior", nextMonth: "Mes siguiente", today: "Hoy" },
  ja: { prevMonth: "前の月", nextMonth: "次の月", today: "今日" },
};

const on = (id: string, type: string, fn: (el: HTMLInputElement) => void) => {
  const el = document.getElementById(id) as HTMLInputElement;
  el.addEventListener(type, () => fn(el));
};

on("theme", "click", () => {
  const theme = minical.theme === "dark" ? "light" : "dark";
  if (theme === "dark") root.setAttribute("data-theme", "dark");
  else root.removeAttribute("data-theme");
  localStorage.setItem("theme", theme);
  minical.changeTheme(theme);
});
on("locale", "change", (el) => {
  if (el.value === "default") minical.setLocale();
  else minical.setLocale(el.value, labelSets[el.value]);
});
on("collapsed", "change", (el) => minical.setCollapsed(el.checked));
on("range", "change", (el) => {
  rangeStart = el.checked ? new Date() : null;
  minical.setRange(rangeStart ? rangeFrom(rangeStart) : null);
});
on("range-next", "click", () => {
  if (!rangeStart) return;
  rangeStart = rangeFrom(rangeStart).end;
  minical.setRange(rangeFrom(rangeStart));
});
on("mark-far", "click", () => {
  const now = new Date();
  minical.setMarkedDay(new Date(now.getFullYear(), now.getMonth() + 3, 15));
});
on("mark-clear", "click", () => minical.setMarkedDay(null));

Object.assign(window, { minical });
