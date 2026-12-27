import { type Bindings, b64url, fromB64url } from "./util.ts";

const enc = new TextEncoder();
const EC = { name: "ECDH", namedCurve: "P-256" };
type Bytes = Uint8Array<ArrayBuffer>;
const join = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** Only the real notification services of phones and browsers, so nobody can point the server somewhere else. */
export function isPushService(endpoint: string) {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username } = new URL(endpoint);
  return protocol === "https:" && !port && !username && /^(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/.test(hostname);
}

async function derive(secret: Bytes, salt: Bytes, info: Bytes, bytes: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** RFC 8291: only the phone itself can read the message, not Apple or Google. */
export async function encrypt(message: string, p256dh: string, auth: string, salt = crypto.getRandomValues(new Uint8Array(16)), own?: CryptoKeyPair) {
  const theirs = fromB64url(p256dh);
  const pair = own ?? ((await crypto.subtle.generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair);
  const mine = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const theirKey = await crypto.subtle.importKey("raw", theirs, EC, false, []);
  // The Workers types call this field $public, although the runtime wants the standard name.
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, pair.privateKey, 256));
  const secret = await derive(shared, fromB64url(auth), join(enc.encode("WebPush: info\0"), theirs, mine), 32);
  const key = await crypto.subtle.importKey("raw", await derive(secret, salt, enc.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await derive(secret, salt, enc.encode("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(enc.encode(message), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}

/** Made by the app on first use and kept in the database. */
export async function pushKey(db: D1Database) {
  const read = () => db.prepare("SELECT public, private FROM push_key").first<{ public: string; private: string }>();
  const old = await read();
  if (old) return old;
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  await db
    .prepare("INSERT OR IGNORE INTO push_key VALUES (1, ?, ?)")
    .bind(b64url(raw), JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)))
    .run();
  return (await read())!;
}

async function token(audience: string, sub: string, jwk: string) {
  const key = await crypto.subtle.importKey("jwk", JSON.parse(jwk), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (o: object) => b64url(enc.encode(JSON.stringify(o)));
  const text = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub })}`;
  return `${text}.${b64url(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(text))))}`;
}

export type Note = { title: string; body: string; hash: string };
type Phone = { endpoint: string; p256dh: string; auth: string };

/** Sends to every phone of one person. A phone that no longer wants notifications is forgotten. Never fails. */
export async function notify(env: Bindings, userId: string, origin: string, note: Note) {
  try {
    const phones = (await env.DB.prepare("SELECT endpoint, p256dh, auth FROM push_phones WHERE user_id = ?").bind(userId).all<Phone>()).results;
    if (!phones.length) return;
    const key = await pushKey(env.DB);
    await Promise.all(
      phones.map(async (p) => {
        const res = await fetch(p.endpoint, {
          method: "POST",
          redirect: "manual",
          headers: {
            Authorization: `vapid t=${await token(new URL(p.endpoint).origin, origin, key.private)}, k=${key.public}`,
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: "43200",
            Urgency: "high",
          },
          body: await encrypt(JSON.stringify(note), p.p256dh, p.auth),
        });
        if (res.status === 404 || res.status === 410) await env.DB.prepare("DELETE FROM push_phones WHERE endpoint = ?").bind(p.endpoint).run();
        else if (!res.ok) console.error("push refused", res.status);
      }),
    );
  } catch (e) {
    console.error("push failed", e instanceof Error ? e.message : "");
  }
}
