import connectDB from "@/connectDB";
import {
  NotificationSettingsModel,
  type INotificationSettings,
  type NotificationCategory,
} from "@/modals/notification.model";
import { NotificationPreferenceModel } from "@/modals/notification-preference.model";
import { NOTIFICATION_DEFAULTS, normalizeClock } from "./policy";
import type { NotificationPreferenceView } from "./types";

const categoryDefaults = (): Record<NotificationCategory, boolean> => ({
  course: true,
  product: true,
  announcement: true,
  chat: true,
  account: true,
});

export const defaultNotificationPreference = (): NotificationPreferenceView => ({
  inApp: true,
  push: true,
  email: false,
  categories: categoryDefaults(),
  quietHours: { ...NOTIFICATION_DEFAULTS.quietHours },
  chat: {
    notificationsEnabled: true,
    pushEnabled: true,
    inAppEnabled: true,
    soundEnabled: true,
    previewEnabled: true,
  },
  readReceipts: true,
  showLastSeen: true,
});

export const normalizePreference = (doc: any): NotificationPreferenceView => {
  const fallback = defaultNotificationPreference();
  if (!doc) return fallback;
  return {
    inApp: doc.inApp !== false,
    push: doc.push !== false,
    email: doc.email === true,
    categories: {
      course: doc.categories?.course !== false,
      product: doc.categories?.product !== false,
      announcement: doc.categories?.announcement !== false,
      chat: doc.categories?.chat !== false,
      account: doc.categories?.account !== false,
    },
    quietHours: {
      enabled: doc.quietHours?.enabled === true,
      start: normalizeClock(doc.quietHours?.start, fallback.quietHours.start),
      end: normalizeClock(doc.quietHours?.end, fallback.quietHours.end),
      timezone: String(doc.quietHours?.timezone || fallback.quietHours.timezone).slice(0, 80),
    },
    chat: {
      notificationsEnabled: doc.chat?.notificationsEnabled !== false,
      pushEnabled: doc.chat?.pushEnabled !== false,
      inAppEnabled: doc.chat?.inAppEnabled !== false,
      soundEnabled: doc.chat?.soundEnabled !== false,
      previewEnabled: doc.chat?.previewEnabled !== false,
    },
    readReceipts: doc.readReceipts !== false,
    showLastSeen: doc.showLastSeen !== false,
  };
};

export const getUserNotificationPreference = async (userId: string) => {
  await connectDB();
  const doc = await NotificationPreferenceModel.findOne({ user: userId }).lean();
  return normalizePreference(doc);
};

export const ensureUserNotificationPreference = async (userId: string) => {
  await connectDB();
  const doc = await NotificationPreferenceModel.findOneAndUpdate(
    { user: userId },
    { $setOnInsert: { user: userId } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return normalizePreference(doc);
};

export const defaultGlobalSettings = (): INotificationSettings => ({
  key: "default",
  cooldownMinutes: NOTIFICATION_DEFAULTS.cooldownMinutes,
  maxPerHour: NOTIFICATION_DEFAULTS.maxPerHour,
  chatBatchSeconds: NOTIFICATION_DEFAULTS.chatBatchSeconds,
  chatMaxPerHour: NOTIFICATION_DEFAULTS.chatMaxPerHour,
  pushEnabled: true,
  chatPushEnabled: true,
  categoryEnabled: categoryDefaults(),
  batchSize: NOTIFICATION_DEFAULTS.batchSize,
  maxAttempts: NOTIFICATION_DEFAULTS.maxAttempts,
  quietHoursDefault: { ...NOTIFICATION_DEFAULTS.quietHours },
  expiryDays: NOTIFICATION_DEFAULTS.expiryDays,
  emergencyOverride: false,
});

export const normalizeGlobalSettings = (doc: any): INotificationSettings => {
  const fallback = defaultGlobalSettings();
  if (!doc) return fallback;
  return {
    key: "default",
    cooldownMinutes: Number(doc.cooldownMinutes ?? fallback.cooldownMinutes),
    maxPerHour: Number(doc.maxPerHour ?? fallback.maxPerHour),
    chatBatchSeconds: Number(doc.chatBatchSeconds ?? fallback.chatBatchSeconds),
    chatMaxPerHour: Number(doc.chatMaxPerHour ?? fallback.chatMaxPerHour),
    pushEnabled: doc.pushEnabled !== false,
    chatPushEnabled: doc.chatPushEnabled !== false,
    categoryEnabled: {
      course: doc.categoryEnabled?.course !== false,
      product: doc.categoryEnabled?.product !== false,
      announcement: doc.categoryEnabled?.announcement !== false,
      chat: doc.categoryEnabled?.chat !== false,
      account: doc.categoryEnabled?.account !== false,
    },
    batchSize: Number(doc.batchSize ?? fallback.batchSize),
    maxAttempts: Number(doc.maxAttempts ?? fallback.maxAttempts),
    quietHoursDefault: {
      enabled: doc.quietHoursDefault?.enabled === true,
      start: normalizeClock(doc.quietHoursDefault?.start, fallback.quietHoursDefault.start),
      end: normalizeClock(doc.quietHoursDefault?.end, fallback.quietHoursDefault.end),
      timezone: String(doc.quietHoursDefault?.timezone || fallback.quietHoursDefault.timezone).slice(0, 80),
    },
    expiryDays: Number(doc.expiryDays ?? fallback.expiryDays),
    emergencyOverride: doc.emergencyOverride === true,
  };
};

export const getGlobalNotificationSettings = async () => {
  await connectDB();
  const doc = await NotificationSettingsModel.findOne({ key: "default" }).lean();
  return normalizeGlobalSettings(doc);
};

export const ensureGlobalNotificationSettings = async () => {
  await connectDB();
  const doc = await NotificationSettingsModel.findOneAndUpdate(
    { key: "default" },
    { $setOnInsert: { key: "default" } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return normalizeGlobalSettings(doc);
};
