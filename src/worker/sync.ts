import type { Context } from "hono";
import { type AppEnv, isDate, sha256 } from "./util.ts";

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

export async function receiveSteps(c: Context<AppEnv>) {
  // Only the key itself matters, so "Bearer" may be missing, doubled or pasted together with the header's name.
  const header = c.req.header("Authorization")?.trim() ?? "";
  if (!header) return c.json({ error: "Nėra rakto. Prie Headers pridėk Authorization." }, 401);
  const key = /(?:^|[^\w-])([\w-]{43})(?![\w-])/.exec(header)?.[1];
  if (!key) return c.json({ error: "Raktas nukopijuotas ne visas. Pikyje paspausk Kopijuoti ir įklijuok iš naujo." }, 401);
  const owner = await c.env.DB.prepare("SELECT user_id FROM sync_keys WHERE hash = ?").bind(await sha256(key)).first<{ user_id: string }>();
  if (!owner) return c.json({ error: "Raktas nebegalioja. Pikyje sukurk naują." }, 401);

  const days = readDays(await c.req.json().catch(() => null));
  if (!days) return c.json({ error: "Nesuprantu šių duomenų. Patikrink nustatymus pagal instrukciją." }, 422);

  // Phones resend the last days, sometimes late and out of order, so a day only ever goes up.
  // A number typed by hand can still correct it.
  const now = Date.now();
  // One statement for all days: the free plan allows only 50 queries per request.
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE sync_keys SET last_at = ? WHERE user_id = ?").bind(now, owner.user_id),
    c.env.DB.prepare(
      `INSERT INTO steps (user_id, date, count, updated_at)
       SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.count'), ? FROM json_each(?) WHERE true
       ON CONFLICT DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at WHERE excluded.count > steps.count`,
    ).bind(owner.user_id, now, JSON.stringify(days)),
  ]);
  return c.json({ ok: true, days: days.length });
}
