import mongoose, { Schema, type Model } from "mongoose";

export type NotificationJobType =
  | "campaign.publish"
  | "campaign.fanout"
  | "push.deliver"
  | "chat.notify"
  | "notification.cleanup";
export type NotificationJobStatus = "pending" | "processing" | "done" | "failed";

export interface INotificationJob {
  _id?: string;
  type: NotificationJobType;
  payload: Record<string, unknown>;
  status: NotificationJobStatus;
  runAt: Date;
  attempts: number;
  maxAttempts: number;
  lockedAt?: Date | null;
  lastError?: string;
  dedupeKey?: string;
  createdOn?: Date;
  updatedAt?: Date;
}

export interface IPresence {
  _id?: string;
  user: mongoose.Types.ObjectId | string;
  lastSeenAt: Date;
  activeChatId?: mongoose.Types.ObjectId | string | null;
  updatedAt?: Date;
}

const JobSchema = new Schema<INotificationJob>(
  {
    type: {
      type: String,
      enum: ["campaign.publish", "campaign.fanout", "push.deliver", "chat.notify", "notification.cleanup"],
      required: true,
      index: true,
    },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["pending", "processing", "done", "failed"],
      default: "pending",
      index: true,
    },
    runAt: { type: Date, default: Date.now, index: true },
    attempts: { type: Number, min: 0, default: 0 },
    maxAttempts: { type: Number, min: 1, max: 20, default: 5 },
    lockedAt: { type: Date, default: null },
    lastError: { type: String, maxlength: 1000, default: "" },
    dedupeKey: { type: String, trim: true, maxlength: 220 },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

JobSchema.index({ status: 1, runAt: 1 });
JobSchema.index({ status: 1, lockedAt: 1 });
JobSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

const PresenceSchema = new Schema<IPresence>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    lastSeenAt: { type: Date, required: true, default: Date.now },
    activeChatId: { type: Schema.Types.ObjectId, ref: "Chat", default: null },
  },
  { timestamps: { createdAt: false, updatedAt: "updatedAt" }, minimize: false }
);

// Presence is ephemeral: Mongo removes rows that stop heartbeating.
PresenceSchema.index({ lastSeenAt: 1 }, { expireAfterSeconds: 60 * 5 });
PresenceSchema.index({ activeChatId: 1, lastSeenAt: -1 });

export const NotificationJobModel: Model<INotificationJob> =
  (mongoose.models.NotificationJob as Model<INotificationJob>) ||
  mongoose.model<INotificationJob>("NotificationJob", JobSchema);

export const PresenceModel: Model<IPresence> =
  (mongoose.models.Presence as Model<IPresence>) ||
  mongoose.model<IPresence>("Presence", PresenceSchema);
