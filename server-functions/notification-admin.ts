"use server";

import mongoose from "mongoose";
import { after } from "next/server";
import connectDB from "@/connectDB";
import { getSessionUser } from "./user";
import {
  NotificationModel,
  UserNotificationModel,
  NotificationDeliveryModel,
  NotificationSettingsModel,
  AUDIENCE_TYPES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_DESTINATIONS,
  NOTIFICATION_PRIORITIES,
  type AudienceType,
  type NotificationCategory,
  type NotificationDestination,
  type NotificationPriority,
} from "@/modals/notification.model";
import { PushSubscriptionModel } from "@/modals/notification-preference.model";
import { NotificationJobModel } from "@/modals/notification-job.model";
import { CourseModel } from "@/modals/course.model";
import { ProductModel } from "@/modals/product.model";
import { UserModel } from "@/modals/user.model";
import { audienceLabel, countAudience, type AudienceSpec } from "@/lib/notifications/audience";
import { clampInt, normalizeClock, safeNotificationUrl } from "@/lib/notifications/policy";
import {
  ensureGlobalNotificationSettings,
  getGlobalNotificationSettings,
} from "@/lib/notifications/settings";
import { enqueueJob, notificationJobStats, processJobs } from "@/lib/notifications/jobs";
import { consumeServerRateLimit } from "@/lib/server-rate-limit";

const requireAdmin = async () => {
  const user = await getSessionUser();
  if (!user?._id) return { error: "Sign in with an administrator account" as const };
  if (user.role !== "admin") return { error: "Administrator access required" as const };
  return { user };
};

const kickWorker = () => {
  try {
    after(async () => {
      await processJobs({ limit: 3, timeBudgetMs: 12_000 });
    });
  } catch {
    // Outside a request scope (for example a unit test); the cron worker will
    // pick the job up instead.
  }
};

const mapCampaign = (row: any) => ({
  _id: String(row._id),
  title: row.title,
  body: row.body,
  category: row.category,
  priority: row.priority,
  thumbnail: row.thumbnail || "",
  destinationType: row.destinationType,
  destinationUrl: row.destinationUrl || "",
  entityId: row.entityId ? String(row.entityId) : "",
  audience: {
    type: row.audience?.type || "all_active",
    courseId: row.audience?.courseId ? String(row.audience.courseId) : "",
    productId: row.audience?.productId ? String(row.audience.productId) : "",
    category: row.audience?.category || "",
    userIds: (row.audience?.userIds || []).map(String),
  },
  channels: {
    inApp: row.channels?.inApp !== false,
    push: row.channels?.push === true,
    email: row.channels?.email === true,
  },
  status: row.status,
  scheduledAt: row.scheduledAt ? new Date(row.scheduledAt).toISOString() : null,
  expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
  pinned: row.pinned === true,
  important: row.important === true,
  enabled: row.enabled !== false,
  dedupeKey: row.dedupeKey || "",
  groupKey: row.groupKey || "",
  batchSize: Number(row.batchSize || 400),
  stats: {
    targeted: Number(row.stats?.targeted || 0),
    delivered: Number(row.stats?.delivered || 0),
    read: Number(row.stats?.read || 0),
    clicked: Number(row.stats?.clicked || 0),
    pushSent: Number(row.stats?.pushSent || 0),
    pushFailed: Number(row.stats?.pushFailed || 0),
  },
  createdBy: row.createdBy ? String(row.createdBy) : "",
  publishedAt: row.publishedAt ? new Date(row.publishedAt).toISOString() : null,
  completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
  lastError: row.lastError || "",
  createdAt: row.createdOn ? new Date(row.createdOn).toISOString() : null,
  updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
});

