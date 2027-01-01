// DST cases need a zone that has it; set before any Date is used
process.env.TZ = "Australia/Sydney";

import { describe, expect, test } from "bun:test";
import { EventSelection } from "./events/selection";
import type { PrimaveraCal } from "./cal";
import type { CalendarEventConstructorProps } from "./model";
import {
  firstOccurrence,
  type MonthDay,
  type MonthlyRecurrence,
  type Weekday,
  type WeeklyRecurrence,
  type Recurrence,
  changeOccurrences,
  type SeriesRef,
  skipOccurrences,
  wholeSeriesChanges,
  type YearlyRecurrence,
} from "./recurrence";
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

describe("every n days", () => {
  const every = (interval: number, until?: Date) => ({ freq: "daily" as const, interval, until });
  const dates = (db: EventDB, from: Date, to: Date) =>
    db.getEvents(from, to).map((event) => event.series!.date);

  test("counts from the start, through month ends and DST", () => {
    const db = setup({ recurrence: every(3) });
    expect(dates(db, at(1, 1), at(1, 11))).toEqual([
      "2027-01-01", "2027-01-04", "2027-01-07", "2027-01-10",
    ]);
    expect(dates(db, at(1, 29), at(2, 6))).toEqual(["2027-01-31", "2027-02-03"]);
    const april = db.getEvents(at(4, 1), at(4, 8)); // 25h day on Apr 4
    expect(april.map((event) => event.start)).toEqual([at(4, 1, 9), at(4, 4, 9), at(4, 7, 9)]);
  });
  test("until may fall between occurrences", () => {
    const db = setup({ recurrence: every(3, at(1, 6)) });
    expect(dates(db, at(1, 1), at(2, 1))).toEqual(["2027-01-01", "2027-01-04"]);
    expect(db.has("s@2027-01-07")).toBe(false);
    const none = setup({ recurrence: every(3, new Date(2026, 11, 31)) });
    expect(dates(none, at(1, 1), at(2, 1))).toEqual([]);
  });
  test("includes occurrences running on from earlier days", () => {
    const long = setup({ start: at(1, 1), end: at(1, 6), allDay: true, recurrence: every(3) });
    expect(dates(long, at(1, 8), at(1, 9))).toEqual(["2027-01-04", "2027-01-07"]);
    const short = setup({ start: at(1, 1), end: at(1, 3), allDay: true, recurrence: every(3) });
    expect(dates(short, at(1, 5), at(1, 6))).toEqual(["2027-01-04"]);
    expect(dates(short, at(1, 6), at(1, 7))).toEqual([]);
  });
  test("resolves ids only for days it falls on", () => {
    const db = setup({ recurrence: every(2) });
    expect(db.has("s@2027-01-03")).toBe(true);
    expect(db.has("s@2027-01-02")).toBe(false);
    expect(db.has("s@2026-12-30")).toBe(false);
  });
  test("an interval of 1 is the same as none, others are changes", () => {
    const db = setup();
    expect(db.update("s", { recurrence: every(1) })).toBe(false);
    expect(db.update("s", { recurrence: every(2) })).toBe(true);
    expect(db.update("s", { recurrence: every(2) })).toBe(false);
    expect(day(db, 1, 2)).toEqual([]);
  });
  test("rejects anything but a positive whole number", () => {
    const db = setup();
    for (const interval of [0, -1, 1.5, NaN, Infinity]) {
      expect(() => db.update("s", { recurrence: every(interval) })).toThrow(RangeError);
    }
  });
  test("moving the series keeps its interval", () => {
    const db = setup({ recurrence: every(3, at(1, 10)) });
    const { source, series } = db.get("s@2027-01-04")!;
    const patch = { start: at(1, 5, 9), end: at(1, 5, 9, 30) };
    const [moved] = wholeSeriesChanges(db, [{ id: "s@2027-01-04", source, series, patch }]);
    db.update(moved.id, moved.patch);
    expect(dates(db, at(1, 1), at(2, 1))).toEqual([
      "2027-01-02", "2027-01-05", "2027-01-08", "2027-01-11",
    ]);
  });
});

