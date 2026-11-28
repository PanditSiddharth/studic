"use server";

import mongoose from "mongoose";
import connectDB from "@/connectDB";
import {
  NotificationModel,
  UserNotificationModel,
  type NotificationCategory,
} from "@/modals/notification.model";
import {
  NotificationFollowModel,
  NotificationPreferenceModel,
  PushSubscriptionModel,
} from "@/modals/notification-preference.model";
import { PresenceModel } from "@/modals/notification-job.model";
import { ChatModel } from "@/modals/chat.model";
import { getSessionUser } from "./user";
import { consumeServerRateLimit } from "@/lib/server-rate-limit";
import {
  ensureUserNotificationPreference,
  getUserNotificationPreference,
  normalizePreference,
} from "@/lib/notifications/settings";
import {
  clampInt,
  decodeCursor,
  encodeCursor,
  normalizeClock,
  safeNotificationUrl,
} from "@/lib/notifications/policy";
import { isPushConfigured, sendPushToUser } from "@/lib/notifications/push";
import { mapNotification } from "@/lib/notifications/serialize";
import type {
  NotificationPage,
  NotificationPreferenceView,
  PushDeviceView,
} from "@/lib/notifications/types";
import type { FollowType } from "@/modals/notification.model";

const unreadFilter = (userId: string) => ({
  user: userId,
  readAt: null,
  inAppVisible: { $ne: false },
  dismissedAt: null,
});

export async function getUnreadNotificationCount() {
  const user = await getSessionUser();
  if (!user?._id) return { count: 0 };
  try {
    await connectDB();
    const count = await UserNotificationModel.countDocuments(unreadFilter(String(user._id)));
    return { count };
  } catch (error) {
    console.error("Error counting notifications", error);
    return { count: 0 };
  }
}

export async function getNotifications(input: {
  filter?: "all" | "unread";
  cursor?: string | null;
  limit?: number;
} = {}): Promise<NotificationPage | { error: string }> {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to see notifications", items: [], nextCursor: null, unreadCount: 0 } as any;
  const limiter = await consumeServerRateLimit(`notifications:read:${user._id}`, 180, 60_000);
  if (!limiter.allowed) return { error: `Too many requests. Try again in ${limiter.retryAfter}s.` };

  try {
    await connectDB();
    const limit = clampInt(input.limit, 1, 50, 20);
    const cursor = decodeCursor(input.cursor);
    const query: Record<string, unknown> = {
      user: user._id,
      inAppVisible: { $ne: false },
      dismissedAt: null,
    };
    if (input.filter === "unread") query.readAt = null;
    if (cursor) query._id = { $lt: new mongoose.Types.ObjectId(cursor) };

    const [rows, unreadCount] = await Promise.all([
      UserNotificationModel.find(query)
        .sort({ _id: -1 })
        .limit(limit + 1)
        .lean(),
      UserNotificationModel.countDocuments(unreadFilter(String(user._id))),
    ]);
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map(mapNotification),
      nextCursor: hasMore ? encodeCursor(String(page[page.length - 1]?._id || "")) : null,
      unreadCount,
    };
  } catch (error: any) {
    console.error("Error loading notifications", error);
    return { error: error?.message || "Could not load notifications" };
  }
}

export async function markNotificationRead(notificationId: string) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to update notifications" };
  if (!mongoose.isValidObjectId(notificationId)) return { error: "Notification not found" };
  const limiter = await consumeServerRateLimit(`notifications:write:${user._id}`, 120, 60_000);
  if (!limiter.allowed) return { error: `Too many requests. Try again in ${limiter.retryAfter}s.` };
  try {
    await connectDB();
    const updated = await UserNotificationModel.findOneAndUpdate(
      { _id: notificationId, user: user._id, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true }
    ).lean();
    if (updated?.notification) {
      await NotificationModel.updateOne({ _id: updated.notification }, { $inc: { "stats.read": 1 } });
    }
    const unreadCount = await UserNotificationModel.countDocuments(unreadFilter(String(user._id)));
    return { success: true, unreadCount };
  } catch (error: any) {
    console.error("Error marking notification read", error);
    return { error: error?.message || "Could not update the notification" };
  }
}

export async function markAllNotificationsRead() {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to update notifications" };
  const limiter = await consumeServerRateLimit(`notifications:write:${user._id}`, 120, 60_000);
  if (!limiter.allowed) return { error: `Too many requests. Try again in ${limiter.retryAfter}s.` };
  try {
    await connectDB();
    const groups = await UserNotificationModel.aggregate([
      { $match: { user: new mongoose.Types.ObjectId(String(user._id)), readAt: null, notification: { $ne: null } } },
      { $group: { _id: "$notification", count: { $sum: 1 } } },
    ]);
    const result = await UserNotificationModel.updateMany(unreadFilter(String(user._id)), {
      $set: { readAt: new Date() },
    });
    if (groups.length) {
      await NotificationModel.bulkWrite(
        groups.map((group: any) => ({
          updateOne: {
            filter: { _id: group._id },
            update: { $inc: { "stats.read": group.count } },
          },
        })),
        { ordered: false }
      );
    }
    return { success: true, updated: result.modifiedCount || 0, unreadCount: 0 };
  } catch (error: any) {
    console.error("Error marking all notifications read", error);
    return { error: error?.message || "Could not update notifications" };
  }
}

