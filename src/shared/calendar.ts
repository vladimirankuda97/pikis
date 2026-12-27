import { addDays, weekStart } from "./dates.ts";
import type { CalendarEvent } from "./types.ts";

const lastOfMonth = (day: string) => {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};
/** The 31st, or 29 February, moves to the month's last day when the month is shorter. */
const sameDay = (day: string, dayOfMonth: string) => day.slice(8) === dayOfMonth || (day === lastOfMonth(day) && day.slice(8) < dayOfMonth);

export function isOn(e: Pick<CalendarEvent, "date" | "endDate" | "repeat">, day: string): boolean {
  if (day < e.date) return false;
  if (e.repeat === "week") return weekStart(day) === addDays(day, -((Date.parse(e.date) - Date.parse(weekStart(e.date))) / 864e5));
  if (e.repeat === "month") return sameDay(day, e.date.slice(8));
  if (e.repeat === "year") return day.slice(5, 7) === e.date.slice(5, 7) && sameDay(day, e.date.slice(8));
  return day <= (e.endDate ?? e.date);
}

/** All-day events first, then by time. */
export const eventsOn = (events: CalendarEvent[], day: string) =>
  events.filter((e) => isOn(e, day)).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title, "lt"));

/** Whole weeks, Monday to Sunday, that cover the month. */
export function monthGrid(day: string): string[] {
  const days: string[] = [];
  const last = lastOfMonth(day);
  for (let d = weekStart(`${day.slice(0, 7)}-01`); d <= last || days.length % 7; d = addDays(d, 1)) days.push(d);
  return days;
}

export function moveMonth(day: string, n: number): string {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
