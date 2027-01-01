import repeatIcon from "./icons/repeat.svg?raw";
import { EventSchemes } from "./colours";

const REPEAT_MASK = `url("data:image/svg+xml,${encodeURIComponent(repeatIcon)}") center / contain no-repeat`;

// Timed event text metrics, shared with EventEl so it can work out how many whole lines fit
export const EVENT_FONT_PX = 11;
export const EVENT_LINE_PX = 14;
export const EVENT_PAD_Y_PX = 2; // top & bottom, inside the 1px border
// A timed event shorter than one padded line (under 25 min) is compact, see EventEl
export const EVENT_COMPACT_BELOW_PX = EVENT_LINE_PX + 2 * EVENT_PAD_Y_PX + 2;
// Hour row height: a 1-hour event fits exactly 3 lines inside its padding and 1px borders
export const HOUR_PX = 3 * EVENT_LINE_PX + 2 * EVENT_PAD_Y_PX + 2;

export function createCalStyleTag(instanceId: string) {
  const style = document.createElement("style");
  style.id = instanceId;
  style.textContent = `
    #${instanceId} {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      font-size: ${EVENT_FONT_PX}px;
      /* Nothing in the calendar is selectable text; drags and clicks shouldn't highlight it */
      user-select: none;
      -webkit-user-select: none;
    }
    /* Background: set --cal-bg on the container (or any ancestor) to override the theme default.
       It must be opaque: sticky headers and the time column fill with it to occlude events
       scrolling beneath them, and event borders use it to cut a gap between overlapping events.
       --cal-weekend-bg likewise overrides the weekend shade, which is derived from the bg. */
    #${instanceId}.light {
      --_bg: var(--cal-bg, #ffffff);
      --_weekend-bg: var(--cal-weekend-bg, color-mix(in oklab, var(--_bg), black 1.5%));
      color: #5c5c5c;
      background: var(--_bg);
    }
    #${instanceId}.dark {
      --_bg: var(--cal-bg, #121212);
      --_weekend-bg: var(--cal-weekend-bg, color-mix(in oklab, var(--_bg), black 9%));
      color: #a0a0a0;
      background: var(--_bg);
    }
    #${instanceId} {
      --day-gap-right: 8px;
    }
    #${instanceId} .events-container {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
    }
    #${instanceId} .scrollable {
      position: absolute;
      left: 0;
      width: 100%;
      height: 100%;
      overflow-y: scroll;
      z-index: 2;
    }
    /* Focusable only so keys reach the calendar (cal.ts); a ring around the whole grid is noise */
    #${instanceId} .scrollable:focus-visible {
      outline: none;
    }
    #${instanceId}[data-hide-scrollbar-x] {
      overflow: hidden;
    }
    #${instanceId}[data-hide-scrollbar-x] .scrollable {
      height: calc(100% + var(--scrollbar-x, 0px));
    }
    #${instanceId}[data-hide-scrollbar-x] .scroll-child::after {
      content: "";
      position: absolute;
      top: 100%;
      width: 1px;
      height: var(--scrollbar-x-pad, 0px);
    }
    #${instanceId} .scroll-child {
      position: absolute;
      top: 0;
      left: 0;
    }
    #${instanceId} .day {
      position: absolute;
      height: 100%;
    }
    /* Weekend shade: the all-day cell, then the time grid from 00:00 to 24:00. The grid's share
       is on .time-gridlines, which is offset below the header like .day-events; .day itself
       starts under the header and so ends a header's height short of 24:00. */
    #${instanceId} .day.weekend .time-gridlines,
    #${instanceId} .cal-header-col.weekend .all-day {
      background-color: var(--_weekend-bg);
    }
    #${instanceId} .event {
      box-sizing: border-box;
      position: absolute;
      cursor: default;
      border-radius: 4px;
      transition: background 0.05s;
      overflow: hidden;
      padding: ${EVENT_PAD_Y_PX}px 0.25em;
      padding-left: calc(0.25em + 3px); /* clears the pill */
      line-height: ${EVENT_LINE_PX}px;
      z-index: var(--segment, 0);
      /* Layout x/width are fractions of the day, minus a gap kept clear on its right */
      left: calc(var(--x) * (100% - var(--day-gap-right)));
      width: calc(var(--w) * (100% - var(--day-gap-right)));
    }
    /* Selected events sit on a plane above every unselected sibling, keeping their own
       segment order within it. The day-events transform makes each day its own stacking
       context, so the offset only needs to exceed a single day's segment count. */
    #${instanceId} .event.selected {
      z-index: calc(var(--segment, 0) + 10000);
    }
    #${instanceId} .event {
      border: 1px solid var(--_bg);
    }
    #${instanceId} .day-header {
      position: sticky;
      top: -0.5px; /* covers top of scroll container as items that scroll up show in a gap - maybe related to sticky positioning */
      width: 100%;
      z-index: 10;
    }
    #${instanceId} .all-day {
      /* 1px less for the 2px bottom border, so the header stays 26px * (rows + 1) tall */
      height: calc(26px * var(--rows) - 1px);
      transition: 0.2s height;
    }
    #${instanceId}.light .all-day {
      background: var(--_bg);
      border-top: 1px solid #f0f0f0;
      border-right: 1px solid #f0f0f0;
      border-bottom: 2px solid #f0f0f0;
    }
    #${instanceId}.dark .all-day {
        background: var(--_bg);
        border-top: 1px solid #1e1e1e;
        border-right: 1px solid #1e1e1e;
        border-bottom: 2px solid #1e1e1e;
    }
    #${instanceId} .date-label {
      display: block;
      text-align: center;
      cursor: default;
      height: 24px;
      line-height: 24px;
      padding: 0 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #${instanceId} .debug-date {
      display: none;
      position: sticky;
      top: 0;
      background: yellow;
      opacity: 0.5;
      z-index: 10;
    }
    #${instanceId} .time-label-col {
      position: sticky;
      left: 0;
      width: 50px;
      z-index: 10;
      font-size: 10px;
      height: ${24 * HOUR_PX + 21}px;
      text-align: center;
      box-sizing: border-box; /* keeps the right border inside the 50px, where a day's own line would sit */
      cursor: default;
    }
    #${instanceId} .time-grid-label {
      position: absolute;
      transform: translateY(-50%);
    }
    #${instanceId} .time-grid-hour {
      position: absolute;
      left: 0;
      height: 1px;
      opacity: 0.2;
      background: white;
    }
    #${instanceId} .time-gridlines {
      position: absolute;
      transform: translateY(calc(26px * (var(--rows) + 1)));
      transition: 0.2s transform;
      left: 0;
      z-index: 0;
      height: 100%;
      width: 100%;
    }
    #${instanceId} .time-grid-lines {
      position: absolute;
      height: 0.5px; /* a hairline on 2x+ screens; 1x screens round it to 1px, or blur it */
      width: 100%;
      pointer-events: none;
    }
    /* Stronger than the 1px lines elsewhere (#f0f0f0 / #1e1e1e), to make up for the hairline */
    #${instanceId}.light .time-grid-lines {
      background-color: #e8e8e8;
    }
    #${instanceId}.dark .time-grid-lines {
      background-color: #252525;
    }
    #${instanceId} .day-events {
      position: absolute;
      width: 100%;
      height: 100%;
      transform: translateY(calc(26px * (var(--rows) + 1)));
      transition: 0.2s transform;
      z-index: 2;
      box-sizing: border-box;
      overflow-x: hidden; /* TODO: Debug later but this is creating scrollbars even with it set to visible */
      overflow-y: hidden;
    }
    /* The day lines: hairlines in the hour lines' colour (.time-grid-lines), so the grid
       reads evenly both ways */
    #${instanceId}.light .day-events {
      border-right: 0.5px solid #e8e8e8;
    }
    #${instanceId}.dark .day-events {
      border-right: 0.5px solid #252525;
    }
    #${instanceId}.light .time-label-col {
      background: var(--_bg);
      border-right: 0.5px solid #e8e8e8;
    }
    #${instanceId}.dark .time-label-col {
      background: var(--_bg);
      border-right: 0.5px solid #252525;
    }
    #${instanceId}.light .date-label {
      background: var(--_bg);
    }
    #${instanceId}.dark .date-label {
      background: var(--_bg);
    }
    #${instanceId} .top-left-anchor {
      top: 0;
      left: 0;
      position: sticky;
      background: white;
      z-index: 20;
      height: calc(26px * (var(--rows) + 1));
      transition: 0.2s height;
      width: 50px;
      font-size: 10px;
      white-space: nowrap;
    }
    /* Right border of the all-day row (below the 24px tz label), matching .all-day cells */
    #${instanceId} .top-left-anchor::after {
      content: "";
      position: absolute;
      top: 24px;
      bottom: 0;
      right: 0;
      width: 1px;
    }
    #${instanceId}.light .top-left-anchor {
      background: var(--_bg);
    }
    #${instanceId}.dark .top-left-anchor {
      background: var(--_bg);
    }
    #${instanceId}.light .top-left-anchor::after {
      background: #f0f0f0;
    }
    #${instanceId}.dark .top-left-anchor::after {
      background: #1e1e1e;
    }
    #${instanceId} .event-title {
      word-break: break-word;
      hyphens: auto;
      font-weight: 500;
    }
    /* Times sit back from the title, in timed events and all-day pills alike */
    #${instanceId} .event-time {
      opacity: 0.75;
    }
    /* Repeat symbol before an occurrence's time, or standing in for it in an all-day pill. Drawn
       here rather than in the label because drag and resize rewrite the label's text. */
    #${instanceId} .recurring .event-time::before, #${instanceId} .event-repeat::before {
      content: "";
      display: inline-block;
      width: 10px;
      height: 10px;
      vertical-align: -1px;
      background: currentColor;
      -webkit-mask: ${REPEAT_MASK};
      mask: ${REPEAT_MASK};
    }
    #${instanceId} .recurring .event-time::before {
      margin-right: 0.3em;
    }
    #${instanceId} .event.compact .event-time::before {
      width: 8px;
      height: 8px;
      vertical-align: 0;
    }
    #${instanceId} .all-day-event .event-repeat {
      flex: none;
      margin-left: 0.5em;
      opacity: 0.75; /* matches .event-time */
    }
    /* Clipped to the whole lines that fit (--lines, set by EventEl), so no line shows cut off */
    #${instanceId} .event-text {
      height: calc(var(--lines) * ${EVENT_LINE_PX}px);
      overflow: hidden;
    }
    /* Shorter than one padded line (--compact-line, set by EventEl): no vertical padding, and
       the one line fills the event. The text stays the same size. */
    #${instanceId} .event.compact {
      padding-top: 0;
      padding-bottom: 0;
      line-height: var(--compact-line);
    }
    #${instanceId} .event.compact .event-text {
      height: var(--compact-line);
    }
    #${instanceId} .event.compact .event-check {
      width: 8px;
      height: 8px;
    }
    #${instanceId} .event.compact .event-check[aria-checked="true"]::after {
      left: 1.5px;
      height: 4px;
    }
    /* Leaves the middle of a short event free to grab and move */
    #${instanceId} .event.compact .resize-handle {
      height: 3px;
    }
    /* 2+ lines: title wraps over all but the last line, leaving room for the time */
    #${instanceId} .event-text:not(.single) .event-title {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      /* -webkit-line-clamp (lines - 1) is set inline by EventEl */
      overflow: hidden;
    }
    #${instanceId} .event-text:not(.single) .event-time {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* 1 line: title, then the time beside it only if it fits whole; otherwise the time wraps
       onto a second line, which the clip hides */
    #${instanceId} .event-text.single {
      display: flex;
      flex-wrap: wrap;
      column-gap: 0.5em;
      white-space: nowrap;
    }
    #${instanceId} .event-text.single .event-title {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* Task checkbox, before the title (see task.ts). Sits above the start resize zone it overlaps. */
    #${instanceId} .event-check {
      position: relative;
      z-index: 2;
      display: inline-block;
      box-sizing: border-box;
      width: 10px;
      height: 10px;
      margin-right: 0.35em;
      vertical-align: -1px;
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 3px;
      cursor: pointer;
    }
    #${instanceId} .event-check:hover {
      border-color: color-mix(in srgb, currentColor 40%, transparent);
    }
    /* Tick in the text colour: the bottom and right borders of a rotated box */
    #${instanceId} .event-check[aria-checked="true"]::after {
      content: "";
      position: absolute;
      left: 2px;
      top: 0;
      width: 2px;
      height: 5px;
      border: solid currentColor;
      border-width: 0 1.5px 1.5px 0;
      transform: rotate(45deg);
    }
    #${instanceId} .all-day-event .event-check {
      flex: none;
    }
    #${instanceId} .task.done .event-title, #${instanceId} .task.done .all-day-event-title {
      opacity: 0.6;
    }
    #${instanceId} .tz-button {
      width: 100%;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    #${instanceId} .all-day-label {
      width: 100%;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0;
      background: none;
      font-size: 10px;
      font-family: inherit;
      color: inherit;
      border: none;
      cursor: pointer;
    }
    #${instanceId} .all-day-label-icon {
      display: none;
      align-items: center;
    }
    #${instanceId} .all-day-label-icon svg {
      width: 14px;
      height: 14px;
    }
    #${instanceId} .all-day-label:is(:hover, :focus-visible) .all-day-label-text {
      display: none;
    }
    #${instanceId} .all-day-label:is(:hover, :focus-visible):not([aria-expanded="true"]) .icon-expand,
    #${instanceId} .all-day-label:is(:hover, :focus-visible)[aria-expanded="true"] .icon-collapse {
      display: flex;
    }
    #${instanceId} .cal-header {
      position: sticky;
      width: 100%;
      z-index: 10;
      top: 0;
    }
    #${instanceId} .all-day-events {
      position: absolute;
      width: 100%;
      z-index: 10;
      top: 25px;
    }
    #${instanceId} .all-day-event {
      position: absolute;
      height: 24px;
      top: 1px;
      left: 1px;
      border-radius: 3px;
      display: flex;
      align-items: center;
      padding-left: calc(0.25em + 3px); /* clears the pill */
      box-sizing: border-box;
      cursor: default;
      white-space: pre;
      overflow-x: hidden;
    }
    /* Title then times (timed events); the times give way first when space runs out */
    #${instanceId} .all-day-event-title {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 500; /* matches .event-title */
    }
    #${instanceId} .all-day-event .event-time {
      flex: 0 1000 auto;
      min-width: 0;
      overflow: hidden;
      margin-left: 0.5em;
    }
    #${instanceId} .all-day-event-count {
      position: absolute;
      height: 24px;
      top: 1px;
      left: 1px;
      display: block;
      line-height: 24px;
      padding: 0 0.5em;
      box-sizing: border-box;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    #${instanceId} .now-container {
      position: absolute;
      width: 100%;
      pointer-events: none;
    }
    /* Now line, drawn by each day at --now-y (set by NowMarker). It lives in .day-events (already
       offset below the all-day row) between the unselected events (z = --segment) and the
       selected plane (z >= 10000, see .event.selected), so it covers unselected events but not
       selected ones. .day-events clips its hairline right border, so the day fills that divider
       itself (::after) to keep the line unbroken. */
    #${instanceId} .day-events::before,
    #${instanceId} .day:not(.today)::after {
      content: "";
      position: absolute;
      height: 1px;
      background: #ff8a8a;
      pointer-events: none;
    }
    #${instanceId} .day-events::before {
      top: var(--now-y, -100px);
      left: 0;
      right: 0;
      z-index: 5000;
    }
    #${instanceId} .day:not(.today)::after {
      top: calc(var(--now-y, -100px) + 26px * (var(--rows) + 1));
      right: 0;
      width: 0.5px; /* the day line's width */
      z-index: 5;
      transition: 0.2s top;
    }
    /* Fainter everywhere but today's column, whose bar below stays solid */
    #${instanceId} .day:not(.today) .day-events::before,
    #${instanceId} .day:not(.today)::after {
      opacity: 0.4;
    }
    /* Today's line: a 2px bar over the 1px line, with a short vertical tick centred on each of
       the column's dividers. The ticks are drawn by the day itself; today sits above its sibling
       days so their outer halves aren't painted over by the neighbouring columns. */
    #${instanceId} .day.today {
      z-index: 1;
    }
    #${instanceId} .day.today .day-events::after,
    #${instanceId} .day.today::before {
      content: "";
      position: absolute;
      box-sizing: border-box;
      transform: translateY(-50%);
      pointer-events: none;
      transition: 0.2s top;
    }
    #${instanceId} .day.today .day-events::after {
      top: calc(var(--now-y, -100px) + 0.5px);
      left: 0;
      right: 0;
      height: 2px;
      z-index: 5000;
      background: #ff8a8a;
    }
    #${instanceId} .day.today::before {
      top: calc(var(--now-y, -100px) + 26px * (var(--rows) + 1) + 0.5px);
      z-index: 5;
      /* Overhangs so each 2px tick centres on a 1px divider: the previous day's sits just left of
         the column (centre -0.5px), this day's is its own last px (centre 100% - 0.5px) */
      left: -1.5px;
      right: -0.5px;
      height: 8px;
      --_tick: linear-gradient(#ff8a8a, #ff8a8a);
      background:
        var(--_tick) left / 2px 100% no-repeat,
        var(--_tick) right / 2px 100% no-repeat;
    }
    #${instanceId}.now-hidden .day-events::before,
    #${instanceId}.now-hidden .day:not(.today)::after,
    #${instanceId}.now-hidden .now-label {
      display: none;
    }
    #${instanceId} .now-label {
      position: absolute;
      z-index: 13;
      right: 10px;
      color: #ff7878;
      transform: translateY(-50%);
      font-weight: 600;
    }
    #${instanceId} .today .date-label {
      font-weight: 600;
      color: #ff7878;
    }
    #${instanceId} .day-header {
      height: 50px;
    }
    #${instanceId} .cal-header-col {
      position: absolute;
    }
    /* Event drag (see events/drag.ts) */
    #${instanceId}.dragging-events, #${instanceId}.dragging-events * {
      cursor: grabbing !important;
    }
    #${instanceId} .event.dragging, #${instanceId} .all-day-event.dragging {
      opacity: 0.5;
    }
    /* Event resize (see events/resize.ts): grab zones along the top/bottom edges */
    #${instanceId} .resize-handle {
      position: absolute;
      left: 0;
      right: 0;
      height: 6px;
      cursor: ns-resize;
      z-index: 1;
    }
    #${instanceId} .resize-handle.resize-start {
      top: 0;
    }
    #${instanceId} .resize-handle.resize-end {
      bottom: 0;
    }
    #${instanceId}.resizing-events, #${instanceId}.resizing-events * {
      cursor: ns-resize !important;
    }
    #${instanceId} .event.resizing, #${instanceId} .all-day-event.resizing {
      opacity: 0.5;
    }
    /* All-day row pills resize by whole days from their left/right edges */
    #${instanceId} .all-day-event .resize-handle {
      top: 0;
      bottom: 0;
      left: auto;
      right: auto;
      width: 6px;
      height: auto;
      cursor: ew-resize;
    }
    #${instanceId} .all-day-event .resize-handle.resize-start {
      left: 0;
    }
    #${instanceId} .all-day-event .resize-handle.resize-end {
      right: 0;
    }
    #${instanceId}.resizing-days, #${instanceId}.resizing-days * {
      cursor: ew-resize !important;
    }
    /* A manual popover in the top layer (see EventDrag.buildPreview); resets the UA popover box */
    #${instanceId} .drag-preview {
      position: fixed;
      inset: 0 auto auto 0;
      width: 0;
      height: 0;
      margin: 0;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      overflow: visible;
      z-index: var(--primavera-cal-drag-z-index, 9999);
      pointer-events: none;
    }
    #${instanceId} .drag-preview .drag-card {
      position: absolute;
      box-shadow: 0 4px 12px rgb(0 0 0 / 0.25);
    }
    #${instanceId} .drag-targets {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      transform: translateY(calc(26px * (var(--rows) + 1)));
      z-index: 3;
      pointer-events: none;
    }
    #${instanceId} .all-day-drag-targets {
      position: absolute;
      top: 25px;
      left: 0;
      width: 100%;
      z-index: 11;
      pointer-events: none;
    }
    #${instanceId} .drag-target {
      position: absolute;
      top: 0;
      left: 0;
      box-sizing: border-box;
      border: 2px solid #3b82f6;
      border-radius: 4px;
    }
    #${instanceId} .all-day-drag-target {
      top: 1px;
      left: 1px;
      height: 24px;
      border-radius: 3px;
    }
    /* Paste point and preview (see events/clipboard.ts) */
    #${instanceId} .paste-line {
      position: absolute;
      top: -1px;
      left: 0;
      height: 2px;
      border-radius: 1px;
      background: #3b82f6;
    }
    #${instanceId} .paste-target {
      border-style: dashed;
    }
    /* New event draft (see events/create.ts) */
    #${instanceId}.creating-events, #${instanceId}.creating-events * {
      cursor: default !important;
      user-select: none;
    }
    #${instanceId} .draft-target {
      background: rgb(59 130 246 / 0.15);
      overflow: hidden;
    }
    #${instanceId} .draft-time {
      padding: 2px 4px;
      font-size: ${EVENT_FONT_PX}px;
      color: #3b82f6;
      white-space: nowrap;
    }
    /* A draft too short for the padded label (see create.ts): a thinner outline and no
       padding, with the time centred in what's left */
    #${instanceId} .draft-target.compact {
      display: flex;
      align-items: center;
      border-width: 1px;
    }
    #${instanceId} .draft-target.compact .draft-time {
      padding: 0 4px;
      line-height: 1;
    }
  `;
  document.head.appendChild(style);
  return style;
}

