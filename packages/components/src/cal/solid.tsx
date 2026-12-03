import {
  type Accessor,
  type Signal,
  createEffect,
  onCleanup,
  onSettled,
} from "solid-js";
import { PrimaveraCal } from "./cal";
import { CalendarEvent } from "./model";
import { EventDB } from "./state";
import { Theme } from "./colours";

interface CalendarProps {
  events: Signal<CalendarEvent[]>;
  theme: Accessor<Theme>;
  parentElement: HTMLElement;
  db?: EventDB;
  cal?: PrimaveraCal;
  stats?: Stats;
}

export function CalSolidWrapper(props: CalendarProps) {
  let domContainer: HTMLDivElement | undefined;
  let cal: PrimaveraCal;
  if (props.cal && props.db) {
    console.warn("CalSolidWrapper ignoring props.db as cal is provided");
  }
  if (!props.cal) {
    if (!props.db) throw new Error("DB must be provided if cal not provided");
    cal = new PrimaveraCal(props.db);
  } else {
    cal = props.cal;
  }
  onSettled(() => {
    if (domContainer) {
      if (props.stats) {
        cal.enableStats(props.stats);
      }
      cal.mount(domContainer);
    }
  });
  createEffect(
    () => props.theme(),
    (theme) => cal.changeTheme(theme),
  );
  onCleanup(() => {
    if (cal) {
      cal.cleanUp();
    }
  });
  return <div ref={domContainer} />;
}
