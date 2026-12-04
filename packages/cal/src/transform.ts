import { PrimaveraCal } from "./cal";
import { HOUR_PX } from "./css";
import { getStartOfWeekUTC, getDateArray, DayRange, utcZeroDate } from "./time";

const startOfWeekUTC = getStartOfWeekUTC(new Date());

// Clipspace and day/time to x/y transform concerns
export class CalendarTransform {
  cal: PrimaveraCal;
  // Start dimensions
  hourPx = HOUR_PX; // 1 hour grid height, see css.ts
  dayPx = 100; // 1 day grid width
  margin = 10;
  timeColWidth = 50;
  // End dimensions
  offset = [0, 0]; // Scroll offset
  daysVisible = 14; // qty. days to fit into view space
  originDate: number = 0; // day at x = 0
  scrollChildWidth = 0;
  // Cached items that depend on offset/dayPx
  range: DayRange = new DayRange(new Date(startOfWeekUTC), 10).buffer(2); // range in view
  dates: Date[] = []; // TODO: Should be more of a cache based on range!
  constructor(cal: PrimaveraCal) {
    this.cal = cal;
  }

  // Origin date is the date at x=0: today's column (local date as a UTC midnight key) minus
  // the days that fit between it & 0
  calcOriginDate() {
    return (
      utcZeroDate(new Date()).valueOf() -
      Math.floor((0.5 * this.scrollChildWidth) / this.dayPx) * 864e5
    );
  }
  getNearestDay() {
    return Math.round((this.offset[0] + this.timeColWidth) / this.dayPx);
  }

  // called on resize
  refitCal(viewWidth: number) {
    this.dayPx = viewWidth / this.daysVisible;
    this.scrollChildWidth = this.dayPx * 365 * 10;
  }

  // called each frame
  updateClipspace() {
    const start = this.offset[0] - (this.offset[0] % this.dayPx); // nearest start
    const startDayInt = start / this.dayPx - 5;
    const startDayVal = this.originDate + startDayInt * 864e5;
    this.dates = getDateArray(startDayVal, this.daysVisible + 10);
    this.range = new DayRange(this.dates[0], this.daysVisible + 10);
  }

  timeToY(date: Date) {
    const hours = date.getHours() * this.hourPx;
    const min = (date.getMinutes() * this.hourPx) / 60;
    return hours + min;
  }
  // TODO: Expects UTC date (validate?)
  dateToX(date: number) {
    const normalisedDate = new Date(date);
    const delta = (normalisedDate.valueOf() - this.originDate) / 864e5;
    return delta * this.dayPx;
  }
}
