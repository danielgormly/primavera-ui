import { describe, test } from "vitest";
import { localZeroDate, validateUTCMidnight } from "./time";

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
