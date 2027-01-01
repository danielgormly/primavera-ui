import {
  checkSeriesStart,
  copyRecurrence,
  copySeriesRef,
  occurrenceId,
  type Recurrence,
  type SeriesRef,
} from "./recurrence";

export interface CalendarEventConstructorProps {
  id?: string;
  // Which calendar/backend the event belongs to (e.g. a Loro doc, a Google calendar).
  // Ids must still be unique across the whole EventDB; adapters should namespace them.
  source?: string;
  title?: string;
  start?: Date;
  end?: Date;
  allDay: boolean;
  color: string;
  // Set (true or false) makes the event a task with a checkbox; undefined is a regular event
  done?: boolean;
  // Makes the event a series; start and end are those of its first occurrence
  recurrence?: Recurrence;
  // Makes the event a changed occurrence: it replaces the one its series has on `series.date`.
  // Its id is always the occurrence's, `<series id>@<date>`, and may be left out.
  series?: SeriesRef;
}

let idx = 0; // TODO: better id func

// Fields that can be patched via EventDB.update. Patching `series` is for changed occurrences
// only, and moves one to another date of its series, which changes its id.
export type CalendarEventPatch = Partial<
  Omit<CalendarEventConstructorProps, "id">
>;

export class CalendarEvent {
  id: string;
  source?: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  color: string;
  done?: boolean;
  recurrence?: Recurrence;
  // Set on occurrences of a series. The db derives them, and only stores changed ones.
  series?: SeriesRef;
  constructor(props: CalendarEventConstructorProps) {
    this.series = copySeriesRef(props);
    // TODO: better id func
    this.id = props.id || (this.series ? occurrenceId(this.series) : (idx++).toString());
    this.source = props.source;
    this.title = props.title || "";
    this.start = props.start || new Date();
    this.color = props.color;
    this.allDay = props.allDay;
    this.done = props.done;
    this.recurrence = copyRecurrence(props.recurrence);
    checkSeriesStart(this.recurrence, this.start);
    this.end =
      props.end ||
      new Date(new Date().setMinutes(new Date().getMinutes() + 15));
  }
  toJSON() {
    return {
      id: this.id,
      source: this.source,
      title: this.title,
      start: this.start,
      end: this.end,
      allDay: this.allDay,
      color: this.color,
      done: this.done,
      recurrence: this.recurrence,
      series: this.series,
    };
  }
  transfer() {
    return {
      id: this.id,
      title: this.title,
      start: this.start.valueOf(),
      end: this.end.valueOf(),
      color: this.color,
    };
  }
}
