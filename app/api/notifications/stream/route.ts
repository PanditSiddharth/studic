import { auth } from "@/auth";
import connectDB from "@/connectDB";
import { UserNotificationModel } from "@/modals/notification.model";
import { mapNotification } from "@/lib/notifications/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Authenticated SSE stream for notification badges and new items.
 *
 * Durable state lives in MongoDB; this endpoint only reads changes and pushes
 * them to the browser. It is safe behind Vercel Fluid Compute and on a VPS, and
 * the client falls back to polling if the stream cannot be established.
 */
export async function GET(request: Request) {
  const session = await auth();
  const userId = session?.user?._id ? String(session.user._id) : "";
  if (!userId) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    await connectDB();
  } catch {
    return new Response("Database unavailable", { status: 503 });
  }

  const pollMs = Math.min(15_000, Math.max(1_500, Number(process.env.REALTIME_POLL_MS) || 4_000));
  const maxSeconds = Math.min(55, Math.max(10, Number(process.env.REALTIME_STREAM_SECONDS) || 45));
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      };

      request.signal.addEventListener("abort", close);
      send("ready", { at: Date.now(), pollMs });

      const startedAt = Date.now();
      let lastCheck = new Date(Date.now() - 2_000);
      let lastUnread = -1;

      while (!closed && Date.now() - startedAt < maxSeconds * 1000) {
        try {
          const [unread, fresh] = await Promise.all([
            UserNotificationModel.countDocuments({
              user: userId,
              readAt: null,
              inAppVisible: { $ne: false },
              dismissedAt: null,
            }),
            UserNotificationModel.find({
              user: userId,
              inAppVisible: { $ne: false },
              dismissedAt: null,
              updatedAt: { $gt: lastCheck },
            })
              .sort({ updatedAt: 1 })
              .limit(12)
              .lean(),
          ]);

          if (unread !== lastUnread) {
            lastUnread = unread;
            send("unread", { count: unread });
          }
          if (fresh.length) {
            lastCheck = new Date(
              Math.max(...fresh.map((row: any) => new Date(row.updatedAt || row.lastEventAt || Date.now()).getTime()))
            );
            send("notification", { items: fresh.map(mapNotification) });
          } else {
            send("ping", { at: Date.now() });
          }
        } catch (error) {
          console.error("Notification stream poll failed", error);
          send("error", { message: "temporary" });
        }
        await sleep(pollMs);
      }

      send("bye", { at: Date.now() });
      close();
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
