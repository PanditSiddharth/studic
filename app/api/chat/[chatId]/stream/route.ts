import mongoose from "mongoose";
import { auth } from "@/auth";
import connectDB from "@/connectDB";
import { ChatModel, ChatReadModel, MessageModel } from "@/modals/chat.model";
import { NotificationPreferenceModel } from "@/modals/notification-preference.model";
import { PresenceModel } from "@/modals/notification-job.model";
import { toChatMessagePayload } from "@/lib/chat/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function GET(request: Request, context: { params: Promise<{ chatId: string }> }) {
  const session = await auth();
  const userId = session?.user?._id ? String(session.user._id) : "";
  if (!userId) return new Response("Unauthorized", { status: 401 });

  const { chatId } = await context.params;
  if (!mongoose.isValidObjectId(chatId)) return new Response("Chat not found", { status: 404 });

  await connectDB();
  const chat = await ChatModel.findById(chatId).select("participants").lean();
  if (!chat) return new Response("Chat not found", { status: 404 });
  const participant = (chat.participants || []).some((id: any) => String(id) === userId);
  const isAdmin = session?.user?.role === "admin";
  if (!participant && !isAdmin) return new Response("Forbidden", { status: 403 });

  const url = new URL(request.url);
  let after = url.searchParams.get("after") || "";
  if (!mongoose.isValidObjectId(after)) after = "";

  const pollMs = Math.min(10_000, Math.max(1_500, Number(process.env.CHAT_REALTIME_POLL_MS) || 2_500));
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
          // Already closed.
        }
      };

      request.signal.addEventListener("abort", close);
      send("ready", { at: Date.now(), pollMs });

      const startedAt = Date.now();
      let lastReadState = "";
      let tick = 0;

      while (!closed && Date.now() - startedAt < maxSeconds * 1000) {
        try {
          const query: Record<string, unknown> = { chat: chat._id };
          if (after) query._id = { $gt: new mongoose.Types.ObjectId(after) };
          const messages = await MessageModel.find(query)
            .sort({ _id: 1 })
            .limit(60)
            .populate("sender", "name username image role")
            .lean();

          if (messages.length) {
            after = String(messages[messages.length - 1]._id);
            send("messages", { items: messages.map(toChatMessagePayload) });
          }

          if (participant) {
            const now = new Date();
            await ChatReadModel.updateOne(
              { chat: chat._id, user: userId },
              { $set: { lastReadAt: now } },
              { upsert: true }
            );
            await PresenceModel.updateOne(
              { user: userId },
              { $set: { lastSeenAt: now, activeChatId: chat._id } },
              { upsert: true }
            );

            if (tick % 2 === 0) {
              const others = (chat.participants || [])
                .map(String)
                .filter((id) => id !== userId);
              if (others.length) {
                const [reads, preferences] = await Promise.all([
                  ChatReadModel.find({ chat: chat._id, user: { $in: others } })
                    .select("user lastReadAt")
                    .lean(),
                  NotificationPreferenceModel.find({ user: { $in: others }, readReceipts: false })
                    .select("user")
                    .lean(),
                ]);
                const hidden = new Set(preferences.map((row: any) => String(row.user)));
                const visible = reads.filter((row: any) => !hidden.has(String(row.user)));
                const oldest = visible.length
                  ? new Date(Math.min(...visible.map((row: any) => new Date(row.lastReadAt).getTime())))
                  : null;
                const state = oldest ? oldest.toISOString() : "";
                if (state !== lastReadState) {
                  lastReadState = state;
                  send("read", { readAt: state || null });
                }
              }
            }
          }

          if (!messages.length) send("ping", { at: Date.now() });
        } catch (error) {
          console.error("Chat stream poll failed", error);
          send("error", { message: "temporary" });
        }
        tick += 1;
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
