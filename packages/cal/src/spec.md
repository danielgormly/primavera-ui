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
- A timed event is as tall as its duration, down to 15 minutes: anything shorter is drawn
  as 15 minutes. An event too short for a padded line of text (under 25 minutes) drops its
  vertical padding and fits its one line to its height, at the usual text size.
- Moving an event by whole days keeps its wall-clock time across DST (`setDate`).
- Dragging or resizing vertically converts the travel to wall-clock minutes and snaps to
  15 minutes on the local clock, so the result lands under the pointer on DST days. A
  dragged event keeps its elapsed duration.

### The all-day row

The all-day row shows events with `allDay: true` and timed events lasting **24 hours or
more** (elapsed). A long timed event covers every day it touches, whole. Resizing a timed
event is capped just under 24 hours so it can't jump into the row mid-resize.

- Timed events in the row show their start and end times after the title (`10:00-14:00`).
  The columns already show the days. When space runs out, the times are cut off before the title.
- Pills resize from their left (start) and right (end) edges by whole calendar days. A timed
  event keeps its wall-clock times. The edge stops at the shortest length that keeps the event
  in the row: one day for all-day events, 24 hours for timed ones. It never inverts.
  Releasing dispatches a change intent, like a timed resize; Escape cancels.
- The row starts collapsed: one lane, with a count on each day that has more. Its heading
  button, or a click on a count, expands it to show every lane. `cal.allDayEvents.expanded`
  holds the current state, and `expand()` / `collapse()` set it.
- `cal-all-day-toggle` fires on the container (bubbling) with `{ expanded }` as `detail`
  each time the row expands or collapses, however it was triggered. It doesn't fire on
  mount, or when the state is already the one asked for.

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

## Visible range

The view shows `daysVisible` whole day columns (`cal.setDaysVisible(n)`, default 14, max 100),
starting from the column flush against the time column. Scrolling snaps to day columns.

- `cal.visibleRange` is `{ start, end, days }`, or `null` before mount. `start` is local
  midnight of the first visible day and `end` is local midnight after the last
  (exclusive, `days` calendar days later). These are local-midnight `Date`s like all-day
  events, so they're DST safe.
- Mid-scroll, the first visible day is the column whose leading line is nearest the time
  column, the same day a settled scroll would snap to.
- `cal-range-change` fires on the container (bubbling) with the range as `detail`
  whenever `start` or `days` changes: on mount, as the scroll passes a day, and after
  `setDaysVisible`. It fires once per day crossed, not on every scrolled pixel, and is
  checked on animation frames.
- `cal.scrollTo(date)` moves the view so `date`'s day is first.

## Time format

`cal.timeFormat` is `"24hr"` (default) or `"12hr"`; change it with `cal.setTimeFormat()`. It
applies to every time shown: hour labels (`13:00` / `1pm`), the now marker, and event, draft
and drag/resize labels. 12hr times drop `:00` on the hour (`2pm`, `2:30pm`). A 12hr range
under 12 hours drops a meridiem the start shares with the end (`9-10:30am`, but `11am-1pm`).

## Language

The calendar is English until `cal.setLocale(locale, labels?)` is called, before or after mount.

- `locale` is a BCP 47 tag (`"fr"`, `"pt-BR"`). `Intl` words the day headings (weekday and day, no month) from it, in
  the locale's own order (`lun. 07`, `07日(月)`), and the time zone name. A
  malformed tag throws a `RangeError` and changes nothing.
