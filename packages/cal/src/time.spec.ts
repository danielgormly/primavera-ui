import { describe, expect, test } from "bun:test";
import { snapToGrid } from "./events/drag";
import {
  atLocalMinutes,
  getHourLabel,
  getTime,
  getTimeRange,
  gridY,
  localZeroDate,
  minutesOfDay,
  pasteDelta,
  shiftSpan,
  validateUTCMidnight,
} from "./time";
import { getDayLabel, getDayTitle } from "./locale";

describe("getDayLabel", () => {
  const day = new Date(Date.UTC(2026, 11, 7)); // a Monday
  test("default keeps the two-letter English heading", () => {
    expect(getDayLabel(day)).toBe("Mo 07");
  });
  test("English locales shorten the weekday in their own order", () => {
    expect(getDayLabel(day, "en-US")).toBe("Mo 07");
  });
  test("other locales use Intl's wording as is", () => {
    expect(getDayLabel(day, "ja")).toBe("07日(月)");
    expect(getDayLabel(day, "fr")).toContain("lun.");
  });
  test("reads the day key in UTC", () => {
    expect(getDayLabel(new Date(Date.UTC(2026, 0, 1)))).toBe("Th 01");
  });
});

describe("getDayTitle", () => {
  const day = new Date(Date.UTC(2026, 11, 7)); // a Monday
  test("gives the full date, month included", () => {
    expect(getDayTitle(day)).toMatch(/^Monday,? 7 December 2026$/); // comma varies by ICU version
    expect(getDayTitle(day, "fr")).toBe("lundi 7 décembre 2026");
  });
});

describe("localZeroDate", () => {
  test("date converts correctly", () => {
    const utcDate = new Date(Date.UTC(2006, 4, 3));
    const localDate = localZeroDate(utcDate);
    expect(localDate.getFullYear()).toBe(2006);
    expect(localDate.getHours()).toBe(0);
    expect(localDate.getMinutes()).toBe(0);
    expect(localDate.getSeconds()).toBe(0);
    expect(localDate.getMilliseconds()).toBe(0);
    // Same calendar date as the UTC input, in any timezone
    expect(localDate.getDate()).toBe(utcDate.getUTCDate());
    expect(localDate.getMonth()).toBe(utcDate.getUTCMonth());
  });
});

describe("localZeroDate", () => {
  test("date converts correctly", () => {
    const utcDate = new Date(Date.UTC(2025, 0, 31));
    const localDate = localZeroDate(utcDate);
    expect(localDate.getFullYear()).toBe(2025);
    expect(localDate.getDate()).toBe(31);
    expect(localDate.getMonth()).toBe(0);
    expect(localDate.getHours()).toBe(0);
    expect(localDate.getMinutes()).toBe(0);
    expect(localDate.getSeconds()).toBe(0);
    expect(localDate.getMilliseconds()).toBe(0);
    // Same calendar date as the UTC input, in any timezone
    expect(localDate.getDate()).toBe(utcDate.getUTCDate());
    expect(localDate.getMonth()).toBe(utcDate.getUTCMonth());
  });
});

describe("validateUTCMidnight", () => {
  test("validates UTC midnight correctly", () => {
    const validDate = new Date(Date.UTC(2023, 5, 15));
    expect(validateUTCMidnight(validDate)).toBe(true);
    const invalidTimeDate = new Date(Date.UTC(2023, 5, 15, 0, 30, 0));
    expect(() => validateUTCMidnight(invalidTimeDate)).toThrow(
      "localZeroDate expects 0:00:00 timestamp",
    );
  });
});

// Wall-clock grid maths across DST. These assertions hold in any zone, but only exercise a
// transition when run in one with DST on 2026-10-04 (e.g. TZ=Australia/Sydney: 02:00 → 03:00).
describe("wall-clock grid across DST", () => {
  const dstDay = new Date(2026, 9, 4); // local midnight
  const nextDay = new Date(2026, 9, 5).valueOf();

  test("gridY follows clock hours, not elapsed time", () => {
    const fiveAm = new Date(2026, 9, 4, 5).valueOf();
    expect(gridY(fiveAm, nextDay, 50)).toBe(250);
    expect(gridY(nextDay, nextDay, 50)).toBe(24 * 50); // midnight is the grid bottom
  });

  test("dragging 3 rows from 01:00 lands on 04:00", () => {
    const oneAm = new Date(2026, 9, 4, 1);
    const minutes = snapToGrid(minutesOfDay(oneAm), 3 * 50, 50);
    const landed = atLocalMinutes(oneAm, 0, minutes);
    expect(landed.getHours()).toBe(4);
    expect(landed.getMinutes()).toBe(0);
  });

  test("snaps on the local clock", () => {
    expect(snapToGrid(9 * 60 + 7, 0, 50)).toBe(9 * 60);
    expect(snapToGrid(9 * 60 + 8, 0, 50)).toBe(9 * 60 + 15);
  });

  test("negative minutes roll into the previous day", () => {
    const landed = atLocalMinutes(dstDay, 1, -60); // an end at 00:00 dragged up an hour
    expect(landed.getDate()).toBe(4);
    expect(landed.getHours()).toBe(23);
  });
});

