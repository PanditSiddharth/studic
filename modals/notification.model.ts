import mongoose, { Schema, type Model } from "mongoose";

export const NOTIFICATION_CATEGORIES = ["course", "product", "announcement", "chat", "account"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_PRIORITIES = ["low", "normal", "high", "critical"] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const NOTIFICATION_STATUSES = [
  "draft",
  "scheduled",
  "queued",
  "processing",
  "paused",
  "completed",
  "cancelled",
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_DESTINATIONS = ["course", "product", "announcement", "chat", "custom", "none"] as const;
export type NotificationDestination = (typeof NOTIFICATION_DESTINATIONS)[number];

export const AUDIENCE_TYPES = [
  "all_active",
  "all_registered",
  "course_followers",
  "course_enrolled",
  "product_buyers",
  "category_followers",
  "selected_users",
  "admins",
  "students",
] as const;
export type AudienceType = (typeof AUDIENCE_TYPES)[number];

export const FOLLOW_TYPES = ["course", "category", "product"] as const;
export type FollowType = (typeof FOLLOW_TYPES)[number];

export type UserNotificationKind = "campaign" | "chat" | "system";
export type PushStatus = "none" | "pending" | "sent" | "failed" | "skipped";

export interface NotificationAudience {
  type: AudienceType;
  courseId?: mongoose.Types.ObjectId | string | null;
  productId?: mongoose.Types.ObjectId | string | null;
  category?: string;
  userIds?: Array<mongoose.Types.ObjectId | string>;
}

export interface NotificationChannels {
  inApp: boolean;
  push: boolean;
  email: boolean;
}

export interface NotificationStats {
  targeted: number;
  delivered: number;
  read: number;
  clicked: number;
  pushSent: number;
  pushFailed: number;
}

export interface INotification {
  _id?: string;
  title: string;
  body: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  thumbnail?: string;
  destinationType: NotificationDestination;
  destinationUrl?: string;
  entityId?: mongoose.Types.ObjectId | string | null;
  audience: NotificationAudience;
  channels: NotificationChannels;
  status: NotificationStatus;
  scheduledAt?: Date | null;
  expiresAt?: Date | null;
  pinned?: boolean;
  important?: boolean;
  enabled?: boolean;
  dedupeKey?: string;
  groupKey?: string;
  batchSize?: number;
  stats: NotificationStats;
  createdBy?: mongoose.Types.ObjectId | string;
  publishedAt?: Date | null;
  completedAt?: Date | null;
  cancelledAt?: Date | null;
  lastError?: string;
  createdOn?: Date;
  updatedAt?: Date;
}

export interface IUserNotification {
  _id?: string;
  user: mongoose.Types.ObjectId | string;
  notification?: mongoose.Types.ObjectId | string | null;
  kind: UserNotificationKind;
  category: NotificationCategory;
  title: string;
  body: string;
  thumbnail?: string;
  url?: string;
  destinationType: NotificationDestination;
  priority: NotificationPriority;
  /** Unique per user. Campaign id for campaigns, `chat:<chatId>` for grouped chat alerts. */
  dedupeKey: string;
  groupKey?: string;
  count?: number;
  lastEventAt?: Date;
  deliveredAt?: Date;
  readAt?: Date | null;
  clickedAt?: Date | null;
  dismissedAt?: Date | null;
  inAppVisible?: boolean;
  pushStatus?: PushStatus;
  pushAttempts?: number;
  pushSentAt?: Date | null;
  pushError?: string;
  expiresAt?: Date | null;
  meta?: Record<string, unknown>;
  createdOn?: Date;
  updatedAt?: Date;
}

export interface INotificationDelivery {
  _id?: string;
  notification?: mongoose.Types.ObjectId | string | null;
  userNotification?: mongoose.Types.ObjectId | string | null;
  user: mongoose.Types.ObjectId | string;
  channel: "push" | "in_app" | "email";
  status: "sent" | "failed" | "skipped";
  attempt?: number;
  provider?: string;
  error?: string;
  createdOn?: Date;
}

export interface INotificationSettings {
  _id?: string;
  key: "default";
  cooldownMinutes: number;
  maxPerHour: number;
  chatBatchSeconds: number;
  chatMaxPerHour: number;
  pushEnabled: boolean;
  chatPushEnabled: boolean;
  categoryEnabled: Record<NotificationCategory, boolean>;
  batchSize: number;
  maxAttempts: number;
  quietHoursDefault: { enabled: boolean; start: string; end: string; timezone: string };
  expiryDays: number;
  emergencyOverride: boolean;
  updatedBy?: mongoose.Types.ObjectId | string;
  createdOn?: Date;
  updatedAt?: Date;
}

const AudienceSchema = new Schema(
  {
    type: { type: String, enum: AUDIENCE_TYPES, default: "all_active", required: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", default: null },
    productId: { type: Schema.Types.ObjectId, ref: "Product", default: null },
    category: { type: String, trim: true, maxlength: 80, default: "" },
    userIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
  },
  { _id: false }
);

const ChannelsSchema = new Schema(
  {
    inApp: { type: Boolean, default: true },
    push: { type: Boolean, default: true },
    email: { type: Boolean, default: false },
  },
  { _id: false }
);

const StatsSchema = new Schema(
  {
    targeted: { type: Number, min: 0, default: 0 },
    delivered: { type: Number, min: 0, default: 0 },
    read: { type: Number, min: 0, default: 0 },
    clicked: { type: Number, min: 0, default: 0 },
    pushSent: { type: Number, min: 0, default: 0 },
    pushFailed: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const NotificationSchema = new Schema<INotification>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 600 },
    category: { type: String, enum: NOTIFICATION_CATEGORIES, required: true, index: true },
    priority: { type: String, enum: NOTIFICATION_PRIORITIES, default: "normal", index: true },
    thumbnail: { type: String, default: "" },
    destinationType: { type: String, enum: NOTIFICATION_DESTINATIONS, default: "none" },
    destinationUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    entityId: { type: Schema.Types.ObjectId, default: null },
    audience: { type: AudienceSchema, required: true },
    channels: { type: ChannelsSchema, required: true },
    status: { type: String, enum: NOTIFICATION_STATUSES, default: "draft", index: true },
    scheduledAt: { type: Date, default: null, index: true },
    expiresAt: { type: Date, default: null },
    pinned: { type: Boolean, default: false },
    important: { type: Boolean, default: false },
    enabled: { type: Boolean, default: true },
    dedupeKey: { type: String, trim: true, maxlength: 180 },
    groupKey: { type: String, trim: true, maxlength: 180 },
    batchSize: { type: Number, min: 50, max: 2000, default: 400 },
    stats: { type: StatsSchema, default: () => ({}) },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", index: true },
    publishedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    lastError: { type: String, maxlength: 1000, default: "" },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

NotificationSchema.index({ status: 1, scheduledAt: 1 });
NotificationSchema.index({ status: 1, createdOn: -1 });
NotificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

const UserNotificationSchema = new Schema<IUserNotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    notification: { type: Schema.Types.ObjectId, ref: "Notification", default: null, index: true },
    kind: { type: String, enum: ["campaign", "chat", "system"], default: "campaign", index: true },
    category: { type: String, enum: NOTIFICATION_CATEGORIES, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true, maxlength: 700 },
    thumbnail: { type: String, default: "" },
    url: { type: String, trim: true, maxlength: 2048, default: "" },
    destinationType: { type: String, enum: NOTIFICATION_DESTINATIONS, default: "none" },
    priority: { type: String, enum: NOTIFICATION_PRIORITIES, default: "normal" },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 200 },
    groupKey: { type: String, trim: true, maxlength: 200, default: "" },
    count: { type: Number, min: 1, default: 1 },
    lastEventAt: { type: Date, default: Date.now },
    deliveredAt: { type: Date, default: Date.now },
    readAt: { type: Date, default: null },
    clickedAt: { type: Date, default: null },
    dismissedAt: { type: Date, default: null },
    inAppVisible: { type: Boolean, default: true },
    pushStatus: { type: String, enum: ["none", "pending", "sent", "failed", "skipped"], default: "none" },
    pushAttempts: { type: Number, min: 0, default: 0 },
    pushSentAt: { type: Date, default: null },
    pushError: { type: String, maxlength: 500, default: "" },
    expiresAt: { type: Date, default: null },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

UserNotificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true });
UserNotificationSchema.index({ user: 1, createdOn: -1 });
UserNotificationSchema.index({ user: 1, readAt: 1, createdOn: -1 });
UserNotificationSchema.index({ user: 1, inAppVisible: 1, readAt: 1, createdOn: -1 });
UserNotificationSchema.index({ user: 1, groupKey: 1, lastEventAt: -1 });
UserNotificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const DeliverySchema = new Schema<INotificationDelivery>(
  {
    notification: { type: Schema.Types.ObjectId, ref: "Notification", default: null, index: true },
    userNotification: { type: Schema.Types.ObjectId, ref: "UserNotification", default: null, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    channel: { type: String, enum: ["push", "in_app", "email"], required: true },
    status: { type: String, enum: ["sent", "failed", "skipped"], required: true },
    attempt: { type: Number, min: 0, default: 1 },
    provider: { type: String, maxlength: 80, default: "" },
    error: { type: String, maxlength: 500, default: "" },
    createdOn: { type: Date, default: Date.now },
  },
  { timestamps: false, minimize: false }
);

DeliverySchema.index({ notification: 1, status: 1 });
DeliverySchema.index({ user: 1, createdOn: -1 });
DeliverySchema.index({ createdOn: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 45 });

const QuietHoursSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    start: { type: String, default: "22:00", maxlength: 5 },
    end: { type: String, default: "07:00", maxlength: 5 },
    timezone: { type: String, default: "Asia/Kolkata", maxlength: 80 },
  },
  { _id: false }
);

