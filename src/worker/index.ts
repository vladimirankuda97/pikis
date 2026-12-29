import { type Context, Hono } from "hono";
import { z } from "zod";
import { addDays, START, weekStart } from "../shared/dates.ts";
import { templates } from "../shared/templates.ts";
import type { BodyData, BodyEntry, CalendarData, CalendarEvent, Exercise, Goals, LiftProgress, ProgressData, StepHistory, SyncState, Task, TodayData, Workout, Intensity } from "../shared/types.ts";
import { INTENSITIES, PARTS } from "../shared/types.ts";
import { auth, requireUser } from "./auth.ts";
import { calories } from "./calories.ts";
import { food } from "./food.ts";
import { receiveFromPhone } from "./sync.ts";
import { type AppEnv, isDate, randomToken, sha256 } from "./util.ts";
import { afterSteps, afterWorkout, tell, wins } from "./wins.ts";

const date = z.string().refine(isDate);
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
  const limit = fromPhone ? 2_000_000 : ["/api/receipts/read", "/api/meals/estimate"].includes(c.req.path) ? 6_000_000 : 100_000;
  if (Number(c.req.header("Content-Length") ?? 0) > limit) return c.json({ error: "Per daug duomenų." }, 413);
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
app.post("/sync/steps", receiveFromPhone);

// Everything below needs a signed-in person, and every query is limited to that person
// unless it is one of the few things the two of you share.
app.use(requireUser);

type WorkoutRow = { id: string; date: string; name: string; exercises: string; finished_at: number | null; minutes: number | null; intensity: Intensity | null; started_at: number | null };
const toWorkout = (r: WorkoutRow): Workout => ({
  id: r.id,
  date: r.date,
  name: r.name,
  exercises: JSON.parse(r.exercises) as Exercise[],
  finished: r.finished_at !== null,
  minutes: r.minutes,
  intensity: r.intensity,
  startedAt: r.started_at,
});

