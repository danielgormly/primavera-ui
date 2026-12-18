import { describe, expect, test } from "bun:test";
import {
  dayStamp,
  daysIntoWeek,
  monthWeeks,
  nearestEnabledDay,
  parseDayStamp,
  shiftDate,
  weeksBetween,
} from "./dates";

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

describe("nearestEnabledDay", () => {
  const d = (day: number, month = 11) => new Date(2026, month, day);
  const land = (from: Date, to: Date, off: (date: Date) => boolean, onward = true) => {
    const day = nearestEnabledDay(from, to, off, onward);
    return day && dayStamp(day);
  };
  // Enabled from the 10th to the 20th of Dec 2026
  const outsideSpan = (date: Date) => date < d(10) || date > d(20);
  const weekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;

  test("an enabled target stands", () => {
    expect(land(d(12), d(13), outsideSpan)).toBe("2026-12-13");
  });
  test("skips on past disabled days in the direction of travel", () => {
    expect(land(d(18), d(19), weekend)).toBe("2026-12-21"); // Fri -> Sat, lands on Mon
    expect(land(d(21), d(20), weekend)).toBe("2026-12-18"); // Mon -> Sun, lands on Fri
  });
  test("stops at the edge of a span", () => {
    expect(land(d(20), d(21), outsideSpan)).toBeNull();
    expect(land(d(10), d(3), outsideSpan)).toBeNull();
  });
  test("a jump past the edge lands on the edge", () => {
    expect(land(d(15), d(15, 12), outsideSpan)).toBe("2026-12-20");
    expect(land(d(15), d(15, 10), outsideSpan)).toBe("2026-12-10");
  });
  test("moves into a span from outside it", () => {
    expect(land(d(2), d(3), outsideSpan)).toBe("2026-12-10");
  });
  test("without onward, only falls back toward where it came from", () => {
    expect(land(d(17), d(14), weekend, false)).toBe("2026-12-14"); // Home: Thu -> Mon
    expect(land(d(17), d(20), weekend, false)).toBe("2026-12-18"); // End: Thu -> Sun, lands on Fri
    expect(land(d(18), d(20), weekend, false)).toBeNull(); // End from Fri
  });
});
