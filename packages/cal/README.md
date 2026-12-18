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

MIT © Daniel Gormly
