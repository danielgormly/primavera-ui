import { PrimaveraCal, EventDB } from "../src/cal";

const db = new EventDB();
const today = new Date();
today.setHours(0, 0, 0, 0);

db.loadEvents([
  {
    id: "1",
    title: "Standup",
    start: new Date(today.valueOf() + 9 * 3600_000),
    end: new Date(today.valueOf() + 9.5 * 3600_000),
    allDay: false,
    color: "blue",
  },
  {
    id: "2",
    title: "Conference",
    start: today,
    end: new Date(today.valueOf() + 2 * 86400_000),
    allDay: true,
    color: "yellow",
  },
]);
db.ready = true;

const cal = new PrimaveraCal(db);
cal.mount(document.getElementById("cal")!);

// The cal only picks up its colours once a theme is set; follow the page theme like the docs demo
const root = document.documentElement;
const toggle = document.getElementById("theme-toggle")!;
function applyTheme(theme: "light" | "dark") {
  root.setAttribute("data-theme", theme);
  toggle.textContent = theme === "light" ? "☼" : "☾";
  cal.changeTheme(theme);
}
applyTheme(root.getAttribute("data-theme") === "dark" ? "dark" : "light");
toggle.addEventListener("click", () => {
  const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
  localStorage.setItem("theme", next);
  applyTheme(next);
});
