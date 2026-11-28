import mongoose from "mongoose";
import connectDB from "@/connectDB";
import {
  NotificationModel,
  NotificationDeliveryModel,
  UserNotificationModel,
} from "@/modals/notification.model";
import { NotificationPreferenceModel } from "@/modals/notification-preference.model";
import { NotificationJobModel, type INotificationJob } from "@/modals/notification-job.model";
import { audienceBatch, type AudienceSpec } from "./audience";
import { getGlobalNotificationSettings, normalizePreference, normalizeGlobalSettings } from "./settings";
import { evaluateDelivery, safeNotificationUrl } from "./policy";
import { sendPushToUser } from "./push";

const MAX_TIME_BUDGET_MS = 45_000;

export async function enqueueJob(input: {
  type: INotificationJob["type"];
  payload: Record<string, unknown>;
  runAt?: Date;
  dedupeKey?: string;
  maxAttempts?: number;
}) {
  await connectDB();
  const runAt = input.runAt || new Date();
  if (input.dedupeKey) {
    const existing = await NotificationJobModel.findOne({ dedupeKey: input.dedupeKey });
    if (existing) {
      if (existing.status === "failed") {
        return NotificationJobModel.findOneAndUpdate(
          { _id: existing._id },
          { $set: { status: "pending", runAt, lastError: "", lockedAt: null } },
          { new: true }
        );
      }
      return existing;
    }
    try {
      return await NotificationJobModel.create({
        type: input.type,
        payload: input.payload,
        runAt,
        dedupeKey: input.dedupeKey,
        maxAttempts: input.maxAttempts || 5,
      });
    } catch (error: any) {
      if (error?.code === 11000) return NotificationJobModel.findOne({ dedupeKey: input.dedupeKey });
      throw error;
    }
  }
  return NotificationJobModel.create({
    type: input.type,
    payload: input.payload,
    runAt,
    maxAttempts: input.maxAttempts || 5,
  });
}

const campaignRecipients = async (campaign: any, cursor: string | null, batchSize: number) => {
  const spec: AudienceSpec = {
    type: campaign.audience?.type || "all_active",
    courseId: campaign.audience?.courseId ? String(campaign.audience.courseId) : null,
    productId: campaign.audience?.productId ? String(campaign.audience.productId) : null,
    category: campaign.audience?.category || "",
    userIds: (campaign.audience?.userIds || []).map(String),
  };
  return audienceBatch(spec, { cursor, limit: batchSize });
};

const finalizeCampaign = async (campaignId: string) => {
  await NotificationModel.updateOne(
    { _id: campaignId },
    { $set: { status: "completed", completedAt: new Date(), lastError: "" } }
  );
};

