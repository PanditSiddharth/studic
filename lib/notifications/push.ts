import { sendNotification as webpushSendNotification, setVapidDetails as webpushSetVapidDetails, type PushSubscription as WebPushSubscription } from "web-push";
import connectDB from "@/connectDB";
import { PushSubscriptionModel, NotificationPreferenceModel } from "@/modals/notification-preference.model";
import { NotificationDeliveryModel } from "@/modals/notification.model";
import { getGlobalNotificationSettings } from "./settings";
import { isQuietHours, safeNotificationUrl } from "./policy";

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag?: string;
  icon?: string;
  badge?: string;
  category?: string;
  notificationId?: string;
};

let configuredFor: string | null = null;

export const getVapidConfig = () => {
  const publicKey = String(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = String(process.env.VAPID_SUBJECT || "mailto:support@studic.in").trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
};

export const isPushConfigured = () => Boolean(getVapidConfig());

const configure = () => {
  const config = getVapidConfig();
  if (!config) return null;
  const fingerprint = `${config.publicKey.slice(0, 12)}:${config.subject}`;
  if (configuredFor !== fingerprint) {
    webpushSetVapidDetails(config.subject, config.publicKey, config.privateKey);
    configuredFor = fingerprint;
  }
  return config;
};

const toWebPushSubscription = (row: any): WebPushSubscription | null => {
  const endpoint = String(row?.endpoint || "");
  const p256dh = String(row?.keys?.p256dh || "");
  const auth = String(row?.keys?.auth || "");
  if (!endpoint.startsWith("https://") || !p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth } };
};

const runBounded = async <T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>) => {
  const results: R[] = [];
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      results.push(await worker(current));
    }
  });
  await Promise.all(runners);
  return results;
};

export const sendPushToSubscriptions = async (
  subscriptions: any[],
  payload: PushPayload,
  options: { userNotificationId?: string; userId?: string; notificationId?: string } = {}
) => {
  if (!configure()) {
    return { sent: 0, failed: 0, skipped: subscriptions.length, reason: "not-configured" as const };
  }
  const valid = subscriptions
    .map((row) => ({ row, subscription: toWebPushSubscription(row) }))
    .filter((entry): entry is { row: any; subscription: WebPushSubscription } => Boolean(entry.subscription));

  const safeUrl = safeNotificationUrl(payload.url);
  const body = JSON.stringify({
    title: String(payload.title || "StudIC").slice(0, 120),
    body: String(payload.body || "").slice(0, 240),
    url: safeUrl,
    tag: payload.tag ? String(payload.tag).slice(0, 120) : undefined,
    icon: payload.icon || "/studic-neon-orbit-logo.png",
    badge: payload.badge || "/favicon.ico",
    category: payload.category,
    notificationId: payload.notificationId,
    at: Date.now(),
  });

  let sent = 0;
  let failed = 0;
  const invalidEndpoints: string[] = [];

  await runBounded(valid, 8, async ({ row, subscription }) => {
    try {
      await webpushSendNotification(subscription, body, {
        TTL: 60 * 60 * 12,
        urgency: payload.category === "chat" ? "high" : "normal",
      });
      sent += 1;
      await PushSubscriptionModel.updateOne(
        { _id: row._id },
        { $set: { lastSuccessAt: new Date(), failureCount: 0, lastSeenAt: new Date() } }
      );
      if (options.userId) {
        await NotificationDeliveryModel.create({
          notification: options.notificationId || null,
          userNotification: options.userNotificationId || null,
          user: options.userId,
          channel: "push",
          status: "sent",
          provider: "web-push",
        }).catch(() => undefined);
      }
    } catch (error: any) {
      failed += 1;
      const statusCode = Number(error?.statusCode || 0);
      if (statusCode === 404 || statusCode === 410) invalidEndpoints.push(String(row.endpoint));
      await PushSubscriptionModel.updateOne(
        { _id: row._id },
        { $inc: { failureCount: 1 }, $set: { lastSeenAt: new Date() } }
      ).catch(() => undefined);
      if (options.userId) {
        await NotificationDeliveryModel.create({
          notification: options.notificationId || null,
          userNotification: options.userNotificationId || null,
          user: options.userId,
          channel: "push",
          status: "failed",
          provider: "web-push",
          error: String(error?.message || "Push failed").slice(0, 500),
        }).catch(() => undefined);
      }
    }
  });

  if (invalidEndpoints.length) {
    await PushSubscriptionModel.deleteMany({ endpoint: { $in: invalidEndpoints } }).catch(() => undefined);
  }

  return { sent, failed, skipped: subscriptions.length - valid.length, reason: "ok" as const };
};

/**
 * Sends a push notification to every enabled device of one user, respecting
 * account preferences, global push switches and quiet hours. Chat pushes are
 * additionally suppressed by the caller when the conversation is open.
 */
export const sendPushToUser = async (
  userId: string,
  payload: PushPayload,
  options: { userNotificationId?: string; notificationId?: string; isChat?: boolean; isEmergency?: boolean } = {}
) => {
  await connectDB();
  const [preference, global, subscriptions] = await Promise.all([
    NotificationPreferenceModel.findOne({ user: userId }).lean(),
    getGlobalNotificationSettings(),
    PushSubscriptionModel.find({ user: userId, enabled: true }).limit(30).lean(),
  ]);

  if (!subscriptions.length) return { sent: 0, failed: 0, skipped: 0, reason: "no-subscriptions" as const };
  if (preference?.push === false || !global.pushEnabled) {
    return { sent: 0, failed: 0, skipped: subscriptions.length, reason: "disabled" as const };
  }
  if (options.isChat && (global.chatPushEnabled === false || (preference as any)?.chat?.pushEnabled === false)) {
    return { sent: 0, failed: 0, skipped: subscriptions.length, reason: "chat-disabled" as const };
  }
  const quiet = preference?.quietHours?.enabled
    ? preference.quietHours
    : global.quietHoursDefault?.enabled
      ? global.quietHoursDefault
      : null;
  if (!options.isEmergency && isQuietHours(new Date(), quiet)) {
    return { sent: 0, failed: 0, skipped: subscriptions.length, reason: "quiet-hours" as const };
  }

  return sendPushToSubscriptions(subscriptions, payload, {
    userId,
    userNotificationId: options.userNotificationId,
    notificationId: options.notificationId,
  });
};
