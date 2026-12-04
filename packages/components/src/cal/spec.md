This has so far been handwritten

## Time model

The calendar renders in the browser's time zone. It has no time zone setting of its own.

### Event times

- `start` and `end` are `Date`s: moments, shown in local time on this device.
- `end` is exclusive. An event ending at 00:00 exactly does not reach the next day.
- **All-day events** (`allDay: true`) start at local midnight of their first day and end at
  local midnight after their last day. Construct them from local parts
  (`new Date(y, m, d)`), never at UTC midnight: UTC midnight falls on the previous local
  day in zones behind UTC.
- These `Date`s are a view model for this device, not a storage format. A local-midnight
  `Date` written to storage is pinned to the zone it was created in, so an all-day event
  saved in Sydney would straddle two days when opened in New York. Sources that store
  floating values convert at their adapter (see below).

### The grid

- Day columns are calendar days. Internally each is keyed by its local date written as a
  UTC midnight (`utcZeroDate`), which keeps column maths free of DST.
- The time grid is laid out in **wall-clock hours**: a y position is the local time of day,
  and the bottom of a column is the next local midnight. On 23h and 25h DST days, heights
  follow the hour labels rather than elapsed time.
- Moving an event by whole days keeps its wall-clock time across DST (`setDate`).
- Dragging or resizing vertically converts the travel to wall-clock minutes and snaps to
  15 minutes on the local clock, so the result lands under the pointer on DST days. A
  dragged event keeps its elapsed duration.

### The all-day row

The all-day row shows events with `allDay: true` and timed events lasting **24 hours or
more** (elapsed). A long timed event covers every day it touches, whole. Resizing a timed
event is capped just under 24 hours so it can't jump into the row mid-resize.

### Adapting floating sources

Calendars commonly store all-day events as floating dates (`2026-12-04`, iCalendar
`VALUE=DATE`) and timed values as wall-clock strings, optionally with an IANA zone
(`2026-12-04T14:00`, `2026-12-04T14:00[Europe/London]`). An adapter maps them into the
model above on each device:

- **Floating date or time**: build from parts in local time:
  `new Date(y, m - 1, d, hh, mm)`. Never `new Date("2026-12-04")`, which parses as UTC.
- **Time with a zone**: resolve the wall time in that zone to a moment, then pass the
  `Date`. The calendar shows it in local time.
- **A length instead of an end**: timed, `end = start + minutes`; all-day spanning `n` days,
  `end` = local midnight `n` calendar days after `start` (not `n × 24h`).
- **Writing back** from a change intent: read the new `start` / `end` with local getters
  (`getFullYear`, `getHours`, ...). For a value with a zone, re-express the wall time in
  that zone rather than dropping it.

Because the stored value is floating, each device rebuilds its own local midnight and
"Dec 4" stays Dec 4 everywhere.

## Creating events

Events are drafted from empty space, then committed or discarded by the consumer.

- **Tap** on the time grid drafts the 15-minute slot under the pointer (wall clock). Tap on
  the all-day row drafts that whole day.
- **Drag** stretches the draft from the pressed slot to the slot under the pointer, either
  direction, across days if needed. Timed drafts are capped just under 24 hours (like resize).
  All-day drafts span whole days. A drag starts after 4px of travel and clears the selection.
- A tap while events are selected, or while a draft is open, only dismisses those. Stray
  clicks never draft an event. A drag always drafts.
- Modifier presses (shift, cmd, ctrl, alt) are left for selection.
- On release the draft stays highlighted and `cal-draft-change` fires with
  `{ draft: { start, end, allDay } }`. `cal.create.rect()` gives the highlight's client rect
  for placing an editor beside it.
- `cal.create.commit({ title?, color? })` dispatches `cal-event-create` with the draft's
  times plus those fields, and clears the draft. `cal.create.discard()` drops it. Either
  fires `cal-draft-change` with `{ draft: null }`.
- Escape mid-drag cancels. Escape with a draft open (focus on the calendar) discards it.
  Pressing an event (select, drag, resize) discards it.
