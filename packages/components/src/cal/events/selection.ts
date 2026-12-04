import { PrimaveraCal } from "../cal";

export const SELECTION_CHANGE_EVENT = "cal-selection-change";

export interface SelectionChangeDetail {
  ids: string[];
}

// Selected event ids. Selected events are lifted onto a higher plane (see `.event.selected`
// in css.ts) that keeps their layout order among themselves, above all unselected siblings.
// One event can render as several elements (e.g. a timed event crossing midnight), so the
// DOM is synced by data-event-id rather than by element reference.
export class EventSelection {
  cal: PrimaveraCal;
  ids = new Set<string>();
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
  }
  has(id: string) {
    return this.ids.has(id);
  }
  // Replaces the selection
  set(ids: Iterable<string>) {
    const next = new Set(ids);
    if (
      next.size === this.ids.size &&
      [...next].every((id) => this.ids.has(id))
    ) {
      return;
    }
    const prev = this.ids;
    this.ids = next;
    prev.forEach((id) => !next.has(id) && this.syncDom(id));
    next.forEach((id) => !prev.has(id) && this.syncDom(id));
    this.emit();
  }
  toggle(id: string) {
    if (this.ids.has(id)) this.ids.delete(id);
    else this.ids.add(id);
    this.syncDom(id);
    this.emit();
  }
  clear() {
    this.set([]);
  }
  // Drops ids (e.g. events deleted from the db); no-op if none are selected
  remove(ids: Iterable<string>) {
    let removed = false;
    for (const id of ids) {
      if (this.ids.delete(id)) removed = true;
    }
    if (removed) this.emit();
  }
  // Elements rendered later pick up selection on creation; this covers those already in the DOM
  syncDom(id: string) {
    const selected = this.ids.has(id);
    this.cal.container
      ?.querySelectorAll(`[data-event-id="${CSS.escape(id)}"]`)
      .forEach((el) => el.classList.toggle("selected", selected));
  }
  emit() {
    this.cal.container?.dispatchEvent(
      new CustomEvent<SelectionChangeDetail>(SELECTION_CHANGE_EVENT, {
        detail: { ids: [...this.ids] },
        bubbles: true,
      }),
    );
  }
}