export async function deleteNotification(notificationId: string) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to update notifications" };
  if (!mongoose.isValidObjectId(notificationId)) return { error: "Notification not found" };
  try {
    await connectDB();
    const result = await UserNotificationModel.deleteOne({ _id: notificationId, user: user._id });
    if (!result.deletedCount) return { error: "Notification not found" };
    const unreadCount = await UserNotificationModel.countDocuments(unreadFilter(String(user._id)));
    return { success: true, unreadCount };
  } catch (error: any) {
    console.error("Error deleting notification", error);
    return { error: error?.message || "Could not delete the notification" };
  }
}

export async function clearReadNotifications() {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to update notifications" };
  try {
    await connectDB();
    const result = await UserNotificationModel.deleteMany({
      user: user._id,
      readAt: { $ne: null },
    });
    return { success: true, deleted: result.deletedCount || 0 };
  } catch (error: any) {
    console.error("Error clearing notifications", error);
    return { error: error?.message || "Could not clear read notifications" };
  }
}

export async function recordNotificationClick(notificationId: string) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to open notifications" };
  if (!mongoose.isValidObjectId(notificationId)) return { error: "Notification not found" };
  try {
    await connectDB();
    const row = await UserNotificationModel.findOneAndUpdate(
      { _id: notificationId, user: user._id },
      { $set: { readAt: new Date(), clickedAt: new Date() } },
      { new: true }
    ).lean();
    if (!row) return { error: "Notification not found" };
    if (row.notification) {
      await NotificationModel.updateOne({ _id: row.notification }, { $inc: { "stats.clicked": 1 } });
    }
    return { success: true, url: safeNotificationUrl(row.url, "/notifications") };
  } catch (error: any) {
    console.error("Error recording notification click", error);
    return { error: error?.message || "Could not open the notification" };
  }
}

export async function getNotificationPreferences(): Promise<
  | { preference: NotificationPreferenceView; pushConfigured: boolean; devices: PushDeviceView[] }
  | { error: string }
> {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage notification settings" };
  try {
    await connectDB();
    const [preference, devices] = await Promise.all([
      getUserNotificationPreference(String(user._id)),
      PushSubscriptionModel.find({ user: user._id })
        .select("deviceId platform userAgent enabled lastSeenAt createdOn")
        .sort({ createdOn: -1 })
        .limit(20)
        .lean(),
    ]);
    return {
      preference,
      pushConfigured: isPushConfigured(),
      devices: devices.map((device: any) => ({
        _id: String(device._id),
        endpoint: "",
        deviceId: device.deviceId || "",
        platform: device.platform || "",
        userAgent: device.userAgent || "",
        enabled: device.enabled !== false,
        lastSeenAt: device.lastSeenAt ? new Date(device.lastSeenAt).toISOString() : undefined,
        createdAt: device.createdOn ? new Date(device.createdOn).toISOString() : undefined,
      })),
    };
  } catch (error: any) {
    console.error("Error loading notification preferences", error);
    return { error: error?.message || "Could not load notification settings" };
  }
}

export async function updateNotificationPreferences(input: Partial<NotificationPreferenceView>) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage notification settings" };
  const limiter = await consumeServerRateLimit(`notifications:prefs:${user._id}`, 60, 60_000);
  if (!limiter.allowed) return { error: `Too many requests. Try again in ${limiter.retryAfter}s.` };
  try {
    await connectDB();
    const current = await ensureUserNotificationPreference(String(user._id));
    const categories = { ...current.categories };
    for (const key of Object.keys(categories) as NotificationCategory[]) {
      if (typeof input.categories?.[key] === "boolean") categories[key] = Boolean(input.categories[key]);
    }
    const quietHours = {
      enabled: typeof input.quietHours?.enabled === "boolean" ? input.quietHours.enabled : current.quietHours.enabled,
      start: normalizeClock(input.quietHours?.start, current.quietHours.start),
      end: normalizeClock(input.quietHours?.end, current.quietHours.end),
      timezone: String(input.quietHours?.timezone || current.quietHours.timezone).slice(0, 80),
    };
    const chat = {
      notificationsEnabled:
        typeof input.chat?.notificationsEnabled === "boolean"
          ? input.chat.notificationsEnabled
          : current.chat.notificationsEnabled,
      pushEnabled: typeof input.chat?.pushEnabled === "boolean" ? input.chat.pushEnabled : current.chat.pushEnabled,
      inAppEnabled: typeof input.chat?.inAppEnabled === "boolean" ? input.chat.inAppEnabled : current.chat.inAppEnabled,
      soundEnabled: typeof input.chat?.soundEnabled === "boolean" ? input.chat.soundEnabled : current.chat.soundEnabled,
      previewEnabled:
        typeof input.chat?.previewEnabled === "boolean" ? input.chat.previewEnabled : current.chat.previewEnabled,
    };
    const payload = {
      inApp: typeof input.inApp === "boolean" ? input.inApp : current.inApp,
      push: typeof input.push === "boolean" ? input.push : current.push,
      email: typeof input.email === "boolean" ? input.email : current.email,
      categories,
      quietHours,
      chat,
      readReceipts: typeof input.readReceipts === "boolean" ? input.readReceipts : current.readReceipts,
      showLastSeen: typeof input.showLastSeen === "boolean" ? input.showLastSeen : current.showLastSeen,
    };
    const updated = await NotificationPreferenceModel.findOneAndUpdate(
      { user: user._id },
      { $set: payload },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return { success: true, preference: normalizePreference(updated) };
  } catch (error: any) {
    console.error("Error updating notification preferences", error);
    return { error: error?.message || "Could not save notification settings" };
  }
}

