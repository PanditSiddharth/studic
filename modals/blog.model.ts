import mongoose, { Schema, type Model } from "mongoose";

export type BlogStatus = "draft" | "private" | "public" | "unlisted" | "free" | "paid";
export type BlogAccessType = "free" | "paid";
export interface IBlog {
  _id?: string;
  slug: string;
  title: string;
  status: BlogStatus;
  /** Price gate, kept separate from visibility (public/unlisted/private/draft). */
  accessType?: BlogAccessType;
  price?: number;
  currency?: string;
  description: string;
  thumbnail: string;
  thumbnailPublicId?: string;
  content: string;
  category: string[];
  tags: string[];
  products?: string[] | mongoose.Types.ObjectId[] | unknown[];
  author?: string | mongoose.Types.ObjectId;
  /** Students who had a change approved on this article, shown as contributors. */
  contributors?: unknown[];
  estimatedMinutes?: number;
  course?: string | mongoose.Types.ObjectId;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string[];
  ogImage?: string;
  canonicalUrl?: string;
  noindex?: boolean;
  externalLink?: string;
  externalLinkLabel?: string;
  publishedAt?: Date;
  createdOn?: Date;
  updatedAt?: Date;
}

export const BlogSchema = new Schema<IBlog>(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    // "free" and "paid" remain accepted for backwards compatibility with existing records.
    status: { type: String, enum: ["draft", "private", "public", "unlisted", "free", "paid"], default: "draft", index: true },
    accessType: { type: String, enum: ["free", "paid"], default: "free", index: true },
    price: { type: Number, min: 0, default: 0 },
    currency: { type: String, uppercase: true, default: "INR", maxlength: 3 },
    description: { type: String, default: "", maxlength: 10000 },
    thumbnail: { type: String, default: "" },
    thumbnailPublicId: { type: String, trim: true },
    category: { type: [String], default: [], index: true },
    content: { type: String, default: "" },
    tags: { type: [String], default: [] },
    products: [{ type: Schema.Types.ObjectId, ref: "Product" }],
    author: { type: Schema.Types.ObjectId, ref: "User", index: true },
    contributors: [{ type: Schema.Types.ObjectId, ref: "User" }],
    course: { type: Schema.Types.ObjectId, ref: "Course", index: true },
    estimatedMinutes: { type: Number, min: 0, default: 0 },
    seoTitle: { type: String, trim: true, maxlength: 160 },
    seoDescription: { type: String, trim: true, maxlength: 320 },
    seoKeywords: { type: [String], default: [] },
    ogImage: { type: String, trim: true },
    canonicalUrl: { type: String, trim: true, maxlength: 2048 },
    noindex: { type: Boolean, default: false },
    externalLink: { type: String, trim: true },
    externalLinkLabel: { type: String, trim: true, maxlength: 40 },
    publishedAt: { type: Date },
  },
  { timestamps: { createdAt: "createdOn", updatedAt: "updatedAt" }, minimize: false }
);

BlogSchema.index({ status: 1, publishedAt: -1 });
BlogSchema.index({ title: "text", description: "text", content: "text", tags: "text" });
BlogSchema.index({ contributors: 1 });

export const BlogModel: Model<IBlog> =
  (mongoose.models.Blog as Model<IBlog>) || mongoose.model<IBlog>("Blog", BlogSchema);
