"use server";

import mongoose from "mongoose";
import connectDB from "@/connectDB";
import { ChatModel } from "@/modals/chat.model";
import { ConversationPreferenceModel } from "@/modals/chat-preference.model";
import { getSessionUser } from "./user";
import { getUserNotificationPreference, ensureUserNotificationPreference } from "@/lib/notifications/settings";
import { updateNotificationPreferences } from "./notifications";
import type { ChatPreferenceView } from "@/lib/notifications/types";

const emptyPreference = (): ChatPreferenceView => ({
  mutedUntil: null,
  pushEnabled: null,
  inAppEnabled: true,
  previewEnabled: true,
});

const canAccessChat = async (chatId: string, userId: string) => {
  if (!mongoose.isValidObjectId(chatId)) return false;
  const chat = await ChatModel.findOne({ _id: chatId, participants: userId }).select("_id").lean();
  return Boolean(chat);
};

export async function getChatUserSettings() {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage chat settings" };
  try {
    await connectDB();
    const [preference, muted] = await Promise.all([
      getUserNotificationPreference(String(user._id)),
      ConversationPreferenceModel.find({
        user: user._id,
        mutedUntil: { $gt: new Date() },
      })
        .sort({ mutedUntil: 1 })
        .limit(100)
        .populate("chat", "name kind participants")
        .lean(),
    ]);
    return {
      preference,
      muted: muted
        .filter((row: any) => row.chat)
        .map((row: any) => ({
          chatId: String(row.chat._id),
          title: row.chat.kind === "group" ? row.chat.name || "Group chat" : "Direct message",
          kind: row.chat.kind,
          mutedUntil: new Date(row.mutedUntil).toISOString(),
        })),
    };
  } catch (error: any) {
    console.error("Error loading chat settings", error);
    return { error: error?.message || "Could not load chat settings" };
  }
}

export async function updateChatUserSettings(input: {
  notificationsEnabled?: boolean;
  pushEnabled?: boolean;
  inAppEnabled?: boolean;
  soundEnabled?: boolean;
  previewEnabled?: boolean;
  readReceipts?: boolean;
  showLastSeen?: boolean;
}) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage chat settings" };
  const preference = await getUserNotificationPreference(String(user._id));
  const result = await updateNotificationPreferences({
    chat: {
      notificationsEnabled:
        typeof input.notificationsEnabled === "boolean" ? input.notificationsEnabled : preference.chat.notificationsEnabled,
      pushEnabled: typeof input.pushEnabled === "boolean" ? input.pushEnabled : preference.chat.pushEnabled,
      inAppEnabled: typeof input.inAppEnabled === "boolean" ? input.inAppEnabled : preference.chat.inAppEnabled,
      soundEnabled: typeof input.soundEnabled === "boolean" ? input.soundEnabled : preference.chat.soundEnabled,
      previewEnabled: typeof input.previewEnabled === "boolean" ? input.previewEnabled : preference.chat.previewEnabled,
    },
    readReceipts: typeof input.readReceipts === "boolean" ? input.readReceipts : preference.readReceipts,
    showLastSeen: typeof input.showLastSeen === "boolean" ? input.showLastSeen : preference.showLastSeen,
  });
  return result;
}

export async function getConversationPreference(chatId: string) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage this conversation" };
  if (!mongoose.isValidObjectId(chatId)) return { error: "Chat not found" };
  try {
    await connectDB();
    if (!(await canAccessChat(chatId, String(user._id)))) return { error: "You do not have access to this chat" };
    const preference = await ConversationPreferenceModel.findOne({ user: user._id, chat: chatId }).lean();
    return {
      preference: preference
        ? {
            mutedUntil: preference.mutedUntil ? new Date(preference.mutedUntil).toISOString() : null,
            pushEnabled: preference.pushEnabled ?? null,
            inAppEnabled: preference.inAppEnabled !== false,
            previewEnabled: preference.previewEnabled !== false,
          }
        : emptyPreference(),
    };
  } catch (error: any) {
    return { error: error?.message || "Could not load conversation settings" };
  }
}

export async function updateConversationPreference(input: {
  chatId: string;
  muteMinutes?: number | null;
  pushEnabled?: boolean | null;
  inAppEnabled?: boolean;
  previewEnabled?: boolean;
}) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage this conversation" };
  if (!mongoose.isValidObjectId(input?.chatId)) return { error: "Chat not found" };
  try {
    await connectDB();
    if (!(await canAccessChat(input.chatId, String(user._id)))) {
      return { error: "You do not have access to this chat" };
    }
    const update: Record<string, unknown> = {};
    if (typeof input.muteMinutes === "number") {
      if (input.muteMinutes === 0) update.mutedUntil = null;
      else if (input.muteMinutes < 0) update.mutedUntil = new Date("2099-01-01T00:00:00.000Z");
      else update.mutedUntil = new Date(Date.now() + Math.min(525_600, input.muteMinutes) * 60_000);
    }
    if (input.pushEnabled === null || typeof input.pushEnabled === "boolean") update.pushEnabled = input.pushEnabled;
    if (typeof input.inAppEnabled === "boolean") update.inAppEnabled = input.inAppEnabled;
    if (typeof input.previewEnabled === "boolean") update.previewEnabled = input.previewEnabled;
    if (!Object.keys(update).length) return { error: "Nothing to update" };

    const preference = await ConversationPreferenceModel.findOneAndUpdate(
      { user: user._id, chat: input.chatId },
      { $set: update, $setOnInsert: { user: user._id, chat: input.chatId } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return {
      success: true,
      preference: {
        mutedUntil: preference?.mutedUntil ? new Date(preference.mutedUntil).toISOString() : null,
        pushEnabled: preference?.pushEnabled ?? null,
        inAppEnabled: preference?.inAppEnabled !== false,
        previewEnabled: preference?.previewEnabled !== false,
      },
    };
  } catch (error: any) {
    console.error("Error updating conversation preference", error);
    return { error: error?.message || "Could not save conversation settings" };
  }
}

export async function clearConversationView(chatId: string) {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage this conversation" };
  if (!mongoose.isValidObjectId(chatId)) return { error: "Chat not found" };
  try {
    await connectDB();
    if (!(await canAccessChat(chatId, String(user._id)))) {
      return { error: "You do not have access to this chat" };
    }
    await ConversationPreferenceModel.updateOne(
      { user: user._id, chat: chatId },
      { $set: { clearedAt: new Date() }, $setOnInsert: { user: user._id, chat: chatId } },
      { upsert: true }
    );
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || "Could not clear this conversation" };
  }
}

export async function getMutedConversations() {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in to manage chat settings", muted: [] as Array<{ chatId: string; title: string; kind: string; mutedUntil: string }> };
  try {
    await connectDB();
    const rows = await ConversationPreferenceModel.find({
      user: user._id,
      mutedUntil: { $gt: new Date() },
    })
      .sort({ mutedUntil: 1 })
      .limit(100)
      .populate("chat", "name kind participants")
      .lean();
    return {
      muted: rows
        .filter((row: any) => row.chat)
        .map((row: any) => ({
          chatId: String(row.chat._id),
          title: row.chat.kind === "group" ? row.chat.name || "Group chat" : "Direct message",
          kind: row.chat.kind,
          mutedUntil: new Date(row.mutedUntil).toISOString(),
        })),
    };
  } catch (error: any) {
    return { error: error?.message || "Could not load muted conversations", muted: [] };
  }
}

export async function ensureChatPreferenceExists() {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in" };
  await ensureUserNotificationPreference(String(user._id));
  return { success: true };
}
