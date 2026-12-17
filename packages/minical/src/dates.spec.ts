import { describe, expect, test } from "bun:test";
import { dayStamp, daysIntoWeek, monthWeeks, parseDayStamp, shiftDate, weeksBetween } from "./dates";

describe("dayStamp", () => {
  test("pads month and day", () => {
    expect(dayStamp(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("shiftDate", () => {
  test("a month step clamps to the target month's length", () => {
    expect(dayStamp(shiftDate(new Date(2026, 0, 31), { month: 1 }))).toBe("2026-02-28");
    expect(dayStamp(shiftDate(new Date(2026, 2, 31), { month: -1 }))).toBe("2026-02-28");
  });
  test("a year step clamps a leap day", () => {
    expect(dayStamp(shiftDate(new Date(2028, 1, 29), { year: 1 }))).toBe("2029-02-28");
  });
  test("a day step crosses months and years", () => {
    expect(dayStamp(shiftDate(new Date(2026, 11, 31), { day: 1 }))).toBe("2027-01-01");
    expect(dayStamp(shiftDate(new Date(2026, 2, 1), { day: -7 }))).toBe("2026-02-22");
  });
});

describe("daysIntoWeek", () => {
  test("counts from the week's first day", () => {
    const thursday = new Date(2026, 11, 17);
    expect(daysIntoWeek(thursday, 1)).toBe(3);
    expect(daysIntoWeek(thursday, 0)).toBe(4);
    expect(daysIntoWeek(new Date(2026, 11, 20), 1)).toBe(6); // Sunday, Monday start
  });
});

describe("monthWeeks", () => {
  test("fills the first and last weeks from the months either side", () => {
    const weeks = monthWeeks(new Date(2026, 11, 17), 1, false); // Dec 2026 starts on a Tuesday
    expect(weeks.length).toBe(5);
    expect(dayStamp(weeks[0][0])).toBe("2026-11-30");
    expect(dayStamp(weeks[4][6])).toBe("2027-01-03");
  });
  test("fixedWeeks always gives six", () => {
    const weeks = monthWeeks(new Date(2026, 1, 1), 0, true); // Feb 2026: exactly four Sun–Sat weeks
    expect(monthWeeks(new Date(2026, 1, 1), 0, false).length).toBe(4);
    expect(weeks.length).toBe(6);
    expect(dayStamp(weeks[0][0])).toBe("2026-02-01");
    expect(dayStamp(weeks[5][6])).toBe("2026-03-14");
  });
  test("honours the week start", () => {
    for (const weekStart of [0, 1, 6]) {
      for (const week of monthWeeks(new Date(2026, 7, 1), weekStart, true)) {
        expect(week[0].getDay()).toBe(weekStart);
        expect(week.length).toBe(7);
      }
    }
  });
});

describe("parseDayStamp", () => {
  test("round-trips a stamp to its local midnight", () => {
    const d = parseDayStamp("2026-03-09");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 9, 0]);
    expect(dayStamp(d)).toBe("2026-03-09");
  });
});

describe("weeksBetween", () => {
  test("counts whole weeks, signed", () => {
    expect(weeksBetween(new Date(2026, 10, 30), new Date(2026, 11, 28))).toBe(4);
    expect(weeksBetween(new Date(2026, 11, 28), new Date(2026, 10, 30))).toBe(-4);
    expect(weeksBetween(new Date(2026, 0, 5), new Date(2026, 0, 5))).toBe(0);
  });
  test("holds across a year of clock changes", () => {
    expect(weeksBetween(new Date(2026, 0, 5), new Date(2027, 0, 4))).toBe(52);
  });
});