- `labels` are the calendar's own words, which `Intl` can't supply: `allDay` (the all-day
  row's heading), `allDayEvents` (accessible name of its expand/collapse button), `task`
  (accessible name of an untitled task's checkbox) and `eventCount(count)` (a day's count in
  the collapsed all-day row, a function so the consumer handles plurals). Any left out are
  English, whatever was set before.
- `cal.setLocale()` restores the default: `Mo 07` headings and the time zone named in
  the browser's locale.
- Hovering a day heading shows the full date in the same locale (`Monday, 7 December 2026`).
- English locales shorten the weekday to two letters (`Mo`), as `Intl` has no such form.
- The time format is separate (`cal.setTimeFormat()`), and 12hr times keep `am` / `pm`.
- Weekends stay Saturday and Sunday. Event titles are the consumer's.

## Pills

Each event has a pill: a bar in its colour along its left edge. `cal.setPills(false)` hides
the bar, before or after mount, and the text moves into the space it cleared. A selected
event is still filled with its pill colour.

## Creating events

Events are drafted from empty space, then committed or discarded by the consumer.

- **Double-click** on the time grid drafts 30 minutes from the start of the 15-minute slot
  under the pointer (wall clock), pulled back to end by midnight. Double-click on the all-day
  row drafts that whole day.
- **Drag** stretches the draft from the pressed slot to the slot under the pointer, either
  direction, across days if needed. Timed drafts are capped just under 24 hours (like resize).
  All-day drafts span whole days. A drag starts after 4px of travel and clears the selection.
- A **single click** never drafts. It clears the selection, dismisses an open draft and focuses
  the time clicked (see "Focused time").
- Modifier presses (shift, cmd, ctrl, alt) are left for selection.
- On release the draft stays highlighted and `cal-draft-change` fires with
  `{ draft: { start, end, allDay } }`. `cal.create.rect()` gives the highlight's client rect
  for placing an editor beside it.
- `cal.create.commit({ title?, color? })` dispatches `cal-event-create` with the draft's
  times plus those fields, and clears the draft. `cal.create.discard()` drops it. Either
  fires `cal-draft-change` with `{ draft: null }`.
- Escape mid-drag cancels. Escape with a draft open (focus on the calendar) discards it.
  Pressing an event (select, drag, resize) discards it.

## Focused time

Clicking empty space focuses the time there: where a paste lands by default.

- `cal.timeFocus.point` is `{ date, allDay }`, or `null`. On the time grid `date` is the start
  of the 15-minute slot under the pointer (wall clock). In the all-day row `allDay` is true and
  `date` is local midnight of the day.
- It is marked with a muted blue line across the day at that time, or a muted outline of the
  day's cell in the all-day row.
- Either a time is focused or events are selected, never both: focusing a time clears the
  selection, and selecting an event clears the focus.
- It also clears on Escape (focus on the calendar), when a draft is started, and when a context
  menu press marks its own point. It stays after a paste, unless the consumer selects the
  pasted events.
- `cal.timeFocus.set({ date, allDay })` and `cal.timeFocus.clear()` change it from code.
- `cal-time-focus-change` fires on the container (bubbling) with `{ point }` whenever it changes.

## Context menu

The calendar draws no menu of its own. It reports a context menu press, on an event or on
empty space, so the consumer can show one.

- `cal-event-contextmenu` fires on the container (bubbling) with
  `{ id, source?, clientX, clientY }` for a right-click, a ctrl+click on macOS, or the menu
  key on an event (timed or all-day).
- `cal-contextmenu` fires the same way for a right-click (or ctrl+click) on empty space, with
  `{ date, allDay, clientX, clientY }`. On the time grid `date` is the start of the 15-minute
  slot under the pointer (wall clock). In the all-day row `allDay` is true and `date` is local
  midnight of the day.
- Calling `preventDefault()` on either suppresses the browser's own menu. Otherwise the native
  menu opens as usual.
- An unselected event becomes the selection before the event fires. A selected one leaves
  the selection as it is, so a menu can act on everything selected (`cal.selection.ids`).
- The press never selects additively, drags, resizes or drafts: anything armed or underway
  is dropped (a drag or resize in progress is cancelled, as with Escape), and a click that
  follows is ignored. On an event it also discards an open draft, like any press on an event.

## Copy and paste

The calendar keeps its own clipboard (`cal.clipboard`), separate from the system's. It binds
no keys and draws no menu: the consumer calls `copy()` and `paste()`, from its own
key bindings or context menus.

- `cal.clipboard.copy(ids?)` copies events, the selection by default, replacing what was
  copied before. It returns how many were copied; copying nothing keeps the last copy.
  Copies are snapshots, so they outlive changes to (or deletion of) the originals: cut is
  `copy()` followed by a delete. `cal.clipboard.size` is the count and `clear()` empties it.
- A `cal-contextmenu` the consumer `preventDefault()`s **marks** its point
  (`cal.clipboard.point`): a line across the day at that time, or the day's cell in the
  all-day row, plus a dashed outline wherever each copied event would land. With the native
  menu left to open, nothing is marked.
- `cal.clipboard.paste(at?)` pastes at `{ date, allDay }`, by default the marked point, or
  else the focused time. It
  dispatches `cal-event-paste` with `{ events }`: each has the copy's `title`, `color`,
  `allDay` and `done`, its new `start` and `end`, and `from: { id, source? }` naming the
  event it was copied from. The consumer creates them (and may select them). It returns
  false, dispatching nothing, when there is no point or nothing copied. The copies are kept,
  to paste again.
- Pasted events keep their formation. The earliest lands on the point's day, and every event
  moves by the same number of calendar days. On the time grid they also move by the same
  wall-clock minutes, so the earliest timed event takes the point's time of day: a group led
  by a timed event starts exactly at the point. Timed events keep their elapsed duration.
- All-day events only move by whole days, wherever they are pasted. In the all-day row
  timed events keep their times too.
- The mark clears on `paste()`, `cal.clipboard.dismiss()`, Escape (focus on the calendar),
  or the next press on the calendar. A consumer whose menu closes without pasting calls
  `dismiss()`.

## Tasks

An event with `done` set (`true` or `false`) is a task. Leaving `done` out (`undefined`)
makes it a regular event. A task is placed like any other event: timed, or all-day
(`allDay: true`), and it lands on the grid or in the all-day row by the usual rules.

- A task shows a checkbox before its title, on the first line: inside the title in a timed
  event, so wrapping and line clamping still apply; as the first item in an all-day pill.
  Segments that continue from a previous day show no title, so they show no checkbox.
- Tasks carry a `task` class, and `done` tasks also a `done` class, on the event element
  (`.event` / `.all-day-event`), for consumer styling. By default a done task's title is
  dimmed.
- The checkbox is `role="checkbox"` with `aria-checked`, labelled with the event title.
- **Pressing** the checkbox does nothing else: no drag, resize or draft, and the selection
  and any open draft are left as they are. It takes priority over the start resize zone it
  overlaps.
- **Clicking** it dispatches `cal-event-change` with `{ patch: { done: !done } }` for that
  event alone, whatever is selected. Like every intent, the calendar doesn't change the
  event itself: the box flips when the consumer writes `done` back to the db.
- Turning a task back into a regular event is a full `upsert` without `done`. `update`
  ignores undefined fields, so `update(id, { done: undefined })` changes nothing.

## Repeating events

An event with `recurrence` is a **series**. There are four rules, and any other `freq` throws
a `RangeError`:

- `{ freq: "daily", interval?, until?, count?, except? }`: every `interval` days.
- `{ freq: "weekly", interval?, byDay?, weekStart?, until?, count?, except? }`: on the days of the week in
  `byDay`, every `interval` weeks.
- `{ freq: "monthly", interval?, by?, until?, count?, except? }`: on the day of the month of `start`, every
  `interval` months.
- `{ freq: "yearly", interval?, by?, until?, count?, except? }`: on the date of `start`, every `interval` years.

In detail:

- Occurrences start at the wall-clock time of the series' `start`, across DST. Timed
  occurrences keep their elapsed duration, all-day ones their number of days.
- `interval` is a positive whole number, 1 when left out, as in an iCalendar `RRULE`. Anything
  else throws a `RangeError`. Days, weeks, months and years are counted from `start`,
  straight through month and year ends. An interval of 1 is stored as left out.
- `byDay` lists weekdays by their iCalendar codes in lower case, `"mo"` to `"su"`, in any
  order. Left out, it is the weekday of `start`. An empty list, an unknown day, or `byDay` on
  any other rule throws a `RangeError`.
- A monthly rule skips months without its day, as an `RRULE` does: one starting on January 31
  has no occurrence in February or April. It doesn't fall back to the last day of the month.
  Skipped months still count towards `interval`. Likewise, a yearly rule starting on February
  29 only falls on leap years.
- `by` makes a monthly or yearly rule fall on a weekday instead of a date, both taken from
  `start`. A yearly rule stays in the month of `start`. Any other value, or `by` on a daily or
  weekly rule, throws a `RangeError`.
  - `"weekday"`: the same weekday in the same place in the month. Starting on the second Tuesday,
    it is every second Tuesday (`BYDAY=2TU`). Starting on a fifth one, it skips months with four.
  - `"lastWeekday"`: the last of that weekday in the month (`BYDAY=-1TU`). `start` has to be one,
    i.e. in the last 7 days of its month, or else creating or updating the event throws a
    `RangeError` and changes nothing.
- Every rule has an `RRULE` equivalent, but not the reverse. Several weekdays or dates in a month
  (`BYDAY=1MO,3MO`) and `BYSETPOS` among others can't be expressed. An `RRULE` whose
  `DTSTART` isn't a day it falls on needs `start` moved to its first occurrence, except for `byDay`.
  There is no `RRULE` parser or serialiser.
- The first occurrence is on the first day on or after `start` that the rule falls on. So if
  `start` isn't on one of the `byDay` days, there is no occurrence on `start` itself.
- `weekStart` is the first day of the week, `"mo"` when left out (iCalendar's `WKST`). With an
  `interval` over 1 it decides which `byDay` days belong to the same week. Otherwise it has no
  effect, and isn't stored.
- `until` is the last local day an occurrence may start on, inclusive. Its time of day is
  ignored, and it needn't be a day the series falls on. An occurrence starting that
  day runs to its full length. With an `until` before `start` the series has no occurrences.
- `count` is the number of occurrences, as iCalendar's `COUNT`: a positive whole number, or else it
  throws a `RangeError`. Counting starts at the first occurrence, so not at a `start` that isn't on
  one of the `byDay` days. Dates in `except` count, so skipping one doesn't add another at the end.
  Months without the day don't count: three times from January 31 is January, March and May.
- A rule has `until` or `count`, and both together throw a `RangeError`. With neither, the
  series never ends. To change one for the other, leave the old one out of the new `recurrence`.
- `except` lists local dates (`"2027-01-18"`) the series skips, as iCalendar's `EXDATE`. Skipped
  dates still count towards `interval`, and skipping the first or last leaves `start` and `until`
  alone. Dates the series doesn't fall on have no effect. Anything that isn't a real date in
  that form throws a `RangeError`. It is stored sorted, without duplicates, and an empty list as
  left out. A series with every date skipped stays in the db with no occurrences.
- Days and times are local to this device, like every event. An adapter for a series kept in
  another zone can't yet express an occurrence whose local time shifts with that zone's DST.
- Making a series a regular event again is a full `upsert` without `recurrence`, as with `done`.

### Storage

- The `EventDB` holds a series as one event, indexed by the span from its `start` to the end
  of its last occurrence (`Infinity` without `until` or `count`). Unchanged occurrences are never stored: they are
  worked out for the range asked for, at a cost that doesn't depend on the series' age.
- `getEvents` returns occurrences in place of the series, in order of start. An occurrence has
  the series' fields, its own `start` and `end`, no `recurrence`, and
  `series: { id, date }`: the series' id and the occurrence's local start date (`"2027-01-01"`).
- An occurrence's id is `<series id>@<date>`. `db.get` and `db.has` accept it, and `db.get`
  of the series id gives the series. A stored event with the same id takes precedence.
- Derived occurrences are read only: `update` and `delete` ignore their ids.
- A change to a series notifies once, with the series' id and its whole span.

### Changed occurrences

- A stored event with `series: { id, date }` replaces the occurrence its series has on `date`, as
  iCalendar's `RECURRENCE-ID` does. `date` stays the original one wherever the event moves.
- Its id is always `<series id>@<date>`, and is filled in if left out. Another id, a date that
  isn't real, or a `recurrence` along with `series` throws a `RangeError`.
- It is a full event: later changes to the series' title, colour and so on don't reach it, unless
  made through `wholeSeriesChanges`.
- It is hidden while its series isn't in the db or doesn't fall on `date` (including when `date` is
  in `except`): `getEvents`, `get` and `has` leave it out. So it can be written before its
  series, and undoing a change of rule brings it back. `changedOccurrences(seriesId)` lists all of
  a series' stored ones, hidden or not.
- It can be updated and deleted by id. Deleting it restores the occurrence it replaced; to remove
  that too, skip its date. Deleting a series deletes its changed occurrences.
- `update(id, { series })` moves it to another date of the same series, which changes its id, and
  replaces any event already there. On other events it throws a `RangeError`.

### Interaction

- Occurrences are selected, dragged, resized and copied one by one. Copies are regular
  events: pasting one never makes a series.
- Occurrences show a repeat symbol before their title, after the checkbox if they are tasks.
  There it stays visible in events too short or narrow for their time. Like the title, it is
  left off segments that continue from a previous day.
- Occurrence elements carry a `recurring` class, for consumer styling.
- When a series changes, selected occurrences it no longer has leave the selection. A selected
  event that becomes a series passes its selection to its first occurrence.
- Intents, and `cal-event-contextmenu`, carry the occurrence's `id` plus its `series`,
  changed or not. Applied to that `id` directly, they only affect changed occurrences, as the
  db doesn't store others.
- `wholeSeriesChanges(db, changes)` turns a change intent's `changes` into changes to stored
  events, for editing **all occurrences**. A move shifts the series by the same days and
  wall-clock minutes, and `until`, `byDay` and `weekStart` by the same days: moving the Monday
  of a Monday and Wednesday series to Tuesday makes it Tuesday and Thursday. A resize gives every occurrence the new
  length. If several occurrences of one series changed together, the first decides. Changes to
  other events pass through.
- Months differ in length, so moving a **monthly** or **yearly** series to another day works by
  month instead: it takes the day of the month the occurrence was dropped on, and moves by as many
  months as the occurrence did. `until` becomes that day in the month its last occurrence
  moved to, or the end of the month if it lacks the day. If the first month lacks the day, the
  series starts at its next occurrence that has it.
- A `count` stays the same when its series moves. Moving a monthly series to a day that some
  months lack therefore makes it end later.
- With `by`, such a move takes the weekday and place in the month of the day it was dropped on:
  from the second Tuesday to the third Thursday makes it every third Thursday. `"lastWeekday"`
  is kept if dropped in the last 7 days of a month, and otherwise becomes `"weekday"`.
- `skipOccurrences(db, refs)` turns refs with a `series`, such as a delete intent's `events`, into
  changes to stored events that add those dates to `except`, for deleting **only those
  occurrences**. It gives one change per series, and ignores refs without a `series`.
- Skipped dates move with the series in `wholeSeriesChanges`, by days or by month like the
  occurrences they stand for, so a deleted occurrence stays deleted. Changing only the time of
  day leaves them as they are.
- `changeOccurrences(db, changes)` turns a change intent's `changes` into events to `upsert`, for
  editing **only those occurrences**. Each becomes a changed occurrence. Other events are returned
  too, with their change applied.
- `wholeSeriesChanges` also returns changes for the series' changed occurrences, to apply in order:
  - When the series changes day, they move along by as many days as the date they replace.
  - One still at its occurrence's time takes the series' new time. Others keep their time of day.
  - Moving or resizing a changed occurrence gives the whole series its new day, time and length.
  - Other fields, such as `done`, are set on every one.
  - One whose new month lacks the day is left as it is, and so hidden.
- There is no helper yet for changing **this and following occurrences**.
