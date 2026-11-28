import mongoose from "mongoose";
import connectDB from "@/connectDB";
import { UserNotificationModel } from "@/modals/notification.model";
import { NotificationPreferenceModel } from "@/modals/notification-preference.model";
import { ConversationPreferenceModel } from "@/modals/chat-preference.model";
import { PresenceModel } from "@/modals/notification-job.model";
import { getGlobalNotificationSettings, normalizePreference } from "./settings";
import {
  buildChatNotification,
  chatPushBucket,
  evaluateDelivery,
  safeNotificationUrl,
} from "./policy";
import { enqueueJob } from "./jobs";

export interface ChatNotificationInput {
  chatId: string;
  chatKind: "direct" | "group";
  chatTitle: string;
  systemKey?: string;
  senderId: string;
  senderName: string;
  text: string;
  attachmentName?: string;
  messageId: string;
  participantIds: string[];
  messageCount?: number;
}

const ACTIVE_WINDOW_MS = 75_000;

/**
 * Creates or merges one grouped chat notification per recipient.
 *
 * - The notification row is keyed by `chat:<chatId>` so rapid messages never
 *   create an unbounded list of records.
 * - Users actively viewing the conversation receive nothing.
 * - Muted conversations and disabled chat preferences are respected.
 * - Push delivery is deduplicated per batch window and skipped for quiet hours.
 */
