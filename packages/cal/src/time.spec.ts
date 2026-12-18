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
