"use server";

import connectDB from "@/connectDB";
import { getSessionUser } from "@/server-functions/user";
import { CourseModel } from "@/modals/course.model";
import { BlogModel } from "@/modals/blog.model";
import { ProductModel } from "@/modals/product.model";
import { OrderModel } from "@/modals/order.model";
import { EnrollmentModel } from "@/modals/enrollment.model";
import { UserModel } from "@/modals/user.model";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { deleteCloudinaryAssets } from "@/lib/cloudinary";

type ContentKind = "courses" | "blogs" | "products";

async function requireAdmin() {
  const user = await getSessionUser();
  return user?.role === "admin" ? user : null;
}

/**
 * Stricter variant used by the quick-edit action: the role in the session token
 * is double-checked against the database, so a demoted or suspended admin cannot
 * keep editing until their token expires.
 */
async function requireFreshAdmin() {
  const user = await getSessionUser();
  if (user?.role !== "admin" || !user._id || !mongoose.isValidObjectId(user._id)) return null;
  await connectDB();
  const record = await UserModel.findById(user._id).select("role status").lean<{ role?: string; status?: string }>();
  if (!record || record.role !== "admin") return null;
  if (record.status && record.status !== "active") return null;
  return user;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function searchAdminContent(kind: ContentKind, search = "", skip = 0, limit = 20) {
  if (!(await requireAdmin())) return { error: "Unauthorized" as const };
  await connectDB();
  const safeSearch = escapeRegex(search.trim().slice(0, 100));
  const query = safeSearch ? { $or: [
    { title: { $regex: safeSearch, $options: "i" } },
    { slug: { $regex: safeSearch, $options: "i" } },
    { description: { $regex: safeSearch, $options: "i" } },
    { tags: { $regex: safeSearch, $options: "i" } },
  ] } : {};
  const [items, total] = await Promise.all([
    kind === "courses"
      ? CourseModel.find(query).sort({ updatedAt: -1, _id: -1 }).skip(Math.max(0, skip)).limit(Math.min(50, Math.max(1, limit))).lean()
      : kind === "blogs"
        ? BlogModel.find(query).sort({ updatedAt: -1, _id: -1 }).skip(Math.max(0, skip)).limit(Math.min(50, Math.max(1, limit))).lean()
        : ProductModel.find(query).sort({ updatedAt: -1, _id: -1 }).skip(Math.max(0, skip)).limit(Math.min(50, Math.max(1, limit))).lean(),
    kind === "courses" ? CourseModel.countDocuments(query) : kind === "blogs" ? BlogModel.countDocuments(query) : ProductModel.countDocuments(query),
  ]);
  return JSON.parse(JSON.stringify({ items, total }));
}

export async function deleteAdminContent(kind: ContentKind, ids: string | string[]) {
  if (!(await requireAdmin())) return { error: "Unauthorized" as const };
  const list = (Array.isArray(ids) ? ids : [ids]).filter((id) => mongoose.isValidObjectId(id));
  if (!list.length) return { error: "Select at least one valid record." };
  await connectDB();
  if (kind === "courses") {
    // Courses are independent from their lessons/products, but access and purchase
    // records must disappear when the course itself is deleted.
    const courses = await CourseModel.find({ _id: { $in: list } }).select("thumbnail").lean();
    await BlogModel.updateMany({ course: { $in: list } }, { $unset: { course: 1 } });
    await EnrollmentModel.deleteMany({ course: { $in: list } });
    await OrderModel.deleteMany({ course: { $in: list } });
    const result = await CourseModel.deleteMany({ _id: { $in: list } });
    if (result.deletedCount) await deleteCloudinaryAssets(courses.map((course) => course.thumbnail));
    return { success: true, deletedCount: result.deletedCount || 0 };
  }
  if (kind === "blogs") {
    // Remove deleted articles from course playlists before deleting them.
    await CourseModel.updateMany({ content: { $in: list } }, { $pull: { content: { $in: list } } });
    const blogs = await BlogModel.find({ _id: { $in: list } }).select("thumbnail").lean();
    await OrderModel.deleteMany({ blog: { $in: list } });
    const result = await BlogModel.deleteMany({ _id: { $in: list } });
    if (result.deletedCount) await deleteCloudinaryAssets(blogs.map((blog) => blog.thumbnail));
    return { success: true, deletedCount: result.deletedCount || 0 };
  }
  // Products referenced by blog articles and course bundles are detached before deletion.
  await BlogModel.updateMany({ products: { $in: list } }, { $pull: { products: { $in: list } } });
  await CourseModel.updateMany({ products: { $in: list } }, { $pull: { products: { $in: list } } });
  const products = await ProductModel.find({ _id: { $in: list } }).select("thumbnail fileLink").lean();
  await OrderModel.deleteMany({ product: { $in: list } });
  const result = await ProductModel.deleteMany({ _id: { $in: list } });
  if (result.deletedCount) await deleteCloudinaryAssets(products.flatMap((product) => [product.thumbnail, product.fileLink]));
  return { success: true, deletedCount: result.deletedCount || 0 };
}

export async function updateAdminVisibility(kind: "courses" | "blogs" | "products", id: string, status: string) {
  if (!(await requireAdmin())) return { error: "Unauthorized" as const };
  if (!mongoose.isValidObjectId(id)) return { error: "Invalid record id." };
  const allowed = kind === "courses"
    ? ["draft", "private", "published", "archived", "unlisted"]
    : kind === "blogs"
      ? ["draft", "private", "public", "unlisted", "free", "paid"]
      : ["draft", "published", "archived"];
  if (!allowed.includes(status)) return { error: "Invalid status." };
  await connectDB();
  const update = { $set: { status, ...(status === "published" || status === "public" ? { publishedAt: new Date() } : {}) } };
  const updated = kind === "courses"
    ? await CourseModel.findByIdAndUpdate(id, update, { new: true }).select("_id status").lean()
    : kind === "blogs"
      ? await BlogModel.findByIdAndUpdate(id, update, { new: true }).select("_id status").lean()
      : await ProductModel.findByIdAndUpdate(id, update, { new: true }).select("_id status").lean();
  if (!updated) return { error: "Record not found." };
  return { success: true, item: JSON.parse(JSON.stringify(updated)) };
}

/** Toggle free/paid access for article records without touching visibility. */
export async function updateAdminAccess(kind: "blogs", id: string, accessType: "free" | "paid") {
  if (!(await requireAdmin())) return { error: "Unauthorized" as const };
  if (!mongoose.isValidObjectId(id)) return { error: "Invalid record id." };
  if (!["free", "paid"].includes(accessType)) return { error: "Invalid access type." };
  await connectDB();
  const existing = await BlogModel.findById(id).select("status").lean();
  if (!existing) return { error: "Record not found." };
  // Move records that still use the legacy free/paid status onto the separate
  // visibility + access fields.
  const legacyStatus = ["free", "paid"].includes(String(existing.status));
  const update = accessType === "free"
    ? { $set: { accessType, price: 0, ...(legacyStatus ? { status: "public" } : {}) } }
    : { $set: { accessType, ...(legacyStatus ? { status: "public" } : {}) } };
  const updated = await BlogModel.findByIdAndUpdate(id, update, { new: true })
    .select("_id status accessType price").lean();
  if (!updated) return { error: "Record not found." };
  return { success: true, item: JSON.parse(JSON.stringify(updated)) };
}

export async function getAdminProductBySlug(slug: string) {
  if (!(await requireAdmin())) return { error: "Unauthorized" as const };
  await connectDB();
  const product = await ProductModel.findOne({ slug }).lean();
  if (!product) return { error: "Product not found" as const };
  return JSON.parse(JSON.stringify(product));
}

/** Status values the quick editor may set. "free"/"paid" are legacy article statuses and are not offered. */
const QUICK_EDIT_STATUSES: Record<ContentKind, string[]> = {
  courses: ["draft", "private", "published", "unlisted", "archived"],
  blogs: ["draft", "private", "public", "unlisted"],
  products: ["draft", "published", "archived"],
};

export interface QuickEditPatch {
  title?: string;
  price?: number;
  status?: string;
}

/**
 * Small in-place edits (title, price, visibility) used by the admin lists and by
 * the edit buttons admins see on public pages. Only these three fields can ever
 * be written here; everything else goes through the full editors.
 *
 * Price also drives access: a price above zero marks a course or article as paid,
 * zero marks it free, matching what the full editors do.
 */
export async function quickUpdateContent(kind: ContentKind, id: string, patch: QuickEditPatch) {
  if (!(await requireFreshAdmin())) return { error: "Unauthorized" as const };
  if (kind !== "courses" && kind !== "blogs" && kind !== "products") return { error: "Invalid content type." };
  if (!mongoose.isValidObjectId(id)) return { error: "Invalid record id." };
  if (!patch || typeof patch !== "object") return { error: "Nothing to update." };

  const set: Record<string, any> = {};

  if (patch.title !== undefined) {
    if (typeof patch.title !== "string") return { error: "Invalid title." };
    const title = patch.title.trim();
    if (!title) return { error: "Title cannot be empty." };
    if (title.length > 160) return { error: "Keep the title under 160 characters." };
    set.title = title;
  }

  let priceChanged = false;
  if (patch.price !== undefined) {
    if (typeof patch.price !== "number" || !Number.isFinite(patch.price) || patch.price < 0 || patch.price > 10_000_000) {
      return { error: "Enter a valid price (0 for free)." };
    }
    const price = Math.round(patch.price * 100) / 100;
    set.price = price;
    priceChanged = true;
    if (kind !== "products") set.accessType = price > 0 ? "paid" : "free";
  }

  if (patch.status !== undefined) {
    if (typeof patch.status !== "string" || !QUICK_EDIT_STATUSES[kind].includes(patch.status)) {
      return { error: "Invalid status." };
    }
    set.status = patch.status;
  }

  if (!Object.keys(set).length) return { error: "Nothing to update." };

  await connectDB();

  const existing = (kind === "courses"
    ? await CourseModel.findById(id).select("status publishedAt").lean()
    : kind === "blogs"
      ? await BlogModel.findById(id).select("status publishedAt").lean()
      : await ProductModel.findById(id).select("status publishedAt").lean()) as unknown as { status?: string; publishedAt?: Date } | null;
  if (!existing) return { error: "Record not found." };

  // Articles created before the separate access field used status for price
  // ("free"/"paid"). Move them onto the visibility + access fields on any edit.
  if (kind === "blogs" && ["free", "paid"].includes(String(existing.status)) && set.status === undefined && priceChanged) {
    set.status = "public";
  }
  // First time something goes live, stamp the publish date like the full editors do.
  if ((set.status === "published" || set.status === "public") && !existing.publishedAt) {
    set.publishedAt = new Date();
  }

  const options = { new: true, runValidators: true } as const;
  const select = "_id slug title price status accessType";
  const updated = kind === "courses"
    ? await CourseModel.findByIdAndUpdate(id, { $set: set }, options).select(select).lean()
    : kind === "blogs"
      ? await BlogModel.findByIdAndUpdate(id, { $set: set }, options).select(select).lean()
      : await ProductModel.findByIdAndUpdate(id, { $set: set }, options).select(select).lean();
  if (!updated) return { error: "Record not found." };

  // Public pages are cached; refresh the ones that show this record.
  const slug = String((updated as { slug?: string }).slug || "");
  revalidatePath("/");
  if (kind === "courses") {
    revalidatePath("/courses");
    if (slug) revalidatePath(`/course/${slug}`);
  } else if (kind === "products") {
    revalidatePath("/products");
    if (slug) revalidatePath(`/product/${slug}`);
  } else {
    revalidatePath("/blogs");
    revalidatePath("/t/[...slug]", "page");
  }

  return { success: true as const, item: JSON.parse(JSON.stringify(updated)) };
}
