import { Hono } from "hono";
import { z } from "zod";
import { addDays, weekStart } from "../shared/dates.ts";
import { templates } from "../shared/templates.ts";
import type { Exercise, Goals, LiftProgress, ProgressData, StepHistory, SyncState, TodayData, WeightData, Workout } from "../shared/types.ts";
import { auth, requireUser } from "./auth.ts";
import { receiveSteps } from "./sync.ts";
import { type AppEnv, isDate, randomToken, sha256 } from "./util.ts";

const date = z.string().refine(isDate);
const b64 = z.string().regex(/^[\w-]+$/).max(200);
const exercises = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(60),
      sets: z
        .array(z.object({ kg: z.number().min(0).max(999), reps: z.number().int().min(0).max(999), done: z.boolean() }))
        .max(20),
    }),
  )
  .max(30);

const app = new Hono<AppEnv>().basePath("/api");

app.use(async (c, next) => {
  // Phones send steps with their own key instead of a login, so they are not one of the app's pages.
  const fromPhone = c.req.path === "/api/sync/steps";
  // Changes are only accepted from the app's own pages.
  if (!fromPhone && c.req.method !== "GET" && c.req.header("Origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "Neleistina užklausa." }, 403);
  }
  if (Number(c.req.header("Content-Length") ?? 0) > (fromPhone ? 2_000_000 : 100_000)) return c.json({ error: "Per daug duomenų." }, 413);
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});

app.onError((err, c) => {
  if (err instanceof z.ZodError || err instanceof SyntaxError) return c.json({ error: "Netinkami duomenys." }, 400);
  console.error(err instanceof Error ? err.message : "unknown error");
  return c.json({ error: "Kažkas nepavyko. Pabandyk dar kartą." }, 500);
});
app.notFound((c) => c.json({ error: "Nerasta." }, 404));

app.route("/auth", auth);
app.post("/sync/steps", receiveSteps);

// Everything below needs a signed-in person, and every query is limited to that person
// unless it is one of the few things the two of you share.
app.use(requireUser);

type WorkoutRow = { id: string; date: string; name: string; exercises: string; finished_at: number | null };
const toWorkout = (r: WorkoutRow): Workout => ({
  id: r.id,
  date: r.date,
  name: r.name,
  exercises: JSON.parse(r.exercises) as Exercise[],
  finished: r.finished_at !== null,
});

app.get("/today", async (c) => {
  const day = date.parse(c.req.query("date"));
  const me = c.get("user");
  const monday = weekStart(day);
  const sunday = addDays(monday, 6);
  const db = c.env.DB;
  const [people, steps, workouts, shared, weight, trend, sync] = await db.batch([
    db.prepare("SELECT u.id, u.name, g.steps, g.workouts, g.paused, g.weight_mode FROM users u JOIN goals g ON g.user_id = u.id"),
    db.prepare("SELECT user_id, date, count FROM steps WHERE date BETWEEN ? AND ?").bind(monday, sunday),
    db.prepare("SELECT user_id, date, name, finished_at FROM workouts WHERE date BETWEEN ? AND ? ORDER BY finished_at").bind(monday, sunday),
    db.prepare("SELECT weekly_steps FROM shared_goal"),
    db.prepare("SELECT 1 FROM weights WHERE user_id = ? AND date = ?").bind(me.id, day),
    db.prepare("SELECT delta_kg FROM weight_share WHERE user_id != ?").bind(me.id),
    db.prepare("SELECT last_at FROM sync_keys WHERE user_id = ?").bind(me.id),
  ]);
  type P = { id: string; name: string; steps: number; workouts: number; paused: number; weight_mode: string };
  const stepRows = steps.results as { user_id: string; date: string; count: number }[];
  const gymRows = workouts.results as { user_id: string; date: string; name: string; finished_at: number | null }[];
  const person = (p: P) => {
    const gym = gymRows.filter((w) => w.user_id === p.id);
    const today = gym.filter((w) => w.date === day).at(-1);
    return {
      name: p.name,
      steps: stepRows.find((s) => s.user_id === p.id && s.date === day)?.count ?? null,
      stepsGoal: p.steps,
      weekWorkouts: gym.filter((w) => w.finished_at !== null).length,
      workoutsGoal: p.workouts,
      paused: p.paused === 1,
      workout: today ? { name: today.name, finished: today.finished_at !== null } : null,
    };
  };
  const all = people.results as P[];
  const mine = all.find((p) => p.id === me.id)!;
  const other = all.find((p) => p.id !== me.id);
  return c.json({
    me: person(mine),
    partner: other ? person(other) : null,
    weekSteps: stepRows.reduce((sum, s) => sum + s.count, 0),
    weekGoal: (shared.results[0] as { weekly_steps: number }).weekly_steps,
    weightTracked: mine.weight_mode !== "none",
    weightLogged: weight.results.length > 0,
    partnerTrend: (trend.results[0] as { delta_kg: number | null } | undefined)?.delta_kg ?? null,
    syncedAt: (sync.results[0] as { last_at: number | null } | undefined)?.last_at ?? null,
  } satisfies TodayData);
});

/** Every day of steps for both people: a few hundred small rows a year. */
app.get("/steps", async (c) => {
  const me = c.get("user").id;
  const [people, steps] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT u.id, u.name, g.steps FROM users u JOIN goals g ON g.user_id = u.id"),
    c.env.DB.prepare("SELECT user_id, date, count FROM steps ORDER BY date"),
  ]);
  const rows = steps.results as { user_id: string; date: string; count: number }[];
  const all = (people.results as { id: string; name: string; steps: number }[]).map((p) => ({
    id: p.id,
    data: { name: p.name, goal: p.steps, days: Object.fromEntries(rows.filter((r) => r.user_id === p.id).map((r) => [r.date, r.count])) },
  }));
  return c.json({
    me: all.find((p) => p.id === me)!.data,
    partner: all.find((p) => p.id !== me)?.data ?? null,
    first: rows[0]?.date ?? null,
  } satisfies StepHistory);
});

