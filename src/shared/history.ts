import { addDays, weekStart } from "./dates.ts";
import type { StepDays } from "./types.ts";

export type View = "week" | "month" | "year";
export type Span = { from: string; to: string };

/** First day of the month that is `n` months after the month of `date`. */
function monthStart(date: string, n = 0) {
  const d = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
const monthSpan = (start: string): Span => ({ from: start, to: addDays(monthStart(start, 1), -1) });

/** The week, month or year that is `back` steps before today's, with one bar per day, or per month in a year. */
export function periodOf(view: View, back: number, today: string): Span & { bars: Span[] } {
  if (view === "year") {
    const january = `${Number(today.slice(0, 4)) - back}-01-01`;
    const bars = Array.from({ length: 12 }, (_, i) => monthSpan(monthStart(january, i)));
    return { from: january, to: bars[11].to, bars };
  }
  const from = view === "week" ? addDays(weekStart(today), -7 * back) : monthStart(today, -back);
  const to = view === "week" ? addDays(from, 6) : monthSpan(from).to;
  const bars: Span[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) bars.push({ from: d, to: d });
  return { from, to, bars };
}

/** Weeks of the month, Monday to Sunday. A week belongs to the month that has most of it. */
export function weeksOf(month: Span): Span[] {
  const weeks: Span[] = [];
  for (let d = weekStart(month.from); d <= month.to; d = addDays(d, 7)) {
    const middle = addDays(d, 3);
    if (middle >= month.from && middle <= month.to) weeks.push({ from: d, to: addDays(d, 6) });
  }
  return weeks;
}

/** Average of the days that have steps. Today isn't over yet, so it counts only when there is nothing else. */
export function average(days: StepDays, from: string, to: string, today: string, digits = 0): number | null {
  const dates = Object.keys(days).filter((d) => d >= from && d <= to);
  const done = dates.filter((d) => d !== today);
  const use = done.length ? done : dates;
  const unit = 10 ** digits;
  return use.length ? Math.round((use.reduce((sum, d) => sum + days[d], 0) / use.length) * unit) / unit : null;
}

/**
 * The weigh-in that stands for its week: the first one, which is Monday's for someone who weighs on Mondays.
 * Weighing more often shows up in the daily view without moving the weekly line.
 */
export function weekly<T extends { date: string }>(list: T[]): T[] {
  const firsts = new Map<string, T>();
  for (const x of [...list].sort((a, b) => a.date.localeCompare(b.date))) if (!firsts.has(weekStart(x.date))) firsts.set(weekStart(x.date), x);
  return [...firsts.values()];
}
