# Mini Calendar Spec

A month at a glance, for orientation (what day it is, where a date falls in the week) and for
jumping to a day. Sized for a sidebar. It keeps no selection of its own: a host is told which
day was picked and decides what that means, e.g. by setting it as the selected day.

Days are local calendar days. Every `Date` in the API is read by its local year, month and
day; the time of day is ignored. Every `Date` handed out is a local midnight.

## Layout

- **Header**: the month label on the left (`Nov 2026`), and on the right the previous / next
  month buttons as up / down chevrons. While another month is shown, a "today" button (a
  return arrow) sits beside the label and pages back to this month.
- **Grid**: a row of two-letter weekday headings (`Mo`, `Tu`), then the month's weeks. The
  first and last weeks are filled from the months either side; those spill-over days are
  dimmed but live.
- Six weeks are always drawn by default (`fixedWeeks`), the extra filled from the next month,
  so the height holds as months page by.
- The root fills its container's width up to `--minical-max-width` (196px) and centres beyond.

## Sliding

The weeks are one continuous run of days, and the grid is a window onto it: changing month
slides the weeks vertically (later months come up from below) rather than swapping the grid.

- However the month changes (button, key, today button, `setMonth`, following a mark or
  range), the weeks slide to it. The month label and the dimming of spill-over days switch
  at once, the days fading between dim and full as they travel.
- A move of up to 14 weeks passes through every week on the way, so the weeks two adjacent
  months share stay put on screen relative to their neighbours.
- A longer move (a year, a jump to a far date) slides the new month in directly after the
  old one, skipping the weeks between.
- A change mid-slide retargets from wherever the weeks are; nothing snaps. Turning back
  mid-slide slides back over the same weeks.
- No slide under `prefers-reduced-motion: reduce`, while the page is hidden, or before mount.
- Without `fixedWeeks` the grid's height eases to the new month's week count alongside.
- Days are live throughout a slide. The grid doesn't respond to wheel or touch scrolling (yet).

## Collapsed

A button at the right end of the header, after the paging buttons, collapses the calendar to
its header alone: a minus while open, a plus in the same spot while collapsed, which opens
it back out.

- Collapsed, the label reads today's date (`17 Dec 2026`) in place of the month, and
  nothing else shows: no weekday headings, no weeks, no paging or today buttons. Only the
  plus is left beside the date.
- The date is worded by the locale in its own order (`Dec 17, 2026` for `en-US`); day
  first until a locale is set. It follows `monthFormat` and rolls over at midnight.
- The grid is only hidden, at once and without animation. The month, marks and range carry
  on underneath: opening out shows the month as it was left, or as the host has since set it.
- `setCollapsed(collapsed)` and the `collapsed` option do the same as the button. Either
  way `minical-collapse-change` is emitted, so a host can remember the choice.

## Marks

- **Today** is filled. It rolls over at local midnight (and when a hidden page is shown again).
- **Today's week** is banded across the whole row, unless a range is set.
- **Marked day** (`setMarkedDay`): a ring, for a day that is related but not selected, e.g.
  the date of the item a host is showing. Today's fill and the range band show through it.
- **Selected day** (`setSelectedDay`): filled with the accent, for the chosen day, e.g. the
  current value of a date picker. It takes the place of today's fill when they are the same day.
- **Preview day** (`setPreviewDay`): a tint and a full-strength ring, for a day shown in
  passing, e.g. the date a typed suggestion under the cursor would set. On today or the
  selected day only the ring is added. It takes the place of the marked ring on the same day.
- **Event days** (`setEventDays`): a muted 1px underline, two digits wide, below the number, for any number of days
  that have something on. It shows alongside every other mark; on today, the selected day and
  spill-over days it takes the day's text colour. Setting event days never pages.
- **Disabled days** (`setDisabledDays`): dimmed further than spill-over days, with no hover.
  Any mark still shows on them, dimmed.
