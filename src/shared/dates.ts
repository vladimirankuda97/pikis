/** The first day Pikis counts. Phones may send older days, but they are neither kept nor shown. */
export const START = "2026-12-01";

export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Monday of the week that holds this date. */
export const weekStart = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
