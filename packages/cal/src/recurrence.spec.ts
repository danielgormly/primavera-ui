// DST cases need a zone that has it; set before any Date is used
process.env.TZ = "Australia/Sydney";

import { describe, expect, test } from "bun:test";
import { EventSelection } from "./events/selection";
import type { PrimaveraCal } from "./cal";
import type { CalendarEventConstructorProps } from "./model";
import { wholeSeriesChanges } from "./recurrence";
import { EventDB, type EventDBChange } from "./state";
import { addDays } from "./time";

const at = (month: number, day: number, hour = 0, minute = 0) =>
  new Date(2027, month - 1, day, hour, minute);
const day = (db: EventDB, month: number, date: number) =>
  db.getEvents(at(month, date), addDays(at(month, date), 1));
const ids = (events: { id: string }[]) => events.map((event) => event.id);

function setup(props: Partial<CalendarEventConstructorProps> = {}) {
  const db = new EventDB();
  db.upsert({
    id: "s",
    title: "Standup",
    start: at(1, 1, 9),
    end: at(1, 1, 9, 30),
    allDay: false,
    color: "red",
    recurrence: { freq: "daily" },
    ...props,
  });
  return db;
}

describe("daily occurrences", () => {
  test("one per day from the start, without end", () => {
    const db = setup();
    expect(day(db, 1, 1).length).toBe(1);
    expect(db.getEvents(at(1, 1), at(1, 8)).length).toBe(7);
    expect(db.getEvents(new Date(2026, 11, 31), at(1, 1))).toEqual([]);
    const [far] = db.getEvents(new Date(2099, 5, 1), new Date(2099, 5, 2));
    expect(far.id).toBe("s@2099-06-01");
    expect(far.start).toEqual(new Date(2099, 5, 1, 9));
    expect(far.end).toEqual(new Date(2099, 5, 1, 9, 30));
    expect(far.series).toEqual({ id: "s", date: "2099-06-01" });
    expect(far.recurrence).toBeUndefined();
    expect(db.size).toBe(1);
  });
  test("until includes its whole day, whatever its time", () => {
    for (const until of [at(1, 3), at(1, 3, 23, 59)]) {
      const db = setup({ recurrence: { freq: "daily", until } });
      expect(day(db, 1, 3).length).toBe(1);
      expect(day(db, 1, 4)).toEqual([]);
    }
  });
  test("until before the start leaves nothing", () => {
    const db = setup({ recurrence: { freq: "daily", until: new Date(2026, 11, 1) } });
    expect(day(db, 1, 1)).toEqual([]);
    expect(db.has("s@2027-01-01")).toBe(false);
  });
  test("keeps wall-clock time across DST", () => {
    const db = setup(); // Sydney: 25h day on Apr 4, 23h day on Oct 3
    for (const [month, date] of [[4, 3], [4, 4], [4, 5], [10, 2], [10, 3], [10, 4]]) {
      const events = day(db, month, date);
      expect(events.length).toBe(1);
      expect(events[0].start).toEqual(at(month, date, 9));
    }
  });
  test("all-day occurrences stay on midnights across DST", () => {
    const db = setup({ start: at(1, 1), end: at(1, 2), allDay: true });
    for (const [month, date] of [[4, 4], [4, 5], [10, 3], [10, 4]]) {
      const events = day(db, month, date);
      expect(events.length).toBe(1);
      expect(events[0].start).toEqual(at(month, date));
      expect(events[0].end).toEqual(at(month, date + 1));
    }
  });
  test("includes occurrences running on from earlier days", () => {
    const night = setup({ start: at(1, 1, 23), end: at(1, 2, 1) });
    expect(ids(day(night, 1, 5))).toEqual(["s@2027-01-04", "s@2027-01-05"]);
    const long = setup({
      start: at(1, 1),
      end: at(1, 4),
      allDay: true,
      recurrence: { freq: "daily", until: at(1, 10) },
    });
    expect(day(long, 1, 1).length).toBe(1);
    expect(day(long, 1, 5).length).toBe(3);
    expect(ids(day(long, 1, 12))).toEqual(["s@2027-01-10"]);
    expect(day(long, 1, 13)).toEqual([]);
  });
  test("an occurrence ending at midnight doesn't reach the next day", () => {
    const db = setup({
      start: at(1, 1, 23),
      end: at(1, 2),
      recurrence: { freq: "daily", until: at(1, 3) },
    });
    expect(day(db, 1, 4)).toEqual([]);
  });
  test("are sorted chronologically among other events", () => {
    const db = setup(); // the series started long before "early"
    db.upsert({ id: "early", start: at(2, 1, 8), end: at(2, 1, 10), allDay: false, color: "red" });
    expect(ids(day(db, 2, 1))).toEqual(["early", "s@2027-02-01"]);
  });
});

