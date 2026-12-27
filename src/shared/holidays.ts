import { addDays, weekStart } from "./dates.ts";

/** Lithuanian public holidays, Darbo kodeksas, article 123. Checked for 2027. */
const FIXED: Record<string, string> = {
  "01-01": "Naujieji metai",
  "02-16": "Valstybės atkūrimo diena",
  "03-11": "Nepriklausomybės atkūrimo diena",
  "05-01": "Darbo diena",
  "06-24": "Joninės",
  "07-06": "Valstybės diena",
  "08-15": "Žolinė",
  "11-01": "Visų šventųjų diena",
  "11-02": "Vėlinės",
  "12-24": "Kūčios",
  "12-25": "Kalėdos",
  "12-26": "Antroji Kalėdų diena",
};

/** Easter Sunday, by the anonymous Gregorian algorithm. */
export function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

const isSunday = (day: string) => addDays(weekStart(day), 6) === day;

/** Name of the public holiday, or null on an ordinary day. */
export function holiday(day: string): string | null {
  const names = [];
  const sunday = easter(Number(day.slice(0, 4)));
  if (day === sunday) names.push("Velykos");
  if (day === addDays(sunday, 1)) names.push("Antroji Velykų diena");
  const firstSunday = isSunday(day) && Number(day.slice(8)) <= 7;
  if (firstSunday && day.slice(5, 7) === "05") names.push("Motinos diena");
  if (firstSunday && day.slice(5, 7) === "06") names.push("Tėvo diena");
  const fixed = FIXED[day.slice(5)];
  if (fixed) names.push(fixed);
  return names.join(", ") || null;
}

export const isFree = (day: string) => day >= addDays(weekStart(day), 5) || holiday(day) !== null;
