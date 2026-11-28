import type { NotificationCategory } from "@/modals/notification.model";

export const NOTIFICATION_DEFAULTS = {
  cooldownMinutes: 120,
  maxPerHour: 20,
  chatBatchSeconds: 120,
  chatMaxPerHour: 12,
  batchSize: 400,
  maxAttempts: 5,
  expiryDays: 90,
  quietHours: { enabled: false, start: "22:00", end: "07:00", timezone: "Asia/Kolkata" },
} as const;

export const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
};

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const normalizeClock = (value: unknown, fallback: string) => {
  const text = String(value ?? "").trim();
  return TIME_PATTERN.test(text) ? text : fallback;
};

const minutesFromClock = (value: string) => {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
};

/** Local minutes-of-day in a named time zone, falling back to the server zone. */
export const zonedMinutes = (date: Date, timezone: string) => {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
    const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
    return (hour % 24) * 60 + minute;
  } catch {
    return date.getHours() * 60 + date.getMinutes();
  }
};

/**
 * Quiet hours may wrap midnight (22:00 -> 07:00). The check is deliberately
 * side-effect free so it can be unit tested and reused by push + in-app logic.
 */
export const isQuietHours = (
  date: Date,
  quietHours: { enabled?: boolean; start?: string; end?: string; timezone?: string } | null | undefined
) => {
  if (!quietHours?.enabled) return false;
  const start = normalizeClock(quietHours.start, "22:00");
  const end = normalizeClock(quietHours.end, "07:00");
  const now = zonedMinutes(date, String(quietHours.timezone || "Asia/Kolkata"));
  const from = minutesFromClock(start);
  const to = minutesFromClock(end);
  if (from === to) return false;
  if (from < to) return now >= from && now < to;
  return now >= from || now < to;
};

const SITE_HOSTS = () => {
  const hosts = new Set<string>();
  for (const raw of [process.env.NEXT_PUBLIC_DOMAIN, process.env.DOMAIN]) {
    if (!raw) continue;
    try {
      hosts.add(new URL(raw).hostname.toLowerCase());
    } catch {
      // Ignore malformed deployment configuration.
    }
  }
  hosts.add("studic.in");
  hosts.add("www.studic.in");
  return hosts;
};

/**
 * Notification destinations are rendered as links and delivered to service
 * workers, so only same-site paths or known HTTPS hosts are accepted.
 * This prevents javascript:, data:, protocol-relative and open-redirect URLs.
 */
export const safeNotificationUrl = (raw: unknown, fallback = "/notifications") => {
  const value = String(raw ?? "").trim();
  if (!value) return fallback;
  if (value.length > 2048) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  if (value.startsWith("//")) return fallback;

  if (value.startsWith("/")) {
    if (value.startsWith("/api/") || value.startsWith("/admin")) return fallback;
    return value;
  }

  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return fallback;
    if (!SITE_HOSTS().has(url.hostname.toLowerCase())) return fallback;
    return `${url.pathname}${url.search}${url.hash}` || fallback;
  } catch {
    return fallback;
  }
};

export type DeliveryInput = {
  category: NotificationCategory;
  requested: { inApp: boolean; push: boolean; email: boolean };
  user: {
    inApp: boolean;
    push: boolean;
    email: boolean;
    categories: Record<NotificationCategory, boolean>;
    quietHours: { enabled: boolean; start: string; end: string; timezone: string };
    chat?: { inAppEnabled: boolean; pushEnabled: boolean };
  };
  global: {
    pushEnabled: boolean;
    chatPushEnabled: boolean;
    categoryEnabled: Record<NotificationCategory, boolean>;
    quietHoursDefault: { enabled: boolean; start: string; end: string; timezone: string };
  };
  now: Date;
  isChat?: boolean;
  isEmergency?: boolean;
  muted?: boolean;
  activeConversation?: boolean;
  lastGroupDeliveryAt?: Date | null;
  cooldownMinutes?: number;
  deliveriesLastHour?: number;
  maxPerHour?: number;
};