const validateAudience = (input: any): AudienceSpec | { error: string } => {
  const type = AUDIENCE_TYPES.includes(input?.type) ? (input.type as AudienceType) : null;
  if (!type) return { error: "Choose a valid audience" };
  const spec: AudienceSpec = {
    type,
    courseId: input?.courseId ? String(input.courseId) : null,
    productId: input?.productId ? String(input.productId) : null,
    category: String(input?.category || "").trim().slice(0, 80),
    userIds: Array.isArray(input?.userIds) ? input.userIds.map(String) : [],
  };
  if ((type === "course_followers" || type === "course_enrolled") && !mongoose.isValidObjectId(spec.courseId)) {
    return { error: "Choose a course for this audience" };
  }
  if (type === "product_buyers" && !mongoose.isValidObjectId(spec.productId)) {
    return { error: "Choose a product for this audience" };
  }
  if (type === "category_followers" && !spec.category) {
    return { error: "Choose a category for this audience" };
  }
  if (type === "selected_users") {
    spec.userIds = (spec.userIds || []).filter((id) => mongoose.isValidObjectId(id));
    if (!spec.userIds.length) return { error: "Select at least one user" };
    if (spec.userIds.length > 5000) return { error: "Select at most 5000 users" };
  }
  return spec;
};

const resolveDestination = async (input: any) => {
  const type = NOTIFICATION_DESTINATIONS.includes(input?.destinationType)
    ? (input.destinationType as NotificationDestination)
    : "none";
  let url = safeNotificationUrl(input?.destinationUrl, "/notifications");
  const entityId = mongoose.isValidObjectId(input?.entityId) ? String(input.entityId) : "";

  if (type === "course" && entityId) {
    const course = await CourseModel.findById(entityId).select("slug").lean();
    if (course?.slug) url = `/course/${course.slug}`;
  } else if (type === "product" && entityId) {
    const product = await ProductModel.findById(entityId).select("slug").lean();
    if (product?.slug) url = `/product/${product.slug}`;
  } else if (type === "chat" && entityId) {
    url = `/chat?chat=${entityId}`;
  } else if (type === "announcement" || type === "none") {
    url = safeNotificationUrl(input?.destinationUrl, "/notifications");
  }

  return { url, entityId: entityId || null, destinationType: type };
};

const validateCampaignInput = async (input: any) => {
  const title = String(input?.title || "").trim();
  const body = String(input?.body || "").trim();
  if (title.length < 3 || title.length > 120) return { error: "Title must be 3–120 characters" };
  if (body.length < 3 || body.length > 600) return { error: "Message must be 3–600 characters" };
  const category = NOTIFICATION_CATEGORIES.includes(input?.category)
    ? (input.category as NotificationCategory)
    : null;
  if (!category) return { error: "Choose a notification category" };
  const priority = NOTIFICATION_PRIORITIES.includes(input?.priority)
    ? (input.priority as NotificationPriority)
    : "normal";
  const audience = validateAudience(input?.audience);
  if ("error" in audience) return audience;
  const destination = await resolveDestination(input);
  const thumbnail = String(input?.thumbnail || "").trim();
  if (thumbnail && !/^https:\/\/res\.cloudinary\.com\//i.test(thumbnail)) {
    return { error: "Thumbnail must be a Cloudinary image" };
  }
  const scheduledAt = input?.scheduledAt ? new Date(input.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) return { error: "Choose a valid schedule time" };
  const expiresAt = input?.expiresAt ? new Date(input.expiresAt) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) return { error: "Choose a valid expiry date" };
  if (expiresAt && scheduledAt && expiresAt <= scheduledAt) {
    return { error: "Expiry must be after the schedule time" };
  }

  return {
    payload: {
      title,
      body,
      category,
      priority,
      thumbnail,
      destinationType: destination.destinationType,
      destinationUrl: destination.url,
      entityId: destination.entityId,
      audience,
      channels: {
        inApp: input?.channels?.inApp !== false,
        push: input?.channels?.push === true,
        email: input?.channels?.email === true,
      },
      scheduledAt,
      expiresAt,
      pinned: input?.pinned === true,
      important: input?.important === true,
      enabled: input?.enabled !== false,
      dedupeKey: String(input?.dedupeKey || "").trim().slice(0, 180),
      groupKey: String(input?.groupKey || "").trim().slice(0, 180),
      batchSize: clampInt(input?.batchSize, 50, 2000, 400),
    },
  };
};

