// Events the mini calendar dispatches on its root. They bubble, so listen on the mount
// container. See spec.md "Events".

// A day was clicked (or activated with Enter / Space)
export const DAY_PICK_EVENT = "minical-day-pick";

export interface DayPickDetail {
  date: Date; // local midnight of the day
}

// The month shown changed: paged by button or key, or set through the API
export const MONTH_CHANGE_EVENT = "minical-month-change";

export interface MonthChangeDetail {
  month: Date; // local midnight of the month's first day
}

// The grid collapsed to today's week or opened back out, by its button or setCollapsed()
export const COLLAPSE_CHANGE_EVENT = "minical-collapse-change";

export interface CollapseChangeDetail {
  collapsed: boolean;
}

export interface MiniCalEventMap {
  [DAY_PICK_EVENT]: CustomEvent<DayPickDetail>;
  [MONTH_CHANGE_EVENT]: CustomEvent<MonthChangeDetail>;
  [COLLAPSE_CHANGE_EVENT]: CustomEvent<CollapseChangeDetail>;
}
