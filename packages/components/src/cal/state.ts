import { CalendarEvent, CalendarEventConstructorProps } from "./model";
import IntervalTree from "@flatten-js/interval-tree";

type Range = [number, number];

export class EventDB {
  idMap = new Map<string, CalendarEvent>();
  tree = new IntervalTree<string>();
  ready = false; // Currently manually controlled
  constructor() {}
  indexEvent(event: CalendarEvent) {
    // The tree's intervals are closed, but an event's end is exclusive:
    // one ending at midnight shouldn't touch the following day
    const start = event.start.valueOf();
    const range: Range = [start, Math.max(start, event.end.valueOf() - 1)];
    this.tree.insert(range, event.id);
  }
  loadEvents(sEvents: CalendarEventConstructorProps[]) {
    for (let sEvent of sEvents) {
      const event = new CalendarEvent(sEvent);
      this.indexEvent(event);
      this.idMap.set(event.id, event);
    }
  }
  // Events intersecting startDate (inclusive) to endDate (exclusive)
  getEvents(startDate: Date, endDate: Date) {
    const range: Range = [startDate.valueOf(), endDate.valueOf() - 1];
    const ids = this.tree.search(range);
    const arr: CalendarEvent[] = [];
    ids.forEach((id) => {
      const event = this.idMap.get(id);
      if (event) arr.push(event);
    });
    return arr;
  }
}
