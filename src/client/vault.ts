/**
 * Weight never leaves the phone as a number. A key made from the owner's passphrase
 * encrypts each entry, and only the encrypted text goes to the server.
 * The key stays on this device (it can be used, but not read out) until logout.
 */
import type { Vault } from "../shared/types.ts";

const ITERATIONS = 600_000;
const CHECK = "pikis";
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/** The label (a date) is bound to the entry, so entries can't be swapped between days unnoticed. */
async function seal(key: CryptoKey, text: string, label: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(label) }, key, enc.encode(text));
  return { iv: b64(iv), data: b64(new Uint8Array(data)) };
}
async function open(key: CryptoKey, iv: string, data: string, label: string) {
  return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: enc.encode(label) }, key, unb64(data)));
}

export async function createVault(passphrase: string): Promise<{ key: CryptoKey; vault: Vault }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const check = await seal(key, CHECK, "check");
  return { key, vault: { salt: b64(salt), iterations: ITERATIONS, checkIv: check.iv, checkData: check.data } };
}

/** Returns null when the passphrase is wrong. */
export async function openVault(passphrase: string, v: Vault): Promise<CryptoKey | null> {
  const key = await deriveKey(passphrase, unb64(v.salt), v.iterations);
  try {
    return (await open(key, v.checkIv, v.checkData, "check")) === CHECK ? key : null;
  } catch {
    return null;
  }
}

// Padded, so the length of the encrypted text gives nothing away.
export const sealWeight = (key: CryptoKey, date: string, kg: number) => seal(key, kg.toFixed(1).padStart(5), date);
export async function openWeights(key: CryptoKey, entries: { date: string; iv: string; data: string }[]) {
  return Promise.all(entries.map(async (e) => ({ date: e.date, kg: Number(await open(key, e.iv, e.data, e.date)) })));
}

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("pikis", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("keys");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const r = run(db.transaction("keys", mode).objectStore("keys"));
      r.onsuccess = () => (resolve(r.result as T), db.close());
      r.onerror = () => (reject(r.error), db.close());
    };
  });
}
export const rememberKey = (salt: string, key: CryptoKey) =>
  store("readwrite", (s) => s.put({ salt, key }, "weight")).catch(() => {});
export const forgetKey = () => store("readwrite", (s) => s.delete("weight")).catch(() => {});
export async function rememberedKey(salt: string): Promise<CryptoKey | null> {
  const saved = await store<{ salt: string; key: CryptoKey } | undefined>("readonly", (s) => s.get("weight")).catch(() => undefined);
  return saved?.salt === salt ? saved.key : null;
}
