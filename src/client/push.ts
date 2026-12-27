import { api } from "./lib.ts";

/** On an iPhone this is false until the app is opened from its Home Screen icon. */
export const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export type PushState = "off" | "on" | "blocked" | "unsupported";

const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

export async function pushState(): Promise<PushState> {
  if (!canPush) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await current()) ? "on" : "off";
}

async function save(sub: PushSubscription) {
  const { endpoint, keys } = sub.toJSON();
  await api("/push", "POST", { endpoint, keys });
}

/** Must be called from a tap, because the phone asks for permission. */
export async function turnOn(): Promise<PushState> {
  if ((await Notification.requestPermission()) !== "granted") return pushState();
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api<{ key: string }>("/push");
  await save((await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })));
  return "on";
}

export async function turnOff() {
  const sub = canPush ? await current() : null;
  if (!sub) return;
  await api("/push", "DELETE", { endpoint: sub.endpoint });
  await sub.unsubscribe();
}

/** Phones sometimes change the address of their notifications, so it's sent again each time the app opens. */
export async function refreshPush() {
  try {
    if ((await pushState()) !== "on") return;
    await navigator.serviceWorker.register("/sw.js");
    await save((await current())!);
  } catch {
    /* tried again next time */
  }
}