describe("days of the week", () => {
  // 2027-01-01 is a Friday
  const weekly = (byDay?: Weekday[], rest: Partial<WeeklyRecurrence> = {}) => ({
    freq: "weekly" as const,
    byDay,
    ...rest,
  });
  const dates = (db: EventDB, from = at(1, 1), to = at(2, 1)) =>
    db.getEvents(from, to).map((event) => event.series!.date.slice(5));

  test("without byDay, repeats on the start's weekday", () => {
    const db = setup({ recurrence: weekly() });
    expect(dates(db)).toEqual(["01-01", "01-08", "01-15", "01-22", "01-29"]);
  });
  test("falls on each day listed, in any order", () => {
    const db = setup({ recurrence: weekly(["fr", "mo", "we", "mo"]) });
    expect(dates(db, at(1, 1), at(1, 12))).toEqual(["01-01", "01-04", "01-06", "01-08", "01-11"]);
    expect(dates(db, at(1, 6), at(1, 8))).toEqual(["01-06"]);
    const april = db.getEvents(at(4, 2), at(4, 6)); // DST ends Apr 4
    expect(april.map((event) => event.start)).toEqual([at(4, 2, 9), at(4, 5, 9)]);
  });
  test("starts on the first listed day on or after the start", () => {
    const db = setup({ recurrence: weekly(["tu", "th"]) });
    expect(dates(db, at(1, 1), at(1, 8))).toEqual(["01-05", "01-07"]);
    expect(db.has("s@2027-01-01")).toBe(false);
    expect(db.has("s@2026-12-31")).toBe(false);
    expect(db.has("s@2027-01-05")).toBe(true);
    expect(db.has("s@2027-01-06")).toBe(false);
  });
  test("until is inclusive", () => {
    const until = (date: Date) => setup({ recurrence: weekly(["mo", "fr"], { until: date }) });
    expect(dates(until(at(1, 8)))).toEqual(["01-01", "01-04", "01-08"]);
    expect(dates(until(at(1, 7)))).toEqual(["01-01", "01-04"]);
    const none = setup({ recurrence: weekly(["tu"], { until: at(1, 4) }) });
    expect(dates(none)).toEqual([]);
  });
  test("every other week, by weekStart", () => {
    const rule = (weekStart?: Weekday) =>
      setup({ recurrence: weekly(["fr", "su", "mo"], { interval: 2, weekStart }) });
    expect(dates(rule())).toEqual(["01-01", "01-03", "01-11", "01-15", "01-17", "01-25", "01-29", "01-31"]);
    expect(dates(rule("su"))).toEqual(["01-01", "01-10", "01-11", "01-15", "01-24", "01-25", "01-29"]);
  });
  test("includes occurrences running on from earlier days", () => {
    const db = setup({ start: at(1, 1), end: at(1, 4), allDay: true, recurrence: weekly(["fr", "sa"]) });
    expect(dates(db, at(1, 10), at(1, 11))).toEqual(["01-08", "01-09"]);
    expect(dates(db, at(1, 12), at(1, 13))).toEqual([]);
  });
  test("rejects bad days", () => {
    const db = setup();
    for (const recurrence of [weekly([]), weekly(["xx" as never]), { freq: "daily", byDay: ["mo"] }]) {
      expect(() => db.update("s", { recurrence: recurrence as never })).toThrow(RangeError);
    }
  });
  test("the same days in another order are no change", () => {
    const db = setup({ recurrence: weekly(["mo", "we"]) });
    expect(db.update("s", { recurrence: weekly(["we", "mo"]) })).toBe(false);
    expect(db.update("s", { recurrence: weekly(["we"]) })).toBe(true);
  });
  test("moving the series moves every occurrence alike", () => {
    const rules = [
      weekly(),
      weekly(["mo", "fr", "su"]),
      weekly(["tu", "su"], { interval: 2 }),
      weekly(["mo", "sa"], { interval: 3, weekStart: "su", until: at(3, 20) }),
    ];
    for (const recurrence of rules) {
      for (const days of [-9, -1, 1, 4, 7]) {
        const db = setup({ recurrence });
        const starts = () =>
          db.getEvents(new Date(2026, 0, 1), at(12, 1)).map((event) => event.start);
        const before = starts().slice(0, 20);
        const { id, start, end, source, series } = db.getEvents(at(1, 1), at(2, 1))[1];
        const patch = { start: addDays(start, days), end: addDays(end, days) };
        const [moved] = wholeSeriesChanges(db, [{ id, source, series, patch }]);
        db.update(moved.id, moved.patch);
        expect(starts().slice(0, 20)).toEqual(before.map((date) => addDays(date, days)));
      }
    }
  });
});

