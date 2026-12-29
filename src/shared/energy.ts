import type { Effort, Goals, Intensity, Macros, Profile } from "./types.ts";

const five = (n: number) => Math.round(n / 5) * 5;

/**
 * Daily grams that together make the calorie guide:
 * - protein: 1.6 g per kg, the middle of the usual 1.4-2 g for people who train or lose weight
 * - fat: on the low side, a quarter of the calories (20-35% is recommended), but at least 0.6 g per kg
 * - fiber: 25 g, what EFSA recommends for adults
 * - carbs: whatever calories remain
 * Weight above a BMI of 25 doesn't count, because extra fat doesn't need more of anything.
 */
export function macroGoals(p: Profile, kg: number, kcal: number): Macros {
  const lean = Math.min(kg, 25 * (p.height / 100) ** 2);
  const protein = five(lean * 1.6);
  const fat = five(Math.max((kcal * 0.25) / 9, lean * 0.6));
  const fiber = 25;
  return { protein, fat, fiber, carbs: Math.max(0, five((kcal - protein * 4 - fat * 9 - fiber * 2) / 4)) };
}

const round = (n: number) => Math.round(n / 10) * 10;

/** Energy the body uses at complete rest (Mifflin-St Jeor). */
export const resting = (p: Profile, kg: number, year: number) => 10 * kg + 6.25 * p.height - 5 * (year - p.born) + (p.sex === "m" ? 5 : -161);

/** Everyday sitting and pottering about already includes this many steps. */
const FREE_STEPS = 3000;

/**
 * What a workout adds on top of an ordinary hour, in kcal per kg and hour (METs minus the 1.2 already counted for the day).
 * Strength training is about 3.5 METs when easy, 5 when moderate and 6 when hard (Compendium of Physical Activities).
 */
export const INTENSITY: Record<Intensity, { name: string; net: number }> = {
  light: { name: "Lengva", net: 2.3 },
  moderate: { name: "Vidutinė", net: 3.8 },
  hard: { name: "Sunki", net: 4.8 },
};
/** A workout without its length and effort written down counts as 45 minutes, moderate. */
export const workoutKcal = (kg: number, { minutes, intensity }: Effort) => Math.round(INTENSITY[intensity ?? "moderate"].net * kg * ((minutes ?? 45) / 60));

/**
 * Estimated kcal burned in a whole day: rest × 1.2 for a day of sitting and digesting, plus walking beyond that
 * (about 0.55 kcal per kg and km), plus the workouts.
 * This is the middle of the estimate, and people often differ from it by 10%.
 */
export function burned(p: Profile, kg: number, year: number, steps: number, workouts: Effort[]): number {
  const km = (Math.max(0, steps - FREE_STEPS) * 0.414 * p.height) / 100_000;
  return round(resting(p, kg, year) * 1.2 + km * kg * 0.55 + workouts.reduce((sum, w) => sum + workoutKcal(kg, w), 0));
}

/** What the app shows as burned: the low end, because it's better to think it was less than more. */
export const atLeast = (kcal: number) => round(kcal * 0.9);

/**
 * Rough daily intake for the person's weight goal, or null when they have none.
 * Takes the middle estimate, not the low end, so that caution isn't counted twice. Losing is gentle: 15% less than usual, at most 500 kcal, never below what the body needs at rest,
 * and not at all for someone who is already light.
 */
export function guide(p: Profile, kg: number, year: number, usualBurn: number, mode: Goals["weightMode"]): number | null {
  if (mode === "none") return null;
  const bmi = kg / (p.height / 100) ** 2;
  if (mode === "keep" || bmi < 20) return round(usualBurn);
  return round(Math.max(usualBurn - Math.min(500, usualBurn * 0.15), resting(p, kg, year), p.sex === "m" ? 1600 : 1300));
}
