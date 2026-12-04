// The days in view, see spec.md "Visible range"

export const RANGE_CHANGE_EVENT = "cal-range-change";

export interface VisibleRange {
  start: Date; // local midnight of the first visible day
  end: Date; // local midnight after the last visible day (exclusive)
  days: number;
}

export type RangeChangeDetail = VisibleRange;
