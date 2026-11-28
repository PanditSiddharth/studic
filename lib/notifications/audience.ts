import mongoose from "mongoose";
import connectDB from "@/connectDB";
import { UserModel } from "@/modals/user.model";
import { EnrollmentModel } from "@/modals/enrollment.model";
import { OrderModel } from "@/modals/order.model";
import { NotificationFollowModel } from "@/modals/notification-preference.model";
import type { AudienceType } from "@/modals/notification.model";

export interface AudienceSpec {
  type: AudienceType;
  courseId?: string | null;
  productId?: string | null;
  category?: string | null;
  userIds?: string[];
}

const validIds = (values: unknown) =>
  (Array.isArray(values) ? values : [])
    .map((value) => String(value))
    .filter((value) => mongoose.isValidObjectId(value));

export const audienceLabel = (spec: AudienceSpec) => {
  switch (spec.type) {
    case "all_active":
      return "All active users";
    case "all_registered":
      return "All registered users";
    case "course_followers":
      return "Followers of a course";
    case "course_enrolled":
      return "Learners enrolled in a course";
    case "product_buyers":
      return "Buyers of a product";
    case "category_followers":
      return "Users following a category";
    case "selected_users":
      return `${validIds(spec.userIds).length} selected user(s)`;
    case "admins":
      return "Administrators";
    case "students":
      return "Students";
    default:
      return "Custom audience";
  }
};

/**
 * Resolves an audience into a User query. Every branch uses indexed fields and
 * the caller always paginates by `_id`, so large campaigns never load all users
 * into memory.
 */
export const buildAudienceQuery = async (spec: AudienceSpec): Promise<Record<string, unknown>> => {
  await connectDB();
  const base: Record<string, unknown> = { status: "active" };

  switch (spec.type) {
    case "all_registered":
      return { status: { $ne: "deleted" } };
    case "admins":
      return { ...base, role: "admin" };
    case "students":
      return { ...base, role: { $ne: "admin" } };
    case "selected_users":
      return { ...base, _id: { $in: validIds(spec.userIds).map((id) => new mongoose.Types.ObjectId(id)) } };
    case "course_followers": {
      if (!mongoose.isValidObjectId(spec.courseId)) return { _id: { $in: [] } };
      const followers = await NotificationFollowModel.find({ type: "course", targetId: String(spec.courseId) })
        .select("user")
        .limit(200_000)
        .lean();
      return { ...base, _id: { $in: followers.map((row: any) => row.user) } };
    }
    case "course_enrolled": {
      if (!mongoose.isValidObjectId(spec.courseId)) return { _id: { $in: [] } };
      const enrollments = await EnrollmentModel.find({
        course: spec.courseId,
        status: { $in: ["active", "completed"] },
      })
        .select("user")
        .limit(200_000)
        .lean();
      return { ...base, _id: { $in: enrollments.map((row: any) => row.user) } };
    }
    case "product_buyers": {
      if (!mongoose.isValidObjectId(spec.productId)) return { _id: { $in: [] } };
      const orders = await OrderModel.find({ product: spec.productId, status: "paid" })
        .select("buyer")
        .limit(200_000)
        .lean();
      return { ...base, _id: { $in: orders.map((row: any) => row.buyer) } };
    }
    case "category_followers": {
      const category = String(spec.category || "").trim();
      if (!category) return { _id: { $in: [] } };
      const followers = await NotificationFollowModel.find({ type: "category", targetId: category })
        .select("user")
        .limit(200_000)
        .lean();
      return { ...base, _id: { $in: followers.map((row: any) => row.user) } };
    }
    case "all_active":
    default:
      return base;
  }
};

export const countAudience = async (spec: AudienceSpec) => {
  const query = await buildAudienceQuery(spec);
  return UserModel.countDocuments(query);
};

export const audienceBatch = async (
  spec: AudienceSpec,
  options: { cursor?: string | null; limit?: number } = {}
) => {
  const query = await buildAudienceQuery(spec);
  const limit = Math.min(2000, Math.max(1, Number(options.limit) || 400));
  if (options.cursor && mongoose.isValidObjectId(options.cursor)) {
    query._id = { ...(query._id as object), $gt: new mongoose.Types.ObjectId(options.cursor) };
  }
  const users = await UserModel.find(query)
    .select("_id")
    .sort({ _id: 1 })
    .limit(limit + 1)
    .lean();
  const hasMore = users.length > limit;
  const page = hasMore ? users.slice(0, limit) : users;
  return {
    ids: page.map((user: any) => String(user._id)),
    nextCursor: hasMore ? String(page[page.length - 1]?._id || "") : null,
  };
};
