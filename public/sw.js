// Only shows notifications. Nothing is stored for offline use, so the app is always the newest one.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let note = { title: "Pikis", body: "Pažiūrėk, kas naujo.", hash: "siandien" };
  try {
    note = e.data.json();
  } catch {
    /* shows the general text */
  }
  e.waitUntil(self.registration.showNotification(note.title, { body: note.body, icon: "/icon-192.png", badge: "/badge.png", tag: note.hash, data: note.hash, lang: "lt" }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = `/#${e.notification.data}`;
  e.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      open.postMessage({ hash: e.notification.data });
    })(),
  );
});