app.put("/steps", async (c) => {
  const body = z.object({ date, count: z.number().int().min(0).max(100_000) }).parse(await c.req.json());
  await c.env.DB.prepare(
    "INSERT INTO steps VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at",
  )
    .bind(c.get("user").id, body.date, body.count, Date.now())
    .run();
  return c.json({ ok: true });
});

app.get("/goals", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT steps, workouts, weight_mode, paused, (SELECT weekly_steps FROM shared_goal) AS weekly, (SELECT count(*) FROM users) AS people FROM goals WHERE user_id = ?",
  )
    .bind(c.get("user").id)
    .first<{ steps: number; workouts: number; weight_mode: Goals["weightMode"]; paused: number; weekly: number; people: number }>();
  return c.json({
    steps: row!.steps,
    workouts: row!.workouts,
    weightMode: row!.weight_mode,
    paused: row!.paused === 1,
    weeklySteps: row!.weekly,
    hasPartner: row!.people > 1,
  } satisfies Goals);
});

app.put("/goals", async (c) => {
  const g = z
    .object({
      steps: z.number().int().min(1000).max(30_000),
      workouts: z.number().int().min(1).max(6),
      weightMode: z.enum(["lose", "keep", "none"]),
      paused: z.boolean(),
      weeklySteps: z.number().int().min(5000).max(500_000),
    })
    .parse(await c.req.json());
  const db = c.env.DB;
  await db.batch([
    db
      .prepare("UPDATE goals SET steps = ?, workouts = ?, weight_mode = ?, paused = ? WHERE user_id = ?")
      .bind(g.steps, g.workouts, g.weightMode, g.paused ? 1 : 0, c.get("user").id),
    db.prepare("UPDATE shared_goal SET weekly_steps = ?").bind(g.weeklySteps),
    // Not tracking weight also means no longer sharing a trend.
    db.prepare("DELETE FROM weight_share WHERE user_id = ? AND ? = 'none'").bind(c.get("user").id, g.weightMode),
  ]);
  return c.json({ ok: true });
});