export async function getNotificationDashboard() {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  try {
    await connectDB();
    const [
      totalCampaigns,
      scheduled,
      active,
      delivered,
      read,
      unread,
      pushSent,
      pushFailed,
      activeSubscriptions,
      clicked,
      recentCampaigns,
      recentActivity,
      jobs,
      recentFailures,
    ] = await Promise.all([
      NotificationModel.countDocuments({}),
      NotificationModel.countDocuments({ status: "scheduled" }),
      NotificationModel.countDocuments({ status: { $in: ["queued", "processing"] } }),
      UserNotificationModel.countDocuments({}),
      UserNotificationModel.countDocuments({ readAt: { $ne: null } }),
      UserNotificationModel.countDocuments({ readAt: null }),
      NotificationDeliveryModel.countDocuments({ channel: "push", status: "sent" }),
      NotificationDeliveryModel.countDocuments({ channel: "push", status: "failed" }),
      PushSubscriptionModel.countDocuments({ enabled: true }),
      UserNotificationModel.countDocuments({ clickedAt: { $ne: null } }),
      NotificationModel.find({}).sort({ createdOn: -1 }).limit(12).lean(),
      UserNotificationModel.find({}).sort({ createdOn: -1 }).limit(10).populate("user", "name email").lean(),
      notificationJobStats(),
      NotificationDeliveryModel.find({ status: "failed" }).sort({ createdOn: -1 }).limit(8).lean(),
    ]);

    return {
      stats: {
        totalCampaigns,
        scheduled,
        active,
        delivered,
        read,
        unread,
        pushSent,
        pushFailed,
        activeSubscriptions,
        engagementRate: delivered ? Math.round((clicked / delivered) * 1000) / 10 : 0,
        readRate: delivered ? Math.round((read / delivered) * 1000) / 10 : 0,
      },
      recentCampaigns: recentCampaigns.map(mapCampaign),
      recentActivity: recentActivity.map((row: any) => ({
        _id: String(row._id),
        title: row.title,
        category: row.category,
        userName: row.user?.name || "Learner",
        userEmail: row.user?.email || "",
        readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
        createdAt: new Date(row.createdOn).toISOString(),
      })),
      jobs,
      recentFailures: recentFailures.map((row: any) => ({
        _id: String(row._id),
        error: row.error || "",
        createdAt: new Date(row.createdOn).toISOString(),
      })),
    };
  } catch (error: any) {
    console.error("Error loading notification dashboard", error);
    return { error: error?.message || "Could not load the notification dashboard" };
  }
}

export async function getNotificationCampaigns(input: { status?: string; limit?: number } = {}) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error, campaigns: [] as ReturnType<typeof mapCampaign>[] };
  try {
    await connectDB();
    const query: Record<string, unknown> = {};
    if (input.status && input.status !== "all") query.status = input.status;
    const campaigns = await NotificationModel.find(query)
      .sort({ createdOn: -1 })
      .limit(clampInt(input.limit, 1, 100, 40))
      .lean();
    return { campaigns: campaigns.map(mapCampaign) };
  } catch (error: any) {
    console.error("Error loading campaigns", error);
    return { error: error?.message || "Could not load campaigns", campaigns: [] };
  }
}