app.get("/today", async (c) => {
  const day = date.parse(c.req.query("date"));
  const me = c.get("user");
  const monday = weekStart(day);
  const sunday = addDays(monday, 6);
  const db = c.env.DB;
  const [people, steps, workouts, shared, body, sync, tasks, given] = await db.batch([
    db.prepare("SELECT u.id, u.name, g.steps, g.workouts, g.paused, g.weight_mode FROM users u JOIN goals g ON g.user_id = u.id"),
    db.prepare("SELECT user_id, date, count FROM steps WHERE date BETWEEN ? AND ?").bind(monday, sunday),
    db.prepare("SELECT user_id, date, name, finished_at FROM workouts WHERE date BETWEEN ? AND ? ORDER BY finished_at").bind(monday, sunday),
    db.prepare("SELECT weekly_steps FROM shared_goal"),
    db.prepare("SELECT 1 FROM body WHERE user_id = ? AND date BETWEEN ? AND ? AND coalesce(kg, waist, hips) IS NOT NULL").bind(me.id, monday, sunday),
    db.prepare("SELECT last_at FROM sync_keys WHERE user_id = ?").bind(me.id),
    db.prepare(
      // A task counts as done on the days it was ticked, and the gym one also on the days of a finished workout.
      `WITH dates AS (
         SELECT d.task_id AS id, d.date FROM task_done d JOIN tasks t ON t.id = d.task_id WHERE t.user_id = ?2
         UNION SELECT t.id, w.date FROM tasks t JOIN workouts w ON w.user_id = t.user_id AND w.finished_at IS NOT NULL WHERE t.gym = 1 AND t.user_id = ?2
       ), list AS (
         SELECT t.*, EXISTS (SELECT 1 FROM dates d WHERE d.id = t.id AND d.date = ?1) AS done,
           (SELECT max(d.date) FROM dates d WHERE d.id = t.id AND d.date < ?1) AS last,
           EXISTS (SELECT 1 FROM dates d WHERE d.id = t.id AND d.date != ?1) AS ever
         FROM tasks t WHERE t.user_id = ?2
       )
       SELECT id, name, every, part, gym, not_before AS notBefore, from_user IS NOT NULL AS asked, done,
         (done OR ((not_before IS NULL OR not_before <= ?1) AND (every = 0 OR last IS NULL OR julianday(?1) - julianday(last) >= every))) AS due
       FROM list WHERE every > 0 OR NOT ever ORDER BY position, created_at, id`,
    ).bind(day, me.id),
    db.prepare(
      `SELECT id, name, every, EXISTS (SELECT 1 FROM task_done d WHERE d.task_id = t.id AND d.date = ?1) AS done FROM tasks t
       WHERE from_user = ?2 AND (every > 0 OR NOT EXISTS (SELECT 1 FROM task_done d WHERE d.task_id = t.id AND d.date < ?1)) ORDER BY created_at, id`,
    ).bind(day, me.id),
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
  const checklist = tasks.results as (Omit<Task, "gym" | "asked" | "done"> & { gym: number; asked: number; done: number; due: number })[];
  const toTask = ({ due: _, ...t }: (typeof checklist)[number]): Task => ({ ...t, gym: t.gym === 1, asked: t.asked === 1, done: t.done === 1 });
  const all = people.results as P[];
  const mine = all.find((p) => p.id === me.id)!;
  const other = all.find((p) => p.id !== me.id);
  return c.json({
    me: person(mine),
    partner: other ? person(other) : null,
    weekSteps: stepRows.reduce((sum, s) => sum + s.count, 0),
    weekGoal: (shared.results[0] as { weekly_steps: number }).weekly_steps,
    weightTracked: mine.weight_mode !== "none",
    weightLogged: body.results.length > 0,
    tasks: checklist.filter((t) => t.due).map(toTask),
    laterTasks: checklist.filter((t) => !t.due).map(toTask),
    given: (given.results as { id: string; name: string; every: number; done: number }[]).map((t) => ({ ...t, done: t.done === 1 })),
    partnerTrend: null, // Only so that an app opened before this update doesn't stop working.
    syncedAt: (sync.results[0] as { last_at: number | null } | undefined)?.last_at ?? null,
  } satisfies TodayData & { partnerTrend: null });
});

/** Every day of steps for both people: a few hundred small rows a year. */
app.get("/steps", async (c) => {
  const me = c.get("user").id;
  const [people, steps] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT u.id, u.name, g.steps FROM users u JOIN goals g ON g.user_id = u.id"),
    c.env.DB.prepare("SELECT user_id, date, count FROM steps WHERE date >= ? ORDER BY date").bind(START),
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
  await afterSteps(c, c.get("user").id);
  return c.json({ ok: true });
});

app.get("/goals", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT steps, workouts, weight_mode, target_kg, target_date, paused, (SELECT weekly_steps FROM shared_goal) AS weekly, (SELECT count(*) FROM users) AS people FROM goals WHERE user_id = ?",
  )
    .bind(c.get("user").id)
    .first<{ steps: number; workouts: number; weight_mode: Goals["weightMode"]; target_kg: number | null; target_date: string | null; paused: number; weekly: number; people: number }>();
  return c.json({
    steps: row!.steps,
    workouts: row!.workouts,
    weightMode: row!.weight_mode,
    targetKg: row!.target_kg,
    targetDate: row!.target_date,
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
      // Left out by older apps: then the target stays as it was.
      targetKg: z.number().min(35).max(250).nullable().optional(),
      targetDate: z.iso.date().nullable().optional(),
      paused: z.boolean(),
      weeklySteps: z.number().int().min(5000).max(500_000),
    })
    .refine((g) => (g.targetKg == null) === (g.targetDate == null), "Reikia ir svorio, ir datos.")
    .parse(await c.req.json());
  const db = c.env.DB;
  await db.batch([
    db
      .prepare("UPDATE goals SET steps = ?, workouts = ?, weight_mode = ?, paused = ? WHERE user_id = ?")
      .bind(g.steps, g.workouts, g.weightMode, g.paused ? 1 : 0, c.get("user").id),
    db.prepare("UPDATE shared_goal SET weekly_steps = ?").bind(g.weeklySteps),
    ...(g.targetKg === undefined ? [] : [db.prepare("UPDATE goals SET target_kg = ?, target_date = ? WHERE user_id = ?").bind(g.targetKg === null ? null : Math.round(g.targetKg * 10) / 10, g.targetDate ?? null, c.get("user").id)]),
  ]);
  return c.json({ ok: true });
});