async function handleCampaignFanout(payload: Record<string, unknown>) {
  const notificationId = String(payload.notificationId || "");
  if (!mongoose.isValidObjectId(notificationId)) return;
  const campaign = await NotificationModel.findById(notificationId).lean();
  if (!campaign) return;
  if (["cancelled", "paused", "draft"].includes(String(campaign.status))) return;

  const global = await getGlobalNotificationSettings();
  const batchSize = Math.min(2000, Math.max(50, Number(campaign.batchSize || global.batchSize || 400)));
  const cursor = payload.cursor ? String(payload.cursor) : null;
  const startedAt = Date.now();
  const isEmergency = Boolean(campaign.important);
  const dedupeKey = String(campaign.dedupeKey || `campaign:${notificationId}`);
  const expiryDays = Math.max(1, Number(campaign.expiresAt ? 1 : global.expiryDays || 90));
  const expiresAt = campaign.expiresAt
    ? new Date(campaign.expiresAt)
    : new Date(Date.now() + expiryDays * 86_400_000);

  if (campaign.status !== "processing") {
    await NotificationModel.updateOne({ _id: campaign._id }, { $set: { status: "processing" } });
  }

  let currentCursor = cursor;
  let targeted = 0;
  let delivered = 0;
  let more = true;

  while (more) {
    if (Date.now() - startedAt > MAX_TIME_BUDGET_MS) {
      await enqueueJob({
        type: "campaign.fanout",
        payload: { notificationId, cursor: currentCursor },
        dedupeKey: `fanout:${notificationId}:${currentCursor || "start"}`,
      });
      return;
    }

    const batch = await campaignRecipients(campaign, currentCursor, batchSize);
    if (!batch.ids.length) {
      more = false;
      break;
    }

    const preferences = await NotificationPreferenceModel.find({ user: { $in: batch.ids } }).lean();
    const preferenceMap = new Map(preferences.map((preference: any) => [String(preference.user), preference]));
    const operations: any[] = [];
    const pushCandidates: string[] = [];

    for (const userId of batch.ids) {
      const preference = normalizePreference(preferenceMap.get(userId));
      const decision = evaluateDelivery({
        category: campaign.category,
        requested: {
          inApp: campaign.channels?.inApp !== false,
          push: campaign.channels?.push === true,
          email: campaign.channels?.email === true,
        },
        user: preference,
        global,
        now: new Date(),
        isEmergency,
      });
      if (!decision.inApp && !decision.push) continue;
      const rowDedupe = dedupeKey;
      operations.push({
        updateOne: {
          filter: { user: new mongoose.Types.ObjectId(userId), dedupeKey: rowDedupe },
          update: {
            $setOnInsert: {
              user: new mongoose.Types.ObjectId(userId),
              notification: campaign._id,
              kind: "campaign",
              category: campaign.category,
              title: campaign.title,
              body: campaign.body,
              thumbnail: campaign.thumbnail || "",
              url: safeNotificationUrl(campaign.destinationUrl, "/notifications"),
              destinationType: campaign.destinationType || "none",
              priority: campaign.priority || "normal",
              dedupeKey: rowDedupe,
              groupKey: campaign.groupKey || `campaign:${notificationId}`,
              count: 1,
              lastEventAt: new Date(),
              deliveredAt: new Date(),
              inAppVisible: decision.inApp,
              pushStatus: decision.push ? "pending" : "skipped",
              expiresAt,
              meta: { notificationId },
            },
          },
          upsert: true,
        },
      });
      if (decision.push) pushCandidates.push(userId);
    }

    if (operations.length) {
      const result = await UserNotificationModel.bulkWrite(operations, { ordered: false });
      targeted += operations.length;
      delivered += Number(result.upsertedCount || 0);
    }

    if (pushCandidates.length) {
      const rows = await UserNotificationModel.find({
        user: { $in: pushCandidates },
        dedupeKey,
        pushStatus: "pending",
      })
        .select("_id")
        .limit(500)
        .lean();
      const ids = rows.map((row: any) => String(row._id));
      if (ids.length) {
        await enqueueJob({
          type: "push.deliver",
          payload: { ids, notificationId },
          dedupeKey: `push:${notificationId}:${currentCursor || "start"}`,
        });
      }
    }

    currentCursor = batch.nextCursor;
    more = Boolean(batch.nextCursor);
  }

  if (targeted || delivered) {
    await NotificationModel.updateOne(
      { _id: campaign._id },
      { $inc: { "stats.targeted": targeted, "stats.delivered": delivered } }
    );
  }

  if (!currentCursor) {
    await finalizeCampaign(notificationId);
  } else {
    await enqueueJob({
      type: "campaign.fanout",
      payload: { notificationId, cursor: currentCursor },
      dedupeKey: `fanout:${notificationId}:${currentCursor}`,
    });
  }
}

async function handlePushDeliver(payload: Record<string, unknown>) {
  const ids = (Array.isArray(payload.ids) ? payload.ids : [])
    .map(String)
    .filter((id) => mongoose.isValidObjectId(id))
    .slice(0, 100);
  if (!ids.length) return;

  const rows = await UserNotificationModel.find({ _id: { $in: ids }, pushStatus: "pending" }).lean();
  let sent = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      const result = await sendPushToUser(String(row.user), {
        title: row.title,
        body: row.body,
        url: safeNotificationUrl(row.url, "/notifications"),
        tag: row.groupKey || row.dedupeKey,
        category: row.category,
        notificationId: row.notification ? String(row.notification) : undefined,
      }, {
        userNotificationId: String(row._id),
        notificationId: row.notification ? String(row.notification) : undefined,
        isChat: row.kind === "chat",
        isEmergency: row.priority === "critical",
      });

      const status = result.reason === "ok" && result.sent > 0
        ? "sent"
        : result.reason === "no-subscriptions" || result.reason === "disabled" || result.reason === "quiet-hours" || result.reason === "chat-disabled" || result.reason === "not-configured"
          ? "skipped"
          : "failed";
      await UserNotificationModel.updateOne(
        { _id: row._id },
        {
          $set: {
            pushStatus: status,
            pushSentAt: status === "sent" ? new Date() : null,
            pushError: status === "failed" ? "Push provider rejected the delivery" : "",
          },
          $inc: { pushAttempts: 1 },
        }
      );
      if (status === "sent") sent += 1;
      if (status === "failed") failed += 1;
    } catch (error: any) {
      failed += 1;
      await UserNotificationModel.updateOne(
        { _id: row._id },
        { $set: { pushStatus: "failed", pushError: String(error?.message || "Push failed").slice(0, 500) }, $inc: { pushAttempts: 1 } }
      );
    }
  }

  if (payload.notificationId && mongoose.isValidObjectId(String(payload.notificationId))) {
    await NotificationModel.updateOne(
      { _id: payload.notificationId },
      { $inc: { "stats.pushSent": sent, "stats.pushFailed": failed } }
    );
  }
}