describe("EventDB with series", () => {
  test("resolves occurrence ids, only for days in the series", () => {
    const db = setup({ recurrence: { freq: "daily", until: at(3, 31) } });
    expect(db.get("s@2027-02-28")?.start).toEqual(at(2, 28, 9));
    for (const id of ["s@2026-12-31", "s@2027-02-31", "s@2027-04-01", "x@2027-01-02", "s@nope"]) {
      expect(db.has(id)).toBe(false);
    }
    expect(db.get("s")?.recurrence?.freq).toBe("daily");
  });
  test("a stored event whose id looks like an occurrence's wins", () => {
    const db = setup();
    db.upsert({ id: "x@2027-01-02", title: "Plain", allDay: false, color: "red" });
    expect(db.get("x@2027-01-02")?.title).toBe("Plain");
  });
  test("occurrences can't be written", () => {
    const db = setup();
    expect(db.update("s@2027-01-02", { title: "x" })).toBe(false);
    db.delete("s@2027-01-02");
    expect(day(db, 1, 2)[0].title).toBe("Standup");
  });
  test("replaying the same recurrence notifies nobody", () => {
    const until = at(1, 9);
    const db = setup({ recurrence: { freq: "daily", until } });
    const changes: EventDBChange[] = [];
    db.subscribe((change) => changes.push(change));
    db.upsert({ ...db.get("s")!.toJSON(), recurrence: { freq: "daily", until: new Date(until) } });
    expect(changes).toEqual([]);
    until.setDate(20); // the caller's Date isn't aliased
    expect(day(db, 1, 15)).toEqual([]);
  });
  test("changing recurrence re-indexes and reports both spans", () => {
    const db = setup();
    const changes: EventDBChange[] = [];
    db.subscribe((change) => changes.push(change));
    db.update("s", { recurrence: { freq: "daily", until: at(1, 2) } });
    expect(changes[0].ranges).toEqual([
      [at(1, 1, 9).valueOf(), Infinity],
      [at(1, 1, 9).valueOf(), at(1, 2, 9, 30).valueOf()],
    ]);
    expect(day(db, 1, 3)).toEqual([]);
    const { recurrence, ...plain } = db.get("s")!.toJSON();
    db.upsert(plain);
    expect(ids(db.getEvents(at(1, 1), at(1, 9)))).toEqual(["s"]);
    db.update("s", { recurrence: { freq: "daily" } });
    expect(day(db, 6, 1).length).toBe(1);
    db.delete("s");
    expect(day(db, 6, 1)).toEqual([]);
  });
  test("rejects an unsupported rule without changing the event", () => {
    const db = setup();
    const recurrence = { freq: "weekly" } as never;
    expect(() => db.update("s", { title: "x", recurrence })).toThrow(RangeError);
    expect(db.get("s")?.title).toBe("Standup");
  });
});

describe("wholeSeriesChanges", () => {
  const change = (db: EventDB, id: string, patch: object) => {
    const { source, series } = db.get(id)!;
    return { id, source, series, patch };
  };
  test("moves the series, and its end, by an occurrence's move", () => {
    const db = setup({ recurrence: { freq: "daily", until: at(1, 10) } });
    const [moved] = wholeSeriesChanges(db, [
      change(db, "s@2027-01-05", { start: at(1, 6, 10, 15), end: at(1, 6, 10, 45) }),
    ]);
    expect(moved.id).toBe("s");
    expect(moved.patch).toEqual({
      start: at(1, 2, 10, 15),
      end: at(1, 2, 10, 45),
      recurrence: { freq: "daily", until: at(1, 11) },
    });
  });
  test("resizes every occurrence, across DST", () => {
    const db = setup();
    const [timed] = wholeSeriesChanges(db, [
      change(db, "s@2027-04-10", { start: at(4, 10, 9), end: at(4, 10, 11) }),
    ]);
    expect(timed.patch).toEqual({ start: at(1, 1, 9), end: at(1, 1, 11) });
    const allDay = setup({ start: at(1, 1), end: at(1, 2), allDay: true });
    const [days] = wholeSeriesChanges(allDay, [
      change(allDay, "s@2027-04-04", { start: at(4, 4), end: at(4, 6) }),
    ]);
    expect(days.patch).toEqual({ start: at(1, 1), end: at(1, 3) });
  });
  test("applies a series once, and passes other events through", () => {
    const db = setup();
    db.upsert({ id: "p", start: at(1, 1), end: at(1, 2), allDay: true, color: "red" });
    const move = (d: number) => ({ start: at(1, d + 1, 9), end: at(1, d + 1, 9, 30) });
    const plain = change(db, "p", { title: "x" });
    const result = wholeSeriesChanges(db, [
      change(db, "s@2027-01-02", move(2)),
      change(db, "s@2027-01-03", move(3)),
      plain,
    ]);
    expect(ids(result)).toEqual(["s", "p"]);
    expect(result[0].patch.start).toEqual(at(1, 2, 9));
    expect(result[1]).toBe(plain);
  });
});

describe("selection", () => {
  const select = (db: EventDB, selected: string[]) => {
    const selection = new EventSelection({ db } as PrimaveraCal);
    selection.set(selected);
    db.subscribe((change) => selection.reconcile(change));
    return selection;
  };
  test("drops occurrences the series no longer has", () => {
    const db = setup();
    const selection = select(db, ["s@2027-01-02", "s@2027-01-09", "unknown"]);
    db.update("s", { recurrence: { freq: "daily", until: at(1, 5) } });
    expect([...selection.ids]).toEqual(["s@2027-01-02", "unknown"]);
    db.delete("s");
    expect([...selection.ids]).toEqual(["unknown"]);
  });
  test("follows an event that becomes a series", () => {
    const db = setup({ recurrence: undefined });
    const selection = select(db, ["s"]);
    db.update("s", { recurrence: { freq: "daily" } });
    expect([...selection.ids]).toEqual(["s@2027-01-01"]);
  });
});
