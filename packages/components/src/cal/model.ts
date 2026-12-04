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
}

export interface EventSignalProps {
  id: string;
  title: string;
  start: Date;
  end: Date;
}

let idx = 0; // TODO: better id func

// Fields that can be patched via EventDB.update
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
  constructor(props: CalendarEventConstructorProps) {
    this.id = props.id || (idx++).toString(); // TODO: better id func
    this.source = props.source;
    this.title = props.title || "";
    this.start = props.start || new Date();
    this.color = props.color;
    this.allDay = props.allDay;
    this.end =
      props.end ||
      new Date(new Date().setMinutes(new Date().getMinutes() + 15));
  }
  serialise(): any | undefined {
    return undefined;
  }
  toJSON() {
    return {
      ...(this.serialise && this.serialise()),
      id: this.id,
      source: this.source,
      title: this.title,
      start: this.start,
      end: this.end,
      allDay: this.allDay,
      color: this.color,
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
