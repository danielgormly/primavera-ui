// Styles are scoped to the instance's root by id. Colours and the width cap are overridable
// with --minical-* custom properties set on the root or any ancestor, see spec.md "Styling".

// Height of a week row: a 20px day inside 1px padding top and bottom
export const ROW_PX = 22;
// How long a slide between months takes
export const SLIDE_MS = 260;
export const SLIDE_EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

export function createMiniCalStyleTag(instanceId: string) {
  const style = document.createElement("style");
  style.id = `${instanceId}-style`;
  const root = `#${instanceId}`;
  style.textContent = `
    ${root} {
      box-sizing: border-box;
      width: 100%;
      max-width: var(--minical-max-width, 196px);
      margin: 0 auto;
      font-size: 11px;
      color: var(--_text);
      user-select: none;
      -webkit-user-select: none;
    }
    ${root}.light {
      --_text: var(--minical-text, #1a1a1a);
      --_muted: var(--minical-muted, #999);
      --_faint: var(--minical-faint, #9e9e9f);
      --_hover: var(--minical-hover, rgba(0, 0, 0, 0.04));
      --_accent: var(--minical-accent, #2563eb);
      --_today-bg: var(--minical-today-bg, #ff6a7d);
      --_today-text: var(--minical-today-text, #fff);
      --_selected-bg: var(--minical-selected-bg, var(--_accent));
      --_selected-text: var(--minical-selected-text, #fff);
    }
    ${root}.dark {
      --_text: var(--minical-text, #e5e5e5);
      --_muted: var(--minical-muted, #aaa);
      --_faint: var(--minical-faint, #636364);
      --_hover: var(--minical-hover, rgba(255, 255, 255, 0.05));
      --_accent: var(--minical-accent, #60a5fa);
      --_today-bg: var(--minical-today-bg, #c04554);
      --_today-text: var(--minical-today-text, #fff);
      --_selected-bg: var(--minical-selected-bg, var(--_accent));
      --_selected-text: var(--minical-selected-text, #0f1b2d);
    }
    /* The rules below set display on things that get hidden */
    ${root} [hidden] {
      display: none !important;
    }
    ${root} button {
      font: inherit;
      padding: 0;
      background: transparent;
      border: none;
      cursor: pointer;
    }
    ${root} button:focus-visible {
      outline: 2px solid var(--_accent);
      outline-offset: -2px;
    }

    /* Header: month label (and the today button) on the left, paging on the right */
    ${root} .minical-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }
    ${root} .minical-label-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    ${root} .minical-label {
      margin: 8px 0;
      padding-left: 4px;
      font-size: 12px;
      font-weight: 500;
      text-transform: capitalize;
      white-space: nowrap;
    }
    ${root} .minical-today {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      color: var(--_muted);
      border-radius: 4px;
    }
    ${root} .minical-nav-group {
      display: inline-flex;
      gap: 2px;
    }
    ${root} .minical-nav {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      color: var(--_muted);
      border-radius: 6px;
    }
    ${root} .minical-today:hover,
    ${root} .minical-nav:hover {
      background: var(--_hover);
      color: var(--_text);
    }

    /* Grid: a head row, then a clipped viewport over a strip of week rows. Weeks are one
       continuous run of days, so paging slides the strip rather than swapping it (minical.ts) */
    ${root} .minical-head,
    ${root} .minical-row {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }
    ${root} .minical-headcell {
      height: 22px;
      line-height: 22px;
      font-size: 10px;
      text-align: center;
    }
    ${root} .minical-viewport {
      position: relative;
      overflow: hidden;
      transition: height ${SLIDE_MS}ms ${SLIDE_EASING};
    }
    ${root} .minical-strip {
      will-change: transform;
    }
    ${root} .minical-row {
      height: ${ROW_PX}px;
    }
    ${root} .minical-cell {
      position: relative; /* what a day's ::before and ::after are placed against */
      box-sizing: border-box;
      height: ${ROW_PX}px;
      padding: 1px 0;
      text-align: center;
    }
    /* Today's week: a continuous band, including the gaps and adjacent-month days */
    ${root} .minical-row[data-current-week] .minical-cell {
      background: var(--_hover);
    }
    ${root} .minical-row[data-current-week] .minical-cell:first-child {
      border-top-left-radius: 6px;
      border-bottom-left-radius: 6px;
    }
    ${root} .minical-row[data-current-week] .minical-cell:last-child {
      border-top-right-radius: 6px;
      border-bottom-right-radius: 6px;
    }
    /* The range: one band across the cells, rounded at its ends and where a week row breaks it */
    ${root} .minical-cell[data-in-range] {
      background: color-mix(in srgb, var(--_accent) 9%, transparent);
    }
    ${root} .minical-cell[data-in-range]:is([data-range-start], :first-child) {
      border-top-left-radius: 6px;
      border-bottom-left-radius: 6px;
    }
    ${root} .minical-cell[data-in-range]:is([data-range-end], :last-child) {
      border-top-right-radius: 6px;
      border-bottom-right-radius: 6px;
    }

    ${root} .minical-day {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      max-width: 22px;
      height: 20px;
      color: var(--_text);
      border-radius: 6px;
    }
    /* A day's hit area is its whole cell, so there are no dead gaps between days. As part of
       the button it brings the hover, cursor and focus with it. */
    ${root} .minical-day::before {
      content: "";
      position: absolute;
      inset: 0;
    }
    /* Days dim and undim as a slide carries them out of or into the month. Only during a
       slide: a day changing colour for any other reason (being selected) does so at once. */
    ${root}[data-sliding] .minical-day:not([data-selected]) {
      transition: color ${SLIDE_MS}ms ease;
    }
    /* :where keeps this no more specific than the today, selected and preview fills below,
       which then win over it by coming later */
    ${root} .minical-day:where(:not([data-disabled])):hover {
      background: var(--_hover);
    }
    /* A day a suggestion would set: a tint under a ring. Sits before today and selected so
       their fills win and only the ring is added to them. */
    ${root} .minical-day[data-preview] {
      background: color-mix(in srgb, var(--_accent) 22%, transparent);
    }
    /* Spill-over days from adjacent months: dimmed but still pickable.
       Sits before the today rule so today keeps its colour. */
    ${root} .minical-day[data-outside] {
      color: var(--_faint);
    }
    ${root} .minical-day[data-today] {
      color: var(--_today-text);
      background: var(--_today-bg);
    }
    /* The chosen day: filled, over today's fill when they are the same day */
    ${root} .minical-day[data-selected] {
      color: var(--_selected-text);
      background: var(--_selected-bg);
    }
    /* A day with something on: a short underline below the number. In the day's own text colour
       where the day is filled or dimmed, so it stays legible on the fill and dims with it. */
    ${root} .minical-day[data-event]::after {
      content: "";
      position: absolute;
      left: 50%;
      bottom: 3px;
      width: 2ch; /* two digits, whatever the font */
      height: 1px;
      margin-left: -1ch;
      background: var(--minical-event, var(--_muted));
    }
    ${root} .minical-day[data-event]:is([data-today], [data-selected], [data-outside])::after {
      background: currentColor;
    }
    /* Disabled days: dimmer than spill-over days, and dead to the pointer's hover */
    ${root} .minical-day[data-disabled] {
      opacity: 0.35;
      cursor: default;
    }
    @media (prefers-reduced-motion: reduce) {
      ${root} .minical-viewport,
      ${root}[data-sliding] .minical-day:not([data-selected]) {
        transition: none;
      }
    }
    /* A related day marked without selecting it: a ring alone, so the day keeps its own
       text (today's fill included) and the range band shows through */
    ${root} .minical-day[data-marked] {
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_accent) 40%, transparent);
    }
    ${root} .minical-day[data-preview] {
      box-shadow: inset 0 0 0 1px var(--_accent);
    }
  `;
  return style;
}