export async function removePushDevice(deviceId: string) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage devices" };
  if (!mongoose.isValidObjectId(deviceId)) return { error: "Device not found" };
  try {
    await connectDB();
    const result = await PushSubscriptionModel.deleteOne({ _id: deviceId, user: user._id });
    if (!result.deletedCount) return { error: "Device not found" };
    return { success: true };
  } catch (error: any) {
    console.error("Error removing push device", error);
    return { error: error?.message || "Could not remove this device" };
  }
}

export async function sendTestPushNotification() {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to test notifications" };
  const limiter = await consumeServerRateLimit(`notifications:testpush:${user._id}`, 3, 60_000);
  if (!limiter.allowed) return { error: `Try again in ${limiter.retryAfter}s.` };
  try {
    const result = await sendPushToUser(String(user._id), {
      title: "StudIC notifications are on",
      body: "This is a test notification. You can change this any time in settings.",
      url: "/settings/notifications",
      tag: "studic-test",
    });
    return { success: true, ...result };
  } catch (error: any) {
    return { error: error?.message || "Could not send a test notification" };
  }
}

export async function heartbeatPresence(chatId?: string | null) {
  const user = await getSessionUser();
  if (!user?._id) return { ok: false };
  try {
    await connectDB();
    let activeChatId: string | null = null;
    if (chatId && mongoose.isValidObjectId(chatId)) {
      const allowed = await ChatModel.exists({ _id: chatId, participants: user._id });
      if (allowed) activeChatId = chatId;
    }
    const now = new Date();
    const presenceUpdate: Record<string, unknown> = { lastSeenAt: now };
    if (chatId !== undefined) presenceUpdate.activeChatId = activeChatId;
    await Promise.all([
      PresenceModel.updateOne(
        { user: user._id },
        { $set: presenceUpdate },
        { upsert: true }
      ),
      NotificationPreferenceModel.updateOne(
        { user: user._id },
        { $set: { lastSeenAt: now } },
        { upsert: true }
      ),
    ]);
    return { ok: true, serverTime: now.toISOString() };
  } catch (error) {
    console.error("Error updating presence", error);
    return { ok: false };
  }
}

export async function getMyFollows() {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage follows", follows: [] as Array<{ _id: string; type: FollowType; targetId: string; label: string }> };
  try {
    await connectDB();
    const follows = await NotificationFollowModel.find({ user: user._id })
      .sort({ createdOn: -1 })
      .limit(200)
      .lean();
    return {
      follows: follows.map((follow: any) => ({
        _id: String(follow._id),
        type: follow.type as FollowType,
        targetId: follow.targetId,
        label: follow.label || follow.targetId,
      })),
    };
  } catch (error: any) {
    console.error("Error loading follows", error);
    return { error: error?.message || "Could not load follows", follows: [] };
  }
}

export async function toggleFollow(input: { type: FollowType; targetId: string; label?: string }) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to follow updates" };
  const type = ["course", "category", "product"].includes(input.type) ? input.type : null;
  const targetId = String(input.targetId || "").trim().slice(0, 120);
  if (!type || !targetId) return { error: "Choose something to follow" };
  try {
    await connectDB();
    const existing = await NotificationFollowModel.findOne({ user: user._id, type, targetId }).lean();
    if (existing) {
      await NotificationFollowModel.deleteOne({ _id: existing._id });
      return { success: true, following: false };
    }
    await NotificationFollowModel.updateOne(
      { user: user._id, type, targetId },
      { $setOnInsert: { user: user._id, type, targetId, label: String(input.label || "").slice(0, 160) } },
      { upsert: true }
    );
    return { success: true, following: true };
  } catch (error: any) {
    console.error("Error toggling follow", error);
    return { error: error?.message || "Could not update this follow" };
  }
}