export async function notifyChatMessage(input: ChatNotificationInput) {
  if (!mongoose.isValidObjectId(input.chatId)) return { created: 0, skipped: 0 };
  if (input.systemKey === "all-site-users") {
    // The community chat has thousands of members; unread counts + realtime
    // are the correct channel there, not per-message push fanout.
    return { created: 0, skipped: input.participantIds.length };
  }

  await connectDB();
  const isDirect = input.chatKind === "direct";
  let recipients = Array.from(new Set(input.participantIds.map(String)))
    .filter((id) => id && id !== input.senderId && mongoose.isValidObjectId(id))
    .slice(0, 200);
  if (!recipients.length) return { created: 0, skipped: 0 };

  // Group chats: do not push to members who have not opened the app in a long
  // time. Direct/personal chats always notify the inactive recipient.
  if (!isDirect) {
    const { UserModel } = await import("@/modals/user.model");
    const activeUsers = await UserModel.find({
      _id: { $in: recipients.map((id) => new mongoose.Types.ObjectId(id)) },
      $or: [
        { lastLoginAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } },
        { lastLoginAt: null },
      ],
    })
      .select("_id")
      .lean();
    const activeSet = new Set(activeUsers.map((row: any) => String(row._id)));
    recipients = recipients.filter((id) => activeSet.has(id));
    if (!recipients.length) return { created: 0, skipped: input.participantIds.length };
  }

  const now = new Date();
  const [global, preferences, conversationPreferences, presences] = await Promise.all([
    getGlobalNotificationSettings(),
    NotificationPreferenceModel.find({ user: { $in: recipients } }).lean(),
    ConversationPreferenceModel.find({ user: { $in: recipients }, chat: input.chatId }).lean(),
    PresenceModel.find({
      user: { $in: recipients },
      lastSeenAt: { $gte: new Date(now.getTime() - ACTIVE_WINDOW_MS) },
    }).lean(),
  ]);

  const preferenceMap = new Map(preferences.map((row: any) => [String(row.user), row]));
  const conversationMap = new Map(conversationPreferences.map((row: any) => [String(row.user), row]));
  const activeSet = new Set(
    presences
      .filter((row: any) => String(row.activeChatId || "") === input.chatId)
      .map((row: any) => String(row.user))
  );

  const existing = await UserNotificationModel.find({
    user: { $in: recipients },
    dedupeKey: `chat:${input.chatId}`,
  }).lean();
  const existingMap = new Map(existing.map((row: any) => [String(row.user), row]));

  const url = safeNotificationUrl(`/chat?chat=${input.chatId}`, "/chat");
  const preview = input.text || (input.attachmentName ? `Attachment: ${input.attachmentName}` : "");
  let created = 0;
  let skipped = 0;
  const pushIds: string[] = [];

  for (const userId of recipients) {
    const conversation = conversationMap.get(userId);
    if (conversation?.mutedUntil && new Date(conversation.mutedUntil).getTime() > now.getTime()) {
      skipped += 1;
      continue;
    }
    if (conversation?.inAppEnabled === false && conversation?.pushEnabled === false) {
      skipped += 1;
      continue;
    }
    const preference = normalizePreference(preferenceMap.get(userId));
    const activeConversation = activeSet.has(userId);
    const previous = existingMap.get(userId);
    const lastPush = previous?.pushSentAt ? new Date(previous.pushSentAt) : null;
    const decision = evaluateDelivery({
      category: "chat",
      requested: { inApp: true, push: true, email: false },
      user: preference,
      global,
      now,
      isChat: true,
      activeConversation,
      lastGroupDeliveryAt: lastPush,
      // Direct/personal chats have no cooldown: every message notifies.
      cooldownMinutes: isDirect ? 0 : Math.max(1, Math.floor(global.chatBatchSeconds / 60)),
      deliveriesLastHour: 0,
      maxPerHour: isDirect ? 1000 : global.chatMaxPerHour,
    });
    if (!decision.inApp && !decision.push) {
      skipped += 1;
      continue;
    }

    const count = previous?.readAt ? 1 : Math.max(1, Number(previous?.count || 0) + 1);
    const content = buildChatNotification({
      senderName: input.senderName,
      count,
      preview,
      previewEnabled: preference.chat.previewEnabled,
    });

    const pushEnabled =
      decision.push &&
      !activeConversation &&
      conversation?.pushEnabled !== false &&
      (conversation?.pushEnabled === true || preference.chat.pushEnabled);

    if (previous?._id) {
      await UserNotificationModel.updateOne(
        { _id: previous._id },
        {
          $set: {
            title: content.title,
            body: content.body,
            url,
            count,
            lastEventAt: now,
            deliveredAt: now,
            readAt: null,
            clickedAt: null,
            dismissedAt: null,
            inAppVisible: decision.inApp && conversation?.inAppEnabled !== false,
            ...(pushEnabled ? { pushStatus: "pending" } : {}),
            expiresAt: new Date(now.getTime() + 30 * 86_400_000),
            meta: {
              chatId: input.chatId,
              senderId: input.senderId,
              senderName: input.senderName,
              lastMessageId: input.messageId,
            },
          },
        }
      );
      if (pushEnabled) pushIds.push(String(previous._id));
    } else {
      const row = await UserNotificationModel.findOneAndUpdate(
        { user: userId, dedupeKey: `chat:${input.chatId}` },
        {
          $setOnInsert: {
            user: userId,
            notification: null,
            kind: "chat",
            category: "chat",
            title: content.title,
            body: content.body,
            thumbnail: "",
            url,
            destinationType: "chat",
            priority: "normal",
            dedupeKey: `chat:${input.chatId}`,
            groupKey: `chat:${input.chatId}`,
            count,
            lastEventAt: now,
            deliveredAt: now,
            inAppVisible: decision.inApp && conversation?.inAppEnabled !== false,
            pushStatus: pushEnabled ? "pending" : "skipped",
            expiresAt: new Date(now.getTime() + 30 * 86_400_000),
            meta: {
              chatId: input.chatId,
              senderId: input.senderId,
              senderName: input.senderName,
              lastMessageId: input.messageId,
            },
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
      if (row?._id) {
        created += 1;
        if (pushEnabled) pushIds.push(String(row._id));
      }
    }
  }

  if (pushIds.length) {
    const bucket = chatPushBucket(now, global.chatBatchSeconds);
    // Direct chats push per message (no batching dedupe). Group chats batch
    // rapid messages into one push per window.
    const dedupeKey = isDirect
      ? `chatpush:${input.chatId}:${input.messageId}`
      : `chatpush:${input.chatId}:${bucket}`;
    await enqueueJob({
      type: "push.deliver",
      payload: { ids: pushIds.slice(0, 100) },
      dedupeKey,
      runAt: new Date(now.getTime() + (isDirect ? 5_000 : Math.min(30_000, global.chatBatchSeconds * 500))),
    });
  }

  return { created, skipped };
}
