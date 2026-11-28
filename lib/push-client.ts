"use client";

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index);
  return output;
};

export const supportsPush = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

export const registerStudicServiceWorker = async () => {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch (error) {
    console.error("Service worker registration failed", error);
    return null;
  }
};

export const getExistingPushSubscription = async () => {
  if (!supportsPush()) return null;
  try {
    const registration = await navigator.serviceWorker.ready;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
};

export const subscribeToPush = async (publicKey: string) => {
  if (!supportsPush()) return { error: "This browser does not support notifications." as const };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      error:
        permission === "denied"
          ? "Notifications are blocked in this browser. Enable them in the browser site settings."
          : "Notification permission was not granted.",
      permission,
    } as const;
  }

  const registration = await registerStudicServiceWorker();
  if (!registration) return { error: "The notification service worker could not start." as const };
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: subscription.endpoint,
      keys: subscription.toJSON().keys,
      deviceId: getDeviceId(),
      platform: (navigator as any).userAgentData?.platform || navigator.platform || "",
    }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    return { error: String(data?.error || "Could not save this device.") as string };
  }
  return { success: true as const, subscription };
};

export const unsubscribeFromPush = async () => {
  const subscription = await getExistingPushSubscription();
  if (!subscription) return { success: true as const };
  try {
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  } catch {
    // The local subscription is still removed below; the server row will be
    // cleaned up when the endpoint is reported invalid.
  }
  await subscription.unsubscribe().catch(() => undefined);
  return { success: true as const };
};

const DEVICE_KEY = "studic-device-id";

export const getDeviceId = () => {
  try {
    const existing = window.localStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const value = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(DEVICE_KEY, value);
    return value;
  } catch {
    return "";
  }
};

export const fetchVapidPublicKey = async () => {
  try {
    const response = await fetch("/api/push/public-key", { cache: "no-store" });
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data?.publicKey === "string" ? data.publicKey : null;
  } catch {
    return null;
  }
};
