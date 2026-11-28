import mongoose, { Schema, type Model } from "mongoose";

export interface IConversationPreference {
  _id?: string;
  user: mongoose.Types.ObjectId | string;
  chat: mongoose.Types.ObjectId | string;
  mutedUntil?: Date | null;
  pushEnabled?: boolean | null;
  inAppEnabled: boolean;
  previewEnabled: boolean;
  clearedAt?: Date | null;
  createdOn?: Date;
  updatedAt?: Date;
}

const ConversationPreferenceSchema = new Schema<IConversationPreference>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    chat: { type: Schema.Types.ObjectId, ref: "Chat", required: true, index: true },
    mutedUntil: { type: Date, default: null },
    // null means "inherit the account-level chat setting".
    pushEnabled: { type: Boolean, default: null },
    inAppEnabled: { type: Boolean, default: true },
    previewEnabled: { type: Boolean, default: true },
    clearedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

ConversationPreferenceSchema.index({ user: 1, chat: 1 }, { unique: true });
ConversationPreferenceSchema.index({ user: 1, mutedUntil: 1 });

export const ConversationPreferenceModel: Model<IConversationPreference> =
  (mongoose.models.ConversationPreference as Model<IConversationPreference>) ||
  mongoose.model<IConversationPreference>(
    "ConversationPreference",
    ConversationPreferenceSchema
  );