describe("monthly occurrences", () => {
  const monthly = (interval?: number, until?: Date) => ({
    freq: "monthly" as const,
    interval,
    until,
  });
  const on = (date: Date, recurrence = monthly(), rest = {}) =>
    setup({ start: date, end: new Date(date.valueOf() + 30 * 60_000), recurrence, ...rest });
  const dates = (db: EventDB, from = at(1, 1), to = at(13, 1)) =>
    db.getEvents(from, to).map((event) => event.series!.date);
  const move = (db: EventDB, id: string, start: Date) => {
    const event = db.get(id)!;
    const end = new Date(start.valueOf() + event.end.valueOf() - event.start.valueOf());
    const [moved] = wholeSeriesChanges(db, [
      { id, source: event.source, series: event.series, patch: { start, end } },
    ]);
    db.update(moved.id, moved.patch);
  };

  test("on the start's day of the month, at its wall-clock time", () => {
    const events = on(at(1, 15, 9)).getEvents(at(1, 1), at(13, 1));
    expect(events.map((event) => event.start)).toEqual(
      Array.from({ length: 12 }, (_, month) => at(month + 1, 15, 9)),
    );
  });
  test("skips months without the day", () => {
    const db = on(at(1, 31, 9));
    expect(dates(db).map((date) => date.slice(5))).toEqual([
      "01-31", "03-31", "05-31", "07-31", "08-31", "10-31", "12-31",
    ]);
    expect(dates(db, at(2, 1), at(3, 1))).toEqual([]);
    for (const date of ["2027-02-28", "2027-02-31", "2027-03-03", "2026-12-31"]) {
      expect(db.has(`s@${date}`)).toBe(false);
    }
    expect(db.has("s@2027-03-31")).toBe(true);
  });
  test("skipped months count towards the interval", () => {
    expect(dates(on(at(1, 31, 9), monthly(2)))).toEqual([
      "2027-01-31", "2027-03-31", "2027-05-31", "2027-07-31",
    ]);
  });
  test("Feb 29 every 12 months falls on leap years", () => {
    const db = on(new Date(2096, 1, 29, 9), monthly(12));
    expect(dates(db, new Date(2096, 0, 1), new Date(2109, 0, 1))).toEqual([
      "2096-02-29", "2104-02-29", "2108-02-29",
    ]);
  });
  test("until is inclusive, and may be in a skipped month", () => {
    expect(dates(on(at(1, 15, 9), monthly(1, at(3, 15))))).toHaveLength(3);
    expect(dates(on(at(1, 15, 9), monthly(1, at(3, 14))))).toHaveLength(2);
    const db = on(at(1, 31, 9), monthly(1, at(4, 30)));
    expect(dates(db)).toEqual(["2027-01-31", "2027-03-31"]);
    const changes: EventDBChange[] = [];
    db.subscribe((change) => changes.push(change));
    db.delete("s");
    expect(changes[0].ranges[0][1]).toBe(at(3, 31, 9, 30).valueOf());
  });
  test("includes occurrences running on from the previous month", () => {
    const db = on(at(1, 31), monthly(), { end: at(2, 3), allDay: true });
    expect(dates(db, at(4, 2), at(4, 3))).toEqual(["2027-03-31"]);
    expect(dates(db, at(4, 3), at(4, 4))).toEqual([]);
  });
  test("moving an occurrence moves the series to its new day", () => {
    const db = on(at(1, 15, 9), monthly(1, at(4, 20)));
    move(db, "s@2027-03-15", at(3, 20, 10));
    expect(db.getEvents(at(1, 1), at(13, 1)).map((event) => event.start)).toEqual(
      [1, 2, 3, 4].map((month) => at(month, 20, 10)),
    );
  });
  test("moving into another month moves the series by months", () => {
    const db = on(at(1, 28, 9), monthly(1, at(4, 28)));
    move(db, "s@2027-02-28", at(3, 2, 9));
    expect(dates(db)).toEqual(["2027-02-02", "2027-03-02", "2027-04-02", "2027-05-02"]);
    move(db, "s@2027-03-02", at(2, 28, 9));
    expect(dates(db)).toEqual(["2027-01-28", "2027-02-28", "2027-03-28", "2027-04-28"]);
  });
  test("moving to a day the first month lacks starts it at the next that has it", () => {
    const db = on(at(2, 15, 9), monthly(1, at(6, 15)));
    move(db, "s@2027-05-15", at(5, 31, 9));
    expect(dates(db)).toEqual(["2027-03-31", "2027-05-31"]);
  });
});

describe("yearly occurrences", () => {
  const yearly = (start: Date, interval?: number, until?: Date) =>
    setup({
      start,
      end: addDays(start, 1),
      allDay: true,
      recurrence: { freq: "yearly", interval, until },
    });
  const dates = (db: EventDB, to = 2037) =>
    db.getEvents(at(1, 1), new Date(to, 0, 1)).map((event) => event.series!.date);
  const move = (db: EventDB, id: string, start: Date) => {
    const { source, series } = db.get(id)!;
    const patch = { start, end: addDays(start, 1) };
    const [moved] = wholeSeriesChanges(db, [{ id, source, series, patch }]);
    db.update(moved.id, moved.patch);
  };

  test("on the start's date, across leap years", () => {
    expect(dates(yearly(at(3, 1)), 2030)).toEqual(["2027-03-01", "2028-03-01", "2029-03-01"]);
    expect(dates(yearly(at(3, 1), 4))).toEqual(["2027-03-01", "2031-03-01", "2035-03-01"]);
  });
  test("until is inclusive", () => {
    expect(dates(yearly(at(3, 1), 1, new Date(2028, 2, 1)))).toHaveLength(2);
    expect(dates(yearly(at(3, 1), 1, new Date(2028, 1, 29)))).toHaveLength(1);
  });
  test("Feb 29 falls on leap years only", () => {
    expect(dates(yearly(new Date(2028, 1, 29)))).toEqual(["2028-02-29", "2032-02-29", "2036-02-29"]);
  });
  test("moving an occurrence moves the series to its new date", () => {
    const db = yearly(at(2, 28), 1, new Date(2029, 1, 28));
    move(db, "s@2028-02-28", new Date(2028, 2, 2)); // 3 days on, but 2 in other years
    expect(dates(db)).toEqual(["2027-03-02", "2028-03-02", "2029-03-02"]);
    move(db, "s@2028-03-02", new Date(2028, 1, 29));
    expect(dates(db)).toEqual(["2028-02-29"]);
  });
  test("moving across new year", () => {
    const db = yearly(at(12, 31), 1, new Date(2028, 11, 31));
    move(db, "s@2027-12-31", new Date(2028, 0, 1));
    expect(dates(db)).toEqual(["2028-01-01", "2029-01-01"]);
  });
});

