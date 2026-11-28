"use client";

import Image from "next/image";
import {
  Check, GraduationCap, Megaphone, MessageCircle, Package, ShieldCheck, Trash2,
} from "lucide-react";
import { cn } from "@/modals/utils";
import { NOTIFICATION_CATEGORY_META, type NotificationView } from "@/lib/notifications/types";
import { relativeTime } from "@/lib/notifications/policy";

const categoryIcon = {
  course: GraduationCap,
  product: Package,
  announcement: Megaphone,
  chat: MessageCircle,
  account: ShieldCheck,
} as const;

export default function NotificationItem({
  item,
  compact = false,
  onOpen,
  onMarkRead,
  onRemove,
}: {
  item: NotificationView;
  compact?: boolean;
  onOpen: (item: NotificationView) => void;
  onMarkRead: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const meta = NOTIFICATION_CATEGORY_META[item.category] || NOTIFICATION_CATEGORY_META.announcement;
  const Icon = categoryIcon[item.category] || Megaphone;
  const unread = !item.readAt;

  return (
    <div
      className={cn(
        "group relative flex gap-3 px-3 py-3 transition-colors",
        unread ? "bg-primary/[0.045]" : "bg-transparent",
        "hover:bg-muted/60"
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`${unread ? "Unread: " : ""}${item.title}`}
      >
        {item.thumbnail ? (
          <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border bg-muted">
            <Image src={item.thumbnail} alt="" fill sizes="40px" className="object-cover" />
          </span>
        ) : (
          <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", meta.tone)}>
            <Icon size={18} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={cn("line-clamp-1 text-sm", unread ? "font-semibold" : "font-medium")}>{item.title}</span>
            <span className="shrink-0 pt-0.5 text-[10px] text-muted-foreground">{relativeTime(item.lastEventAt)}</span>
          </span>
          <span className={cn("mt-0.5 block text-xs leading-5 text-muted-foreground", compact ? "line-clamp-2" : "line-clamp-3")}>
            {item.body}
          </span>
          {item.kind === "chat" && item.count > 1 ? (
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
              {item.count} messages
            </span>
          ) : null}
        </span>
      </button>

      <div className="flex shrink-0 flex-col items-center justify-center gap-1">
        {unread ? (
          <button
            type="button"
            onClick={() => onMarkRead(item._id)}
            className="grid h-7 w-7 place-items-center rounded-full text-muted-foreground opacity-70 transition hover:bg-background hover:text-foreground hover:opacity-100"
            aria-label="Mark as read"
            title="Mark as read"
          >
            <Check size={14} />
          </button>
        ) : (
          <span className="grid h-7 w-7 place-items-center text-emerald-500/70" title="Read">
            <Check size={13} />
          </span>
        )}
        <button
          type="button"
          onClick={() => onRemove(item._id)}
          className="grid h-7 w-7 place-items-center rounded-full text-muted-foreground opacity-0 transition hover:bg-destructive/10 hover:text-destructive group-hover:opacity-70 focus-visible:opacity-100"
          aria-label="Delete notification"
          title="Delete"
        >
          <Trash2 size={13} />
        </button>
      </div>

      {unread ? <span className="absolute left-1 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-primary" /> : null}
    </div>
  );
}