app.get("/workouts", async (c) => {
  const me = c.get("user").id;
  const db = c.env.DB;
  const [active, recent] = await db.batch<WorkoutRow>([
    db.prepare("SELECT * FROM workouts WHERE user_id = ? AND finished_at IS NULL").bind(me),
    db.prepare("SELECT * FROM workouts WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY date DESC, finished_at DESC LIMIT 60").bind(me),
  ]);
  const past = recent.results.map(toWorkout);
  return c.json({ active: active.results[0] ? toWorkout(active.results[0]) : null, recent: past });
});

app.post("/workouts", async (c) => {
  const body = z.object({ date, name: z.string().trim().min(1).max(60) }).parse(await c.req.json());
  const me = c.get("user").id;
  const db = c.env.DB;
  // Start from the last workout with the same name, so the weights are already filled in.
  const last = await db
    .prepare("SELECT exercises FROM workouts WHERE user_id = ? AND name = ? AND finished_at IS NOT NULL ORDER BY date DESC, finished_at DESC LIMIT 1")
    .bind(me, body.name)
    .first<{ exercises: string }>();
  const list: Exercise[] = last ? JSON.parse(last.exercises) : (templates[body.name] ?? []);
  const fresh = list.map((e) => ({ name: e.name, sets: e.sets.map((s) => ({ kg: s.kg, reps: s.reps, done: false })) }));
  const res = await db
    .prepare("INSERT OR IGNORE INTO workouts VALUES (?, ?, ?, ?, ?, NULL)")
    .bind(crypto.randomUUID(), me, body.date, body.name, JSON.stringify(fresh))
    .run();
  if (res.meta.changes !== 1) return c.json({ error: "Jau turi pradėtą treniruotę." }, 409);
  return c.json({ ok: true }, 201);
});

app.put("/workouts/:id", async (c) => {
  const body = z.object({ exercises, finish: z.boolean() }).parse(await c.req.json());
  const res = await c.env.DB.prepare(
    "UPDATE workouts SET exercises = ?, finished_at = CASE WHEN ? THEN ? ELSE finished_at END WHERE id = ? AND user_id = ? AND finished_at IS NULL",
  )
    .bind(JSON.stringify(body.exercises), body.finish ? 1 : 0, Date.now(), c.req.param("id"), c.get("user").id)
    .run();
  return res.meta.changes === 1 ? c.json({ ok: true }) : c.json({ error: "Treniruotė nerasta." }, 404);
});

app.delete("/workouts/:id", async (c) => {
  const res = await c.env.DB.prepare("DELETE FROM workouts WHERE id = ? AND user_id = ?")
    .bind(c.req.param("id"), c.get("user").id)
    .run();
  return res.meta.changes === 1 ? c.json({ ok: true }) : c.json({ error: "Treniruotė nerasta." }, 404);
});

app.get("/progress", async (c) => {
  const workouts = await c.env.DB.prepare(
    "SELECT exercises FROM workouts WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY date DESC, finished_at DESC LIMIT 200",
  )
    .bind(c.get("user").id)
    .all<{ exercises: string }>();
  const lifts = new Map<string, LiftProgress>();
  for (const w of workouts.results.reverse()) {
    for (const e of JSON.parse(w.exercises) as Exercise[]) {
      const best = Math.max(0, ...e.sets.filter((s) => s.done).map((s) => s.kg));
      if (!best) continue;
      const lift = lifts.get(e.name);
      if (lift) lift.best = Math.max(lift.best, best);
      else lifts.set(e.name, { name: e.name, first: best, best });
    }
  }
  return c.json({
    months: [], // Only so that an app opened before this update doesn't stop working.
    lifts: [...lifts.values()].reverse().slice(0, 8),
  } satisfies ProgressData & { months: [] });
});

// Weight: the server stores what the phone encrypted and gives it back to its owner only.
app.get("/weight", async (c) => {
  const me = c.get("user").id;
  const db = c.env.DB;
  const [vault, entries, share] = await db.batch([
    db.prepare("SELECT salt, iterations, check_iv AS checkIv, check_data AS checkData FROM weight_vault WHERE user_id = ?").bind(me),
    db.prepare("SELECT date, iv, data FROM weights WHERE user_id = ? ORDER BY date").bind(me),
    db.prepare("SELECT 1 FROM weight_share WHERE user_id = ?").bind(me),
  ]);
  return c.json({
    vault: (vault.results[0] as WeightData["vault"]) ?? null,
    entries: entries.results as WeightData["entries"],
    shared: share.results.length > 0,
  } satisfies WeightData);
});