describe("by weekday", () => {
  type Rule = MonthlyRecurrence | YearlyRecurrence;
  const on = (start: Date, recurrence: Rule) =>
    setup({ start, end: new Date(start.valueOf() + 30 * 60_000), recurrence });
  const dates = (db: EventDB, from = at(1, 1), to = at(13, 1)) =>
    db.getEvents(from, to).map((event) => event.series!.date);
  const move = (db: EventDB, id: string, start: Date) => {
    const { source, series } = db.get(id)!;
    const patch = { start, end: new Date(start.valueOf() + 30 * 60_000) };
    const [moved] = wholeSeriesChanges(db, [{ id, source, series, patch }]);
    db.update(moved.id, moved.patch);
  };
  const monthly = (by: MonthDay, rest = {}): Rule => ({ freq: "monthly", by, ...rest });

  test("nth weekday of every month, at its wall-clock time", () => {
    const db = on(at(1, 12, 9), monthly("weekday"));
    expect(dates(db)).toEqual([
      "2027-01-12", "2027-02-09", "2027-03-09", "2027-04-13", "2027-05-11", "2027-06-08",
      "2027-07-13", "2027-08-10", "2027-09-14", "2027-10-12", "2027-11-09", "2027-12-14",
    ]);
    expect(db.get("s@2027-07-13")?.start).toEqual(at(7, 13, 9));
    expect(db.has("s@2027-02-12")).toBe(false);
  });
  test("matches a day-by-day count for every start date", () => {
    for (let d = 1; d <= 31; d++) {
      const start = at(1, d, 9);
      const nth = Math.ceil(d / 7);
      const rules: [MonthDay, (date: Date) => boolean][] = [
        ["weekday", (date) => Math.ceil(date.getDate() / 7) === nth],
      ];
      if (d > 24) rules.push(["lastWeekday", (date) => addDays(date, 7).getDate() <= 7]);
      for (const [by, matches] of rules) {
        const expected: Date[] = [];
        for (let date = start; date < at(37, 1); date = addDays(date, 1)) {
          if (date.getDay() === start.getDay() && matches(date)) expected.push(date);
        }
        const db = on(start, monthly(by));
        expect(db.getEvents(at(1, 1), at(37, 1)).map((event) => event.start)).toEqual(expected);
      }
    }
  });
  test("a fifth weekday skips months with four, which count towards the interval", () => {
    expect(dates(on(at(1, 29, 9), monthly("weekday")))).toEqual([
      "2027-01-29", "2027-04-30", "2027-07-30", "2027-10-29", "2027-12-31",
    ]);
    expect(dates(on(at(1, 29, 9), monthly("weekday", { interval: 3 })))).toEqual([
      "2027-01-29", "2027-04-30", "2027-07-30", "2027-10-29",
    ]);
  });
  test("yearly, in the start's month", () => {
    const range = [at(1, 1), new Date(2031, 0, 1)] as const;
    expect(dates(on(at(11, 25, 9), { freq: "yearly", by: "weekday" }), ...range)).toEqual([
      "2027-11-25", "2028-11-23", "2029-11-22", "2030-11-28",
    ]);
    expect(dates(on(at(5, 31, 9), { freq: "yearly", by: "lastWeekday" }), ...range)).toEqual([
      "2027-05-31", "2028-05-29", "2029-05-28", "2030-05-27",
    ]);
  });
  test("until is inclusive", () => {
    const count = (until: Date) => dates(on(at(1, 12, 9), monthly("weekday", { until }))).length;
    expect(count(at(3, 9))).toBe(3);
    expect(count(at(3, 8))).toBe(2);
  });
  test("moving takes the new weekday and week, keeping every occurrence", () => {
    const db = on(at(1, 12, 9), monthly("weekday", { until: at(4, 13) }));
    move(db, "s@2027-02-09", at(2, 18, 10));
    expect(dates(db)).toEqual(["2027-01-21", "2027-02-18", "2027-03-18", "2027-04-15"]);
    expect(db.get("s")?.start).toEqual(at(1, 21, 10));
    move(db, "s@2027-02-18", at(3, 1, 10));
    expect(dates(db)).toEqual(["2027-02-01", "2027-03-01", "2027-04-05", "2027-05-03"]);
  });
  test("moving to a fifth weekday starts at the next month that has one", () => {
    const db = on(at(2, 9, 9), monthly("weekday", { until: at(5, 11) }));
    move(db, "s@2027-04-13", at(4, 30, 9));
    expect(dates(db)).toEqual(["2027-04-30"]);
  });
  test("the last weekday stays last only if moved to one", () => {
    const db = on(at(1, 29, 9), monthly("lastWeekday", { until: at(4, 30) }));
    move(db, "s@2027-02-26", at(2, 22, 9));
    expect(db.get("s")?.recurrence).toMatchObject({ by: "lastWeekday" });
    expect(dates(db)).toEqual(["2027-01-25", "2027-02-22", "2027-03-29", "2027-04-26"]);
    move(db, "s@2027-03-29", at(3, 15, 9));
    expect(db.get("s")?.recurrence).toMatchObject({ by: "weekday" });
    expect(dates(db)).toEqual(["2027-01-18", "2027-02-15", "2027-03-15", "2027-04-19"]);
  });
  test("rejects what it can't repeat, without changing the event", () => {
    expect(() => on(at(1, 24, 9), monthly("lastWeekday"))).toThrow(RangeError);
    const db = on(at(1, 25, 9), monthly("lastWeekday"));
    expect(() => db.update("s", { title: "x", start: at(1, 24, 9) })).toThrow(RangeError);
    for (const recurrence of [{ freq: "weekly", by: "weekday" }, { freq: "monthly", by: "x" }]) {
      expect(() => db.update("s", { title: "x", recurrence } as never)).toThrow(RangeError);
    }
    expect(db.get("s")?.title).toBe("Standup");
    expect(db.get("s")?.start).toEqual(at(1, 25, 9));
  });
  test("changing only `by` is a change", () => {
    const db = on(at(1, 26, 9), monthly("weekday"));
    expect(db.update("s", { recurrence: monthly("weekday") })).toBe(false);
    expect(db.update("s", { recurrence: monthly("lastWeekday") })).toBe(true);
    expect(db.has("s@2027-03-30")).toBe(true);
  });
});

