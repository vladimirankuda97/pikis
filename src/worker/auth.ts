import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { type AppEnv, randomCode, randomToken, sha256, sign, unsign, type User } from "./util.ts";

const SESSION = "pikis_session";
const CHALLENGE = "pikis_challenge";
const SESSION_DAYS = 90;
const CHALLENGE_MS = 5 * 60e3;
const CODE_MS = 48 * 36e5;

type Challenge = { kind: "register" | "login"; challenge: string; exp: number; code?: string; name?: string; uid?: string };
type C = Context<AppEnv>;

const cookie = (c: C, path: string) =>
  ({ httpOnly: true, sameSite: "Lax", path, secure: new URL(c.req.url).protocol === "https:" }) as const;

/** The setup code also signs challenges, so a weak or missing one stops the app instead of weakening it. */
function secret(c: C) {
  const s = c.env.SETUP_CODE;
  if (!s || s.length < 16) throw new Error("SETUP_CODE is missing or shorter than 16 characters");
  return s;
}

async function startSession(c: C, userId: string) {
  const token = randomToken();
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    c.env.DB.prepare("INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)").bind(
      await sha256(token),
      userId,
      now + SESSION_DAYS * 864e5,
    ),
  ]);
  setCookie(c, SESSION, token, { ...cookie(c, "/"), maxAge: SESSION_DAYS * 86400 });
}

export async function currentUser(c: C): Promise<User | null> {
  const token = getCookie(c, SESSION);
  if (!token) return null;
  return c.env.DB.prepare(
    "SELECT u.id, u.slot, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires_at > ?",
  )
    .bind(await sha256(token), Date.now())
    .first<User>();
}

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "Prisijunk iš naujo." }, 401);
  c.set("user", user);
  await next();
});

type Grant = { hash: string; userId: string | null };

/** Who a code lets in: the first person (setup code), the partner, or a new device of an existing account. */
async function checkCode(c: C, code: string): Promise<Grant | null> {
  const hash = await sha256(code.trim());
  const count = (await c.env.DB.prepare("SELECT count(*) AS n FROM users").first<{ n: number }>())!.n;
  if (count === 0) return hash === (await sha256(secret(c))) ? { hash, userId: null } : null;
  const row = await c.env.DB.prepare("SELECT user_id FROM codes WHERE hash = ? AND expires_at > ?")
    .bind(hash, Date.now())
    .first<{ user_id: string | null }>();
  if (!row || (!row.user_id && count >= 2)) return null;
  return { hash, userId: row.user_id };
}

async function readChallenge(c: C, kind: Challenge["kind"]) {
  const ch = await unsign<Challenge>(getCookie(c, CHALLENGE), secret(c));
  deleteCookie(c, CHALLENGE, { path: "/api/auth" });
  return ch && ch.kind === kind && ch.exp > Date.now() ? ch : null;
}

/** Each challenge works once. Only reached after a valid passkey answer, so strangers can't fill the table. */
async function burnChallenge(c: C, ch: Challenge) {
  const [, res] = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM used_challenges WHERE expires_at < ?").bind(Date.now()),
    c.env.DB.prepare("INSERT OR IGNORE INTO used_challenges VALUES (?, ?)").bind(ch.challenge, ch.exp),
  ]);
  return res.meta.changes === 1;
}

const place = (c: C) => {
  const url = new URL(c.req.url);
  return { expectedOrigin: url.origin, expectedRPID: url.hostname };
};

const BAD_CODE = "Kodas netinka arba nebegalioja.";
const FAILED = "Nepavyko patvirtinti. Pabandyk dar kartą.";