const CategoryEnabledSchema = new Schema(
  {
    course: { type: Boolean, default: true },
    product: { type: Boolean, default: true },
    announcement: { type: Boolean, default: true },
    chat: { type: Boolean, default: true },
    account: { type: Boolean, default: true },
  },
  { _id: false }
);

const NotificationSettingsSchema = new Schema<INotificationSettings>(
  {
    key: { type: String, enum: ["default"], unique: true, default: "default" },
    cooldownMinutes: { type: Number, min: 0, max: 10080, default: 120 },
    maxPerHour: { type: Number, min: 1, max: 200, default: 20 },
    chatBatchSeconds: { type: Number, min: 30, max: 3600, default: 120 },
    chatMaxPerHour: { type: Number, min: 1, max: 100, default: 12 },
    pushEnabled: { type: Boolean, default: true },
    chatPushEnabled: { type: Boolean, default: true },
    categoryEnabled: { type: CategoryEnabledSchema, default: () => ({}) },
    batchSize: { type: Number, min: 50, max: 2000, default: 400 },
    maxAttempts: { type: Number, min: 1, max: 10, default: 5 },
    quietHoursDefault: { type: QuietHoursSchema, default: () => ({}) },
    expiryDays: { type: Number, min: 1, max: 730, default: 90 },
    emergencyOverride: { type: Boolean, default: false },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

export const NotificationModel: Model<INotification> =
  (mongoose.models.Notification as Model<INotification>) ||
  mongoose.model<INotification>("Notification", NotificationSchema);

export const UserNotificationModel: Model<IUserNotification> =
  (mongoose.models.UserNotification as Model<IUserNotification>) ||
  mongoose.model<IUserNotification>("UserNotification", UserNotificationSchema);

export const NotificationDeliveryModel: Model<INotificationDelivery> =
  (mongoose.models.NotificationDelivery as Model<INotificationDelivery>) ||
  mongoose.model<INotificationDelivery>("NotificationDelivery", DeliverySchema);

export const NotificationSettingsModel: Model<INotificationSettings> =
  (mongoose.models.NotificationSettings as Model<INotificationSettings>) ||
  mongoose.model<INotificationSettings>("NotificationSettings", NotificationSettingsSchema);
