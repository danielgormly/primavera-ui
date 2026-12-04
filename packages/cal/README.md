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
    color: "blue",
  },
]);
db.ready = true;

const cal = new PrimaveraCal(db);
cal.mount(document.getElementById("cal"));

// later, to tear down workers, listeners and DOM:
cal.cleanUp();
```

MIT © Daniel Gormly