describe("time formats", () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 4, h, m).valueOf();
  test("24hr", () => {
    expect(getTime(at(9, 5))).toBe("09:05");
    expect(getTimeRange(at(8), at(10, 30))).toBe("08:00-10:30");
    expect(getHourLabel(13)).toBe("13:00");
  });
  test("12hr", () => {
    expect(getTime(at(0), true)).toBe("12am");
    expect(getTime(at(12), true)).toBe("12pm");
    expect(getTime(at(14, 30), true)).toBe("2:30pm");
    expect(getTimeRange(at(9), at(10, 30), true)).toBe("9-10:30am");
    expect(getTimeRange(at(11), at(13), true)).toBe("11am-1pm");
    // A long range keeps both meridiems, even when they match
    expect(getTimeRange(at(9), at(9) + 864e5 + 36e5, true)).toBe("9am-10am");
    expect(getHourLabel(12, true)).toBe("12pm");
    expect(getHourLabel(24, true)).toBe("12am");
    expect(getHourLabel(1, true)).toBe("1am");
  });
});

describe("pasting", () => {
  const timed = (d: number, h: number, m: number, mins: number) => {
    const start = new Date(2026, 11, d, h, m);
    return { start, end: new Date(start.valueOf() + mins * 60_000), allDay: false };
  };
  const allDay = (d: number, days = 1) => ({
    start: new Date(2026, 11, d),
    end: new Date(2026, 11, d + days),
    allDay: true,
  });
  const paste = (spans: ReturnType<typeof timed>[], at: { date: Date; allDay: boolean }) => {
    const delta = pasteDelta(spans, at);
    return spans.map((span) => shiftSpan(span, delta));
  };
  test("the earliest event starts at the point and the rest keep their offsets", () => {
    const out = paste([timed(8, 14, 0, 30), timed(7, 9, 30, 60), timed(7, 11, 0, 45)], {
      date: new Date(2026, 11, 18, 13, 15),
      allDay: false,
    });
    expect(out[1]).toEqual({ start: new Date(2026, 11, 18, 13, 15), end: new Date(2026, 11, 18, 14, 15) });
    expect(out[2]).toEqual({ start: new Date(2026, 11, 18, 14, 45), end: new Date(2026, 11, 18, 15, 30) });
    expect(out[0]).toEqual({ start: new Date(2026, 11, 19, 17, 45), end: new Date(2026, 11, 19, 18, 15) });
  });
  test("pasting earlier in the day moves events back", () => {
    const [out] = paste([timed(7, 22, 0, 60)], { date: new Date(2026, 11, 3, 6, 0), allDay: false });
    expect(out.start).toEqual(new Date(2026, 11, 3, 6, 0));
    expect(out.end).toEqual(new Date(2026, 11, 3, 7, 0));
  });
  test("in the all-day row events move by whole days and keep their times", () => {
    const out = paste([timed(7, 9, 30, 60), allDay(8, 2)], {
      date: new Date(2026, 11, 20),
      allDay: true,
    });
    expect(out[0].start).toEqual(new Date(2026, 11, 20, 9, 30));
    expect(out[1]).toEqual({ start: new Date(2026, 11, 21), end: new Date(2026, 11, 23) });
  });
  test("all-day events stay whole days when pasted on the time grid", () => {
    const out = paste([allDay(7), timed(8, 10, 0, 60)], {
      date: new Date(2026, 11, 20, 14, 0),
      allDay: false,
    });
    expect(out[0]).toEqual({ start: new Date(2026, 11, 20), end: new Date(2026, 11, 21) });
    // The earliest timed event takes the point's time of day
    expect(out[1].start).toEqual(new Date(2026, 11, 21, 14, 0));
  });
  test("nothing copied is no shift", () => {
    expect(pasteDelta([], { date: new Date(), allDay: false })).toEqual({ days: 0, minutes: 0 });
  });
});
