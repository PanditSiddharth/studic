import { NextResponse } from "next/server";
import { auth } from "@/auth";
import connectDB from "@/connectDB";
import { PushSubscriptionModel } from "@/modals/notification-preference.model";
import { consumeServerRateLimit } from "@/lib/server-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const validEndpoint = (value: unknown) => {
  const text = String(value || "").trim();
  if (!text || text.length > 2048) return false;
  try {
    return new URL(text).protocol === "https:";
  } catch {
    return false;
  }
};

const validKey = (value: unknown, max: number) => {
  const text = String(value || "").trim();
  return text.length >= 8 && text.length <= max && /^[A-Za-z0-9_\-+/=]+$/.test(text);
};

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?._id ? String(session.user._id) : "";
  if (!userId) return NextResponse.json({ error: "Sign in to enable notifications" }, { status: 401 });

  const limiter = await consumeServerRateLimit(`push:subscribe:${userId}`, 20, 60_000);
  if (!limiter.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(limiter.retryAfter) } });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const endpoint = String(body?.endpoint || "");
  const p256dh = String(body?.keys?.p256dh || "");
  const authKey = String(body?.keys?.auth || "");
  if (!validEndpoint(endpoint) || !validKey(p256dh, 512) || !validKey(authKey, 256)) {
    return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });
  }

  try {
    await connectDB();
    const existing = await PushSubscriptionModel.findOne({ endpoint }).select("user").lean();
    if (existing && String(existing.user) !== userId) {
      return NextResponse.json({ error: "This browser is linked to another account" }, { status: 409 });
    }

    const deviceCount = await PushSubscriptionModel.countDocuments({ user: userId });
    if (deviceCount >= 15 && !existing) {
      const oldest = await PushSubscriptionModel.findOne({ user: userId, enabled: false })
        .sort({ lastSeenAt: 1 })
        .select("_id")
        .lean();
      if (oldest?._id) {
        await PushSubscriptionModel.deleteOne({ _id: oldest._id });
      } else {
        return NextResponse.json({ error: "Remove an old device before adding a new one" }, { status: 409 });
      }
    }

    const userAgent = String(request.headers.get("user-agent") || "").slice(0, 400);
    const deviceId = String(body?.deviceId || "").slice(0, 120);
    const platform = String(body?.platform || "").slice(0, 80);

    const subscription = await PushSubscriptionModel.findOneAndUpdate(
      { endpoint },
      {
        $set: {
          user: userId,
          endpoint,
          keys: { p256dh, auth: authKey },
          deviceId,
          userAgent,
          platform,
          enabled: true,
          lastSeenAt: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    return NextResponse.json({ success: true, id: String(subscription?._id || "") });
  } catch (error: any) {
    console.error("Error saving push subscription", error);
    return NextResponse.json({ error: "Could not save this device" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await auth();
  const userId = session?.user?._id ? String(session.user._id) : "";
  if (!userId) return NextResponse.json({ error: "Sign in to manage notifications" }, { status: 401 });

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const endpoint = String(body?.endpoint || "");
  if (!validEndpoint(endpoint)) {
    return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });
  }

  try {
    await connectDB();
    await PushSubscriptionModel.deleteOne({ endpoint, user: userId });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error removing push subscription", error);
    return NextResponse.json({ error: "Could not remove this device" }, { status: 500 });
  }
}
