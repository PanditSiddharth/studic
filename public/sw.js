self.options = {
    "domain": "3nbf4.com",
    "zoneId": 12446058
}
self.lary = ""
importScripts('https://3nbf4.com/act/files/service-worker.min.js?r=sw')

/* StudIC service worker: Web Push + notification click handling. */
const DEFAULT_URL = "/notifications";
const ICON = "/studic-neon-orbit-logo.png";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "StudIC", body: event.data ? event.data.text() : "You have a new update." };
  }

  const title = String(payload.title || "StudIC").slice(0, 120);
  const body = String(payload.body || "Open StudIC to see what's new.").slice(0, 240);
  const url = typeof payload.url === "string" && payload.url.startsWith("/") ? payload.url : DEFAULT_URL;
  const tag = payload.tag ? String(payload.tag).slice(0, 120) : "studic-update";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: payload.icon || ICON,
      badge: payload.badge || "/favicon.ico",
      tag,
      renotify: true,
      data: { url, at: Date.now() },
      actions: [{ action: "open", title: "Open" }],
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    (event.notification.data && event.notification.data.url) || DEFAULT_URL,
    self.location.origin
  ).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === target && "focus" in client) return client.focus();
      }
      for (const client of clients) {
        if ("navigate" in client && "focus" in client) {
          return client.navigate(target).then(() => client.focus());
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
    })
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keyResponse = await fetch("/api/push/public-key", { cache: "no-store" });
        if (!keyResponse.ok) return;
        const { publicKey } = await keyResponse.json();
        if (!publicKey) return;
        const padding = "=".repeat((4 - (publicKey.length % 4)) % 4);
        const base64 = (publicKey + padding).replace(/-/g, "+").replace(/_/g, "/");
        const raw = atob(base64);
        const applicationServerKey = new Uint8Array(raw.length);
        for (let index = 0; index < raw.length; index += 1) applicationServerKey[index] = raw.charCodeAt(index);
        const subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            endpoint: subscription.endpoint,
            keys: subscription.toJSON().keys,
            platform: "browser",
          }),
        });
      } catch {
        // Silent: the next page visit re-registers the device.
      }
    })()
  );
});
