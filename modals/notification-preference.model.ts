import mongoose, { Schema, type Model } from "mongoose";
import {
  FOLLOW_TYPES,
  NOTIFICATION_CATEGORIES,
  type FollowType,
  type NotificationCategory,
} from "./notification.model";

export interface INotificationPreference {
  _id?: string;
  user: mongoose.Types.ObjectId | string;
  inApp: boolean;
  push: boolean;
  email: boolean;
  categories: Record<NotificationCategory, boolean>;
  quietHours: { enabled: boolean; start: string; end: string; timezone: string };
  chat: {
    notificationsEnabled: boolean;
    pushEnabled: boolean;
    inAppEnabled: boolean;
    soundEnabled: boolean;
    previewEnabled: boolean;
  };
  readReceipts: boolean;
  showLastSeen: boolean;
  lastSeenAt?: Date | null;
  createdOn?: Date;
  updatedAt?: Date;
}

export interface IPushSubscription {
  _id?: string;
  user: mongoose.Types.ObjectId | string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceId?: string;
  userAgent?: string;
  platform?: string;
  enabled: boolean;
  lastSeenAt?: Date;
  lastSuccessAt?: Date | null;
  failureCount?: number;
  createdOn?: Date;
  updatedAt?: Date;
}

export interface INotificationFollow {
  _id?: string;
  user: mongoose.Types.ObjectId | string;
  type: FollowType;
  targetId: string;
  label?: string;
  createdOn?: Date;
}

const QuietHoursSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    start: { type: String, default: "22:00", maxlength: 5 },
    end: { type: String, default: "07:00", maxlength: 5 },
    timezone: { type: String, default: "Asia/Kolkata", maxlength: 80 },
  },
  { _id: false }
);

const CategoriesSchema = new Schema(
  {
    course: { type: Boolean, default: true },
    product: { type: Boolean, default: true },
    announcement: { type: Boolean, default: true },
    chat: { type: Boolean, default: true },
    account: { type: Boolean, default: true },
  },
  { _id: false }
);

const ChatPrefsSchema = new Schema(
  {
    notificationsEnabled: { type: Boolean, default: true },
    pushEnabled: { type: Boolean, default: true },
    inAppEnabled: { type: Boolean, default: true },
    soundEnabled: { type: Boolean, default: true },
    previewEnabled: { type: Boolean, default: true },
  },
  { _id: false }
);

const PreferenceSchema = new Schema<INotificationPreference>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    inApp: { type: Boolean, default: true },
    push: { type: Boolean, default: true },
    email: { type: Boolean, default: false },
    categories: { type: CategoriesSchema, default: () => ({}) },
    quietHours: { type: QuietHoursSchema, default: () => ({}) },
    chat: { type: ChatPrefsSchema, default: () => ({}) },
    readReceipts: { type: Boolean, default: true },
    showLastSeen: { type: Boolean, default: true },
    lastSeenAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

const PushSubscriptionSchema = new Schema<IPushSubscription>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    endpoint: { type: String, required: true, unique: true, maxlength: 2048 },
    keys: {
      p256dh: { type: String, required: true, maxlength: 512 },
      auth: { type: String, required: true, maxlength: 256 },
    },
    deviceId: { type: String, maxlength: 120, default: "" },
    userAgent: { type: String, maxlength: 400, default: "" },
    platform: { type: String, maxlength: 80, default: "" },
    enabled: { type: Boolean, default: true },
    lastSeenAt: { type: Date, default: Date.now },
    lastSuccessAt: { type: Date, default: null },
    failureCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

PushSubscriptionSchema.index({ user: 1, enabled: 1 });
PushSubscriptionSchema.index({ user: 1, createdOn: -1 });

const FollowSchema = new Schema<INotificationFollow>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: FOLLOW_TYPES, required: true, index: true },
    targetId: { type: String, required: true, trim: true, maxlength: 120 },
    label: { type: String, trim: true, maxlength: 160, default: "" },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: false }, minimize: false }
);

FollowSchema.index({ user: 1, type: 1, targetId: 1 }, { unique: true });
FollowSchema.index({ type: 1, targetId: 1, user: 1 });

export const NotificationPreferenceModel: Model<INotificationPreference> =
  (mongoose.models.NotificationPreference as Model<INotificationPreference>) ||
  mongoose.model<INotificationPreference>("NotificationPreference", PreferenceSchema);

export const PushSubscriptionModel: Model<IPushSubscription> =
  (mongoose.models.PushSubscription as Model<IPushSubscription>) ||
  mongoose.model<IPushSubscription>("PushSubscription", PushSubscriptionSchema);

export const NotificationFollowModel: Model<INotificationFollow> =
  (mongoose.models.NotificationFollow as Model<INotificationFollow>) ||
  mongoose.model<INotificationFollow>("NotificationFollow", FollowSchema);

export { NOTIFICATION_CATEGORIES };
