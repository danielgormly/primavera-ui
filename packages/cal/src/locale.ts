// Language, see spec.md "Language". Dates are worded by Intl from a locale; the few words
// Intl can't supply are labels the consumer passes alongside it.

export interface CalLabels {
  allDay: string; // heading of the all-day row
  allDayEvents: string; // accessible name of that heading's expand/collapse button
  task: string; // accessible name of an untitled task's checkbox
  eventCount: (count: number) => string; // a day's count in the collapsed all-day row
}

export const defaultLabels: CalLabels = {
  allDay: "All Day",
  allDayEvents: "All day events",
  task: "Task",
  eventCount: (count) => `${count} event${count > 1 ? "s" : ""}`,
};

// Day headers looked like this ("Mo 07 Dec") before locales, and still do until one is set
const DEFAULT_DATE_LOCALE = "en-GB";

const dayFormats = new Map<string, { format: Intl.DateTimeFormat; english: boolean }>();

// Day column heading for a UTC-midnight day key, in the locale's own order and wording
// e.g. "Mo 07 Dec" (en-GB), "Mo, Dec 07" (en-US), "lun. 07 déc." (fr), "12月07日(月)" (ja)
export function getDayLabel(date: Date, locale = DEFAULT_DATE_LOCALE) {
  let entry = dayFormats.get(locale);
  if (!entry) {
    const format = new Intl.DateTimeFormat(locale, {
      weekday: "short",
      day: "2-digit",
      month: "short",
      timeZone: "UTC",
    });
    entry = { format, english: new Intl.Locale(format.resolvedOptions().locale).language === "en" };
    dayFormats.set(locale, entry);
  }
  const { format, english } = entry;
  if (!english) return format.format(date);
  // Intl has no two-letter English weekday; three letters crowd narrow columns
  return format
    .formatToParts(date)
    .map((part) => (part.type === "weekday" ? part.value.slice(0, 2) : part.value))
    .join("");
}
