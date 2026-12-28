import type { Context } from "hono";
import { START } from "../shared/dates.ts";
import { type AppEnv, isDate, sha256 } from "./util.ts";
import { afterSteps } from "./wins.ts";

type Day = { date: string; count: number };
const MAX_STEPS = 100_000;

/** Shortcuts writes numbers the way the phone's language does: 8240.5, 8240,5, 8,240 or 8 240. */
export function parseCount(text: string): number | null {
  const t = text.replace(/[^\d.,]/g, "");
  if (!t) return null;
  const grouped = /^\d{1,3}([.,]\d{3})+$/.test(t) ? Number(t.replace(/[.,]/g, "")) : null;
  const n = grouped !== null && grouped <= MAX_STEPS ? grouped : Number(t.replace(/[.,](?=.*[.,])/g, "").replace(",", "."));
  const whole = Math.round(n);
  return Number.isFinite(whole) && whole >= 0 && whole <= MAX_STEPS ? whole : null;
}

const lines = (v: unknown) => String(v ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

/**
 * Two senders are understood:
 * - iPhone Shortcut: { dates: "2027-01-02T00:00:00+02:00\n...", steps: "8240\n..." }
 * - Android, Life Dashboard Companion: { daily_totals: [{ date: "2027-01-02", steps: 8240 }] }
 * Returns null when the message makes no sense, and an empty list when there is simply nothing in it.
 */
export function readDays(body: unknown): Day[] | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  let days: { date: string; count: number | null }[];
  if ("weights" in b) {
    return []; // The iPhone sends weight in a message of its own.
  }
  if ("dates" in b) {
    const dates = lines(b.dates);
    const counts = lines(b.steps);
    if (dates.length !== counts.length) return null;
    days = dates.map((d, i) => ({ date: d.slice(0, 10), count: parseCount(counts[i]) }));
  } else if (Array.isArray(b.daily_totals)) {
    days = b.daily_totals
      .filter((d) => d && typeof d === "object" && typeof d.steps === "number")
      .map((d) => ({ date: String(d.date), count: Math.round(d.steps) }));
  } else {
    // Test pings, and Life Dashboard messages without totals.
    return b.test === true || typeof b.source === "string" ? [] : null;
  }
  if (days.length > 400) return null;
  const good = days.filter((d): d is Day => isDate(d.date) && d.count !== null && d.count >= 0 && d.count <= MAX_STEPS);
  return good.length === days.length ? good : null;
}

/** The day it is in the phone's time zone. */
function localDay(time: unknown, zone: unknown) {
  const at = new Date(String(time));
  if (Number.isNaN(at.getTime())) return "";
  try {
    return at.toLocaleDateString("sv-SE", { timeZone: String(zone) });
  } catch {
    return at.toLocaleDateString("sv-SE", { timeZone: "Europe/Vilnius" });
  }
}

/**
 * The last weight of each day, from either sender:
 * - iPhone Shortcut: { dates: "2027-01-02T07:10:00+02:00\n...", weights: "61,5\n..." }
 * - Life Dashboard: { timezone: "Europe/Vilnius", weight: [{ kilograms: 82.4, time: "2027-01-02T05:10:00Z" }] }
 */
export function readWeights(body: unknown): { date: string; kg: number }[] | null {
  if (!body || typeof body !== "object") return [];
  const b = body as Record<string, unknown>;
  let all: { time: number; date: string; kg: number }[] = [];
  if ("weights" in b) {
    const dates = lines(b.dates);
    const kgs = lines(b.weights);
    if (dates.length !== kgs.length) return null;
    all = dates.map((d, i) => ({ time: Date.parse(d), date: d.slice(0, 10), kg: Number(kgs[i].replace(/[^\d.,]/g, "").replace(",", ".") || "NaN") }));
    if (all.some((w) => !isDate(w.date) || !(w.kg >= 30 && w.kg <= 250))) return null;
  } else if (Array.isArray(b.weight)) {
    all = b.weight
      .filter((w) => w && typeof w === "object" && typeof w.kilograms === "number")
      .map((w) => ({ time: Date.parse(w.time), date: localDay(w.time, b.timezone), kg: w.kilograms }))
      .filter((w) => isDate(w.date) && w.kg >= 30 && w.kg <= 250);
  }
  if (all.length > 5000) return null;
  const days = new Map(all.sort((x, y) => x.time - y.time).map((w) => [w.date, Math.round(w.kg * 10) / 10]));
  return [...days].map(([date, kg]) => ({ date, kg }));
}

export async function receiveFromPhone(c: Context<AppEnv>) {
  // Only the key itself matters, so "Bearer" may be missing, doubled or pasted together with the header's name.
  const header = c.req.header("Authorization")?.trim() ?? "";
  if (!header) return c.json({ error: "Nėra rakto. Prie Headers pridėk Authorization." }, 401);
  const key = /(?:^|[^\w-])([\w-]{43})(?![\w-])/.exec(header)?.[1];
  if (!key) return c.json({ error: "Raktas nukopijuotas ne visas. Pikyje paspausk Kopijuoti ir įklijuok iš naujo." }, 401);
  const owner = await c.env.DB.prepare("SELECT k.user_id, g.weight_mode FROM sync_keys k JOIN goals g ON g.user_id = k.user_id WHERE k.hash = ?")
    .bind(await sha256(key))
    .first<{ user_id: string; weight_mode: string }>();
  if (!owner) return c.json({ error: "Raktas nebegalioja. Pikyje sukurk naują." }, 401);

  const body = await c.req.json().catch(() => null);
  const allDays = readDays(body);
  const allWeights = readWeights(body);
  if (!allDays || !allWeights) return c.json({ error: "Nesuprantu šių duomenų. Patikrink nustatymus pagal instrukciją." }, 422);

  const days = allDays.filter((d) => d.date >= START);
  const weights = allWeights.filter((w) => w.date >= START);

  // The phone's newest number for a day wins, so a correction there (like a doubled source removed) reaches Pikis.
  // Only an empty day doesn't replace steps already received: phones sometimes send 0 before they have read anything.
  const now = Date.now();
  // One statement for all days: the free plan allows only 50 queries per request.
  await c.env.DB.batch([
    // "Last received" is about steps, so a message with only weight doesn't change it.
    c.env.DB.prepare("UPDATE sync_keys SET last_at = ? WHERE user_id = ? AND ?").bind(now, owner.user_id, days.length || !allWeights.length ? 1 : 0),
    c.env.DB.prepare(
      `INSERT INTO steps (user_id, date, count, updated_at)
       SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.count'), ? FROM json_each(?) WHERE true
       ON CONFLICT DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at WHERE excluded.count > 0`,
    ).bind(owner.user_id, now, JSON.stringify(days)),
  ]);
  if (days.length) await afterSteps(c, owner.user_id);
  if (!weights.length) return c.json({ ok: true, days: days.length });
  // Weight is shown to both people, so it's only kept for someone who chose to track it.
  if (owner.weight_mode === "none") return c.json({ ok: true, days: days.length, weights: 0, note: "Svoris neįrašytas, nes Tiksluose pasirinkta Nesekti." });
  await c.env.DB.prepare(
    `INSERT INTO body (user_id, date, kg, phone_kg)
     SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.kg'), json_extract(value, '$.kg') FROM json_each(?) WHERE true
     ON CONFLICT DO UPDATE SET kg = excluded.kg, phone_kg = excluded.phone_kg WHERE body.phone_kg IS NOT excluded.phone_kg`,
  )
    .bind(owner.user_id, JSON.stringify(weights))
    .run();
  return c.json({ ok: true, days: days.length, weights: weights.length });
}
