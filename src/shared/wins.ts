/** An achievement worth celebrating together. */
export type WinDetail = { steps: number; streak: number } | { workouts: number } | { lift: string; kg: number };
export type WinKind = "steps" | "gym" | "lift";
export type Win = {
  id: string;
  mine: boolean;
  name: string;
  kind: WinKind;
  date: string;
  detail: WinDetail;
  /** What the other person said, and the answer. */
  cheer: string | null;
  thanks: string | null;
};
export type WinsData = { wins: Win[]; partner: string | null };

/** How long an achievement waits to be celebrated. */
export const WIN_DAYS = 7;

export const CHEERS: Record<WinKind, string[]> = {
  steps: ["Didžiuojuosi tavim", "Kojos iš plieno", "Vakarienę gaminu aš", "Pikis ploja"],
  gym: ["Didžiuojuosi tavim", "Kokia jėga!", "Vakarienę gaminu aš", "Pikis ploja"],
  lift: ["Didžiuojuosi tavim", "Kokia jėga!", "Masažas už mane", "Pikis ploja"],
};
export const THANKS = ["Ačiū!", "Einam kartu rytoj?", "Myliu tave"];

/** Lithuanian has three forms: 1 žingsnis, 2 žingsniai, 10 žingsnių. */
export function plural(n: number, one: string, few: string, many: string) {
  const tens = n % 100;
  if (n % 10 === 0 || (tens > 10 && tens < 20)) return many;
  return n % 10 === 1 ? one : few;
}
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
export const stepsText = (n: number) => `${grouped(n)} ${plural(n, "žingsnis", "žingsniai", "žingsnių")}`;
export const streakText = (n: number) => `${n} ${plural(n, "diena", "dienos", "dienų")} iš eilės`;

/** A short title and a line of detail. */
export function winText({ detail: d }: { detail: WinDetail }): [string, string] {
  if ("steps" in d) return d.streak > 1 && d.streak % 5 === 0 ? [streakText(d.streak), stepsText(d.steps)] : [stepsText(d.steps), d.streak > 1 ? streakText(d.streak) : "Dienos tikslas pasiektas"];
  if ("workouts" in d) return ["Savaitės treniruotės atliktos", `${d.workouts} ${plural(d.workouts, "treniruotė", "treniruotės", "treniruočių")} per savaitę`];
  return ["Naujas rekordas", `${d.lift}, ${String(d.kg).replace(".", ",")} kg`];
}
