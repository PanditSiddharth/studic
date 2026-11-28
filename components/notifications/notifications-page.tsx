"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { BellOff, CheckCheck, Loader2, Settings2, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/modals/utils";
import {
  clearReadNotifications,
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/server-functions/notifications";
import type { NotificationView } from "@/lib/notifications/types";
import { useNotifications } from "./notification-provider";
import NotificationItem from "./notification-item";

export default function NotificationsPage() {
  const { status } = useSession();
  const router = useRouter();
  const { openNotification, refresh } = useNotifications();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [items, setItems] = useState<NotificationView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/auth?callbackUrl=/notifications");
  }, [router, status]);

  const load = useCallback(
    async (options: { cursor?: string | null; replace?: boolean } = {}) => {
      if (options.replace) setLoading(true);
      else if (options.cursor) setLoadingMore(true);
      try {
        const result = await getNotifications({
          filter,
          cursor: options.cursor ?? null,
          limit: 20,
        });
        if (result && "error" in result) {
          setError(result.error);
          return;
        }
        setError(null);
        setUnread(result.unreadCount);
        setCursor(result.nextCursor);
        setHasMore(Boolean(result.nextCursor));
        setItems((current) =>
          options.replace || !options.cursor
            ? result.items
            : [...current, ...result.items.filter((item) => !current.some((row) => row._id === item._id))]
        );
      } catch {
        setError("Could not load notifications. Please try again.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filter]
  );

  useEffect(() => {
    if (status !== "authenticated") return;
    queueMicrotask(() => {
      setItems([]);
      setCursor(null);
      void load({ replace: true });
    });
  }, [filter, load, status]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore || loading || loadingMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && cursor) void load({ cursor });
      },
      { rootMargin: "200px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, hasMore, load, loading, loadingMore]);

  const markRead = async (id: string) => {
    const result = await markNotificationRead(id);
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    setItems((current) =>
      current.map((item) => (item._id === id ? { ...item, readAt: new Date().toISOString() } : item))
    );
    if (result && "unreadCount" in result) setUnread(result.unreadCount);
    void refresh();
  };

  const markAll = async () => {
    const result = await markAllNotificationsRead();
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    const now = new Date().toISOString();
    setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt || now })));
    setUnread(0);
    void refresh();
    toast.success("All notifications marked as read");
  };

  const remove = async (id: string) => {
    const result = await deleteNotification(id);
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    setItems((current) => current.filter((item) => item._id !== id));
    if (result && "unreadCount" in result) setUnread(result.unreadCount);
    void refresh();
  };

  const clearRead = async () => {
    const result = await clearReadNotifications();
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    setItems((current) => current.filter((item) => !item.readAt));
    void refresh();
    toast.success("Read notifications cleared");
  };

  if (status === "loading" || (status === "authenticated" && loading && !items.length)) {
    return (
      <div className="mx-auto flex min-h-[55vh] w-full max-w-3xl items-center justify-center px-4">
        <Loader2 className="animate-spin text-muted-foreground" size={22} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Your inbox</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unread ? `${unread} unread update${unread === 1 ? "" : "s"}` : "You are all caught up."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {unread > 0 ? (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void markAll()}>
              <CheckCheck size={14} /> Mark all read
            </Button>
          ) : null}
          {items.some((item) => item.readAt) ? (
            <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => void clearRead()}>
              <Trash2 size={14} /> Clear read
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm" className="gap-1.5">
            <Link href="/settings/notifications"><Settings2 size={14} /> Settings</Link>
          </Button>
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border bg-card">
        <div className="flex items-center justify-between border-b p-2">
          <Tabs value={filter} onValueChange={(value) => setFilter(value as "all" | "unread")}>
            <TabsList className="h-9 bg-muted/60">
              <TabsTrigger value="all" className="px-4 text-xs">All</TabsTrigger>
              <TabsTrigger value="unread" className="gap-1.5 px-4 text-xs">
                Unread {unread ? <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-semibold text-primary">{unread}</span> : null}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <span className="hidden pr-2 text-[11px] text-muted-foreground sm:block">
            {items.length} loaded
          </span>
        </div>

        {error ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-destructive">{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => void load({ replace: true })}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground">
              <BellOff size={24} />
            </span>
            <p className="mt-4 font-medium">{filter === "unread" ? "No unread notifications" : "No notifications yet"}</p>
            <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
              {filter === "unread"
                ? "You have read everything. New course and study-material updates will show up here."
                : "Follow a course or browse StudIC to start receiving useful updates."}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link href="/courses">Browse courses</Link>
            </Button>
          </div>
        ) : (
          <div className={cn("divide-y", loading && "opacity-60")}>
            {items.map((item) => (
              <NotificationItem
                key={item._id}
                item={item}
                onOpen={(value) => void openNotification(value)}
                onMarkRead={(id) => void markRead(id)}
                onRemove={(id) => void remove(id)}
              />
            ))}
            {hasMore ? (
              <div ref={sentinel} className="flex items-center justify-center py-5 text-muted-foreground">
                {loadingMore ? <Loader2 size={18} className="animate-spin" /> : (
                  <Button variant="ghost" size="sm" onClick={() => cursor && void load({ cursor })}>
                    Load older notifications
                  </Button>
                )}
              </div>
            ) : items.length > 0 ? (
              <p className="py-5 text-center text-[11px] text-muted-foreground">You have reached the beginning.</p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