describe("count", () => {
  const on = (start: Date, recurrence: Recurrence) =>
    setup({ start, end: addDays(start, 0), recurrence });
  const dates = (db: EventDB, years = 1) =>
    db.getEvents(at(1, 1), new Date(2027 + years, 0, 1)).map((event) => event.series!.date);

  test("ends after that many occurrences", () => {
    expect(dates(on(at(1, 1, 9), { freq: "daily", interval: 2, count: 3 }))).toEqual([
      "2027-01-01", "2027-01-03", "2027-01-05",
    ]);
    expect(dates(on(at(1, 1, 9), { freq: "daily", count: 1 }))).toEqual(["2027-01-01"]);
    expect(dates(on(at(1, 26, 9), { freq: "monthly", by: "lastWeekday", count: 2 }))).toEqual([
      "2027-01-26", "2027-02-23",
    ]);
  });
  test("starts at the first occurrence, not a start off the byDay days", () => {
    // January 1 is a Friday
    const db = on(at(1, 1, 9), { freq: "weekly", byDay: ["mo", "we"], count: 3 });
    expect(dates(db)).toEqual(["2027-01-04", "2027-01-06", "2027-01-11"]);
  });
  test("passes over months without the day", () => {
    expect(dates(on(at(1, 31, 9), { freq: "monthly", count: 3 }))).toEqual([
      "2027-01-31", "2027-03-31", "2027-05-31",
    ]);
    expect(dates(on(at(1, 29, 9), { freq: "monthly", by: "weekday", count: 3 }))).toEqual([
      "2027-01-29", "2027-04-30", "2027-07-30",
    ]);
    const leap = on(new Date(2028, 1, 29, 9), { freq: "yearly", count: 2 });
    expect(dates(leap, 20)).toEqual(["2028-02-29", "2032-02-29"]);
  });
  test("includes skipped dates", () => {
    const db = on(at(1, 1, 9), { freq: "daily", count: 3, except: ["2027-01-02"] });
    expect(dates(db)).toEqual(["2027-01-01", "2027-01-03"]);
    expect(db.has("s@2027-01-04")).toBe(false);
  });
  test("is checked, and can't go with until", () => {
    for (const count of [0, -1, 1.5, NaN, Infinity]) {
      expect(() => setup({ recurrence: { freq: "daily", count } })).toThrow(RangeError);
    }
    expect(() => setup({ recurrence: { freq: "daily", count: 2, until: at(1, 5) } })).toThrow(
      RangeError,
    );
  });
  test("can be changed, or replaced by until", () => {
    const db = on(at(1, 1, 9), { freq: "daily", count: 2 });
    db.update("s", { recurrence: { freq: "daily", count: 4 } });
    expect(dates(db).length).toBe(4);
    db.update("s", { recurrence: { freq: "daily", until: at(1, 3) } });
    expect(dates(db).length).toBe(3);
  });
  test("stays the same when the series moves", () => {
    const db = on(at(1, 15, 9), { freq: "monthly", count: 3 });
    const patch = { start: at(2, 28, 9), end: at(2, 28, 9) };
    const series = { id: "s", date: "2027-02-15" };
    for (const change of wholeSeriesChanges(db, [{ id: "s@2027-02-15", series, patch }])) {
      db.update(change.id, change.patch);
    }
    expect(dates(db)).toEqual(["2027-01-28", "2027-02-28", "2027-03-28"]);
  });
  test("may run past the last possible date", () => {
    for (const freq of ["daily", "weekly", "monthly", "yearly"] as const) {
      const db = on(at(1, 31, 9), { freq, count: Number.MAX_SAFE_INTEGER });
      expect(db.getEvents(at(1, 31), at(2, 1)).length).toBe(1);
    }
  });
});

