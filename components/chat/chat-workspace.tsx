"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/modals/utils";
import type { ChatAttachment, ChatMessage, ChatReplyRef, ChatSummary } from "@/modals/chat.model";
import {
  deleteChatMessage, getChat, getChatMessages, getChatMessagesPage, getChatPresence,
  getChats, getChatMediaSettings, sendChatMessage,
} from "@/server-functions/chat";
import { heartbeatPresence } from "@/server-functions/notifications";
import ChatSidebar from "./chat-sidebar";
import ChatWindow from "./chat-window";
import ChatInfo from "./chat-info";
import NewChatDialog from "./new-chat-dialog";

type ChatMessagesResult = { messages: ChatMessage[] };
type PresenceState = {
  participants: Array<{ userId: string; online: boolean; lastSeenAt: string | null }>;
  readAt: string | null;
};

const makeTempId = () => `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function ChatWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, data: session } = useSession();

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [scope, setScope] = useState<"mine" | "all">("all");
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [loadingChats, setLoadingChats] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [sending, setSending] = useState(false);
  const [mediaSettings, setMediaSettings] = useState({ allowMedia: false, allowImages: false, allowDocuments: false });
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [readAt, setReadAt] = useState<string | null>(null);
  const [presence, setPresence] = useState<PresenceState>({ participants: [], readAt: null });
  const [unreadDividerId, setUnreadDividerId] = useState<string | null>(null);

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const lastMessageId = useRef<string | null>(null);
  const chatsRef = useRef<ChatSummary[]>([]);
  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/auth?callbackUrl=/chat");
    }
  }, [router, status]);

  const loadChats = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingChats(true);
      try {
        const result = await getChats({ scope });
        if (!result || "error" in result) {
          if (!silent) toast.error(result && "error" in result ? result.error : "Could not load chats");
          return;
        }
        const data = result as {
          chats: ChatSummary[];
          scope: "mine" | "all";
          isAdmin: boolean;
          currentUserId: string;
        };
        setChats(data.chats);
        setIsAdmin(data.isAdmin);
        setCurrentUserId(data.currentUserId);
        if (data.scope !== scope) setScope(data.scope);
      } catch {
        if (!silent) toast.error("Could not load chats");
      } finally {
        if (!silent) setLoadingChats(false);
      }
    },
    [scope]
  );

  useEffect(() => {
    if (status !== "authenticated") return;
    void (async () => { await loadChats(); })();
  }, [loadChats, status]);

  useEffect(() => {
    if (status !== "authenticated") return;
    void getChatMediaSettings().then((result) => {
      if (result && !("error" in result)) setMediaSettings(result.settings);
    });
  }, [status]);

  useEffect(() => {
    if (status !== "authenticated") return;
    const timer = setInterval(() => void loadChats(true), 12_000);
    const onFocus = () => void loadChats(true);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadChats, status]);

  const openChat = useCallback(async (chatId: string) => {
    const previous = chatsRef.current.find((item) => item._id === chatId);
    setSelectedId(chatId);
    setLoadingChat(true);
    setInfoOpen(false);
    setUnreadDividerId(null);
    try {
      const result = await getChat(chatId);
      if (!result || "error" in result) {
        toast.error(result && "error" in result ? result.error : "Could not open this chat");
        setSelectedId(null);
        setChat(null);
        setMessages([]);
        return;
      }
      const data = result as {
        chat: ChatSummary;
        messages: ChatMessage[];
        currentUserId: string;
        readOnly: boolean;
        hasMore?: boolean;
      };
      setChat(data.chat);
      setMessages(data.messages);
      setCurrentUserId(data.currentUserId);
      setReadOnly(data.readOnly);
      setHasMore(Boolean(data.hasMore));
      lastMessageId.current = data.messages.length ? data.messages[data.messages.length - 1]._id : null;

      const unread = previous?.unread || 0;
      if (unread > 0) {
        const fromOthers = data.messages.filter((message) => message.sender._id !== data.currentUserId);
        const divider = fromOthers[Math.max(0, fromOthers.length - unread)];
        setUnreadDividerId(divider?._id || null);
      }
      setChats((current) =>
        current.map((item) => (item._id === chatId ? { ...item, unread: 0 } : item))
      );
    } catch {
      toast.error("Could not open this chat");
    } finally {
      setLoadingChat(false);
    }
  }, []);

  useEffect(() => {
    const requestedChat = searchParams.get("chat");
    if (status === "authenticated" && requestedChat && !loadingChats && requestedChat !== selectedId) {
      void (async () => { await openChat(requestedChat); })();
    }
  }, [loadingChats, openChat, searchParams, selectedId, status]);

  /** Realtime chat stream with exponential reconnect + polling fallback. */
  useEffect(() => {
    if (!selectedId) return;
    let closed = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;
    let pollInFlight = false;

    const merge = (incoming: ChatMessage[]) => {
      if (!incoming.length) return;
      setMessages((current) => {
        const known = new Set(current.map((message) => message._id));
        const additions = incoming.filter((message) => !known.has(message._id));
        if (!additions.length) return current;
        const next = [...current, ...additions].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        return next;
      });
      const latest = incoming[incoming.length - 1];
      if (latest && !latest._id.startsWith("local-")) lastMessageId.current = latest._id;
      setChats((current) =>
        current.map((item) => {
          if (item._id !== selectedId) return item;
          const latestMessage = incoming[incoming.length - 1];
          return {
            ...item,
            unread: 0,
            lastMessage: latestMessage
              ? {
                  text: latestMessage.text || (latestMessage.attachment ? `Attachment: ${latestMessage.attachment.name}` : ""),
                  senderId: latestMessage.sender._id,
                  senderName: latestMessage.sender.name,
                  at: latestMessage.createdAt,
                }
              : item.lastMessage,
            lastMessageAt: latestMessage?.createdAt || item.lastMessageAt,
          };
        })
      );
    };

    const poll = async () => {
      if (closed || pollInFlight) return;
      pollInFlight = true;
      try {
        const result = await getChatMessages({ chatId: selectedId, after: lastMessageId.current || undefined });
        if (closed || !result || "error" in result) return;
        merge((result as ChatMessagesResult).messages);
      } catch {
        // Retry on the next tick.
      } finally {
        pollInFlight = false;
      }
    };

    const startPolling = () => {
      if (pollTimer || closed) return;
      void poll();
      pollTimer = setInterval(() => void poll(), 5_000);
    };
    const stopPolling = () => {
      if (!pollTimer) return;
      clearInterval(pollTimer);
      pollTimer = null;
    };

    const scheduleReconnect = () => {
      if (closed) return;
      attempt += 1;
      const delay = Math.min(30_000, 1_500 * Math.pow(2, Math.min(attempt, 5)));
      startPolling();
      reconnectTimer = setTimeout(connect, delay);
    };

    const connect = () => {
      if (closed) return;
      if (typeof EventSource === "undefined") {
        startPolling();
        return;
      }
      const params = new URLSearchParams();
      if (lastMessageId.current) params.set("after", lastMessageId.current);
      try {
        source = new EventSource(`/api/chat/${selectedId}/stream${params.size ? `?${params}` : ""}`);
      } catch {
        scheduleReconnect();
        return;
      }
      source.addEventListener("ready", () => {
        attempt = 0;
        stopPolling();
      });
      source.addEventListener("messages", (event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data);
          if (Array.isArray(data?.items)) merge(data.items);
        } catch {
          // Ignore malformed events.
        }
      });
      source.addEventListener("read", (event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data);
          setReadAt(typeof data?.readAt === "string" ? data.readAt : null);
        } catch {
          // Ignore malformed events.
        }
      });
      source.addEventListener("error", () => {
        source?.close();
        source = null;
        scheduleReconnect();
      });
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      stopPolling();
      source?.close();
    };
  }, [selectedId]);

  /** Presence + read receipts while a conversation is open. */
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const [presenceResult] = await Promise.all([
          getChatPresence(selectedId),
          heartbeatPresence(selectedId),
        ]);
        if (cancelled || !presenceResult || "error" in presenceResult) return;
        const data = presenceResult as PresenceState;
        setPresence(data);
        if (data.readAt) setReadAt(data.readAt);
      } catch {
        // Presence is best-effort.
      }
    };
    void tick();
    const timer = setInterval(tick, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      void heartbeatPresence(null);
    };
  }, [selectedId]);

  const handleSend = useCallback(
    async (text: string, attachment?: ChatAttachment, replyTo?: ChatReplyRef | null) => {
      if (!chat) return false;
      const value = text.trim();
      if (!value && !attachment) return false;
      const tempId = makeTempId();
      const optimistic: ChatMessage = {
        _id: tempId,
        localId: tempId,
        text: value,
        sender: {
          _id: currentUserId || String(session?.user?._id || ""),
          name: session?.user?.name || "You",
          image: session?.user?.image || "",
        },
        createdAt: new Date().toISOString(),
        attachment,
        replyTo: replyTo || undefined,
        clientStatus: "sending",
      };
      setMessages((current) => [...current, optimistic]);
      setSending(true);
      try {
        const result = await sendChatMessage({
          chatId: chat._id,
          text: value,
          replyToMessageId: replyTo?.messageId,
          ...(attachment?.url && attachment.name && attachment.mimeType && attachment.kind ? { attachment } : {}),
        });
        if (!result || "error" in result) {
          setMessages((current) =>
            current.map((message) =>
              message._id === tempId ? { ...message, clientStatus: "failed" } : message
            )
          );
          toast.error(result && "error" in result ? result.error : "Could not send your message");
          return false;
        }
        const message = (result as { message: ChatMessage }).message;
        setMessages((current) =>
          current
            .map((item) => (item._id === tempId ? message : item))
            .filter((item, index, list) => list.findIndex((row) => row._id === item._id) === index)
        );
        lastMessageId.current = message._id;
        setChats((current) =>
          current.map((item) =>
            item._id === chat._id
              ? {
                  ...item,
                  unread: 0,
                  lastMessage: {
                    text: value.length > 200 ? `${value.slice(0, 197)}...` : value || `Attachment: ${attachment?.name || "File"}`,
                    senderId: currentUserId,
                    senderName: message.sender.name,
                    at: message.createdAt,
                  },
                  lastMessageAt: message.createdAt,
                }
              : item
          )
        );
        return true;
      } catch {
        setMessages((current) =>
          current.map((message) =>
            message._id === tempId ? { ...message, clientStatus: "failed" } : message
          )
        );
        toast.error("Could not send your message");
        return false;
      } finally {
        setSending(false);
      }
    },
    [chat, currentUserId, session?.user?._id, session?.user?.image, session?.user?.name]
  );

  const handleRetry = useCallback(
    async (message: ChatMessage) => {
      setMessages((current) => current.filter((item) => item._id !== message._id));
      return handleSend(message.text, message.attachment, message.replyTo || null);
    },
    [handleSend]
  );

  const handleLoadOlder = useCallback(async () => {
    if (!chat || loadingOlder || !hasMore) return;
    const first = messages.find((message) => !message._id.startsWith("local-"));
    if (!first) return;
    setLoadingOlder(true);
    try {
      const result = await getChatMessagesPage({ chatId: chat._id, before: first._id, limit: 40 });
      if (!result || "error" in result) {
        toast.error(result && "error" in result ? result.error : "Could not load older messages");
        return;
      }
      const data = result as { messages: ChatMessage[]; hasMore: boolean };
      setMessages((current) => {
        const known = new Set(current.map((message) => message._id));
        return [...data.messages.filter((message) => !known.has(message._id)), ...current];
      });
      setHasMore(data.hasMore);
    } catch {
      toast.error("Could not load older messages");
    } finally {
      setLoadingOlder(false);
    }
  }, [chat, hasMore, loadingOlder, messages]);

  const goBack = () => {
    setSelectedId(null);
    setChat(null);
    setMessages([]);
    setReadAt(null);
    setHasMore(false);
    setUnreadDividerId(null);
    lastMessageId.current = null;
    router.replace("/chat");
  };

  const handleCreated = async (chatId: string) => {
    setNewChatOpen(false);
    await loadChats(true);
    await openChat(chatId);
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (messageId.startsWith("local-")) {
      setMessages((current) => current.filter((message) => message._id !== messageId));
      return;
    }
    const result = await deleteChatMessage(messageId);
    if (!result || "error" in result) {
      toast.error(result && "error" in result ? result.error : "Could not delete message");
      return;
    }
    setMessages((current) => current.filter((message) => message._id !== messageId));
  };

  const handleChatUpdated = (details: { name: string; description: string; image: string }) => {
    if (!chat) return;
    const update = (item: ChatSummary) =>
      item._id === chat._id
        ? { ...item, title: details.name, description: details.description, image: details.image }
        : item;
    setChat((current) => current ? update(current) : current);
    setChats((current) => current.map(update));
  };

  const headerPresence = useMemo(() => {
    if (!chat) return null;
    if (chat.kind === "direct") {
      const other = presence.participants[0];
      return other ? { online: other.online, lastSeenAt: other.lastSeenAt } : null;
    }
    const onlineCount = presence.participants.filter((item) => item.online).length;
    return { online: onlineCount > 0, onlineCount, lastSeenAt: null };
  }, [chat, presence.participants]);

  if (status === "loading" || (status === "authenticated" && loadingChats && chats.length === 0)) {
    return (
      <div className="flex h-[calc(100dvh-4rem)] items-center justify-center text-muted-foreground">
        <Loader2 className="animate-spin" size={24} />
      </div>
    );
  }

  return (
    <div className="mx-auto h-full w-full">
      <div
        className={cn(
          "grid h-full min-h-0 overflow-hidden bg-card",
          "sm:rounded-none sm:border-0 sm:shadow-none",
          "grid-cols-1 md:grid-cols-[minmax(290px,340px)_minmax(0,1fr)]",
          chat && "xl:grid-cols-[minmax(290px,340px)_minmax(0,1fr)_minmax(260px,300px)]"
        )}
      >
        <ChatSidebar
          chats={chats}
          loading={loadingChats}
          selectedId={selectedId}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          scope={scope}
          onScopeChange={setScope}
          onSelect={(chatId) => void openChat(chatId)}
          onNewChat={() => setNewChatOpen(true)}
        />

        <ChatWindow
          key={chat?._id ?? "no-chat"}
          chat={chat}
          messages={messages}
          loading={loadingChat}
          sending={sending}
          mediaSettings={mediaSettings}
          allowMemberMedia={isAdmin || chat?.moderation?.permissions?.membersCanSendMedia !== false}
          allowMemberMessages={isAdmin || chat?.moderation?.permissions?.membersCanMessage !== false && chat?.moderation?.permissions?.adminsOnlyMessaging !== true}
          readOnly={readOnly}
          currentUserId={currentUserId}
          readAt={readAt}
          presence={headerPresence}
          hasMore={hasMore}
          loadingOlder={loadingOlder}
          unreadDividerId={unreadDividerId}
          onSend={handleSend}
          onRetry={handleRetry}
          onLoadOlder={handleLoadOlder}
          onBack={goBack}
          onInfo={() => setInfoOpen(true)}
          canModerate={isAdmin || Boolean(chat?.moderation?.canManage)}
          onDelete={(messageId) => void handleDeleteMessage(messageId)}
        />

        {chat ? (
          <aside className="hidden min-h-0 border-l xl:block">
            <ChatInfo chat={chat} currentUserId={currentUserId} readOnly={readOnly} isAdmin={isAdmin} onUpdated={handleChatUpdated} onMessagesDeleted={() => void openChat(chat._id)} />
          </aside>
        ) : null}
      </div>

      <NewChatDialog open={newChatOpen} onOpenChange={setNewChatOpen} onCreated={(chatId) => void handleCreated(chatId)} />

      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
        <DialogContent className="max-h-[85vh] w-[calc(100vw-2rem)] max-w-sm overflow-hidden p-0 sm:w-full">
          <DialogTitle className="sr-only">Chat details</DialogTitle>
          <DialogDescription className="sr-only">
            Members and details for this conversation
          </DialogDescription>
          {chat ? <ChatInfo chat={chat} currentUserId={currentUserId} readOnly={readOnly} isAdmin={isAdmin} onUpdated={handleChatUpdated} onMessagesDeleted={() => void openChat(chat._id)} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