export function createColoursStyleTag(
  instanceId: string,
  lightScheme: EventSchemes,
  darkScheme: EventSchemes,
) {
  const style = document.createElement("style");
  style.id = `${instanceId}-colours`;
  // Each colour class only sets its base colours; pill/hover derive from --event-bg
  let eventColoursCSS = "";
  const schemeCSS = (theme: string, schemes: EventSchemes) => {
    for (const [key, scheme] of Object.entries(schemes)) {
      const selected = scheme.selected ? ` --event-selected-bg: ${scheme.selected};` : "";
      const selectedText = scheme.selectedText ? ` --event-selected-text: ${scheme.selectedText};` : "";
      eventColoursCSS += `#${instanceId}.${theme} .col_${key} { --event-bg: ${scheme.bg}; --event-text: ${scheme.text};${selected}${selectedText} }`;
    }
  };
  schemeCSS("light", lightScheme);
  schemeCSS("dark", darkScheme);
  // The light scheme's selected colour, which the dark pill uses too (see --event-pill)
  for (const [key, scheme] of Object.entries(lightScheme)) {
    if (scheme.selected) eventColoursCSS += `#${instanceId}.dark .col_${key} { --event-light-accent: ${scheme.selected}; }`;
    // A pill colour given outright, in place of the derived one, in both themes
    if (scheme.pill) eventColoursCSS += `#${instanceId} .col_${key} { --event-pill-set: ${scheme.pill}; }`;
  }
  const ev = (theme: string, state = "") =>
    `#${instanceId}.${theme} .event${state}, #${instanceId}.${theme} .all-day-event${state}`;
  eventColoursCSS += `
    #${instanceId} .event, #${instanceId} .all-day-event {
      background: var(--event-bg);
      /* Text is tinted 30% towards the bg it sits on, here and when selected */
      color: color-mix(in oklab, var(--event-text), var(--event-bg) 30%);
    }
    /* Accent: the scheme's selected colour, else derived from the bg. The pill is made from it. */
    ${ev("light")} { --event-accent: var(--event-selected-bg, oklch(from var(--event-bg) calc(l - 0.08) calc(c * 2.5) h)); }
    ${ev("dark")} { --event-accent: var(--event-selected-bg, oklch(from var(--event-bg) calc(l + 0.08) calc(c * 1.5) h)); }
    /* Pill: a fuller version of the accent (darker, 2.5x the chroma). In dark mode the accent
       is a greyed wash, so the pill starts from the light scheme's accent instead, and is the
       same colour in both themes. A light scheme's own pill colour replaces it (--event-pill-set). */
    #${instanceId} .event, #${instanceId} .all-day-event {
      --event-pill: var(--event-pill-set, oklch(from var(--_pill-from) calc(l - 0.12) calc(c * 2.5) h));
    }
    ${ev("light")} { --_pill-from: var(--event-accent); }
    ${ev("dark")} { --_pill-from: var(--event-light-accent, var(--event-accent)); }
    /* Hover: a touch brighter. Light bgs are near white already, so they need a bigger mix to register */
    ${ev("dark", ":hover")} { background: color-mix(in oklab, var(--event-bg), white 10%); }
    ${ev("light", ":hover")} { background: color-mix(in oklab, var(--event-bg), white 45%); }
    /* Selected: flooded with the pill colour, with a 2px blue outline (the drag target's blue)
       drawn inside the event so neither its own clipping nor the column's cuts it off.
       The pill is a bright colour in both themes, so the text is dark in both (dark mode's
       white wouldn't read on it) unless the scheme overrides it, tinted like unselected text.
       Declared after :hover at equal specificity, so it wins while hovered too. */
    ${ev("light", ".selected")}, ${ev("dark", ".selected")} {
      background: var(--event-pill);
      box-shadow: inset 0 0 0 2px #3b82f6;
    }
    ${ev("light", ".selected")} { color: color-mix(in oklab, var(--event-selected-text, var(--event-text)), var(--event-pill) 30%); }
    ${ev("dark", ".selected")} { color: color-mix(in oklab, var(--event-selected-text, #000), var(--event-pill) 30%); }
    /* A timed event's outer px is its border (normally the gap colour), so the outline takes
       that and only 1px of the inside, staying clear of the text */
    #${instanceId}.light .event.selected, #${instanceId}.dark .event.selected {
      border-color: #3b82f6;
      box-shadow: inset 0 0 0 1px #3b82f6;
    }
    /* The bar is the fill's own colour now, and would only cover the outline's left edge */
    #${instanceId} .event.selected::before, #${instanceId} .all-day-event.selected::before {
      display: none;
    }
    /* Bar flush along the left edge; hidden when selected (see above) */
    #${instanceId} .event::before, #${instanceId} .all-day-event::before {
      content: "";
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 3px; /* flush; the event's rounded overflow clips its corners */
      background: var(--event-pill);
    }
    /* cal.setPills(false): no bar, and the text moves into the space it cleared */
    #${instanceId}[data-no-pills] .event::before, #${instanceId}[data-no-pills] .all-day-event::before {
      display: none;
    }
    #${instanceId}[data-no-pills] .event, #${instanceId}[data-no-pills] .all-day-event {
      padding-left: 0.25em;
    }
    /* Softer than the colour itself; the selected fill keeps the full colour */
    #${instanceId} .event::before, #${instanceId} .all-day-event::before {
      opacity: 0.5;
    }
  `;
  style.textContent = eventColoursCSS;
  document.head.appendChild(style);
  return style;
}