export type DeliveryDecision = {
  inApp: boolean;
  push: boolean;
  email: boolean;
  reason:
    | "ok"
    | "category-disabled"
    | "channel-disabled"
    | "muted"
    | "active-conversation"
    | "quiet-hours"
    | "cooldown"
    | "rate-limited"
    | "chat-disabled";
};

/**
 * Single source of truth for whether a delivery should create an in-app record
 * and/or a push notification. Delivery, read and engagement remain separate
 * states in the database; this only decides channels.
 */
export const evaluateDelivery = (input: DeliveryInput): DeliveryDecision => {
  const categoryEnabled =
    Boolean(input.global.categoryEnabled?.[input.category]) &&
    Boolean(input.user.categories?.[input.category]);

  if (!categoryEnabled) {
    return { inApp: false, push: false, email: false, reason: "category-disabled" };
  }
  if (input.isChat) {
    if (!input.user.chat?.inAppEnabled && !input.user.chat?.pushEnabled) {
      return { inApp: false, push: false, email: false, reason: "chat-disabled" };
    }
  }
  if (input.muted && !input.isEmergency) {
    return { inApp: false, push: false, email: false, reason: "muted" };
  }

  const inAppRequested = input.requested.inApp && input.user.inApp;
  const inApp = input.isChat
    ? inAppRequested && (input.user.chat?.inAppEnabled ?? true)
    : inAppRequested;

  let push = input.requested.push && input.user.push && input.global.pushEnabled;
  if (input.isChat) push = push && input.global.chatPushEnabled && (input.user.chat?.pushEnabled ?? true);

  let reason: DeliveryDecision["reason"] = "ok";

  if (input.isChat && input.activeConversation) {
    push = false;
    reason = "active-conversation";
  }

  const quiet = isQuietHours(input.now, input.user.quietHours) ||
    isQuietHours(input.now, input.global.quietHoursDefault);
  if (push && quiet && !input.isEmergency) {
    push = false;
    reason = "quiet-hours";
  }

  if (push && !input.isEmergency && input.lastGroupDeliveryAt) {
    const cooldownMs = Math.max(0, Number(input.cooldownMinutes ?? NOTIFICATION_DEFAULTS.cooldownMinutes)) * 60_000;
    if (cooldownMs > 0 && input.now.getTime() - input.lastGroupDeliveryAt.getTime() < cooldownMs) {
      push = false;
      reason = "cooldown";
    }
  }

  if (
    push &&
    !input.isEmergency &&
    typeof input.deliveriesLastHour === "number" &&
    input.deliveriesLastHour >= Number(input.maxPerHour ?? NOTIFICATION_DEFAULTS.maxPerHour)
  ) {
    push = false;
    reason = "rate-limited";
  }

  const email = input.requested.email && input.user.email;
  if (!inApp && !push && !email && reason === "ok") reason = "channel-disabled";

  return { inApp, push, email, reason };
};

export const chatPushBucket = (now: Date, windowSeconds: number) => {
  const seconds = Math.max(30, Number(windowSeconds) || NOTIFICATION_DEFAULTS.chatBatchSeconds);
  return Math.floor(now.getTime() / (seconds * 1000));
};

export const buildChatNotification = (input: {
  senderName: string;
  count: number;
  preview?: string;
  previewEnabled?: boolean;
}) => {
  const sender = input.senderName || "Someone";
  const count = Math.max(1, Math.floor(input.count || 1));
  const title = count > 1 ? `${sender} sent ${count} new messages` : `${sender} sent you a message`;
  const preview = input.previewEnabled === false ? "" : String(input.preview || "").trim().slice(0, 140);
  return {
    title,
    body: preview || (count > 1 ? `Open the conversation to read ${count} new messages.` : "Open the conversation to reply."),
  };
};

/** Cursor helpers: ObjectId cursors are stable and avoid skip/offset costs. */
export const encodeCursor = (value: string) => Buffer.from(value, "utf8").toString("base64url");
export const decodeCursor = (value: unknown) => {
  if (!value) return null;
  try {
    const decoded = Buffer.from(String(value), "base64url").toString("utf8");
    return /^[a-f0-9]{24}$/i.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
};

export const relativeTime = (value: string | Date | null | undefined, now = new Date()) => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (seconds < 45) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
