"use client";

import {
  Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState,
} from "react";
import Image from "next/image";
import {
  AlertCircle, ArrowLeft, Bell, Check, CheckCheck, ChevronDown, Clock3, Copy, Download,
  ExternalLink, FileText, Info, Loader2, Lock, MessageCircle, Reply, Send, ShieldCheck, Trash2, X,
} from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/modals/utils";
import type { ChatAttachment, ChatMessage, ChatReplyRef, ChatSummary } from "@/modals/chat.model";
import ChatAvatar from "./chat-avatar";
import { formatTime, groupMessagesByDay, senderTone } from "./chat-utils";
import ChatMediaUpload from "./chat-media-upload";
import ChatNotificationSettings from "./chat-notification-settings";
import { relativeTime } from "@/lib/notifications/policy";

function AttachmentPreview({ attachment, compact = false }: { attachment: ChatAttachment; compact?: boolean }) {
  if (attachment.kind === "image") {
    return (
      <a href={attachment.url} target="_blank" rel="noreferrer" className={cn("group mt-1 block overflow-hidden rounded-xl border border-black/10", compact ? "max-w-[220px]" : "max-w-[280px]")}>
        <Image src={attachment.url} alt={attachment.name} width={560} height={400} unoptimized className="block h-auto max-h-72 w-full object-cover transition group-hover:opacity-90" />
      </a>
    );
  }

  const isPdf = attachment.mimeType.toLowerCase() === "application/pdf" || /\.pdf$/i.test(attachment.name);
  if (isPdf && !compact) {
    return (
      <div className="mt-1 overflow-hidden rounded-xl border border-black/10 bg-background">
        <iframe src={attachment.url} title={attachment.name} className="h-56 w-full" />
        <a href={attachment.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 border-t px-3 py-2 text-xs font-medium hover:bg-muted">
          <FileText size={14} className="shrink-0 text-primary" /><span className="min-w-0 flex-1 truncate">{attachment.name}</span><ExternalLink size={13} />
        </a>
      </div>
    );
  }

  return (
    <a href={attachment.url} target="_blank" rel="noreferrer" className="mt-1 flex max-w-[280px] items-center gap-3 rounded-xl border border-black/10 bg-black/10 px-3 py-2.5 hover:bg-black/15">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-background/80 text-primary"><FileText size={18} /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{attachment.name}</span><span className="block text-[10px] opacity-70">Open document</span></span>
      <Download size={15} />
    </a>
  );
}

type PresenceView = { online: boolean; lastSeenAt: string | null; onlineCount?: number } | null;

interface ChatWindowProps {
  chat: ChatSummary | null;
  messages: ChatMessage[];
  loading: boolean;
  sending: boolean;
  readOnly: boolean;
  currentUserId: string;
  readAt: string | null;
  presence: PresenceView;
  hasMore: boolean;
  loadingOlder: boolean;
  unreadDividerId: string | null;
  onSend: (text: string, attachment?: ChatAttachment, replyTo?: ChatReplyRef | null) => Promise<boolean>;
  onRetry: (message: ChatMessage) => Promise<boolean>;
  onLoadOlder: () => Promise<void>;
  mediaSettings: { allowMedia: boolean; allowImages: boolean; allowDocuments: boolean };
  allowMemberMedia: boolean;
  allowMemberMessages: boolean;
  onBack: () => void;
  onInfo: () => void;
  canModerate: boolean;
  onDelete: (messageId: string) => void;
}

function MessageBubble({
  message,
  own,
  showSender,
  isGroup,
  canModerate,
  readAt,
  highlighted,
  onReply,
  onDelete,
  onContextMenu,
  onScrollToMessage,
}: {
  message: ChatMessage;
  own: boolean;
  showSender: boolean;
  isGroup: boolean;
  canModerate: boolean;
  readAt: string | null;
  highlighted: boolean;
  onReply: (message: ChatMessage) => void;
  onDelete: (messageId: string) => void;
  onContextMenu: (event: { clientX: number; clientY: number }, message: ChatMessage) => void;
  onScrollToMessage: (messageId: string) => void;
}) {
  const [offset, setOffset] = useState(0);
  const touch = useRef<{ x: number; y: number; active: boolean; moved: boolean } | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLongPress = () => {
    if (longPress.current) {
      clearTimeout(longPress.current);
      longPress.current = null;
    }
  };

  const read =
    Boolean(readAt) &&
    new Date(readAt as string).getTime() >= new Date(message.createdAt).getTime();

  return (
    <div
      id={`message-${message._id}`}
      className={cn(
        "flex w-full scroll-mt-24 transition-colors",
        own ? "justify-end" : "justify-start",
        highlighted && "rounded-2xl bg-primary/10 ring-2 ring-primary/40"
      )}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu({ clientX: event.clientX, clientY: event.clientY }, message);
      }}
      onTouchStart={(event) => {
        const point = event.touches[0];
        touch.current = { x: point.clientX, y: point.clientY, active: true, moved: false };
        clearLongPress();
        longPress.current = setTimeout(() => {
          if (touch.current?.active && !touch.current.moved) {
            onContextMenu({ clientX: point.clientX, clientY: point.clientY }, message);
          }
        }, 550);
      }}
      onTouchMove={(event) => {
        if (!touch.current) return;
        const point = event.touches[0];
        const dx = point.clientX - touch.current.x;
        const dy = point.clientY - touch.current.y;
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
          touch.current.moved = true;
          clearLongPress();
        }
        if (Math.abs(dy) > Math.abs(dx)) return;
        if (dx > 0) setOffset(Math.min(72, dx));
      }}
      onTouchEnd={() => {
        clearLongPress();
        if (offset > 52) onReply(message);
        setOffset(0);
        touch.current = null;
      }}
      onTouchCancel={() => {
        clearLongPress();
        setOffset(0);
        touch.current = null;
      }}
    >
      <div className="relative max-w-[86%] sm:max-w-[74%]">
        {offset > 8 ? (
          <span
            className="absolute -left-9 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-muted text-muted-foreground"
            style={{ opacity: Math.min(1, offset / 60) }}
            aria-hidden="true"
          >
            <Reply size={14} />
          </span>
        ) : null}
        <div
          className={cn(
            "rounded-2xl px-3 py-2 text-sm shadow-sm",
            own
              ? "rounded-br-md bg-primary text-primary-foreground"
              : "rounded-bl-md border bg-card text-foreground",
            message.clientStatus === "failed" && "ring-1 ring-destructive/60"
          )}
          style={{ transform: offset ? `translateX(${offset}px)` : undefined, transition: offset ? "none" : "transform 160ms ease" }}
        >
          {showSender && isGroup ? (
            <p className={cn("mb-0.5 text-[11px] font-semibold", senderTone(message.sender._id))}>
              {message.sender.name}
            </p>
          ) : null}

          {message.replyTo ? (
            <button
              type="button"
              onClick={() => onScrollToMessage(message.replyTo!.messageId)}
              className={cn(
                "mb-1.5 flex w-full max-w-full items-stretch gap-2 overflow-hidden rounded-lg border-l-2 px-2 py-1 text-left text-[11px]",
                own
                  ? "border-primary-foreground/60 bg-black/10 text-primary-foreground/90"
                  : "border-primary bg-muted/60 text-muted-foreground"
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{message.replyTo.senderName}</span>
                <span className="block truncate opacity-80">
                  {message.replyTo.preview || (message.replyTo.attachmentKind ? "Attachment" : "Message")}
                </span>
              </span>
            </button>
          ) : null}

          {message.text ? <p className="whitespace-pre-wrap break-words leading-6">{message.text}</p> : null}
          {message.attachment ? <AttachmentPreview attachment={message.attachment} /> : null}

          <span
            className={cn(
              "mt-1 flex items-center justify-end gap-1 text-[10px]",
              own ? "text-primary-foreground/70" : "text-muted-foreground"
            )}
          >
            {message.clientStatus === "sending" ? (
              <span className="inline-flex items-center gap-1">
                Sending <Clock3 size={11} />
              </span>
            ) : message.clientStatus === "failed" ? (
              <span className="inline-flex items-center gap-1 text-destructive">
                Not sent <AlertCircle size={11} />
              </span>
            ) : (
              <>
                {formatTime(message.createdAt)}
                {own ? (read ? <CheckCheck size={12} /> : <Check size={12} />) : null}
              </>
            )}
          </span>
        </div>

        <div
          className={cn(
            "absolute -top-3 flex items-center gap-0.5 rounded-full border bg-background/95 px-1 py-0.5 opacity-0 shadow-sm transition group-hover/message:opacity-100 focus-within:opacity-100",
            own ? "right-1" : "left-1"
          )}
        >
          {message.clientStatus === "failed" ? (
            <button
              type="button"
              className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-destructive"
              onClick={() => void onReply(message)}
              aria-label="Reply"
            >
              Retry
            </button>
          ) : null}
          <button
            type="button"
            className="grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => onReply(message)}
            aria-label="Reply to message"
            title="Reply"
          >
            <Reply size={11} />
          </button>
          <button
            type="button"
            className="grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => void navigator.clipboard?.writeText(message.text).then(() => toast.success("Copied"))}
            aria-label="Copy message"
            title="Copy"
          >
            <Copy size={11} />
          </button>
          {own || canModerate ? (
            <button
              type="button"
              className="grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              onClick={() => onDelete(message._id)}
              aria-label="Delete message"
              title="Delete"
            >
              <Trash2 size={11} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function ChatWindow({
  chat,
  messages,
  loading,
  sending,
  readOnly,
  currentUserId,
  readAt,
  presence,
  hasMore,
  loadingOlder,
  unreadDividerId,
  onSend,
  onRetry,
  onLoadOlder,
  mediaSettings,
  allowMemberMedia,
  allowMemberMessages,
  onBack,
  onInfo,
  canModerate,
  onDelete,
}: ChatWindowProps) {
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<ChatAttachment | undefined>();
  const [replyTarget, setReplyTarget] = useState<ChatReplyRef | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; message: ChatMessage } | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [sendWaitSeconds, setSendWaitSeconds] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeChatRef = useRef<string | null>(null);
  const restoreScroll = useRef<{ height: number; top: number } | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const days = groupMessagesByDay(messages);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (restoreScroll.current) {
      element.scrollTop = element.scrollHeight - restoreScroll.current.height + restoreScroll.current.top;
      restoreScroll.current = null;
      return;
    }
    const firstRender = activeChatRef.current !== chat?._id;
    activeChatRef.current = chat?._id ?? null;
    const last = messages[messages.length - 1];
    const ownLatest = last?.sender?._id === currentUserId;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 220;
    if (firstRender || nearBottom || ownLatest) {
      requestAnimationFrame(() => {
        element.scrollTop = element.scrollHeight;
      });
    }
  }, [chat?._id, currentUserId, messages]);

  useEffect(() => {
    const sendAfter = chat?.moderation?.messageSendAfter;
    const update = () => setSendWaitSeconds(sendAfter ? Math.max(0, Math.ceil((new Date(sendAfter).getTime() - Date.now()) / 1000)) : 0);
    update();
    if (!sendAfter) return;
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [chat?.moderation?.messageSendAfter]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [contextMenu]);

  useEffect(() => {
    return () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, []);

  const resize = () => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
  };

  const scrollToMessage = useCallback(
    async (messageId: string) => {
      const element = document.getElementById(`message-${messageId}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightId(messageId);
        if (highlightTimer.current) clearTimeout(highlightTimer.current);
        highlightTimer.current = setTimeout(() => setHighlightId(null), 1800);
        return;
      }
      if (hasMore) {
        await onLoadOlder();
        requestAnimationFrame(() => {
          const loaded = document.getElementById(`message-${messageId}`);
          if (loaded) {
            loaded.scrollIntoView({ behavior: "smooth", block: "center" });
            setHighlightId(messageId);
            if (highlightTimer.current) clearTimeout(highlightTimer.current);
            highlightTimer.current = setTimeout(() => setHighlightId(null), 1800);
          } else {
            toast.info("The original message is not loaded or was deleted.");
          }
        });
        return;
      }
      toast.info("The original message was deleted or is no longer available.");
    },
    [hasMore, onLoadOlder]
  );

  const startReply = (message: ChatMessage) => {
    setReplyTarget({
      messageId: message._id,
      senderId: message.sender._id,
      senderName: message.sender.name,
      preview: (message.text || (message.attachment ? `Attachment: ${message.attachment.name}` : "Message")).slice(0, 140),
      attachmentKind: message.attachment?.kind,
    });
    setContextMenu(null);
    textareaRef.current?.focus();
  };

  const submit = async () => {
    const value = draft.trim();
    if ((!value && !attachment) || sending || readOnly || (sendWaitSeconds > 0 && !canModerate)) return;
    const target = replyTarget;
    const sent = await onSend(value, attachment, target);
    if (sent) {
      setDraft("");
      setAttachment(undefined);
      setReplyTarget(null);
      requestAnimationFrame(() => {
        if (textareaRef.current) textareaRef.current.style.height = "auto";
        textareaRef.current?.focus();
      });
    }
  };

  const handleLoadOlder = async () => {
    const element = scrollRef.current;
    if (!element || loadingOlder) return;
    restoreScroll.current = { height: element.scrollHeight, top: element.scrollTop };
    await onLoadOlder();
  };

  const jumpToLatest = () => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    setShowJump(false);
  };

  if (!chat) {
    return (
      <section className="hidden h-full min-h-0 flex-col items-center justify-center bg-muted/20 px-8 text-center md:flex">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-background text-muted-foreground shadow-sm">
          <MessageCircle size={28} />
        </span>
        <h2 className="mt-4 text-lg font-semibold">Your messages</h2>
        <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
          Pick a conversation from the list or start a new chat with a learner, a group or the admin team.
        </p>
      </section>
    );
  }

  const presenceLabel = (() => {
    if (!presence) return chat.subtitle;
    if (chat.kind === "group") {
      const count = presence.onlineCount || 0;
      return count > 0 ? `${count} online · ${chat.subtitle}` : chat.subtitle;
    }
    if (presence.online) return "Online";
    if (presence.lastSeenAt) return `Last seen ${relativeTime(presence.lastSeenAt)}`;
    return chat.subtitle;
  })();

  return (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label={`Chat with ${chat.title}`}>
      <header className="flex items-center gap-3 border-b bg-background/95 px-3 py-2.5 backdrop-blur sm:px-4">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full md:hidden"
          onClick={onBack}
          aria-label="Back to chats"
        >
          <ArrowLeft size={18} />
        </Button>
        <div className="relative">
          <ChatAvatar name={chat.title} image={chat.image} kind={chat.kind} seed={chat._id} className="h-10 w-10" />
          {presence?.online ? (
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background bg-emerald-500" aria-hidden="true" />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
            {chat.title}
            {chat.kind === "group" ? (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
                Group
              </span>
            ) : null}
          </p>
          <p className={cn("truncate text-[11px]", presence?.online ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
            {presenceLabel}
            {readOnly ? " · read only" : ""}
          </p>
        </div>
        {readOnly ? (
          <span className="hidden items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] font-medium text-amber-600 sm:inline-flex dark:text-amber-400">
            <Lock size={11} /> Admin view
          </span>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full"
          onClick={() => setNotifyOpen(true)}
          aria-label="Conversation notification settings"
          title="Notification settings"
        >
          <Bell size={17} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full"
          onClick={onInfo}
          aria-label="Chat details"
          title="Chat details"
        >
          <Info size={18} />
        </Button>
      </header>

      <div
        ref={scrollRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          setShowJump(element.scrollHeight - element.scrollTop - element.clientHeight > 320);
        }}
        className="relative min-h-0 flex-1 overflow-y-auto bg-muted/20 px-3 py-4 sm:px-5"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, hsl(var(--muted-foreground) / 0.13) 1px, transparent 0)",
          backgroundSize: "22px 22px",
        }}
      >
        {loading ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <Loader2 className="animate-spin" size={22} />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-background text-muted-foreground shadow-sm">
              <MessageCircle size={22} />
            </span>
            <p className="mt-3 text-sm font-medium">No messages yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {readOnly ? "This conversation is empty." : "Say hello and start the conversation."}
            </p>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-1">
            {hasMore ? (
              <div className="mb-2 flex justify-center">
                <Button variant="outline" size="sm" className="h-7 rounded-full text-[11px]" disabled={loadingOlder} onClick={() => void handleLoadOlder()}>
                  {loadingOlder ? <Loader2 size={12} className="mr-1 animate-spin" /> : null}
                  Load older messages
                </Button>
              </div>
            ) : null}

            {days.map((day) => (
              <div key={day.key} className="flex flex-col gap-1">
                <div className="sticky top-0 z-10 my-3 flex justify-center">
                  <span className="rounded-full border bg-background/95 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground shadow-sm backdrop-blur">
                    {day.label}
                  </span>
                </div>
                {day.messages.map((message, index) => {
                  const own = message.sender._id === currentUserId;
                  const previous = index > 0 ? day.messages[index - 1] : null;
                  const showSender =
                    !own &&
                    chat.kind === "group" &&
                    (!previous || previous.sender._id !== message.sender._id);
                  return (
                    <Fragment key={message._id}>
                      {message._id === unreadDividerId ? (
                        <div className="my-2 flex items-center gap-2" aria-label="Unread messages start here">
                          <span className="h-px flex-1 bg-primary/30" />
                          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                            Unread messages
                          </span>
                          <span className="h-px flex-1 bg-primary/30" />
                        </div>
                      ) : null}
                      <div className="group/message">
                        <MessageBubble
                          message={message}
                          own={own}
                          showSender={showSender}
                          isGroup={chat.kind === "group"}
                          canModerate={canModerate}
                          readAt={readAt}
                          highlighted={highlightId === message._id}
                          onReply={(value) => {
                            if (value.clientStatus === "failed") void onRetry(value);
                            else startReply(value);
                          }}
                          onDelete={onDelete}
                          onContextMenu={(point, value) => {
                            setContextMenu({ x: point.clientX, y: point.clientY, message: value });
                          }}
                          onScrollToMessage={(messageId) => void scrollToMessage(messageId)}
                        />
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {showJump ? (
          <button
            type="button"
            onClick={jumpToLatest}
            className="sticky bottom-3 left-1/2 z-20 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border bg-background text-foreground shadow-lg transition hover:bg-muted"
            aria-label="Scroll to latest messages"
          >
            <ChevronDown size={18} />
          </button>
        ) : null}
      </div>

      {contextMenu ? (
        <div
          className="fixed z-[70] min-w-[150px] overflow-hidden rounded-xl border bg-popover py-1 text-sm shadow-xl"
          style={{
            left: Math.min(contextMenu.x, typeof window !== "undefined" ? window.innerWidth - 170 : contextMenu.x),
            top: Math.min(contextMenu.y, typeof window !== "undefined" ? window.innerHeight - 180 : contextMenu.y),
          }}
          role="menu"
        >
          {contextMenu.message.clientStatus === "failed" ? (
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-destructive hover:bg-muted"
              onClick={() => {
                void onRetry(contextMenu.message);
                setContextMenu(null);
              }}
            >
              <AlertCircle size={14} /> Retry sending
            </button>
          ) : null}
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-muted"
            onClick={() => startReply(contextMenu.message)}
          >
            <Reply size={14} /> Reply
          </button>
          {contextMenu.message.text ? (
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-muted"
              onClick={() => {
                void navigator.clipboard?.writeText(contextMenu.message.text).then(() => toast.success("Copied"));
                setContextMenu(null);
              }}
            >
              <Copy size={14} /> Copy text
            </button>
          ) : null}
          {contextMenu.message.sender._id === currentUserId || canModerate ? (
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-destructive hover:bg-destructive/10"
              onClick={() => {
                onDelete(contextMenu.message._id);
                setContextMenu(null);
              }}
            >
              <Trash2 size={14} /> Delete message
            </button>
          ) : null}
        </div>
      ) : null}

      {readOnly ? (
        <div className="flex items-start gap-2 border-t bg-muted/30 px-4 py-3 text-xs leading-5 text-muted-foreground">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-primary" />
          <p>
            You are viewing this conversation as an administrator. Only its members can send messages here.
          </p>
        </div>
      ) : (
        <form
          className="border-t bg-background p-2.5 sm:p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {!allowMemberMessages && !canModerate ? (
            <div className="mb-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              Only group admins can send messages right now.
            </div>
          ) : null}
          {sendWaitSeconds > 0 && !canModerate && allowMemberMessages ? (
            <div className="mb-2 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              <Clock3 size={14} className="shrink-0" />
              <span>New members can send messages in <strong>{sendWaitSeconds} seconds</strong>.</span>
            </div>
          ) : null}
          {replyTarget ? (
            <div className="mb-2 flex items-start gap-2 rounded-xl border-l-2 border-primary bg-muted/60 px-3 py-2">
              <Reply size={14} className="mt-0.5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-primary">Replying to {replyTarget.senderName}</p>
                <p className="truncate text-[11px] text-muted-foreground">{replyTarget.preview || "Message"}</p>
              </div>
              <button type="button" onClick={() => setReplyTarget(null)} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-background" aria-label="Cancel reply">
                <X size={13} />
              </button>
            </div>
          ) : null}
          {attachment ? (
            <div className="relative mb-2 w-fit max-w-full rounded-xl border bg-muted p-1.5">
              <AttachmentPreview attachment={attachment} compact />
              <button type="button" className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-background/90 text-muted-foreground shadow-sm hover:text-foreground" onClick={() => setAttachment(undefined)} aria-label="Remove attachment">
                <X size={14} />
              </button>
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            {mediaSettings.allowMedia && (canModerate || allowMemberMedia) ? <ChatMediaUpload allowImages={mediaSettings.allowImages} allowDocuments={mediaSettings.allowDocuments} onUploaded={setAttachment} /> : null}
            <Textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                resize();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void submit();
                }
              }}
              rows={1}
              placeholder={`Message ${chat.title}`}
              className="max-h-[140px] min-h-[42px] resize-none rounded-2xl border bg-muted/40 px-3.5 py-2.5 text-sm shadow-none focus-visible:bg-background focus-visible:ring-1"
              aria-label="Message"
            />
            <Button
              type="submit"
              size="icon"
              className="h-10 w-10 shrink-0 rounded-full"
              disabled={(!draft.trim() && !attachment) || sending || (!allowMemberMessages && !canModerate) || (sendWaitSeconds > 0 && !canModerate)}
              aria-label="Send message"
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            </Button>
          </div>
          <p className="mt-1.5 hidden px-1 text-[10px] text-muted-foreground sm:block">
            Enter to send · Shift + Enter for a new line · Swipe or right-click a message to reply
          </p>
        </form>
      )}

      <ChatNotificationSettings
        chatId={chat._id}
        chatTitle={chat.title}
        open={notifyOpen}
        onOpenChange={setNotifyOpen}
      />
    </section>
  );
}
