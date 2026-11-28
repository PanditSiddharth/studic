"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, BellOff, CheckCheck, Loader2, Settings2 } from "lucide-react";
import { cn } from "@/modals/utils";
import { useNotifications } from "./notification-provider";
import NotificationItem from "./notification-item";

export default function NotificationBell() {
  const {
    unreadCount,
    items,
    loading,
    connected,
    markRead,
    markAllRead,
    remove,
    openNotification,
  } = useNotifications();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    queueMicrotask(() => setOpen(false));
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        className={cn(
          "relative grid h-9 w-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          open && "bg-muted text-foreground"
        )}
      >
        <Bell size={18} />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-[17px] place-items-center rounded-full bg-primary px-1 text-[9px] font-bold leading-[17px] text-primary-foreground shadow-sm">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : connected ? (
          <span className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        ) : null}
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-40 bg-black/10 sm:hidden" aria-hidden="true" onClick={() => setOpen(false)} />
          <div
            className={cn(
              "z-50 overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-black/10",
              "fixed left-3 right-3 top-[4.5rem] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[390px]"
            )}
            role="dialog"
            aria-label="Notifications"
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div>
                <p className="text-sm font-semibold">Notifications</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {unreadCount ? `${unreadCount} unread` : connected ? "Up to date" : "Refreshing…"}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                  >
                    <CheckCheck size={13} /> Mark all read
                  </button>
                ) : null}
                <Link
                  href="/settings/notifications"
                  onClick={() => setOpen(false)}
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Notification settings"
                  title="Notification settings"
                >
                  <Settings2 size={15} />
                </Link>
              </div>
            </div>

            <div className="max-h-[min(28rem,calc(100dvh-13rem))] overflow-y-auto">
              {loading && !items.length ? (
                <div className="flex items-center justify-center py-10 text-muted-foreground">
                  <Loader2 size={18} className="animate-spin" />
                </div>
              ) : items.length ? (
                <div className="divide-y">
                  {items.slice(0, 6).map((item) => (
                    <NotificationItem
                      key={item._id}
                      item={item}
                      compact
                      onOpen={(value) => {
                        setOpen(false);
                        void openNotification(value);
                      }}
                      onMarkRead={(id) => void markRead(id)}
                      onRemove={(id) => void remove(id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground">
                    <BellOff size={20} />
                  </span>
                  <p className="mt-3 text-sm font-medium">You&apos;re all caught up</p>
                  <p className="mt-1 max-w-[230px] text-xs leading-5 text-muted-foreground">
                    Course updates, study material and messages will appear here.
                  </p>
                </div>
              )}
            </div>

            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center border-t px-4 py-3 text-xs font-semibold text-primary hover:bg-primary/5"
            >
              View all notifications
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