- **Range** (`setRange`): days shaded as one band, rounded at its ends and where a week row
  breaks it, e.g. the days a week calendar has on screen. While set, today's week isn't
  banded: the two would read as one.

## Following the host

- Marking a day that isn't in the month shown pages to its month. Clearing the mark leaves
  the month where it is.
- Selecting a day does the same, and makes it the focused day. Clearing the selection leaves
  the month where it is.
- Previewing a day that isn't in the month shown pages to its month. Clearing the preview
  pages back to the month (and focused day) from before previews took the calendar away,
  unless the month has changed since by any other means (paging, a key, a pick, `setMonth`,
  a mark, a selection, a range), in which case it stays put. A preview never moves the
  focused day for good.
- Setting a range whose first day changed, to a day outside the month shown, pages to that
  day's month. A range with the same first day doesn't page, so a month paged to by hand
  holds until the range moves.

## Interaction

- A day's hit area is its whole cell, wider than its fill, so there are no dead gaps between
  days or weeks.
- Clicking a day emits `minical-day-pick`. A spill-over day also pages to its month.
- The paging buttons move a month at a time.
- One day in the grid is tabbable (the focused day): today to start with, or the first of
  the month when the calendar opens on another month. Paging carries it into the new month
  (same day of the month, clamped to the month's length).

| Key | Moves the focused day |
|---|---|
| `←` / `→` | a day |
| `↑` / `↓` | a week |
| `Home` / `End` | to the start / end of the week |
| `PageUp` / `PageDown` | a month |
| `Shift+PageUp` / `Shift+PageDown` | a year |
| `Enter` / `Space` | (picks the focused day) |

Moving the focused day out of the month shown pages to its month.

### Disabled days

- Clicking a disabled day does nothing: no `minical-day-pick`, no paging, no focus move.
  Nor do `Enter` / `Space` on one.
- The keys skip them. A move that would land on a disabled day carries on in the same
  direction to the first enabled day (looking up to a year ahead); if there is none, it
  falls back to the enabled day nearest the target on the way there (so `PageDown` past the
  end of an allowed span lands on the span's last day); if there is none of those either,
  the focused day stays. `Home` / `End` never leave the week: they only fall back.
- The paging buttons are not restricted: any month can be looked at.
- The focused day is kept off disabled days where it can be: when paging carries it onto
  one, or `setDisabledDays` disables it, it moves to the nearest enabled day of the month
  shown. A month with no enabled day leaves it where it is, so the grid stays tabbable; the
  keys then move it to the nearest enabled day in the direction pressed.

## Accessibility

- The grid is a `grid` of `row`s (plain elements, not a table) labelled by the month label,
  which is a polite live region.
- Days are buttons with role `gridcell`; today carries `aria-current="date"`, the selected
  day `aria-selected="true"`, disabled days `aria-disabled="true"` (not `disabled`, so the
  focused day can always take focus). Event days carry an `aria-description` from the labels.
- Weekday headings are `columnheader`s named by the full weekday name.
- The header buttons have accessible names from the labels (see Language). The collapse
  button carries `aria-expanded` and `aria-controls` the grid.

## API

- `new PrimaveraMiniCal(options?)`
  - `month?: Date`: the month to show first. Default: this month.
  - `weekStart?: number`: first day of the week, `0` (Sunday) to `6`. Default `1` (Monday).
    Anything else throws a `RangeError`.
  - `fixedWeeks?: boolean`: always draw six weeks. Default `true`.
  - `monthFormat?: "short" | "long"`: `Nov 2026` or `November 2026`. Default `"short"`.
  - `collapsed?: boolean`: start collapsed. Default `false`.
- `mount(container: HTMLElement)`: appends the root `div.primavera-minical` to the container.
- `setMonth(date: Date)`: shows the month `date` falls in.
- `setMarkedDay(date: Date | null)`
- `setSelectedDay(date: Date | null)`
- `setPreviewDay(date: Date | null)`
- `setEventDays(dates: Iterable<Date> | null)`: the days to underline, replacing those set
  before; `null` clears them. Repeats are fine, so events' start dates can be passed as they
  are. A multi-day event needs each of its days passed. To load days as months page by,
  listen for `minical-month-change`; spill-over days are underlined too, so include up to
  two weeks either side of the month.
- `setDisabledDays(isDisabled: ((date: Date) => boolean) | null)`: days it returns `true`
  for are disabled; `null` enables all. It is called with local midnights for every day
  drawn on every draw, and by the keys: keep it cheap. Call `setDisabledDays` again when
  what it decides by has changed. An allowed span is
  `(d) => d < first || d > last` with `first` and `last` local midnights.
- `setCollapsed(collapsed: boolean)`: see Collapsed. `collapsed: boolean` reads it.
- `setRange(range: { start: Date; end: Date } | null)`: `end` is exclusive, the day after the
  last. The same shape as `@primavera-ui/cal`'s visible range, so a `cal-range-change`
  detail can be passed straight in.
- `changeTheme(theme: "light" | "dark")`: default `"dark"`.
- `setLocale(locale?, labels?)`: see Language.
- `cleanUp()`: removes the root, its style tag, listeners and timers; the instance can't be
  mounted again.
- `month: Date`: the first day of the month shown (read only).

All setters work before or after mount.

## Events

Dispatched on the root and bubbling, so listen on the mount container.

- `minical-day-pick`, detail `{ date: Date }`: an enabled day was clicked or activated by key.
- `minical-collapse-change`, detail `{ collapsed: boolean }`: the grid collapsed or opened
  out, by its button or `setCollapsed`.
- `minical-month-change`, detail `{ month: Date }` (the month's first day): the month shown
  changed, however it came about (button, key, `setMonth`, following a mark or range).

## Language

English until `setLocale(locale, labels?)` is called.

- `locale` is a BCP 47 tag (`"fr"`, `"pt-BR"`). `Intl` words the month label, in the locale's
  own order, and the weekday headings. The short month is cut to three letters and loses any
  period (`sept.` → `sep`); weekday headings are cut to two. A malformed tag throws a
  `RangeError` and changes nothing.
- `labels` are the calendar's own words: `prevMonth`, `nextMonth`, `today`, `collapse` and
  `expand` (accessible names of the header buttons; the last three are also tooltips), and
  `hasEvent` (accessible description of an event day). Any left out are English, whatever was
  set before.
- `setLocale()` restores English.

The week's first day is not taken from the locale; set `weekStart`.

## Styling

Light DOM, styled by a `<style>` tag scoped to the instance's root id. The background is
transparent. Set these custom properties on the container or any ancestor to override the
theme's defaults:

| Property | For |
|---|---|
| `--minical-max-width` | width cap of the calendar (196px) |
| `--minical-text` | day numbers, weekday headings and the month label |
| `--minical-muted` | header buttons |
| `--minical-faint` | spill-over days |
| `--minical-hover` | hover fill and today's week band |
| `--minical-accent` | range band, marked ring and focus ring |
| `--minical-accent` | (also) the selected fill and the preview tint and ring |
| `--minical-event` | event underline (the muted colour) |
| `--minical-today-bg` / `--minical-today-text` | today |
| `--minical-selected-bg` / `--minical-selected-text` | the selected day (the accent; white on light, near-black on dark) |

State is exposed as data attributes for further styling: `data-today`, `data-marked`,
`data-selected`, `data-preview`, `data-event`, `data-disabled`, `data-outside` and `data-date` (`YYYY-MM-DD`) on `.minical-day`; `data-in-range`,
`data-range-start`, `data-range-end` on `.minical-cell`; `data-current-week` on `.minical-row`;
`data-collapsed` on the root. The collapse button is `.minical-collapse`.

A week row is 22px tall. The slide depends on it: restyle within it rather than resizing it.

## Not yet

- Scrolling the weeks by wheel, trackpad or touch.