export const auth = new Hono<AppEnv>()
  .get("/state", async (c) => {
    const user = await currentUser(c);
    if (user) return c.json({ user: { name: user.name }, fresh: false });
    const row = await c.env.DB.prepare("SELECT 1 FROM users LIMIT 1").first();
    return c.json({ user: null, fresh: !row });
  })

  .post("/register/options", async (c) => {
    const body = await c.req.json<{ code?: unknown; name?: unknown }>().catch(() => null);
    const code = typeof body?.code === "string" ? body.code.slice(0, 200) : "";
    const grant = await checkCode(c, code);
    if (!grant) return c.json({ error: BAD_CODE }, 403);

    const existing = grant.userId
      ? await c.env.DB.prepare("SELECT name FROM users WHERE id = ?").bind(grant.userId).first<{ name: string }>()
      : null;
    const name = existing?.name ?? (typeof body?.name === "string" ? body.name.trim().slice(0, 30) : "");
    if (!name) return c.json({ error: "Įrašyk savo vardą." }, 400);

    const uid = grant.userId ?? crypto.randomUUID();
    const creds = await c.env.DB.prepare("SELECT id FROM credentials WHERE user_id = ?").bind(uid).all<{ id: string }>();
    const options = await generateRegistrationOptions({
      rpName: "Pikis",
      rpID: place(c).expectedRPID,
      userID: new TextEncoder().encode(uid),
      userName: name,
      userDisplayName: name,
      attestationType: "none",
      excludeCredentials: creds.results.map(({ id }) => ({ id })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const ch: Challenge = { kind: "register", challenge: options.challenge, exp: Date.now() + CHALLENGE_MS, code, name, uid };
    setCookie(c, CHALLENGE, await sign(ch, secret(c)), { ...cookie(c, "/api/auth"), maxAge: CHALLENGE_MS / 1e3 });
    return c.json(options);
  })

  .post("/register/verify", async (c) => {
    const ch = await readChallenge(c, "register");
    if (!ch) return c.json({ error: FAILED }, 400);
    const grant = await checkCode(c, ch.code!);
    if (!grant) return c.json({ error: BAD_CODE }, 403);

    const result = await verifyRegistrationResponse({
      response: await c.req.json(),
      expectedChallenge: ch.challenge,
      ...place(c),
      requireUserVerification: true,
    }).catch(() => null);
    if (!result?.verified || !result.registrationInfo) return c.json({ error: FAILED }, 400);
    if (!(await burnChallenge(c, ch))) return c.json({ error: FAILED }, 400);

    const db = c.env.DB;
    const { credential } = result.registrationInfo;
    const now = Date.now();
    const addCredential = db
      .prepare("INSERT INTO credentials VALUES (?, ?, ?, ?, ?, ?)")
      .bind(credential.id, ch.uid!, credential.publicKey, credential.counter, JSON.stringify(credential.transports ?? []), now);

    if (grant.userId) {
      const used = await db.prepare("DELETE FROM codes WHERE hash = ?").bind(grant.hash).run();
      if (used.meta.changes !== 1) return c.json({ error: BAD_CODE }, 403);
      await addCredential.run();
    } else {
      // The slot column is unique, so two people racing for the same place can't both get in.
      try {
        await db.batch([
          db
            .prepare("INSERT INTO users VALUES (?, CASE WHEN EXISTS (SELECT 1 FROM users WHERE slot = 1) THEN 2 ELSE 1 END, ?, ?)")
            .bind(ch.uid!, ch.name!, now),
          addCredential,
          db.prepare("INSERT INTO goals (user_id) VALUES (?)").bind(ch.uid!),
          db.prepare("DELETE FROM codes WHERE user_id IS NULL"),
        ]);
      } catch {
        return c.json({ error: BAD_CODE }, 403);
      }
    }
    await startSession(c, ch.uid!);
    return c.json({ user: { name: ch.name } });
  })

  .post("/login/options", async (c) => {
    // No account list is sent, so a stranger learns nothing about who uses the app.
    const options = await generateAuthenticationOptions({ rpID: place(c).expectedRPID, userVerification: "required" });
    const ch: Challenge = { kind: "login", challenge: options.challenge, exp: Date.now() + CHALLENGE_MS };
    setCookie(c, CHALLENGE, await sign(ch, secret(c)), { ...cookie(c, "/api/auth"), maxAge: CHALLENGE_MS / 1e3 });
    return c.json(options);
  })

  .post("/login/verify", async (c) => {
    const ch = await readChallenge(c, "login");
    const response = await c.req.json<AuthenticationResponseJSON>().catch(() => null);
    if (!ch || typeof response?.id !== "string") return c.json({ error: FAILED }, 400);
    const cred = await c.env.DB.prepare(
      "SELECT c.id, c.user_id, c.public_key, c.counter, u.name FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.id = ?",
    )
      .bind(response.id)
      .first<{ id: string; user_id: string; public_key: ArrayBuffer | number[]; counter: number; name: string }>();
    if (!cred) return c.json({ error: FAILED }, 400);

    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: ch.challenge,
      ...place(c),
      requireUserVerification: true,
      credential: { id: cred.id, publicKey: new Uint8Array(cred.public_key), counter: cred.counter },
    }).catch(() => null);
    if (!result?.verified || !(await burnChallenge(c, ch))) return c.json({ error: FAILED }, 400);

    await c.env.DB.prepare("UPDATE credentials SET counter = ? WHERE id = ?")
      .bind(result.authenticationInfo.newCounter, cred.id)
      .run();
    await startSession(c, cred.user_id);
    return c.json({ user: { name: cred.name } });
  })

  .post("/logout", async (c) => {
    const token = getCookie(c, SESSION);
    if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(await sha256(token)).run();
    deleteCookie(c, SESSION, { path: "/" });
    return c.json({ ok: true });
  })

  /** kind "partner" invites the second person, "device" adds another phone to your own account. */
  .post("/code/:kind", requireUser, async (c) => {
    const kind = c.req.param("kind");
    if (kind !== "partner" && kind !== "device") return c.json({ error: "Nežinomas kodas." }, 404);
    const db = c.env.DB;
    if (kind === "partner") {
      const n = (await db.prepare("SELECT count(*) AS n FROM users").first<{ n: number }>())!.n;
      if (n >= 2) return c.json({ error: "Jau esate dviese." }, 409);
    }
    const userId = kind === "device" ? c.get("user").id : null;
    const code = randomCode();
    await db.batch([
      db.prepare("DELETE FROM codes WHERE user_id IS ?").bind(userId),
      db.prepare("INSERT INTO codes VALUES (?, ?, ?)").bind(await sha256(code), userId, Date.now() + CODE_MS),
    ]);
    return c.json({ code });
  });
