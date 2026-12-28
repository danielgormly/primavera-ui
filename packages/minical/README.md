# @primavera-ui/minical

DOM-backed vanilla JS mini calendar: a month at a glance for a sidebar, with today marked,
keyboard navigation, a marked day and a shaded day range, plus what a date picker needs: a
selected day, a preview day and disabled days. Days with events can be underlined. Months slide into one another as
one continuous run of weeks. Zero dependencies.

```bash
npm install @primavera-ui/minical
```

```js
import { PrimaveraMiniCal, DAY_PICK_EVENT } from "@primavera-ui/minical";

const el = document.getElementById("minical");
const minical = new PrimaveraMiniCal({ weekStart: 1 });
minical.changeTheme("light");
minical.mount(el);

el.addEventListener(DAY_PICK_EVENT, (e) => console.log(e.detail.date));

minical.setMarkedDay(new Date(2026, 11, 24)); // ring a related day, paging to its month
minical.setRange({ start: new Date(2026, 11, 14), end: new Date(2026, 11, 21) }); // end exclusive
minical.setSelectedDay(new Date(2026, 11, 24)); // fill the chosen day; picking doesn't select by itself
minical.setPreviewDay(new Date(2027, 0, 4)); // highlight in passing; null pages back
minical.setEventDays(events.map((e) => e.start)); // underline days that have events
minical.setDisabledDays((d) => d < first || d > last); // dimmed, unpickable, skipped by the keys
minical.setCollapsed(true); // just today's date in the header; its − / + button does the same
minical.setLocale("fr", { prevMonth: "Mois précédent", nextMonth: "Mois suivant", today: "Aujourd’hui" });

// later:
minical.cleanUp();
```

## With @primavera-ui/cal

The range takes the same shape as the week calendar's visible range:

```js
calEl.addEventListener("cal-range-change", (e) => minical.setRange(e.detail));
minicalEl.addEventListener("minical-day-pick", (e) => cal.scrollTo(e.detail.date));
```

Colours are overridable with `--minical-*` custom properties. See
[`src/spec.md`](./src/spec.md) for the full API, events, keys and styling hooks.

MIT © Daniel Gormly