async function handleCampaignPublish(payload: Record<string, unknown>) {
  const notificationId = String(payload.notificationId || "");
  if (!mongoose.isValidObjectId(notificationId)) return;
  const campaign = await NotificationModel.findById(notificationId).lean();
  if (!campaign) return;
  if (campaign.status === "cancelled" || campaign.status === "paused" || campaign.status === "draft") return;
  if (campaign.scheduledAt && new Date(campaign.scheduledAt).getTime() > Date.now() + 30_000) {
    await enqueueJob({
      type: "campaign.publish",
      payload: { notificationId },
      runAt: new Date(campaign.scheduledAt),
      dedupeKey: `publish:${notificationId}:${new Date(campaign.scheduledAt).getTime()}`,
    });
    return;
  }
  await NotificationModel.updateOne(
    { _id: campaign._id },
    { $set: { status: "queued", publishedAt: campaign.publishedAt || new Date() } }
  );
  await enqueueJob({
    type: "campaign.fanout",
    payload: { notificationId, cursor: null },
    dedupeKey: `fanout:${notificationId}:start`,
  });
}

async function handleChatNotify(payload: Record<string, unknown>) {
  const userIds = (Array.isArray(payload.userIds) ? payload.userIds : [])
    .map(String)
    .filter((id) => mongoose.isValidObjectId(id))
    .slice(0, 200);
  if (!userIds.length) return;
  const chatId = String(payload.chatId || "");
  if (!mongoose.isValidObjectId(chatId)) return;
  const title = String(payload.title || "New message").slice(0, 160);
  const body = String(payload.body || "").slice(0, 700);
  const url = safeNotificationUrl(payload.url, `/chat?chat=${chatId}`);
  const senderName = String(payload.senderName || "Someone").slice(0, 100);
  const count = Math.max(1, Math.floor(Number(payload.count) || 1));
  const now = new Date();

  const rows = await UserNotificationModel.find({ user: { $in: userIds }, dedupeKey: `chat:${chatId}` })
    .select("_id user")
    .lean();
  const existing = new Set(rows.map((row: any) => String(row.user)));
  const operations: any[] = [];
  const createdIds: string[] = [];

  for (const userId of userIds) {
    if (existing.has(userId)) continue;
    operations.push({
      updateOne: {
        filter: { user: new mongoose.Types.ObjectId(userId), dedupeKey: `chat:${chatId}` },
        update: {
          $setOnInsert: {
            user: new mongoose.Types.ObjectId(userId),
            notification: null,
            kind: "chat",
            category: "chat",
            title,
            body,
            url,
            destinationType: "chat",
            priority: "normal",
            dedupeKey: `chat:${chatId}`,
            groupKey: `chat:${chatId}`,
            count,
            lastEventAt: now,
            deliveredAt: now,
            inAppVisible: true,
            pushStatus: "pending",
            expiresAt: new Date(now.getTime() + 30 * 86_400_000),
            meta: { chatId, senderName },
          },
        },
        upsert: true,
      },
    });
  }

  if (operations.length) {
    const result = await UserNotificationModel.bulkWrite(operations, { ordered: false });
    for (const [id] of Object.entries(result.upsertedIds || {})) {
      createdIds.push(String((result.upsertedIds as any)[id]));
    }
  }

  if (createdIds.length) {
    await enqueueJob({
      type: "push.deliver",
      payload: { ids: createdIds },
      dedupeKey: `push:chat:${chatId}:${Math.floor(now.getTime() / 60000)}`,
    });
  }
}

