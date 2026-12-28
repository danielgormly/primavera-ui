// Language, see spec.md "Language". Dates are worded by Intl from a locale; the few words
// Intl can't supply are labels the consumer passes alongside it.

export interface MiniCalLabels {
  prevMonth: string; // accessible name of the previous month button
  nextMonth: string; // accessible name of the next month button
  today: string; // accessible name and tooltip of the back-to-this-month button
  collapse: string; // accessible name and tooltip of the collapse button
  expand: string; // and of the same button while collapsed
  hasEvent: string; // accessible description of a day underlined by setEventDays()
}

export const defaultLabels: MiniCalLabels = {
  prevMonth: "Previous month",
  nextMonth: "Next month",
  today: "Today",
  collapse: "Collapse",
  expand: "Expand",
  hasEvent: "Has events",
};

export type MonthFormat = "short" | "long";

// English until a locale is set, like the labels
const DEFAULT_LOCALE = "en";
const DEFAULT_DATE_LOCALE = "en-GB";

// The first `count` graphemes of `text` (code points, so a surrogate pair isn't split)
const head = (text: string, count: number) => Array.from(text).slice(0, count).join("");

// "Nov 2026" (short) or "November 2026" (long), in the locale's own order.
// Short is three letters off Intl's short form: some locales' is four ("sept") or carries
// a period ("nov.").
export function getMonthLabel(month: Date, format: MonthFormat, locale = DEFAULT_LOCALE) {
  if (format === "long") {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);
  }
  return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" })
    .formatToParts(month)
    .map((part) => (part.type === "month" ? head(part.value.replace(/\./g, ""), 3) : part.value))
    .join("");
}

// A whole date for the collapsed header, "17 Dec 2026" (short) or "17 December 2026" (long),
// in the locale's own order. Until a locale is set the order is day first, as cal's day headings.
export function getDateLabel(date: Date, format: MonthFormat, locale = DEFAULT_DATE_LOCALE) {
  const parts = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: format,
    year: "numeric",
  }).formatToParts(date);
  if (format === "long") return parts.map((part) => part.value).join("");
  return parts
    .map((part) => (part.type === "month" ? head(part.value.replace(/\./g, ""), 3) : part.value))
    .join("");
}

// Two-letter weekday heading ("Mo") with the full name for assistive tech. Intl only offers
// three letters ("short") or one ("narrow"), so the short form is trimmed.
export function getWeekdayLabels(day: Date, locale = DEFAULT_LOCALE) {
  return {
    short: head(new Intl.DateTimeFormat(locale, { weekday: "short" }).format(day), 2),
    long: new Intl.DateTimeFormat(locale, { weekday: "long" }).format(day),
  };
}
