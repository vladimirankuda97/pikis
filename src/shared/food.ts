import type { Receipt } from "./types.ts";

/** Order of the list in the app. Only food counts towards the food budget. */
export const CATEGORIES = {
  meat: { name: "Mėsa ir žuvis", food: true },
  dairy: { name: "Pienas, sūris, kiaušiniai", food: true },
  veg: { name: "Daržovės ir vaisiai", food: true },
  bread: { name: "Duona, kruopos, makaronai", food: true },
  pantry: { name: "Prieskoniai ir padažai", food: true },
  ready: { name: "Paruoštas maistas", food: true },
  sweets: { name: "Saldumynai ir užkandžiai", food: true },
  drinks: { name: "Gėrimai ir kava", food: true },
  alcohol: { name: "Alkoholis", food: true },
  out: { name: "Kavinės ir restoranai", food: true },
  other: { name: "Kitas maistas", food: true },
  pet: { name: "Pikučiui", food: false },
  home: { name: "Ne maistas", food: false },
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_IDS = Object.keys(CATEGORIES) as [Category, ...Category[]];

export const total = (items: { cents: number }[]) => items.reduce((sum, i) => sum + i.cents, 0);

/** `key` finds what belongs to the line again. */
type Sum = { key: string; name: string; cents: number; times: number };
function group<T>(list: T[], key: (x: T) => string, name: (x: T) => string, cents: (x: T) => number): Sum[] {
  const sums = new Map<string, Sum>();
  for (const x of list) {
    const s = sums.get(key(x)) ?? { key: key(x), name: name(x), cents: 0, times: 0 };
    s.cents += cents(x);
    s.times++;
    sums.set(key(x), s);
  }
  return [...sums.values()].sort((a, b) => b.cents - a.cents);
}

export const plain = (s: string) => s.trim().toLocaleLowerCase("lt");

/** Every bought thing with where and when, newest first. */
export type Bought = { name: string; cents: number; shop: string; date: string; category: Category; receipt: Receipt };
export const bought = (receipts: Receipt[]): Bought[] =>
  receipts.flatMap((r) => r.items.map((i) => ({ ...i, shop: r.shop, date: r.date, receipt: r }))).sort((a, b) => b.date.localeCompare(a.date));

/** Where the money went. Shops and products are about food too, so the numbers add up with the budget. */
export function summarize(receipts: Receipt[]) {
  const food = receipts.map((r) => ({ shop: r.shop, items: r.items.filter((i) => CATEGORIES[i.category].food) }));
  const items = receipts.flatMap((r) => r.items);
  const foodItems = food.flatMap((r) => r.items);
  return {
    spent: total(foodItems),
    notFood: total(items) - total(foodItems),
    categories: group(items, (i) => i.category, (i) => CATEGORIES[i.category].name, (i) => i.cents).filter((c) => c.cents > 0),
    shops: group(food.filter((r) => r.items.length), (r) => plain(r.shop), (r) => r.shop, (r) => total(r.items)),
    products: group(foodItems, (i) => plain(i.name), (i) => i.name, (i) => i.cents).filter((p) => p.cents > 0),
  };
}

/** "Virti makaronai, 200 g" or "Sultys, 1 stiklinė (apie 250 ml)": takes the amount out of the name. */
export function splitGrams(name: string): { name: string; grams: number | null } {
  const found = /\s*[,(]\s*(?:apie\s*|~\s*)?(\d{1,4})\s*(?:g|ml)\b\.?\)?/i.exec(name);
  const rest = found ? (name.slice(0, found.index) + name.slice(found.index + found[0].length)).trim() : "";
  return found && rest && Number(found[1]) > 0 ? { name: rest, grams: Number(found[1]) } : { name, grams: null };
}