async function handleCleanup() {
  const now = new Date();
  const results = await Promise.all([
    UserNotificationModel.deleteMany({ expiresAt: { $ne: null, $lte: now } }),
    NotificationDeliveryModel.deleteMany({ createdOn: { $lte: new Date(now.getTime() - 45 * 86_400_000) } }),
    NotificationJobModel.deleteMany({
      status: { $in: ["done", "failed"] },
      updatedAt: { $lte: new Date(now.getTime() - 14 * 86_400_000) },
    }),
    NotificationModel.deleteMany({
      status: "completed",
      completedAt: { $lte: new Date(now.getTime() - 180 * 86_400_000) },
    }),
  ]);
  return {
    notifications: results[0].deletedCount || 0,
    deliveries: results[1].deletedCount || 0,
    jobs: results[2].deletedCount || 0,
    campaigns: results[3].deletedCount || 0,
  };
}

export async function processJobs(options: { limit?: number; timeBudgetMs?: number } = {}) {
  await connectDB();
  const limit = Math.min(25, Math.max(1, Number(options.limit) || 6));
  const startedAt = Date.now();
  const budget = Math.min(MAX_TIME_BUDGET_MS, Math.max(2_000, Number(options.timeBudgetMs) || 30_000));

  await NotificationJobModel.updateMany(
    { status: "processing", lockedAt: { $lte: new Date(Date.now() - 5 * 60_000) } },
    { $set: { status: "pending", lockedAt: null } }
  );

  let processed = 0;
  const errors: string[] = [];

  while (processed < limit && Date.now() - startedAt < budget) {
    const job = await NotificationJobModel.findOneAndUpdate(
      { status: "pending", runAt: { $lte: new Date() } },
      { $set: { status: "processing", lockedAt: new Date() }, $inc: { attempts: 1 } },
      { sort: { runAt: 1, _id: 1 }, new: true }
    ).lean();
    if (!job) break;
    processed += 1;

    try {
      switch (job.type) {
        case "campaign.publish":
          await handleCampaignPublish(job.payload || {});
          break;
        case "campaign.fanout":
          await handleCampaignFanout(job.payload || {});
          break;
        case "push.deliver":
          await handlePushDeliver(job.payload || {});
          break;
        case "chat.notify":
          await handleChatNotify(job.payload || {});
          break;
        case "notification.cleanup":
          await handleCleanup();
          break;
      }
      await NotificationJobModel.updateOne(
        { _id: job._id },
        { $set: { status: "done", lockedAt: null, lastError: "" } }
      );
    } catch (error: any) {
      const message = String(error?.message || "Job failed").slice(0, 1000);
      errors.push(`${job.type}: ${message}`);
      const attempts = Number(job.attempts || 1);
      const maxAttempts = Number(job.maxAttempts || 5);
      if (attempts >= maxAttempts) {
        await NotificationJobModel.updateOne(
          { _id: job._id },
          { $set: { status: "failed", lockedAt: null, lastError: message } }
        );
        if (job.type === "campaign.fanout" && job.payload?.notificationId) {
          await NotificationModel.updateOne(
            { _id: job.payload.notificationId },
            { $set: { lastError: message } }
          ).catch(() => undefined);
        }
      } else {
        const delay = Math.min(15 * 60_000, 30_000 * Math.pow(2, attempts - 1));
        await NotificationJobModel.updateOne(
          { _id: job._id },
          { $set: { status: "pending", lockedAt: null, lastError: message, runAt: new Date(Date.now() + delay) } }
        );
      }
    }
  }

  return { processed, errors };
}

export const notificationJobStats = async () => {
  await connectDB();
  const [pending, processing, failed, done] = await Promise.all([
    NotificationJobModel.countDocuments({ status: "pending" }),
    NotificationJobModel.countDocuments({ status: "processing" }),
    NotificationJobModel.countDocuments({ status: "failed" }),
    NotificationJobModel.countDocuments({ status: "done" }),
  ]);
  return { pending, processing, failed, done };
};

export { normalizeGlobalSettings };
