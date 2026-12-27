import type { Goals, Profile } from "./types.ts";

/**
 * Daily protein in grams for someone who trains or loses weight: 1.6 g per kg, the middle of the usual 1.4-2 g.
 * Weight above a BMI of 25 doesn't count, because extra fat doesn't need more protein.
 */
export const proteinGoal = (p: Profile, kg: number) => Math.round((Math.min(kg, 25 * (p.height / 100) ** 2) * 1.6) / 5) * 5;

const round = (n: number) => Math.round(n / 10) * 10;

/** Energy the body uses at complete rest (Mifflin-St Jeor). */
export const resting = (p: Profile, kg: number, year: number) => 10 * kg + 6.25 * p.height - 5 * (year - p.born) + (p.sex === "m" ? 5 : -161);

/** Everyday sitting and pottering about already includes this many steps. */
const FREE_STEPS = 3000;

/**
 * Estimated kcal burned in a whole day: rest × 1.2 for a day of sitting and digesting, plus walking beyond that
 * (about 0.55 kcal per kg and km), plus about 45 minutes of strength training per workout.
 * This is the middle of the estimate, and people often differ from it by 10%.
 */
export function burned(p: Profile, kg: number, year: number, steps: number, workouts: number): number {
  const km = (Math.max(0, steps - FREE_STEPS) * 0.414 * p.height) / 100_000;
  return round(resting(p, kg, year) * 1.2 + km * kg * 0.55 + workouts * 2.5 * kg * 0.75);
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
