import { addDays, addMonths, format, parseISO, startOfMonth, startOfWeek, endOfMonth, endOfWeek } from "date-fns";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";

export type CalendarView = "month" | "week" | "day";

/**
 * Works out which days a calendar view shows, and the UTC range to query.
 * Calendar maths is done on plain dates ("2026-05-01") so timezones can't
 * shift a day by accident; only the final range is converted to UTC.
 */
export function calendarRange(view: CalendarView, dateStr: string | undefined, tz: string) {
  const today = formatInTimeZone(new Date(), tz, "yyyy-MM-dd");
  const anchor = parseISO(dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : today);
  let first: Date, last: Date, prev: Date, next: Date, title: string;
  if (view === "month") {
    first = startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
    last = endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 });
    prev = addMonths(anchor, -1);
    next = addMonths(anchor, 1);
    title = format(anchor, "MMMM yyyy");
  } else if (view === "week") {
    first = startOfWeek(anchor, { weekStartsOn: 1 });
    last = addDays(first, 6);
    prev = addDays(anchor, -7);
    next = addDays(anchor, 7);
    title = `${format(first, "d MMM")} – ${format(last, "d MMM yyyy")}`;
  } else {
    first = anchor;
    last = anchor;
    prev = addDays(anchor, -1);
    next = addDays(anchor, 1);
    title = format(anchor, "EEEE d MMMM yyyy");
  }
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(format(d, "yyyy-MM-dd"));
  return {
    days,
    title,
    today,
    anchor: format(anchor, "yyyy-MM-dd"),
    prev: format(prev, "yyyy-MM-dd"),
    next: format(next, "yyyy-MM-dd"),
    fromUtc: fromZonedTime(`${days[0]}T00:00`, tz),
    toUtc: fromZonedTime(`${format(addDays(last, 1), "yyyy-MM-dd")}T00:00`, tz),
  };
}
