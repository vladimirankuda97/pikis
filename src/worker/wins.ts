import { type Context, Hono } from "hono";
import { z } from "zod";
import { addDays, weekStart } from "../shared/dates.ts";
import type { Exercise } from "../shared/types.ts";
import { CHEERS, THANKS, WIN_DAYS, type Win, type WinDetail, type WinKind, type WinsData, winText } from "../shared/wins.ts";
import { isPushService, type Note, notify, pushKey } from "./push.ts";
import type { AppEnv } from "./util.ts";

const ZONE = "Europe/Vilnius";
const here = () => new Date().toLocaleDateString("sv-SE", { timeZone: ZONE });
/** Phones also sync at night. What happened then waits in the app without a sound. */
const isNight = () => {
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: ZONE, hour: "2-digit", hourCycle: "h23" }));
  return hour >= 23 || hour < 7;
};

/** Keeps working after the answer has been sent, so nobody waits for Apple or Google. */
async function after(c: Context<AppEnv>, work: Promise<unknown>) {
  try {
    c.executionCtx.waitUntil(work);
  } catch {
    await work; // There is no execution context in tests.
  }
}

type NewWin = { kind: WinKind; date: string; detail: WinDetail };
/** Each achievement is written down, and told to the other person, only once. */
async function announce(c: Context<AppEnv>, userId: string, wins: NewWin[]) {
  if (!wins.length) return;
  const db = c.env.DB;
  const rows = wins.map((w) => ({ ...w, id: crypto.randomUUID() }));
  const saved = await db.batch(
    rows.map((w) => db.prepare("INSERT OR IGNORE INTO wins (id, user_id, kind, date, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(w.id, userId, w.kind, w.date, JSON.stringify(w.detail), Date.now())),
  );
  const fresh = rows.filter((_, i) => saved[i].meta.changes === 1);
  if (!fresh.length || isNight()) return;
  const people = (await db.prepare("SELECT id, name FROM users").all<{ id: string; name: string }>()).results;
  const other = people.find((p) => p.id !== userId);
  if (!other) return;
  await notify(c.env, other.id, new URL(c.req.url).origin, {
    title: `${people.find((p) => p.id === userId)!.name} pasiekė tikslą!`,
    body: `${fresh.map((w) => winText(w).join(", ")).join(". ")}. Švenčiam kartu?`,
    hash: `svesti/${fresh[0].id}`,
  });
}

async function findSteps(c: Context<AppEnv>, userId: string) {
  const today = here();
  const [goal, rows] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT steps FROM goals WHERE user_id = ?").bind(userId),
    c.env.DB.prepare("SELECT date, count FROM steps WHERE user_id = ? AND date BETWEEN ? AND ?").bind(userId, addDays(today, -400), today),
  ]);
  const target = (goal.results[0] as { steps: number }).steps;
  const days = new Map((rows.results as { date: string; count: number }[]).map((r) => [r.date, r.count]));
  const reached = (day: string) => (days.get(day) ?? 0) >= target;
  // Yesterday too, because a phone may send the evening only in the morning. Older days are history.
  const wins = [addDays(today, -1), today].filter(reached).map((date): NewWin => {
    let streak = 1;
    while (reached(addDays(date, -streak))) streak++;
    return { kind: "steps", date, detail: { steps: days.get(date)!, streak } };
  });
  // A number typed by mistake and then corrected isn't an achievement.
  const missed = [addDays(today, -1), today].filter((d) => !reached(d));
  if (missed.length) await c.env.DB.prepare("DELETE FROM wins WHERE user_id = ? AND kind = 'steps' AND cheer IS NULL AND date IN (SELECT value FROM json_each(?))").bind(userId, JSON.stringify(missed)).run();
  await announce(c, userId, wins);
}

const bests = (exercises: Exercise[]) => exercises.map((e) => ({ lift: e.name, kg: Math.max(0, ...e.sets.filter((s) => s.done).map((s) => s.kg)) })).filter((b) => b.kg > 0);

async function findGym(c: Context<AppEnv>, userId: string, workoutId: string) {
  const db = c.env.DB;
  const [goal, rows] = await db.batch([
    db.prepare("SELECT workouts FROM goals WHERE user_id = ?").bind(userId),
    db.prepare("SELECT id, date, exercises FROM workouts WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY date DESC, finished_at DESC LIMIT 200").bind(userId),
  ]);
  const all = rows.results as { id: string; date: string; exercises: string }[];
  const done = all.find((w) => w.id === workoutId);
  if (!done || done.date < addDays(here(), -1)) return;
  const wins: NewWin[] = [];
  const monday = weekStart(done.date);
  const count = all.filter((w) => weekStart(w.date) === monday).length;
  if (count >= (goal.results[0] as { workouts: number }).workouts) wins.push({ kind: "gym", date: monday, detail: { workouts: count } });
  // The first time with an exercise is a start, not a record.
  const before = new Map<string, number>();
  for (const w of all) if (w.id !== workoutId) for (const b of bests(JSON.parse(w.exercises))) before.set(b.lift, Math.max(b.kg, before.get(b.lift) ?? 0));
  const record = bests(JSON.parse(done.exercises))
    .filter((b) => b.kg > (before.get(b.lift) ?? Number.POSITIVE_INFINITY))
    .sort((a, b) => b.kg / before.get(b.lift)! - a.kg / before.get(a.lift)!)[0];
  if (record) wins.push({ kind: "lift", date: done.date, detail: record });
  await announce(c, userId, wins);
}