app.post("/weight/vault", async (c) => {
  const v = z
    .object({ salt: b64, iterations: z.number().int().min(300_000).max(5_000_000), checkIv: b64, checkData: b64 })
    .parse(await c.req.json());
  const res = await c.env.DB.prepare("INSERT OR IGNORE INTO weight_vault VALUES (?, ?, ?, ?, ?)")
    .bind(c.get("user").id, v.salt, v.iterations, v.checkIv, v.checkData)
    .run();
  return res.meta.changes === 1 ? c.json({ ok: true }, 201) : c.json({ error: "Slaptafrazė jau sukurta." }, 409);
});

app.put("/weight/share", async (c) => {
  const body = z.object({ on: z.boolean(), deltaKg: z.number().min(-100).max(100).nullable() }).parse(await c.req.json());
  const me = c.get("user").id;
  const db = c.env.DB;
  await (body.on
    ? db.prepare("INSERT OR REPLACE INTO weight_share VALUES (?, ?, ?)").bind(me, body.deltaKg, Date.now())
    : db.prepare("DELETE FROM weight_share WHERE user_id = ?").bind(me)
  ).run();
  return c.json({ ok: true });
});

app.put("/weight/:date", async (c) => {
  const day = date.parse(c.req.param("date"));
  const body = z.object({ iv: b64, data: b64 }).parse(await c.req.json());
  await c.env.DB.prepare("INSERT OR REPLACE INTO weights VALUES (?, ?, ?, ?)")
    .bind(c.get("user").id, day, body.iv, body.data)
    .run();
  return c.json({ ok: true });
});

/** Forgotten passphrase: the only way forward is to erase the weight history and start again. */
app.delete("/weight", async (c) => {
  const me = c.get("user").id;
  await c.env.DB.batch(
    ["weights", "weight_vault", "weight_share"].map((t) => c.env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(me)),
  );
  return c.json({ ok: true });
});

app.get("/sync", async (c) => {
  const row = await c.env.DB.prepare("SELECT last_at FROM sync_keys WHERE user_id = ?")
    .bind(c.get("user").id)
    .first<{ last_at: number | null }>();
  return c.json({ connected: row !== null, lastAt: row?.last_at ?? null } satisfies SyncState);
});

/** Shown once. Making a new key switches the old one off. */
app.post("/sync/key", async (c) => {
  const key = randomToken();
  await c.env.DB.prepare("INSERT OR REPLACE INTO sync_keys VALUES (?, ?, ?, NULL)")
    .bind(c.get("user").id, await sha256(key), Date.now())
    .run();
  return c.json({ key }, 201);
});

app.delete("/sync/key", async (c) => {
  await c.env.DB.prepare("DELETE FROM sync_keys WHERE user_id = ?").bind(c.get("user").id).run();
  return c.json({ ok: true });
});

app.get("/export", async (c) => {
  const me = c.get("user");
  const db = c.env.DB;
  const [goals, steps, workouts, weights] = await db.batch([
    db.prepare("SELECT steps, workouts, weight_mode, paused FROM goals WHERE user_id = ?").bind(me.id),
    db.prepare("SELECT date, count FROM steps WHERE user_id = ? ORDER BY date").bind(me.id),
    db.prepare("SELECT * FROM workouts WHERE user_id = ? ORDER BY date").bind(me.id),
    db.prepare("SELECT date, iv, data FROM weights WHERE user_id = ? ORDER BY date").bind(me.id),
  ]);
  return c.json({
    name: me.name,
    goals: goals.results[0],
    steps: steps.results,
    workouts: (workouts.results as WorkoutRow[]).map(toWorkout),
    encryptedWeights: weights.results,
  });
});

/** Removes the person and everything they entered. The other person's data stays. */
app.delete("/me", async (c) => {
  await c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(c.get("user").id).run();
  return c.json({ ok: true });
});

export default app;