describe("skipped dates", () => {
  const on = (start: Date, recurrence: Recurrence) =>
    setup({ start, end: new Date(start.valueOf() + 30 * 60_000), recurrence });
  const dates = (db: EventDB, to = at(13, 1)) =>
    db.getEvents(at(1, 1), to).map((event) => event.series!.date);
  const move = (db: EventDB, id: string, start: Date) => {
    const { source, series } = db.get(id)!;
    const patch = { start, end: new Date(start.valueOf() + 30 * 60_000) };
    const [moved] = wholeSeriesChanges(db, [{ id, source, series, patch }]);
    db.update(moved.id, moved.patch);
  };
  const skip = (db: EventDB, ...list: string[]) => {
    const refs = list.map((id) => db.get(id)!);
    const changes = skipOccurrences(db, refs);
    for (const { id, patch } of changes) db.update(id, patch);
    return changes;
  };

  test("have no occurrence, and count towards the interval", () => {
    const db = on(at(1, 1, 9), { freq: "daily", interval: 2, until: at(1, 9), except: ["2027-01-03"] });
    expect(dates(db)).toEqual(["2027-01-01", "2027-01-05", "2027-01-07", "2027-01-09"]);
    expect(db.has("s@2027-01-03")).toBe(false);
    expect(db.has("s@2027-01-05")).toBe(true);
  });
  test("may be the first, last or all of a series", () => {
    const until = at(1, 3);
    const some = on(at(1, 1, 9), { freq: "daily", until, except: ["2027-01-01", "2027-01-03"] });
    expect(dates(some)).toEqual(["2027-01-02"]);
    expect(firstOccurrence(some.get("s")!)?.id).toBe("s@2027-01-02");
    const all = on(at(1, 1, 9), { freq: "daily", until: at(1, 1), except: ["2027-01-01"] });
    expect(dates(all)).toEqual([]);
    expect(firstOccurrence(all.get("s")!)).toBeUndefined();
    expect(all.has("s")).toBe(true);
  });
  test("are normalised and checked", () => {
    const except = ["2027-01-09", "2027-01-03", "2027-01-09"];
    const db = on(at(1, 1, 9), { freq: "daily", except });
    except.push("2027-01-02"); // not aliased
    expect(db.get("s")?.recurrence?.except).toEqual(["2027-01-03", "2027-01-09"]);
    const same = ["2027-01-03", "2027-01-09"];
    expect(db.update("s", { recurrence: { freq: "daily", except: same } })).toBe(false);
    expect(db.update("s", { recurrence: { freq: "daily", except: [] } })).toBe(true);
    expect(db.get("s")?.recurrence).toEqual({ freq: "daily" });
    for (const date of ["2027-02-30", "2027-1-3", "2027-01-03T09:00", ""]) {
      expect(() => db.update("s", { recurrence: { freq: "daily", except: [date] } })).toThrow(
        RangeError,
      );
    }
  });
  test("skipOccurrences gives one change per series, adding to those skipped", () => {
    const db = on(at(1, 1, 9), { freq: "daily", until: at(1, 5), except: ["2027-01-02"] });
    db.upsert({ id: "p", start: at(1, 1), end: at(1, 2), allDay: true, color: "red" });
    expect(skip(db, "s@2027-01-04", "p", "s@2027-01-03")).toHaveLength(1);
    expect(db.get("s")?.recurrence?.except).toEqual(["2027-01-02", "2027-01-03", "2027-01-04"]);
    expect(ids(db.getEvents(at(1, 1), at(2, 1)))).toEqual(["p", "s@2027-01-01", "s@2027-01-05"]);
  });
  test("move by days with a daily or weekly series, and stay when only the time changes", () => {
    const db = on(at(1, 4, 9), { freq: "weekly", byDay: ["mo", "we"], until: at(1, 20) });
    skip(db, "s@2027-01-11");
    move(db, "s@2027-01-06", at(1, 6, 15));
    expect(dates(db)).toEqual(["2027-01-04", "2027-01-06", "2027-01-13", "2027-01-18", "2027-01-20"]);
    move(db, "s@2027-01-06", at(1, 7, 15));
    expect(dates(db)).toEqual(["2027-01-05", "2027-01-07", "2027-01-14", "2027-01-19", "2027-01-21"]);
  });
  test("move by month with a monthly series", () => {
    const db = on(at(1, 15, 9), { freq: "monthly", until: at(5, 15) });
    skip(db, "s@2027-03-15");
    move(db, "s@2027-02-15", at(3, 2, 9));
    expect(dates(db)).toEqual(["2027-02-02", "2027-03-02", "2027-05-02", "2027-06-02"]);
    const nth = on(at(1, 12, 9), { freq: "monthly", by: "weekday", until: at(4, 13) });
    skip(nth, "s@2027-03-09");
    move(nth, "s@2027-02-09", at(2, 18, 9));
    expect(dates(nth)).toEqual(["2027-01-21", "2027-02-18", "2027-04-15"]);
  });
  test("moving by month drops dates that skipped nothing, or have no new day", () => {
    const db = on(at(1, 15, 9), {
      freq: "monthly", until: at(5, 15), except: ["2027-02-15", "2027-03-10"],
    });
    move(db, "s@2027-01-15", at(1, 31, 9));
    expect(db.get("s")?.recurrence?.except).toBeUndefined();
    expect(dates(db)).toEqual(["2027-01-31", "2027-03-31", "2027-05-31"]);
  });
});