export async function getNotificationCampaign(id: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  try {
    await connectDB();
    const campaign = await NotificationModel.findById(id).lean();
    if (!campaign) return { error: "Campaign not found" };
    const [recipients, unread, clicked, pushSent, pushFailed, recent] = await Promise.all([
      UserNotificationModel.countDocuments({ notification: id }),
      UserNotificationModel.countDocuments({ notification: id, readAt: null }),
      UserNotificationModel.countDocuments({ notification: id, clickedAt: { $ne: null } }),
      UserNotificationModel.countDocuments({ notification: id, pushStatus: "sent" }),
      UserNotificationModel.countDocuments({ notification: id, pushStatus: "failed" }),
      UserNotificationModel.find({ notification: id })
        .sort({ createdOn: -1 })
        .limit(20)
        .populate("user", "name email")
        .lean(),
    ]);
    return {
      campaign: mapCampaign(campaign),
      delivery: { recipients, unread, clicked, pushSent, pushFailed },
      recentRecipients: recent.map((row: any) => ({
        _id: String(row._id),
        userName: row.user?.name || "Learner",
        userEmail: row.user?.email || "",
        readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
        clickedAt: row.clickedAt ? new Date(row.clickedAt).toISOString() : null,
        pushStatus: row.pushStatus || "none",
        createdAt: new Date(row.createdOn).toISOString(),
      })),
    };
  } catch (error: any) {
    console.error("Error loading campaign", error);
    return { error: error?.message || "Could not load this campaign" };
  }
}

export async function createNotificationCampaign(input: any) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  const limiter = await consumeServerRateLimit(`admin:notifications:${auth.user._id}`, 30, 60_000);
  if (!limiter.allowed) return { error: `Too many requests. Try again in ${limiter.retryAfter}s.` };
  const validated = await validateCampaignInput(input);
  if ("error" in validated) return { error: validated.error };
  try {
    await connectDB();
    const publishNow = input?.publishNow === true;
    const scheduledAt = validated.payload.scheduledAt;
    const status = publishNow ? "queued" : scheduledAt ? "scheduled" : "draft";
    const campaign = await NotificationModel.create({
      ...validated.payload,
      status,
      createdBy: auth.user._id,
      publishedAt: publishNow ? new Date() : null,
      stats: {},
    });
    if (publishNow) {
      await enqueueJob({
        type: "campaign.publish",
        payload: { notificationId: String(campaign._id) },
        dedupeKey: `publish:${campaign._id}:now`,
      });
      kickWorker();
    } else if (scheduledAt) {
      await enqueueJob({
        type: "campaign.publish",
        payload: { notificationId: String(campaign._id) },
        runAt: scheduledAt,
        dedupeKey: `publish:${campaign._id}:${scheduledAt.getTime()}`,
      });
      kickWorker();
    }
    return { success: true, campaign: mapCampaign(campaign.toObject()) };
  } catch (error: any) {
    console.error("Error creating campaign", error);
    return { error: error?.message || "Could not create this campaign" };
  }
}

export async function updateNotificationCampaign(id: string, input: any) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  const validated = await validateCampaignInput(input);
  if ("error" in validated) return { error: validated.error };
  try {
    await connectDB();
    const campaign = await NotificationModel.findById(id).lean();
    if (!campaign) return { error: "Campaign not found" };
    if (["completed", "cancelled", "processing"].includes(String(campaign.status))) {
      return { error: "This campaign can no longer be edited" };
    }
    const scheduledAt = validated.payload.scheduledAt;
    const status = scheduledAt ? "scheduled" : "draft";
    const updated = await NotificationModel.findByIdAndUpdate(
      id,
      { $set: { ...validated.payload, status, lastError: "" } },
      { new: true }
    ).lean();
    if (scheduledAt) {
      await enqueueJob({
        type: "campaign.publish",
        payload: { notificationId: id },
        runAt: scheduledAt,
        dedupeKey: `publish:${id}:${scheduledAt.getTime()}`,
      });
      kickWorker();
    }
    return { success: true, campaign: mapCampaign(updated) };
  } catch (error: any) {
    console.error("Error updating campaign", error);
    return { error: error?.message || "Could not update this campaign" };
  }
}