/** A message about something small, so not at night. */
export const tell = async (c: Context<AppEnv>, userId: string, note: Note) => {
  if (!isNight()) await after(c, notify(c.env, userId, new URL(c.req.url).origin, note));
};

/** Celebrating is extra: a problem here never stops steps or a workout from being saved. */
const quietly = (work: Promise<void>) => work.catch((e) => console.error("wins", e instanceof Error ? e.message : ""));
export const afterSteps = (c: Context<AppEnv>, userId: string) => after(c, quietly(findSteps(c, userId)));
export const afterWorkout = (c: Context<AppEnv>, userId: string, workoutId: string) => after(c, quietly(findGym(c, userId, workoutId)));

export const wins = new Hono<AppEnv>();

wins.get("/wins", async (c) => {
  const me = c.get("user").id;
  const [rows, partner] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT w.id, w.user_id, u.name, w.kind, w.date, w.detail, w.cheer, w.thanks FROM wins w JOIN users u ON u.id = w.user_id WHERE w.created_at > ? ORDER BY w.date DESC, w.created_at DESC").bind(Date.now() - WIN_DAYS * 864e5),
    c.env.DB.prepare("SELECT name FROM users WHERE id != ?").bind(me),
  ]);
  return c.json({
    wins: (rows.results as (Omit<Win, "mine" | "detail"> & { user_id: string; detail: string })[]).map(({ user_id, detail, ...w }) => ({ ...w, mine: user_id === me, detail: JSON.parse(detail) as WinDetail })),
    partner: (partner.results[0] as { name: string } | undefined)?.name ?? null,
  } satisfies WinsData);
});

const said = z.object({ message: z.string().max(60) });
wins.post("/wins/:id/cheer", async (c) => {
  const { message } = said.parse(await c.req.json());
  const me = c.get("user");
  const win = await c.env.DB.prepare("SELECT user_id, kind, cheer FROM wins WHERE id = ? AND user_id != ?").bind(c.req.param("id"), me.id).first<{ user_id: string; kind: WinKind; cheer: string | null }>();
  if (!win) return c.json({ error: "Šio pasiekimo nebėra." }, 404);
  if (!CHEERS[win.kind].includes(message)) return c.json({ error: "Netinkami duomenys." }, 400);
  await c.env.DB.prepare("UPDATE wins SET cheer = ? WHERE id = ?").bind(message, c.req.param("id")).run();
  if (win.cheer === null) await after(c, notify(c.env, win.user_id, new URL(c.req.url).origin, { title: `${me.name} švenčia su tavimi`, body: `„${message}“`, hash: "siandien" }));
  return c.json({ ok: true });
});

wins.post("/wins/:id/thanks", async (c) => {
  const { message } = said.parse(await c.req.json());
  const me = c.get("user");
  if (!THANKS.includes(message)) return c.json({ error: "Netinkami duomenys." }, 400);
  const res = await c.env.DB.prepare("UPDATE wins SET thanks = ? WHERE id = ? AND user_id = ? AND cheer IS NOT NULL AND thanks IS NULL").bind(message, c.req.param("id"), me.id).run();
  if (res.meta.changes !== 1) return c.json({ error: "Jau atsakyta." }, 409);
  const other = await c.env.DB.prepare("SELECT id FROM users WHERE id != ?").bind(me.id).first<{ id: string }>();
  if (other) await after(c, notify(c.env, other.id, new URL(c.req.url).origin, { title: me.name, body: message, hash: "progresas" }));
  return c.json({ ok: true });
});

wins.get("/push", async (c) => c.json({ key: (await pushKey(c.env.DB)).public }));

const b64 = z.string().regex(/^[\w-]+$/);
wins.post("/push", async (c) => {
  const p = z.object({ endpoint: z.string().max(1000).refine(isPushService), keys: z.object({ p256dh: b64.length(87), auth: b64.length(22) }) }).parse(await c.req.json());
  const me = c.get("user").id;
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT OR REPLACE INTO push_phones VALUES (?, ?, ?, ?, ?)").bind(p.endpoint, me, p.keys.p256dh, p.keys.auth, Date.now()),
    // Each person keeps the five newest.
    c.env.DB.prepare("DELETE FROM push_phones WHERE user_id = ?1 AND endpoint NOT IN (SELECT endpoint FROM push_phones WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 5)").bind(me),
  ]);
  return c.json({ ok: true }, 201);
});

wins.delete("/push", async (c) => {
  const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(await c.req.json());
  await c.env.DB.prepare("DELETE FROM push_phones WHERE endpoint = ? AND user_id = ?").bind(endpoint, c.get("user").id).run();
  return c.json({ ok: true });
});