app.get("/workouts", async (c) => {
  const me = c.get("user").id;
  const db = c.env.DB;
  const [active, recent, own, weight] = await db.batch<WorkoutRow>([
    db.prepare("SELECT * FROM workouts WHERE user_id = ? AND finished_at IS NULL").bind(me),
    db.prepare("SELECT * FROM workouts WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY date DESC, finished_at DESC LIMIT 60").bind(me),
    db.prepare("SELECT name FROM routines WHERE user_id = ? ORDER BY rowid").bind(me),
    db.prepare("SELECT coalesce(kg, phone_kg) AS kg FROM body WHERE user_id = ? AND coalesce(kg, phone_kg) IS NOT NULL ORDER BY date DESC LIMIT 1").bind(me),
  ]);
  const past = recent.results.map(toWorkout);
  // The newest weight, only to show what a workout burned.
  const kg = (weight.results[0] as unknown as { kg: number } | undefined)?.kg ?? null;
  return c.json({ active: active.results[0] ? toWorkout(active.results[0]) : null, recent: past, routines: own.results.map((r) => r.name), kg });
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
  const own = last ? null : await db.prepare("SELECT exercises FROM routines WHERE user_id = ? AND name = ?").bind(me, body.name).first<{ exercises: string }>();
  const list: Exercise[] = last ? JSON.parse(last.exercises) : own ? JSON.parse(own.exercises) : (templates[body.name] ?? []);
  const fresh = list.map((e) => ({ name: e.name, sets: e.sets.map((s) => ({ kg: s.kg, reps: s.reps, done: false })) }));
  const res = await db
    .prepare("INSERT OR IGNORE INTO workouts (id, user_id, date, name, exercises, started_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), me, body.date, body.name, JSON.stringify(fresh), Date.now())
    .run();
  if (res.meta.changes !== 1) return c.json({ error: "Jau turi pradėtą treniruotę." }, 409);
  return c.json({ ok: true }, 201);
});

const effort = { minutes: z.number().int().min(1).max(300).nullable().default(null), intensity: z.enum(INTENSITIES).nullable().default(null) };

app.put("/workouts/:id", async (c) => {
  const body = z.object({ exercises, finish: z.boolean(), ...effort }).parse(await c.req.json());
  const res = await c.env.DB.prepare(
    "UPDATE workouts SET exercises = ?1, finished_at = CASE WHEN ?2 THEN ?3 ELSE finished_at END, minutes = iif(?2, ?6, minutes), intensity = iif(?2, ?7, intensity) WHERE id = ?4 AND user_id = ?5 AND finished_at IS NULL",
  )
    .bind(JSON.stringify(body.exercises), body.finish ? 1 : 0, Date.now(), c.req.param("id"), c.get("user").id, body.minutes, body.intensity)
    .run();
  if (res.meta.changes !== 1) return c.json({ error: "Treniruotė nerasta." }, 404);
  if (body.finish) await afterWorkout(c, c.get("user").id, c.req.param("id"));
  return c.json({ ok: true });
});

/** Length and effort can be corrected afterwards. */
app.put("/workouts/:id/effort", async (c) => {
  const body = z.object(effort).parse(await c.req.json());
  const res = await c.env.DB.prepare("UPDATE workouts SET minutes = ?, intensity = ? WHERE id = ? AND user_id = ? AND finished_at IS NOT NULL")
    .bind(body.minutes, body.intensity, c.req.param("id"), c.get("user").id)
    .run();
  return res.meta.changes === 1 ? c.json({ ok: true }) : c.json({ error: "Treniruotė nerasta." }, 404);
});

app.delete("/workouts/:id", async (c) => {
  const res = await c.env.DB.prepare("DELETE FROM workouts WHERE id = ? AND user_id = ?")
    .bind(c.req.param("id"), c.get("user").id)
    .run();
  return res.meta.changes === 1 ? c.json({ ok: true }) : c.json({ error: "Treniruotė nerasta." }, 404);
});

// The checklist: everyone sees and changes only their own.
app.post("/tasks", async (c) => {
  const t = z
    .object({
      name: z.string().trim().min(1).max(60),
      every: z.number().int().min(0).max(60).optional(),
      daily: z.boolean().optional(), // From an app opened before "every" came.
      part: z.enum(PARTS).default(""),
      forPartner: z.boolean().default(false),
    })
    .parse(await c.req.json());
  const me = c.get("user");
  const other = t.forPartner ? await c.env.DB.prepare("SELECT id FROM users WHERE id != ?").bind(me.id).first<{ id: string }>() : null;
  if (t.forPartner && !other) return c.json({ error: "Antro žmogaus dar nėra." }, 409);
  const owner = other?.id ?? me.id;
  const every = t.every ?? (t.daily ? 1 : 0);
  const res = await c.env.DB.prepare(
    `INSERT INTO tasks (id, user_id, name, daily, created_at, every, part, gym, from_user, position)
     SELECT ?1, ?2, ?3, min(?4, 1), ?5, ?4, ?6, ?7, ?8, (SELECT coalesce(max(position), 0) + 1 FROM tasks WHERE user_id = ?2)
     WHERE (SELECT count(*) FROM tasks WHERE user_id = ?2 AND every > 0) < 50 OR ?4 = 0`,
  )
    .bind(crypto.randomUUID(), owner, t.name, every, Date.now(), t.part, every > 0 && /^treniruot/i.test(t.name) ? 1 : 0, other ? me.id : null)
    .run();
  if (res.meta.changes !== 1) return c.json({ error: "Daugiausia 50 pasikartojančių darbų." }, 409);
  if (other) await tell(c, other.id, { title: `${me.name} prašo`, body: t.name, hash: "siandien" });
  return c.json({ ok: true }, 201);
});

/** Moves a task to a coming day, or back with null. */
app.put("/tasks/:id/later", async (c) => {
  const limit = addDays(new Date().toISOString().slice(0, 10), 8);
  const { day } = z.object({ day: z.iso.date().refine((d) => d >= START && d <= limit).nullable() }).parse(await c.req.json());
  const res = await c.env.DB.prepare("UPDATE tasks SET not_before = ? WHERE id = ? AND user_id = ?").bind(day, c.req.param("id"), c.get("user").id).run();
  return res.meta.changes === 1 ? c.json({ ok: true }) : c.json({ error: "Darbas nerastas." }, 404);
});

/** Two tasks trade places. */
app.post("/tasks/swap", async (c) => {
  const { a, b } = z.object({ a: z.string(), b: z.string() }).parse(await c.req.json());
  const me = c.get("user").id;
  const db = c.env.DB;
  const rows = (await db.prepare("SELECT id, position FROM tasks WHERE user_id = ? AND id IN (?, ?)").bind(me, a, b).all<{ id: string; position: number }>()).results;
  if (rows.length !== 2) return c.json({ error: "Darbas nerastas." }, 404);
  await db.batch(rows.map((r, i) => db.prepare("UPDATE tasks SET position = ? WHERE id = ?").bind(rows[1 - i].position, r.id)));
  return c.json({ ok: true });
});

app.put("/tasks/:id", async (c) => {
  const body = z.object({ date, done: z.boolean() }).parse(await c.req.json());
  const me = c.get("user");
  const own = await c.env.DB.prepare("SELECT name, from_user FROM tasks WHERE id = ? AND user_id = ?").bind(c.req.param("id"), me.id).first<{ name: string; from_user: string | null }>();
  if (!own) return c.json({ error: "Darbas nerastas." }, 404);
  const res = await c.env.DB.prepare(body.done ? "INSERT OR IGNORE INTO task_done VALUES (?, ?)" : "DELETE FROM task_done WHERE task_id = ? AND date = ?")
    .bind(c.req.param("id"), body.date)
    .run();
  if (body.done && own.from_user && res.meta.changes === 1) await tell(c, own.from_user, { title: `${me.name}: padaryta!`, body: own.name, hash: "siandien" });
  return c.json({ ok: true });
});

app.delete("/tasks/:id", async (c) => {
  const res = await c.env.DB.prepare("DELETE FROM tasks WHERE id = ?1 AND (user_id = ?2 OR from_user = ?2)").bind(c.req.param("id"), c.get("user").id).run();
  // Its ticks go with it and are counted too.
  return res.meta.changes > 0 ? c.json({ ok: true }) : c.json({ error: "Darbas nerastas." }, 404);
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

/** Weight and measurements of both people. Someone who chose not to track is left out, along with anything entered before. */
app.get("/body", async (c) => {
  const me = c.get("user").id;
  const db = c.env.DB;
  const [people, rows] = await db.batch([
    db.prepare("SELECT u.id, u.name, g.weight_mode FROM users u JOIN goals g ON g.user_id = u.id"),
    db.prepare(
      "SELECT b.user_id, b.date, b.kg, b.waist, b.hips FROM body b JOIN goals g ON g.user_id = b.user_id WHERE g.weight_mode != 'none' AND b.date >= ? AND coalesce(b.kg, b.waist, b.hips) IS NOT NULL ORDER BY b.date",
    ).bind(START),
  ]);
  const entries = rows.results as ({ user_id: string } & BodyEntry)[];
  const all = (people.results as { id: string; name: string; weight_mode: string }[]).map((p) => ({
    id: p.id,
    data: {
      name: p.name,
      tracking: p.weight_mode !== "none",
      entries: entries.filter((e) => e.user_id === p.id).map(({ user_id: _, ...e }) => e),
    },
  }));
  return c.json({
    me: all.find((p) => p.id === me)!.data,
    partner: all.find((p) => p.id !== me)?.data ?? null,
  } satisfies BodyData);
});

/** Replaces what is shown for the day. Days with nothing left are skipped when reading. */
app.put("/body/:date", async (c) => {
  const day = date.refine((d) => d >= START).parse(c.req.param("date"));
  const b = z
    .object({
      kg: z.number().min(30).max(250).nullable(),
      waist: z.number().min(40).max(200).nullable(),
      hips: z.number().min(50).max(200).nullable(),
    })
    .parse(await c.req.json());
  await c.env.DB.prepare(
    `INSERT INTO body (user_id, date, kg, waist, hips) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET kg = excluded.kg, waist = excluded.waist, hips = excluded.hips`,
  )
    .bind(c.get("user").id, day, b.kg, b.waist, b.hips)
    .run();
  return c.json({ ok: true });
});

// The calendar is shared: both people see and change every event.
app.get("/events", async (c) => {
  const me = c.get("user").id;
  const [rows, partner] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT id, title, date, end_date AS endDate, time, repeat, note, owner, kind FROM events ORDER BY date, id"),
    c.env.DB.prepare("SELECT name FROM users WHERE id != ?").bind(me),
  ]);
  return c.json({
    events: (rows.results as (Omit<CalendarEvent, "who"> & { owner: string | null })[]).map(({ owner, ...e }) => ({
      ...e,
      who: owner === null ? "both" : owner === me ? "me" : "partner",
    })),
    partner: (partner.results[0] as { name: string } | undefined)?.name ?? null,
  } satisfies CalendarData);
});

const eventDay = z.iso.date().refine((d) => d >= "2000-01-01" && d < "2100-01-01");
const eventBody = z
  .object({
    title: z.string().trim().min(1).max(80),
    date: eventDay,
    endDate: eventDay.nullable(),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
    repeat: z.enum(["none", "week", "month", "year"]),
    note: z.string().trim().max(200),
    who: z.enum(["me", "partner", "both"]),
    kind: z.enum(["", "birthday", "fun", "work"]).default(""),
  })
  .refine((e) => e.endDate === null || (e.repeat === "none" && e.endDate > e.date));

async function saveEvent(c: Context<AppEnv>, id: string, isNew: boolean) {
  const e = eventBody.parse(await c.req.json());
  const db = c.env.DB;
  const me = c.get("user").id;
  const other = e.who === "partner" ? await db.prepare("SELECT id FROM users WHERE id != ?").bind(me).first<{ id: string }>() : null;
  if (e.who === "partner" && !other) return c.json({ error: "Antro žmogaus dar nėra." }, 409);
  const owner = e.who === "both" ? null : e.who === "me" ? me : other!.id;
  const values = [e.title, e.date, e.endDate, e.time, e.repeat, e.note, owner, e.kind];
  const res = isNew
    ? await db.prepare("INSERT INTO events (title, date, end_date, time, repeat, note, owner, kind, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(...values, id, Date.now()).run()
    : await db.prepare("UPDATE events SET title = ?, date = ?, end_date = ?, time = ?, repeat = ?, note = ?, owner = ?, kind = ? WHERE id = ?").bind(...values, id).run();
  return res.meta.changes === 1 ? c.json({ ok: true }, isNew ? 201 : 200) : c.json({ error: "Įvykis nerastas. Gal jis jau ištrintas?" }, 404);
}
app.post("/events", (c) => saveEvent(c, crypto.randomUUID(), true));
app.put("/events/:id", (c) => saveEvent(c, c.req.param("id"), false));
app.delete("/events/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM events WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

app.route("/", food);
app.route("/", calories);
app.route("/", wins);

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
  const [goals, steps, workouts, body, tasks, events, receipts, profile, meals, won] = await db.batch([
    db.prepare("SELECT steps, workouts, weight_mode, paused FROM goals WHERE user_id = ?").bind(me.id),
    db.prepare("SELECT date, count FROM steps WHERE user_id = ? ORDER BY date").bind(me.id),
    db.prepare("SELECT * FROM workouts WHERE user_id = ? ORDER BY date").bind(me.id),
    db.prepare("SELECT date, kg, waist, hips FROM body WHERE user_id = ? AND coalesce(kg, waist, hips) IS NOT NULL ORDER BY date").bind(me.id),
    db.prepare("SELECT name, every, part, (SELECT json_group_array(date) FROM task_done WHERE task_id = t.id) AS doneOn FROM tasks t WHERE user_id = ?").bind(me.id),
    db.prepare("SELECT title, date, end_date, time, repeat, note, kind FROM events WHERE owner IS NULL OR owner = ? ORDER BY date").bind(me.id),
    db.prepare("SELECT date, shop, items FROM receipts ORDER BY date"),
    db.prepare("SELECT height, born, sex FROM profiles WHERE user_id = ?").bind(me.id),
    db.prepare("SELECT date, slot, name, grams, kcal, protein, carbs, fat, fiber FROM meals WHERE user_id = ? ORDER BY date, created_at").bind(me.id),
    db.prepare("SELECT kind, date, detail, cheer, thanks FROM wins WHERE user_id = ? ORDER BY date").bind(me.id),
  ]);
  return c.json({
    name: me.name,
    goals: goals.results[0],
    steps: steps.results,
    workouts: (workouts.results as WorkoutRow[]).map(toWorkout),
    body: body.results,
    tasks: tasks.results,
    events: events.results,
    receipts: receipts.results,
    profile: profile.results[0] ?? null,
    meals: meals.results,
    wins: won.results,
  });
});

/** Removes the person and everything they entered. The other person's data stays. */
app.delete("/me", async (c) => {
  await c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(c.get("user").id).run();
  return c.json({ ok: true });
});

export default app;
