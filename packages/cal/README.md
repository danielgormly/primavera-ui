# @primavera-ui/cal

DOM-backed vanilla JS week calendar: virtualised timed events, an all-day row, and drag, resize and create interactions. Event layout runs in a Web Worker (bundled inline, no extra setup). Work in progress.

[Docs & demo](https://danielgormly.github.io/primavera-ui/cal)

```bash
npm install @primavera-ui/cal
```

```js
import { PrimaveraCal, EventDB } from "@primavera-ui/cal";

const db = new EventDB();
db.upsert([
  {
    id: "1",
    title: "Team standup",
    start: new Date("2026-04-27T09:00:00"),
    end: new Date("2026-04-27T09:30:00"),
    allDay: false,
    color: "purple",
  },
]);
db.ready = true;

const cal = new PrimaveraCal(db);
cal.mount(document.getElementById("cal"));

// later, to tear down workers, listeners and DOM:
cal.cleanUp();
```

## Background

`cal.changeTheme("light" | "dark")` picks the defaults. To use your own background, set CSS custom properties on the container or any ancestor:

```css
#cal { --cal-bg: #fafaf7; }
html[data-theme="dark"] #cal { --cal-bg: #0b0d10; }
/* optional: the weekend shade is derived from --cal-bg unless you set it */
#cal { --cal-weekend-bg: #f2f2ee; }
```

`--cal-bg` must be opaque. Sticky headers fill with it to cover events that scroll underneath, and event borders use it to leave a gap between overlapping events.

## Pills

Each event has a pill: a bar in its colour along its left edge. `cal.setPills(false)` hides them, before or after mount; `cal.setPills(true)` brings them back.

## Repeating events

Set `recurrence` to repeat an event daily, on days of the week, monthly or yearly. `until` is the last day it repeats on, inclusive. To end after a number of times instead, set `count`, e.g. `count: 10`; skipped dates count too. Leave both out to repeat forever.

```js
db.upsert({
  id: "standup",
  title: "Team standup",
  start: new Date(2027, 0, 4, 9),
  end: new Date(2027, 0, 4, 9, 30),
  allDay: false,
  color: "purple",
  recurrence: { freq: "daily", until: new Date(2027, 2, 31) },
});
```

Each rule has an iCalendar equivalent. Not every `RRULE` can be expressed, e.g. `COUNT` or `BYDAY=1MO,3MO`, and there is no built-in `RRULE` conversion.

| Repeats | `recurrence` | `RRULE` |
|---|---|---|
| Every third day | `{ freq: "daily", interval: 3 }` | `FREQ=DAILY;INTERVAL=3` |
| Weekly, on the day it starts | `{ freq: "weekly" }` | `FREQ=WEEKLY` |
| Mondays and Wednesdays | `{ freq: "weekly", byDay: ["mo", "we"] }` | `FREQ=WEEKLY;BYDAY=MO,WE` |
| Every other Friday | `{ freq: "weekly", interval: 2, byDay: ["fr"] }` | `FREQ=WEEKLY;INTERVAL=2;BYDAY=FR` |
| Monthly, on the date it starts | `{ freq: "monthly" }` | `FREQ=MONTHLY` |
| Every three months | `{ freq: "monthly", interval: 3 }` | `FREQ=MONTHLY;INTERVAL=3` |
| Second Tuesday of the month, starting on one | `{ freq: "monthly", by: "weekday" }` | `FREQ=MONTHLY;BYDAY=2TU` |
| Last Friday of the month, starting on one | `{ freq: "monthly", by: "lastWeekday" }` | `FREQ=MONTHLY;BYDAY=-1FR` |
| Yearly, on the date it starts | `{ freq: "yearly" }` | `FREQ=YEARLY` |
| Fourth Thursday of November, starting on one | `{ freq: "yearly", by: "weekday" }` | `FREQ=YEARLY;BYMONTH=11;BYDAY=4TH` |

If `start` isn't on one of the `byDay` days, the first occurrence is on the next one that is. Weeks start on Monday unless you set `weekStart` (`WKST`), which only matters with an `interval` over 1.

Monthly events skip months without their date: one starting on the 31st has no occurrence in April. Likewise, a yearly event on February 29 only falls on leap years.

With `by`, monthly and yearly events fall on a weekday taken from `start`. `"weekday"` repeats its place in the month; one starting on a fifth Monday skips months with four. `"lastWeekday"` is always the last one, and throws if `start` isn't in the last 7 days of its month.

The db stores one event, and occurrences are worked out as they come into view. Each has its own id. Intents for one carry `series: { id, date }`, so you choose what they apply to. For the whole series:

```js
import { EVENT_CHANGE_INTENT, EVENT_DELETE_INTENT, wholeSeriesChanges } from "@primavera-ui/cal";

cal.container.addEventListener(EVENT_CHANGE_INTENT, (e) => {
  const changes = wholeSeriesChanges(db, e.detail.changes);
  db.batch(() => changes.forEach(({ id, patch }) => db.update(id, patch)));
});
cal.container.addEventListener(EVENT_DELETE_INTENT, (e) => {
  db.delete(e.detail.events.map((ref) => ref.series?.id ?? ref.id));
});
```

To delete only the chosen occurrences instead, skip their dates. They are kept in `recurrence.except`, e.g. `["2027-01-18"]`, like iCalendar's `EXDATE`:

```js
import { skipOccurrences } from "@primavera-ui/cal";

const { events } = e.detail; // of the delete intent
db.batch(() => {
  skipOccurrences(db, events).forEach(({ id, patch }) => db.update(id, patch));
  db.delete(events.filter((ref) => !ref.series).map((ref) => ref.id));
});
```

To change only the chosen occurrences, store them. Each becomes an event with `series: { id, date }`, which replaces the occurrence on that date, like iCalendar's `RECURRENCE-ID`:

```js
import { changeOccurrences } from "@primavera-ui/cal";

cal.container.addEventListener(EVENT_CHANGE_INTENT, (e) => {
  db.upsert(changeOccurrences(db, e.detail.changes));
});
```

`db.delete` on a changed occurrence restores the original. Deleting the series deletes its changed occurrences too. They are hidden whenever the series doesn't fall on their date, so your store can load them in any order.

## Copy and paste

The calendar has no menu of its own. Wire `cal.clipboard` to yours:

```js
import { CONTEXT_MENU_EVENT, EVENT_CONTEXT_MENU_EVENT, EVENT_PASTE_INTENT } from "@primavera-ui/cal";

// Right-click on an event: offer Copy
cal.container.addEventListener(EVENT_CONTEXT_MENU_EVENT, (e) => {
  e.preventDefault();
  showMenu(e.detail, [{ label: "Copy", run: () => cal.clipboard.copy() }]); // the selection
});
// Right-click on empty space: the calendar marks the point and previews the paste
cal.container.addEventListener(CONTEXT_MENU_EVENT, (e) => {
  e.preventDefault();
  showMenu(e.detail, [{ label: "Paste", run: () => cal.clipboard.paste() }], {
    onClose: () => cal.clipboard.dismiss(),
  });
});
// The earliest copy starts at the point; the rest keep their offsets from it
cal.container.addEventListener(EVENT_PASTE_INTENT, (e) => {
  db.upsert(e.detail.events.map(({ from, ...event }) => ({ ...event, id: crypto.randomUUID() })));
});
```

Clicking empty space focuses that time and marks it with a muted line. `paste()` lands there when no context menu point is marked, so you can bind it to a key:

```js
cal.container.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;
  if (e.key === "c") cal.clipboard.copy();
  if (e.key === "v") cal.clipboard.paste();
});
```

To create something of your own there (from the system clipboard, say), read `cal.timeFocus.point`: `{ date, allDay }`, or `null`. `cal-time-focus-change` fires when it changes.

MIT © Daniel Gormly
