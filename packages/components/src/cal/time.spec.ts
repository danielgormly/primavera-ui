import { describe, test } from "vitest";
import { snapToGrid } from "./events/drag";
import {
  atLocalMinutes,
  getHourLabel,
  getTime,
  getTimeRange,
  gridY,
  localZeroDate,
  minutesOfDay,
  validateUTCMidnight,
} from "./time";

describe("localZeroDate", () => {
  test("date converts correctly", (t) => {
    const utcDate = new Date(Date.UTC(2006, 4, 3));
    const localDate = localZeroDate(utcDate);
    t.expect(localDate.getFullYear()).toBe(2006);
    t.expect(localDate.getHours()).toBe(0);
    t.expect(localDate.getMinutes()).toBe(0);
    t.expect(localDate.getSeconds()).toBe(0);
    t.expect(localDate.getMilliseconds()).toBe(0);
    // Same calendar date as the UTC input, in any timezone
    t.expect(localDate.getDate()).toBe(utcDate.getUTCDate());
    t.expect(localDate.getMonth()).toBe(utcDate.getUTCMonth());
  });
});

describe("localZeroDate", () => {
  test("date converts correctly", (t) => {
    const utcDate = new Date(Date.UTC(2025, 0, 31));
    const localDate = localZeroDate(utcDate);
    t.expect(localDate.getFullYear()).toBe(2025);
    t.expect(localDate.getDate()).toBe(31);
    t.expect(localDate.getMonth()).toBe(0);
    t.expect(localDate.getHours()).toBe(0);
    t.expect(localDate.getMinutes()).toBe(0);
    t.expect(localDate.getSeconds()).toBe(0);
    t.expect(localDate.getMilliseconds()).toBe(0);
    // Same calendar date as the UTC input, in any timezone
    t.expect(localDate.getDate()).toBe(utcDate.getUTCDate());
    t.expect(localDate.getMonth()).toBe(utcDate.getUTCMonth());
  });
});

describe("validateUTCMidnight", () => {
  test("validates UTC midnight correctly", (t) => {
    const validDate = new Date(Date.UTC(2023, 5, 15));
    t.expect(validateUTCMidnight(validDate)).toBe(true);
    const invalidTimeDate = new Date(Date.UTC(2023, 5, 15, 0, 30, 0));
    t.expect(() => validateUTCMidnight(invalidTimeDate)).toThrow(
      "localZeroDate expects 0:00:00 timestamp",
    );
  });
});

// Wall-clock grid maths across DST. These assertions hold in any zone, but only exercise a
// transition when run in one with DST on 2026-10-04 (e.g. TZ=Australia/Sydney: 02:00 → 03:00).
describe("wall-clock grid across DST", () => {
  const dstDay = new Date(2026, 9, 4); // local midnight
  const nextDay = new Date(2026, 9, 5).valueOf();

  test("gridY follows clock hours, not elapsed time", (t) => {
    const fiveAm = new Date(2026, 9, 4, 5).valueOf();
    t.expect(gridY(fiveAm, nextDay, 50)).toBe(250);
    t.expect(gridY(nextDay, nextDay, 50)).toBe(24 * 50); // midnight is the grid bottom
  });

  test("dragging 3 rows from 01:00 lands on 04:00", (t) => {
    const oneAm = new Date(2026, 9, 4, 1);
    const minutes = snapToGrid(minutesOfDay(oneAm), 3 * 50, 50);
    const landed = atLocalMinutes(oneAm, 0, minutes);
    t.expect(landed.getHours()).toBe(4);
    t.expect(landed.getMinutes()).toBe(0);
  });

  test("snaps on the local clock", (t) => {
    t.expect(snapToGrid(9 * 60 + 7, 0, 50)).toBe(9 * 60);
    t.expect(snapToGrid(9 * 60 + 8, 0, 50)).toBe(9 * 60 + 15);
  });

  test("negative minutes roll into the previous day", (t) => {
    const landed = atLocalMinutes(dstDay, 1, -60); // an end at 00:00 dragged up an hour
    t.expect(landed.getDate()).toBe(4);
    t.expect(landed.getHours()).toBe(23);
  });
});

describe("time formats", () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 4, h, m).valueOf();
  test("24hr", (t) => {
    t.expect(getTime(at(9, 5))).toBe("09:05");
    t.expect(getTimeRange(at(8), at(10, 30))).toBe("08:00–10:30");
    t.expect(getHourLabel(13)).toBe("13:00");
  });
  test("12hr", (t) => {
    t.expect(getTime(at(0), true)).toBe("12am");
    t.expect(getTime(at(12), true)).toBe("12pm");
    t.expect(getTime(at(14, 30), true)).toBe("2:30pm");
    t.expect(getTimeRange(at(9), at(10, 30), true)).toBe("9–10:30am");
    t.expect(getTimeRange(at(11), at(13), true)).toBe("11am–1pm");
    // A long range keeps both meridiems, even when they match
    t.expect(getTimeRange(at(9), at(9) + 864e5 + 36e5, true)).toBe("9am–10am");
    t.expect(getHourLabel(12, true)).toBe("12pm");
    t.expect(getHourLabel(24, true)).toBe("12am");
    t.expect(getHourLabel(1, true)).toBe("1am");
  });
});