export async function publishNotificationCampaign(id: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  try {
    await connectDB();
    const campaign = await NotificationModel.findById(id).lean();
    if (!campaign) return { error: "Campaign not found" };
    if (["completed", "cancelled"].includes(String(campaign.status))) {
      return { error: "This campaign cannot be published again" };
    }
    await NotificationModel.updateOne(
      { _id: id },
      { $set: { status: "queued", publishedAt: campaign.publishedAt || new Date(), lastError: "" } }
    );
    await enqueueJob({
      type: "campaign.publish",
      payload: { notificationId: id },
      dedupeKey: `publish:${id}:manual:${Date.now()}`,
    });
    kickWorker();
    return { success: true };
  } catch (error: any) {
    console.error("Error publishing campaign", error);
    return { error: error?.message || "Could not publish this campaign" };
  }
}

export async function pauseNotificationCampaign(id: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  try {
    await connectDB();
    await NotificationModel.updateOne({ _id: id }, { $set: { status: "paused" } });
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || "Could not pause this campaign" };
  }
}

export async function resumeNotificationCampaign(id: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  try {
    await connectDB();
    const campaign = await NotificationModel.findById(id).lean();
    if (!campaign) return { error: "Campaign not found" };
    await NotificationModel.updateOne({ _id: id }, { $set: { status: "queued" } });
    await enqueueJob({
      type: "campaign.fanout",
      payload: { notificationId: id, cursor: null },
      dedupeKey: `fanout:${id}:resume:${Date.now()}`,
    });
    kickWorker();
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || "Could not resume this campaign" };
  }
}

export async function cancelNotificationCampaign(id: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  try {
    await connectDB();
    await NotificationModel.updateOne(
      { _id: id },
      { $set: { status: "cancelled", cancelledAt: new Date() } }
    );
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || "Could not cancel this campaign" };
  }
}

export async function deleteNotificationCampaign(id: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  try {
    await connectDB();
    const campaign = await NotificationModel.findById(id).lean();
    if (!campaign) return { error: "Campaign not found" };
    const delivered = await UserNotificationModel.countDocuments({ notification: id });
    if (delivered > 0 && !["cancelled", "draft"].includes(String(campaign.status))) {
      return { error: "Cancel this campaign first; delivered notifications stay in user inboxes." };
    }
    await NotificationModel.deleteOne({ _id: id });
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || "Could not delete this campaign" };
  }
}

export async function duplicateNotificationCampaign(id: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  if (!mongoose.isValidObjectId(id)) return { error: "Campaign not found" };
  try {
    await connectDB();
    const campaign = await NotificationModel.findById(id).lean();
    if (!campaign) return { error: "Campaign not found" };
    const duplicate = await NotificationModel.create({
      ...campaign,
      _id: undefined,
      title: `${campaign.title} (copy)`.slice(0, 120),
      status: "draft",
      dedupeKey: undefined,
      publishedAt: null,
      completedAt: null,
      cancelledAt: null,
      scheduledAt: null,
      stats: {},
      createdBy: auth.user._id,
    });
    return { success: true, campaign: mapCampaign(duplicate.toObject()) };
  } catch (error: any) {
    return { error: error?.message || "Could not duplicate this campaign" };
  }
}

export async function previewNotificationAudience(spec: any) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  const audience = validateAudience(spec);
  if ("error" in audience) return { error: audience.error };
  try {
    const count = await countAudience(audience);
    return { success: true, count, label: audienceLabel(audience) };
  } catch (error: any) {
    return { error: error?.message || "Could not count this audience" };
  }
}

export async function getNotificationAdminOptions() {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  try {
    await connectDB();
    const [courses, products, tags, users] = await Promise.all([
      CourseModel.find({}).select("_id title slug status").sort({ title: 1 }).limit(500).lean(),
      ProductModel.find({}).select("_id title slug status").sort({ title: 1 }).limit(500).lean(),
      CourseModel.distinct("tags"),
      UserModel.find({ status: { $ne: "deleted" } })
        .select("_id name email")
        .sort({ name: 1 })
        .limit(200)
        .lean(),
    ]);
    return {
      courses: courses.map((course: any) => ({
        _id: String(course._id),
        title: course.title,
        slug: course.slug,
        status: course.status,
      })),
      products: products.map((product: any) => ({
        _id: String(product._id),
        title: product.title,
        slug: product.slug,
        status: product.status,
      })),
      categories: Array.from(new Set((tags || []).filter(Boolean).map(String))).sort().slice(0, 200),
      users: users.map((user: any) => ({
        _id: String(user._id),
        name: user.name,
        email: user.email,
      })),
    };
  } catch (error: any) {
    return { error: error?.message || "Could not load notification options" };
  }
}