describe("changed occurrences", () => {
  const ref = (date: string): SeriesRef => ({ id: "s", date });
  const late = (d: number, hour = 11): CalendarEventConstructorProps => ({
    series: ref(`2027-01-0${d}`),
    title: "Late",
    start: at(1, d, hour),
    end: at(1, d, hour + 1),
    allDay: false,
    color: "blue",
  });
  const week = (db: EventDB) =>
    db.getEvents(at(1, 1), at(1, 8)).map((e) => `${e.start.getDate()}/${e.start.getHours()} ${e.title}`);
  const change = (db: EventDB, id: string, patch: object) => {
    const { source, series } = db.get(id)!;
    return { id, source, series, patch };
  };
  const all = (db: EventDB, id: string, patch: object) =>
    db.batch(() => {
      for (const c of wholeSeriesChanges(db, [change(db, id, patch)])) db.update(c.id, c.patch);
    });
  const only = (db: EventDB, id: string, patch: object) =>
    db.upsert(changeOccurrences(db, [change(db, id, patch)]));
  const until = at(1, 4);
  const short = () => setup({ recurrence: { freq: "daily", until } });

  test("replaces one occurrence, wherever it moves", () => {
    const db = short();
    only(db, "s@2027-01-02", { start: at(1, 6, 11), end: at(1, 6, 12), title: "Late" });
    expect(week(db)).toEqual(["1/9 Standup", "3/9 Standup", "4/9 Standup", "6/11 Late"]);
    expect(db.get("s@2027-01-02")).toMatchObject({ title: "Late", series: ref("2027-01-02") });
    expect(db.update("s@2027-01-02", { title: "Later" })).toBe(true);
    expect(week(db)[3]).toBe("6/11 Later");
    db.delete("s@2027-01-02");
    expect(week(db)).toEqual(["1/9 Standup", "2/9 Standup", "3/9 Standup", "4/9 Standup"]);
  });
  test("ticks one task alone", () => {
    const db = setup({ done: false });
    only(db, "s@2027-01-02", { done: true });
    expect(db.getEvents(at(1, 1), at(1, 4)).map((event) => event.done)).toEqual([false, true, false]);
  });
  test("changeOccurrences passes other events through, patched", () => {
    const db = short();
    db.upsert({ id: "p", start: at(1, 1), end: at(1, 2), allDay: true, color: "red" });
    only(db, "p", { title: "x", color: undefined });
    expect(db.get("p")).toMatchObject({ title: "x", color: "red" });
    expect(db.size).toBe(2);
  });
  test("is hidden without its series, in whichever order they are written", () => {
    const db = new EventDB();
    db.upsert(late(2));
    expect(db.has("s@2027-01-02")).toBe(false);
    expect(week(db)).toEqual([]);
    db.upsert(short().get("s")!);
    expect(week(db)).toEqual(["1/9 Standup", "2/11 Late", "3/9 Standup", "4/9 Standup"]);
    db.delete("s");
    expect(db.size).toBe(0);
  });
  test("is hidden while its date isn't in the series", () => {
    const db = short();
    db.upsert(late(3));
    db.update("s", { recurrence: { freq: "daily", until: at(1, 2) } });
    expect(week(db)).toEqual(["1/9 Standup", "2/9 Standup"]);
    db.update("s", { recurrence: { freq: "daily", until } });
    expect(week(db)[2]).toBe("3/11 Late");
    for (const { id, patch } of skipOccurrences(db, [db.get("s@2027-01-03")!])) db.update(id, patch);
    expect(week(db)).toEqual(["1/9 Standup", "2/9 Standup", "4/9 Standup"]);
  });
  test("notifies of every span it may show or hide", () => {
    const db = short();
    const spans: EventDBChange[] = [];
    db.subscribe((c) => spans.push(c));
    const covers = (date: Date) => {
      const { ranges } = spans.pop()!;
      return ranges.some(([from, to]) => from <= date.valueOf() && date.valueOf() < to);
    };
    const outside = { ...late(2), start: at(1, 20, 9), end: at(1, 20, 10) };
    db.upsert(outside);
    expect(covers(at(1, 2, 9))).toBe(true);
    db.delete("s@2027-01-02");
    expect(covers(at(1, 2, 9))).toBe(true);
    db.upsert(outside);
    db.update("s", { recurrence: { freq: "daily", until: at(1, 1) } });
    expect(covers(at(1, 20, 9))).toBe(true);
    db.update("s", { recurrence: { freq: "daily", until } });
    db.delete("s");
    expect(covers(at(1, 20, 9))).toBe(true);
  });
  test("replaying it notifies nobody", () => {
    const db = short();
    db.upsert(late(2));
    const changes: EventDBChange[] = [];
    db.subscribe((c) => changes.push(c));
    db.upsert([db.get("s")!.toJSON(), late(2), db.get("s@2027-01-02")!.toJSON()]);
    expect(changes).toEqual([]);
  });
  test("rejects a wrong id, date, recurrence or series", () => {
    const db = short();
    const bad = [
      { ...late(2), id: "x" },
      { ...late(2), series: ref("2027-02-30") },
      { ...late(2), recurrence: { freq: "daily" as const } },
    ];
    for (const props of bad) expect(() => db.upsert(props)).toThrow(RangeError);
    db.upsert([late(2), { ...late(2), series: undefined, id: "p" }]);
    expect(() => db.update("s@2027-01-02", { recurrence: { freq: "daily" } })).toThrow(RangeError);
    expect(() => db.update("p", { series: ref("2027-01-03") })).toThrow(RangeError);
  });
  test("moving the series takes neighbouring ones along, both ways", () => {
    const db = short();
    db.upsert([late(2), late(3, 13)]);
    all(db, "s@2027-01-01", { start: at(1, 2, 10), end: at(1, 2, 10, 30) });
    expect(week(db)).toEqual(["2/10 Standup", "3/11 Late", "4/13 Late", "5/10 Standup"]);
    all(db, "s@2027-01-02", { start: at(1, 1, 10), end: at(1, 1, 10, 30) });
    expect(week(db)).toEqual(["1/10 Standup", "2/11 Late", "3/13 Late", "4/10 Standup"]);
    expect(db.size).toBe(3);
  });
  test("one still at its occurrence's time follows a new time", () => {
    const db = short();
    only(db, "s@2027-01-02", { title: "Renamed" });
    all(db, "s@2027-01-01", { start: at(1, 1, 10), end: at(1, 1, 11) });
    expect(week(db)[1]).toBe("2/10 Renamed");
    expect(db.get("s@2027-01-02")?.end).toEqual(at(1, 2, 11));
  });
  test("moving the whole series by a changed one puts it where that was dropped", () => {
    const db = short();
    db.upsert({ ...late(2), start: at(1, 3, 11), end: at(1, 3, 12) });
    all(db, "s@2027-01-02", { start: at(1, 3, 12), end: at(1, 3, 13) });
    expect(week(db)).toEqual(["2/12 Standup", "3/12 Late", "4/12 Standup", "5/12 Standup"]);
    expect(db.get("s")?.end).toEqual(at(1, 2, 13));
  });
  test("other fields apply to changed ones too, without moving them", () => {
    const db = setup({ done: false, recurrence: { freq: "daily", until } });
    db.upsert({ ...late(2), done: false });
    all(db, "s@2027-01-02", { done: true });
    expect(db.getEvents(at(1, 1), at(1, 8)).every((event) => event.done)).toBe(true);
    expect(week(db)[1]).toBe("2/11 Late");
  });
  test("moves by month with a monthly series", () => {
    const db = setup({ start: at(1, 15, 9), end: at(1, 15, 10), recurrence: { freq: "monthly" } });
    only(db, "s@2027-02-15", { start: at(2, 16, 14), end: at(2, 16, 15) });
    only(db, "s@2027-03-15", { title: "March" });
    all(db, "s@2027-01-15", { start: at(1, 20, 9), end: at(1, 20, 10) });
    expect(db.getEvents(at(1, 1), at(4, 1)).map((event) => [event.id, event.start])).toEqual([
      ["s@2027-01-20", at(1, 20, 9)],
      ["s@2027-02-20", at(2, 21, 14)],
      ["s@2027-03-20", at(3, 20, 9)],
    ]);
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
    const recurrence = { freq: "hourly" } as never;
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
    const cal = { db, timeFocus: { clear() {} } } as unknown as PrimaveraCal;
    const selection = new EventSelection(cal);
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
  test("drops an occurrence that is skipped", () => {
    const db = setup();
    const selection = select(db, ["s@2027-01-02", "s@2027-01-03"]);
    db.update("s", { recurrence: { freq: "daily", except: ["2027-01-02"] } });
    expect([...selection.ids]).toEqual(["s@2027-01-03"]);
  });
  test("keeps an occurrence when it is changed or changed back", () => {
    const db = setup();
    const selection = select(db, ["s@2027-01-02"]);
    db.upsert({ ...db.get("s@2027-01-02")!.toJSON(), title: "x" });
    db.delete("s@2027-01-02");
    expect([...selection.ids]).toEqual(["s@2027-01-02"]);
  });
  test("follows an event that becomes a series", () => {
    const db = setup({ recurrence: undefined });
    const selection = select(db, ["s"]);
    db.update("s", { recurrence: { freq: "daily" } });
    expect([...selection.ids]).toEqual(["s@2027-01-01"]);
  });
});
