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

/** Fits any achievement. Nothing here depends on who is cheered, because Lithuanian adjectives would. */
const ANY = [
  "Didžiuojuosi tavim",
  "Pikis ploja",
  "Vakarienę gaminu aš",
  "Bravo!",
  "Valio!",
  "Trys valio!",
  "Oho!",
  "Fantastika!",
  "Įspūdinga!",
  "Šaunu, tęsk taip!",
  "Taip ir toliau!",
  "Pikis didžiuojasi tavimi",
  "Apkabinimas jau pakeliui",
  "Bučinys už tai",
  "Tu mane įkvepi",
  "Matau, kaip stengiesi",
  "Tu gali viską",
  "Myliu tave",
  "Kava rytoj – mano",
  "Indus šiandien plaunu aš",
  "Šiandien filmą renkiesi tu",
  "Vakaro masažas tau",
  "Pikis nusilenkia",
  "Pikis murkia tau",
  "Pikis neša tau pelę",
  "Pikis šoka iš laimės",
  "Dešimt iš dešimt",
  "Penki balai!",
  "Gražiai padirbėta",
  "Plojimai nuo sofos",
  "Šiandien tu nugalėjai",
  "Taip daro čempionai",
  "Kartu mes stiprūs",
  "Tu – mano motyvacija",
  "Švenčiam!",
  "Kokia valia!",
  "Ačiū, kad rodai pavyzdį",
  "Rytoj einam kartu",
];
export const CHEERS: Record<WinKind, string[]> = {
  steps: [
    ...ANY.slice(0, 1),
    "Kojos iš plieno",
    "Kokie kilometrai!",
    "Batai pavargo, tu – ne",
    "Telefonas vos spėja skaičiuoti",
    "Vaikštai kaip vėjas",
    "Kojų masažas tau",
    "Pikis irgi nori tokio pasivaikščiojimo",
    "Visas miestas apeitas",
    ...ANY.slice(1),
  ],
  gym: [...ANY.slice(0, 1), "Kokia jėga!", "Savaitė atidirbta", "Raumenys auga", "Sporto salė tavo", "Disciplina – tavo antras vardas", "Nugaros masažas tau", "Kiekviena treniruotė įskaityta", ...ANY.slice(1)],
  lift: [...ANY.slice(0, 1), "Kokia jėga!", "Masažas už mane", "Naujas rekordas!", "Svoriai tau – pūkas", "Stipriau nei vakar", "Štanga tavęs bijo", "Raumenys auga", ...ANY.slice(1)],
};
export const THANKS = [
  "Ačiū!",
  "Einam kartu rytoj?",
  "Myliu tave",
  "Myliu labiau",
  "Ačiū, širdele",
  "Ačiū, saulute",
  "Ačiū, kad esi",
  "Ačiū, kad palaikai",
  "Be tavęs nebūtų pavykę",
  "Kartu mes komanda",
  "Tu – mano motyvacija",
  "Dabar tavo eilė!",
  "Rytoj – tavo tikslas",
  "Pikis ir aš dėkojam",
  "Apkabinsiu vakare",
  "Bučinys tau",
  "Priimu apkabinimą",
  "Kava rytoj – mano",
  "Tai tik pradžia",
  "Kitą kartą – dar daugiau",
  "Tavo žodžiai – geriausias prizas",
  "Šypsausi iki ausų",
  "Einam pasivaikščioti kartu?",
  "Pikis murkia, aš šypsausi",
  "Nuraudau",
  "Ačiū, mano komanda",
];

/** The same few choices for a win every time it's opened, and "Kiti" shows the next few. */
export function someOf<T>(list: T[], seed: string, page: number, size = 5): T[] {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const order = list.map((x, i) => ({ x, k: ((i + 1) * 2654435761 + h) >>> 0 })).sort((a, b) => a.k - b.k).map((o) => o.x);
  const start = (page * size) % order.length;
  return [...order, ...order].slice(start, start + size);
}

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