export async function getNotificationGlobalSettings() {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  try {
    await ensureGlobalNotificationSettings();
    return { settings: await getGlobalNotificationSettings() };
  } catch (error: any) {
    return { error: error?.message || "Could not load notification settings" };
  }
}

export async function updateNotificationGlobalSettings(input: any) {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  try {
    await connectDB();
    const current = await ensureGlobalNotificationSettings();
    const categoryEnabled = { ...current.categoryEnabled };
    for (const key of Object.keys(categoryEnabled) as NotificationCategory[]) {
      if (typeof input?.categoryEnabled?.[key] === "boolean") {
        categoryEnabled[key] = Boolean(input.categoryEnabled[key]);
      }
    }
    const payload = {
      cooldownMinutes: clampInt(input?.cooldownMinutes, 0, 10080, current.cooldownMinutes),
      maxPerHour: clampInt(input?.maxPerHour, 1, 200, current.maxPerHour),
      chatBatchSeconds: clampInt(input?.chatBatchSeconds, 30, 3600, current.chatBatchSeconds),
      chatMaxPerHour: clampInt(input?.chatMaxPerHour, 1, 100, current.chatMaxPerHour),
      pushEnabled: typeof input?.pushEnabled === "boolean" ? input.pushEnabled : current.pushEnabled,
      chatPushEnabled: typeof input?.chatPushEnabled === "boolean" ? input.chatPushEnabled : current.chatPushEnabled,
      categoryEnabled,
      batchSize: clampInt(input?.batchSize, 50, 2000, current.batchSize),
      maxAttempts: clampInt(input?.maxAttempts, 1, 10, current.maxAttempts),
      quietHoursDefault: {
        enabled:
          typeof input?.quietHoursDefault?.enabled === "boolean"
            ? input.quietHoursDefault.enabled
            : current.quietHoursDefault.enabled,
        start: normalizeClock(input?.quietHoursDefault?.start, current.quietHoursDefault.start),
        end: normalizeClock(input?.quietHoursDefault?.end, current.quietHoursDefault.end),
        timezone: String(input?.quietHoursDefault?.timezone || current.quietHoursDefault.timezone).slice(0, 80),
      },
      expiryDays: clampInt(input?.expiryDays, 1, 730, current.expiryDays),
      emergencyOverride:
        typeof input?.emergencyOverride === "boolean" ? input.emergencyOverride : current.emergencyOverride,
      updatedBy: auth.user._id,
    };
    const settings = await NotificationSettingsModel.findOneAndUpdate(
      { key: "default" },
      { $set: payload },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return { success: true, settings };
  } catch (error: any) {
    return { error: error?.message || "Could not save notification settings" };
  }
}

export async function runNotificationWorkerNow() {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  try {
    const result = await processJobs({ limit: 8, timeBudgetMs: 45_000 });
    return { success: true, ...result };
  } catch (error: any) {
    return { error: error?.message || "Worker failed" };
  }
}

export async function getNotificationJobHealth() {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error };
  try {
    const [stats, failed] = await Promise.all([
      notificationJobStats(),
      NotificationJobModel.find({ status: "failed" }).sort({ updatedAt: -1 }).limit(10).lean(),
    ]);
    return {
      stats,
      failed: failed.map((job: any) => ({
        _id: String(job._id),
        type: job.type,
        error: job.lastError || "",
        attempts: job.attempts,
        updatedAt: job.updatedAt ? new Date(job.updatedAt).toISOString() : null,
      })),
    };
  } catch (error: any) {
    return { error: error?.message || "Could not load worker health" };
  }
}
