import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Set by App: called when the session has ended. */
export const session = { onEnd: () => {} };

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const isText = typeof body === "string";
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": isText ? "text/plain" : "application/json" },
      body: body === undefined || isText ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Nėra ryšio. Pabandyk dar kartą.", 0);
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    if (res.status === 401) session.onEnd();
    throw new ApiError(data?.error ?? "Kažkas nepavyko. Pabandyk dar kartą.", res.status);
  }
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : "Kažkas nepavyko. Pabandyk dar kartą.");

/** Loads data now, whenever the app comes back to the front, and optionally every few seconds while it is on screen. */
export function useData<T>(path: string, everySeconds = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setData(await api<T>(path));
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [path]);
  useEffect(() => {
    void reload();
    const onShow = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", onShow);
    const timer = everySeconds ? setInterval(onShow, everySeconds * 1000) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      clearInterval(timer);
    };
  }, [reload, everySeconds]);
  return { data, error, reload };
}

const pad = (n: number) => String(n).padStart(2, "0");
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const utc = (date: string) => new Date(`${date}T00:00:00Z`);
export const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 864e5);

const MONTHS = ["sausio", "vasario", "kovo", "balandžio", "gegužės", "birželio", "liepos", "rugpjūčio", "rugsėjo", "spalio", "lapkričio", "gruodžio"];
const MONTH_NAMES = ["Sausis", "Vasaris", "Kovas", "Balandis", "Gegužė", "Birželis", "Liepa", "Rugpjūtis", "Rugsėjis", "Spalis", "Lapkritis", "Gruodis"];
const DAYS = ["Sekmadienis", "Pirmadienis", "Antradienis", "Trečiadienis", "Ketvirtadienis", "Penktadienis", "Šeštadienis"];
export const dayText = (date: string) => `${DAYS[utc(date).getUTCDay()]}, ${shortDay(date)}`;
export const shortDay = (date: string) => `${MONTHS[utc(date).getUTCMonth()]} ${utc(date).getUTCDate()} d.`;
/** "šiandien 18:40" or "gruodžio 25 d. 18:40" */
export function when(time: number) {
  const d = new Date(time);
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `${date === today() ? "šiandien" : shortDay(date)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const monthName = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1];

/** 8240 becomes "8 240", 57.5 becomes "57,5". */
export function num(n: number, digits = 1) {
  const [whole, part] = Math.abs(Math.round(n * 10 ** digits) / 10 ** digits).toString().split(".");
  return whole.replace(/\B(?=(\d{3})+$)/g, "\u00a0") + (part ? `,${part}` : "");
}
/** 123456 cents becomes "1 234,56 €". */
export function eur(cents: number) {
  const [whole, part] = (Math.abs(cents) / 100).toFixed(2).split(".");
  return `${cents < 0 ? "−" : ""}${whole.replace(/\B(?=(\d{3})+$)/g, "\u00a0")},${part}\u00a0€`;
}
export const signed = (n: number) => {
  const text = num(n);
  return text === "0" ? "0" : `${n < 0 ? "−" : "+"}${text}`;
};
export const parseNum = (s: string) => {
  const t = s.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
