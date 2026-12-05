import { PrimaveraCal } from "../cal";

const EDGE_PX = 48; // zone inside each edge of the visible time grid that triggers scrolling
const MAX_Y_PX_PER_S = 1400; // vertical speed with the pointer at (or past) an edge
const STEP_SLOW_MS = 600; // horizontal: wait per day step at the zone's inner boundary
const STEP_FAST_MS = 200; // ... and at (or past) the edge

// How far into an edge zone a coordinate is: 0 at the zone's inner boundary, 1 at the edge or
// beyond it. Negative for the near (top/left) edge, positive for the far one, 0 outside both.
function edgeDepth(pos: number, start: number, end: number) {
  const zone = Math.min(EDGE_PX, (end - start) / 3); // small views keep a usable middle
  if (pos < start + zone) return -Math.min(1, (start + zone - pos) / zone);
  if (pos > end - zone) return Math.min(1, (pos - (end - zone)) / zone);
  return 0;
}

// Scrolls the calendar while a drag (move, resize, create) holds the pointer near an edge of the
// visible time grid. Vertically it scrolls smoothly, faster the closer to the edge. Horizontally
// it steps a whole day at a time (the view snaps to days), repeating faster nearer the edge; the
// first step waits a beat so dropping on an edge column doesn't scroll it away.
// The drag's own scroll listener keeps its targets under the pointer as the grid moves.
export class EdgeScroll {
  cal: PrimaveraCal;
  private frameId: number | null = null;
  private client = { x: 0, y: 0 };
  private vertical = true;
  private lastTime = 0;
  private nextStep: number | null = null; // when the next day step is due, while in a side zone
  private stepDir = 0;
  private target: number | null = null; // day the last step headed for
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
  }
  // `vertical: false` for drags in the all-day row, where time of day doesn't apply
  start(clientX: number, clientY: number, vertical: boolean) {
    this.stop();
    this.vertical = vertical;
    this.client = { x: clientX, y: clientY };
    this.lastTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }
  move(clientX: number, clientY: number) {
    this.client = { x: clientX, y: clientY };
  }
  stop() {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
    this.nextStep = null;
    this.target = null;
  }
  private tick = (now: number) => {
    this.frameId = requestAnimationFrame(this.tick);
    const { cal } = this;
    const { scrollable, container } = cal;
    if (!scrollable || !container) return;
    const dt = Math.min(now - this.lastTime, 50) / 1000; // a stalled tab shouldn't jump
    this.lastTime = now;
    // The visible time grid: right of the time column, below the sticky header, clipped by the
    // container (the scrollable may be taller to hide its horizontal scrollbar)
    const rect = scrollable.getBoundingClientRect();
    const clip = container.getBoundingClientRect();
    const left = rect.left + cal.transform.timeColWidth;
    const right = rect.left + scrollable.clientWidth;
    const top = cal.header?.getBoundingClientRect().bottom ?? rect.top;
    const bottom = Math.min(rect.top + scrollable.clientHeight, clip.bottom);
    if (this.vertical) {
      const depth = edgeDepth(this.client.y, top, bottom);
      if (depth !== 0) {
        // Eased, so the zone's inner part creeps and the edge races
        scrollable.scrollTop += Math.sign(depth) * depth * depth * MAX_Y_PX_PER_S * dt;
      }
    }
    this.stepDays(now, edgeDepth(this.client.x, left, right));
  };
  private stepDays(now: number, depth: number) {
    const dir = Math.sign(depth);
    if (dir === 0 || dir !== this.stepDir) {
      // Left the zone (or switched sides): the next entry waits again
      this.stepDir = dir;
      this.target = null;
      this.nextStep = dir === 0 ? null : now + this.interval(depth);
      return;
    }
    if (this.nextStep === null || now < this.nextStep) return;
    const { cal } = this;
    const { dayPx, timeColWidth } = cal.transform;
    const pos = Math.round((cal.scrollable!.scrollLeft + timeColWidth) / dayPx);
    // Keep heading on from the last step while its animation is in flight
    const from = this.target !== null && cal.scrollAnim !== null ? this.target : pos;
    this.target = from + dir;
    cal.animateScrollToDay(this.target);
    this.nextStep = now + this.interval(depth);
  }
  private interval(depth: number) {
    const t = Math.abs(depth);
    return STEP_SLOW_MS + (STEP_FAST_MS - STEP_SLOW_MS) * t;
  }
}
