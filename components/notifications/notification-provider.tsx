"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";
import {
  clearReadNotifications,
  deleteNotification,
  getNotificationPreferences,
  getNotifications,
  heartbeatPresence,
  markAllNotificationsRead,
  markNotificationRead,
  recordNotificationClick,
  removePushDevice,
  sendTestPushNotification,
} from "@/server-functions/notifications";
import {
  fetchVapidPublicKey,
  getExistingPushSubscription,
  registerStudicServiceWorker,
  subscribeToPush,
  supportsPush,
  unsubscribeFromPush,
} from "@/lib/push-client";
import type { NotificationView, PushDeviceView } from "@/lib/notifications/types";

type NotificationContextValue = {
  unreadCount: number;
  items: NotificationView[];
  loading: boolean;
  connected: boolean;
  pushSupported: boolean;
  pushConfigured: boolean;
  pushEnabled: boolean;
  permission: NotificationPermission | "unsupported";
  devices: PushDeviceView[];
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  remove: (id: string) => Promise<void>;
  clearRead: () => Promise<void>;
  openNotification: (item: NotificationView) => Promise<void>;
  enablePush: () => Promise<void>;
  disablePush: () => Promise<void>;
  reloadDevices: () => Promise<void>;
  removeDevice: (id: string) => Promise<void>;
  testPush: () => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationView[]>([]);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pushConfigured, setPushConfigured] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [devices, setDevices] = useState<PushDeviceView[]>([]);
  const [pushSupported, setPushSupported] = useState(false);
  const seenIds = useRef<Set<string>>(new Set());
  const pathRef = useRef(pathname);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    queueMicrotask(() => setPushSupported(supportsPush()));
  }, []);

  const showToast = useCallback(
    (item: NotificationView) => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (pathRef.current.startsWith("/notifications")) return;
      toast(
        <button
          type="button"
          className="w-full text-left"
          onClick={() => {
            void recordNotificationClick(item._id).then((result) => {
              const url = result && "url" in result && typeof result.url === "string" ? result.url : item.url || "/notifications";
              router.push(url);
            });
          }}
        >
          <span className="block text-xs font-semibold">{item.title}</span>
          <span className="mt-0.5 line-clamp-2 block text-xs opacity-80">{item.body}</span>
        </button>,
        { autoClose: 6500, closeOnClick: true, draggable: true }
      );
    },
    [router]
  );

  const mergeItems = useCallback(
    (incoming: NotificationView[], announce = false) => {
      if (!incoming.length) return;
      setItems((current) => {
        const map = new Map(current.map((item) => [item._id, item]));
        for (const item of incoming) map.set(item._id, item);
        return Array.from(map.values())
          .sort((a, b) => new Date(b.lastEventAt).getTime() - new Date(a.lastEventAt).getTime())
          .slice(0, 12);
      });
      if (announce) {
        for (const item of incoming) {
          if (!seenIds.current.has(item._id)) {
            seenIds.current.add(item._id);
            if (!item.readAt) showToast(item);
          }
        }
      }
    },
    [showToast]
  );

  const refresh = useCallback(async () => {
    if (status !== "authenticated") return;
    try {
      const result = await getNotifications({ limit: 12 });
      if (result && !("error" in result)) {
        setUnreadCount(result.unreadCount);
        mergeItems(result.items, false);
      }
    } catch {
      // Best-effort refresh; the stream or the next tick retries.
    }
  }, [mergeItems, status]);

  useEffect(() => {
    if (status !== "authenticated") {
      queueMicrotask(() => {
        setItems([]);
        setUnreadCount(0);
        setConnected(false);
      });
      return;
    }
    let cancelled = false;
    queueMicrotask(() => setLoading(true));
    void (async () => {
      const result = await getNotifications({ limit: 12 });
      if (cancelled) return;
      if (result && !("error" in result)) {
        setUnreadCount(result.unreadCount);
        result.items.forEach((item) => seenIds.current.add(item._id));
        setItems(result.items);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    void (async () => {
      const result = await getNotificationPreferences();
      if (cancelled || !result || "error" in result) return;
      setPushConfigured(result.pushConfigured);
      setDevices(result.devices);
      if (pushSupported) {
        setPermission(Notification.permission);
        const subscription = await getExistingPushSubscription();
        setPushEnabled(Boolean(subscription) && Notification.permission === "granted");
      }
      await registerStudicServiceWorker();
    })();
    return () => {
      cancelled = true;
    };
  }, [pushSupported, status]);

  useEffect(() => {
    if (status !== "authenticated" || typeof window === "undefined") return;
    let closed = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const scheduleReconnect = () => {
      if (closed) return;
      attempt += 1;
      const delay = Math.min(60_000, 2_000 * Math.pow(2, Math.min(attempt, 5)));
      void refresh();
      reconnectTimer = setTimeout(connect, delay);
    };

    const connect = () => {
      if (closed) return;
      if (typeof EventSource === "undefined") {
        scheduleReconnect();
        return;
      }
      try {
        source = new EventSource("/api/notifications/stream");
      } catch {
        scheduleReconnect();
        return;
      }
      source.addEventListener("ready", () => {
        attempt = 0;
        setConnected(true);
      });
      source.addEventListener("unread", (event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data);
          if (typeof data?.count === "number") setUnreadCount(data.count);
        } catch {
          // Ignore malformed events.
        }
      });
      source.addEventListener("notification", (event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data);
          if (Array.isArray(data?.items)) mergeItems(data.items, true);
        } catch {
          // Ignore malformed events.
        }
      });
      source.addEventListener("error", () => {
        source?.close();
        source = null;
        setConnected(false);
        scheduleReconnect();
      });
    };

    connect();

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      void refresh();
      if (!source || source.readyState === EventSource.CLOSED) {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        attempt = 0;
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      source?.close();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mergeItems, refresh, status]);

  useEffect(() => {
    if (status !== "authenticated") return;
    const tick = () => {
      if (document.visibilityState === "visible") void heartbeatPresence();
    };
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, [status]);

  const markRead = useCallback(async (id: string) => {
    setItems((current) =>
      current.map((item) => (item._id === id ? { ...item, readAt: new Date().toISOString() } : item))
    );
    const result = await markNotificationRead(id);
    if (result && "error" in result) {
      toast.error(result.error);
    } else if (result && "unreadCount" in result) {
      setUnreadCount(result.unreadCount);
    }
  }, []);

  const markAllRead = useCallback(async () => {
    const now = new Date().toISOString();
    setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt || now })));
    setUnreadCount(0);
    const result = await markAllNotificationsRead();
    if (result && "error" in result) toast.error(result.error);
  }, []);

  const remove = useCallback(async (id: string) => {
    setItems((current) => current.filter((item) => item._id !== id));
    const result = await deleteNotification(id);
    if (result && "error" in result) toast.error(result.error);
    else if (result && "unreadCount" in result) setUnreadCount(result.unreadCount);
  }, []);

  const clearRead = useCallback(async () => {
    setItems((current) => current.filter((item) => !item.readAt));
    const result = await clearReadNotifications();
    if (result && "error" in result) toast.error(result.error);
  }, []);

  const openNotification = useCallback(
    async (item: NotificationView) => {
      setItems((current) =>
        current.map((row) =>
          row._id === item._id ? { ...row, readAt: row.readAt || new Date().toISOString() } : row
        )
      );
      setUnreadCount((count) => Math.max(0, count - (item.readAt ? 0 : 1)));
      const result = await recordNotificationClick(item._id);
      const url = result && "url" in result && typeof result.url === "string" ? result.url : item.url || "/notifications";
      router.push(url);
    },
    [router]
  );

  const reloadDevices = useCallback(async () => {
    const result = await getNotificationPreferences();
    if (result && !("error" in result)) {
      setDevices(result.devices);
      setPushConfigured(result.pushConfigured);
    }
  }, []);

  const enablePush = useCallback(async () => {
    if (!pushSupported) {
      toast.error("This browser does not support push notifications.");
      return;
    }
    const publicKey = await fetchVapidPublicKey();
    if (!publicKey) {
      toast.error("Browser notifications are not configured on this deployment yet.");
      return;
    }
    const result = await subscribeToPush(publicKey);
    if ("error" in result) {
      toast.error(result.error);
      setPermission(Notification.permission);
      return;
    }
    setPushEnabled(true);
    setPermission("granted");
    await reloadDevices();
    toast.success("Notifications enabled on this device.");
  }, [pushSupported, reloadDevices]);

  const disablePush = useCallback(async () => {
    await unsubscribeFromPush();
    setPushEnabled(false);
    await reloadDevices();
    toast.info("Notifications disabled on this device.");
  }, [reloadDevices]);

  const removeDevice = useCallback(
    async (id: string) => {
      const result = await removePushDevice(id);
      if (result && "error" in result) toast.error(result.error);
      else {
        toast.success("Device removed");
        await reloadDevices();
      }
    },
    [reloadDevices]
  );

  const testPush = useCallback(async () => {
    const result = await sendTestPushNotification();
    if (result && "error" in result) toast.error(result.error);
    else if (result && "sent" in result && result.sent === 0) {
      toast.info("No active push device received the test. Enable notifications on this device first.");
    } else {
      toast.success("Test notification sent.");
    }
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      unreadCount,
      items,
      loading,
      connected,
      pushSupported,
      pushConfigured,
      pushEnabled,
      permission,
      devices,
      refresh,
      markRead,
      markAllRead,
      remove,
      clearRead,
      openNotification,
      enablePush,
      disablePush,
      reloadDevices,
      removeDevice,
      testPush,
    }),
    [
      unreadCount,
      items,
      loading,
      connected,
      pushSupported,
      pushConfigured,
      pushEnabled,
      permission,
      devices,
      refresh,
      markRead,
      markAllRead,
      remove,
      clearRead,
      openNotification,
      enablePush,
      disablePush,
      reloadDevices,
      removeDevice,
      testPush,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error("useNotifications must be used inside NotificationProvider");
  return context;
}
