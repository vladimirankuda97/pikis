export type WeightPoint = { date: string; kg: number };

const time = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Average of the week up to each entry, which hides normal daily ups and downs. */
export function weeklyAverage(points: WeightPoint[]): WeightPoint[] {
  return points.map(({ date }) => {
    const near = points.filter((p) => time(p.date) <= time(date) && time(p.date) > time(date) - 7 * 864e5);
    return { date, kg: near.reduce((sum, p) => sum + p.kg, 0) / near.length };
  });
}

/** Change of the weekly average over the last `days`, or null when there's too little to compare. */
export function change(points: WeightPoint[], days: number): number | null {
  const last = points.at(-1);
  if (!last) return null;
  const recent = weeklyAverage(points).filter((p) => time(p.date) >= time(last.date) - days * 864e5);
  if (recent.length < 2 || time(last.date) - time(recent[0].date) < 7 * 864e5) return null;
  return Math.round((recent.at(-1)!.kg - recent[0].kg) * 10) / 10;
}
