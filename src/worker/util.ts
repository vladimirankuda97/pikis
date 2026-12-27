export type Bindings = { DB: D1Database; SETUP_CODE?: string };
export type User = { id: string; slot: number; name: string };
export type AppEnv = { Bindings: Bindings; Variables: { user: User } };

const enc = new TextEncoder();

export const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export const sha256 = async (s: string) =>
  b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));

/** Readable one-time code with 100 bits of randomness, e.g. K7QF2-... */
export function randomCode() {
  const abc = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";
  const chars = [...crypto.getRandomValues(new Uint8Array(20))].map((b) => abc[b % 32]).join("");
  return chars.match(/.{5}/g)!.join("-");
}

const hmacKey = (secret: string) =>
  crypto.subtle.importKey("raw", enc.encode(`pikis-challenge:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);

export async function sign(payload: object, secret: string) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const mac = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${b64url(new Uint8Array(mac))}`;
}

export async function unsign<T>(token: string | undefined, secret: string): Promise<T | null> {
  const [body, mac] = (token ?? "").split(".");
  if (!body || !mac) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(mac), enc.encode(body));
    return ok ? (JSON.parse(new TextDecoder().decode(fromB64url(body))) as T) : null;
  } catch {
    return null;
  }
}

export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Monday of the week that holds this date. */
export const weekStart = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

/** A real calendar date that isn't in the future in any time zone. */
export function isDate(s: string) {
  if (!/^20\d\d-\d\d-\d\d$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) return false;
  return addDays(s, 0) === s && s <= new Date(Date.now() + 14 * 36e5).toISOString().slice(0, 10);
}
