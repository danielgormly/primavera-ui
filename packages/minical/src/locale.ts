// Language, see spec.md "Language". Dates are worded by Intl from a locale; the few words
// Intl can't supply are labels the consumer passes alongside it.

export interface MiniCalLabels {
  prevMonth: string; // accessible name of the previous month button
  nextMonth: string; // accessible name of the next month button
  prevWeek: string; // the same two buttons while collapsed to a week
  nextWeek: string;
  today: string; // accessible name and tooltip of the back-to-today button
}

export const defaultLabels: MiniCalLabels = {
  prevMonth: "Previous month",
  nextMonth: "Next month",
  prevWeek: "Previous week",
  nextWeek: "Next week",
  today: "Today",
};

export type MonthFormat = "short" | "long";

// English until a locale is set, like the labels
const DEFAULT_LOCALE = "en";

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

// Two-letter weekday heading ("Mo") with the full name for assistive tech. Intl only offers
// three letters ("short") or one ("narrow"), so the short form is trimmed.
export function getWeekdayLabels(day: Date, locale = DEFAULT_LOCALE) {
  return {
    short: head(new Intl.DateTimeFormat(locale, { weekday: "short" }).format(day), 2),
    long: new Intl.DateTimeFormat(locale, { weekday: "long" }).format(day),
  };
}
