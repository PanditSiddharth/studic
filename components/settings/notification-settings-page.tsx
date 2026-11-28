"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Bell, BellRing, Check, ChevronRight, Clock3, Loader2, Mail, MessageCircle, MonitorSmartphone,
  Send, ShieldCheck, Smartphone, Trash2, Volume2,
} from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/modals/utils";
import { NOTIFICATION_CATEGORY_META, type NotificationPreferenceView } from "@/lib/notifications/types";
import type { NotificationCategory } from "@/modals/notification.model";
import { getNotificationPreferences, getMyFollows, toggleFollow, updateNotificationPreferences } from "@/server-functions/notifications";
import { useNotifications } from "@/components/notifications/notification-provider";

const categories = Object.keys(NOTIFICATION_CATEGORY_META) as NotificationCategory[];

export default function NotificationSettingsPage() {
  const { status } = useSession();
  const router = useRouter();
  const { devices, enablePush, disablePush, removeDevice, testPush, pushConfigured, pushSupported, pushEnabled } = useNotifications();
  const [preference, setPreference] = useState<NotificationPreferenceView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [follows, setFollows] = useState<Array<{ _id: string; type: string; targetId: string; label: string }>>([]);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/auth?callbackUrl=/settings/notifications");
  }, [router, status]);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setLoading(true);
    });
    void Promise.all([getNotificationPreferences(), getMyFollows()]).then(([result, followResult]) => {
      if (cancelled) return;
      if (result && !("error" in result)) setPreference(result.preference);
      else toast.error(result && "error" in result ? result.error : "Could not load notification settings");
      if (followResult && !("error" in followResult)) setFollows(followResult.follows);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [status]);

  const patch = (updater: (current: NotificationPreferenceView) => NotificationPreferenceView) => {
    setPreference((current) => (current ? updater(current) : current));
  };

  const save = async () => {
    if (!preference) return;
    setSaving(true);
    const result = await updateNotificationPreferences(preference);
    setSaving(false);
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    if (result && "preference" in result) setPreference(result.preference);
    toast.success("Notification preferences saved");
  };

  const unfollow = async (follow: { type: string; targetId: string; label: string }) => {
    const result = await toggleFollow({ type: follow.type as any, targetId: follow.targetId, label: follow.label });
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    setFollows((current) => current.filter((item) => !(item.type === follow.type && item.targetId === follow.targetId)));
    toast.success("Unfollowed");
  };

  if (status === "loading" || loading || !preference) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-3xl items-center justify-center px-4">
        <Loader2 className="animate-spin text-muted-foreground" size={22} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Preferences</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Notification settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose what reaches you, when it reaches you, and on which devices.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <Link href="/settings/chat"><MessageCircle size={14} /> Chat settings</Link>
        </Button>
      </div>

      <div className="mt-6 space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><BellRing size={17} /> Browser push notifications</CardTitle>
            <CardDescription>
              {pushConfigured
                ? "Get alerts even when StudIC is closed. You can turn this off at any time."
                : "Push notifications are not configured on this deployment yet. In-app notifications still work."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {pushEnabled ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    <Check size={12} /> Enabled on this device
                  </span>
                  <Button variant="outline" size="sm" onClick={() => void disablePush()}>Disable on this device</Button>
                </>
              ) : (
                <Button size="sm" className="gap-1.5" disabled={!pushConfigured || !pushSupported} onClick={() => void enablePush()}>
                  <Bell size={14} /> Enable browser notifications
                </Button>
              )}
              <Button variant="ghost" size="sm" className="gap-1.5" disabled={!pushEnabled} onClick={() => void testPush()}>
                <Send size={14} /> Send test
              </Button>
              {!pushSupported ? <span className="text-[11px] text-muted-foreground">This browser does not support push notifications.</span> : null}
            </div>

            {devices.length ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Your devices</p>
                <div className="divide-y rounded-xl border">
                  {devices.map((device) => (
                    <div key={device._id} className="flex items-center gap-3 px-3 py-2.5">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-muted-foreground">
                        {/mobile|android|iphone/i.test(device.userAgent) ? <Smartphone size={15} /> : <MonitorSmartphone size={15} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{device.platform || "Browser"}</p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {device.lastSeenAt ? `Last active ${new Date(device.lastSeenAt).toLocaleString("en-IN")}` : "Registered device"}
                        </p>
                      </div>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={() => void removeDevice(device._id)} aria-label="Remove device">
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Channels</CardTitle>
            <CardDescription>Control where notifications are delivered.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SettingRow icon={<Bell size={15} />} title="In-app notifications" description="Show updates in your StudIC notification inbox." checked={preference.inApp} onChange={(checked) => patch((current) => ({ ...current, inApp: checked }))} />
            <SettingRow icon={<BellRing size={15} />} title="Push notifications" description="Send alerts to enabled browsers and devices." checked={preference.push} onChange={(checked) => patch((current) => ({ ...current, push: checked }))} />
            <SettingRow icon={<Mail size={15} />} title="Email notifications" description="Email delivery is coming soon. Your choice is saved for later." checked={preference.email} onChange={(checked) => patch((current) => ({ ...current, email: checked }))} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Categories</CardTitle>
            <CardDescription>Turn individual update types on or off.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {categories.map((category) => {
              const meta = NOTIFICATION_CATEGORY_META[category];
              return (
                <SettingRow
                  key={category}
                  icon={<span className={cn("grid h-7 w-7 place-items-center rounded-lg", meta.tone)}><Bell size={13} /></span>}
                  title={meta.label}
                  description={meta.description}
                  checked={preference.categories[category]}
                  onChange={(checked) => patch((current) => ({ ...current, categories: { ...current.categories, [category]: checked } }))}
                />
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><Clock3 size={16} /> Quiet hours</CardTitle>
            <CardDescription>Pause push notifications during your focus or sleep hours. In-app updates stay in your inbox.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SettingRow icon={<Clock3 size={15} />} title="Enable quiet hours" description="Push alerts are held during this window." checked={preference.quietHours.enabled} onChange={(checked) => patch((current) => ({ ...current, quietHours: { ...current.quietHours, enabled: checked } }))} />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="quiet-start" className="text-xs">Start</Label>
                <Input id="quiet-start" type="time" value={preference.quietHours.start} disabled={!preference.quietHours.enabled} onChange={(event) => patch((current) => ({ ...current, quietHours: { ...current.quietHours, start: event.target.value } }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quiet-end" className="text-xs">End</Label>
                <Input id="quiet-end" type="time" value={preference.quietHours.end} disabled={!preference.quietHours.enabled} onChange={(event) => patch((current) => ({ ...current, quietHours: { ...current.quietHours, end: event.target.value } }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quiet-timezone" className="text-xs">Time zone</Label>
                <Input id="quiet-timezone" value={preference.quietHours.timezone} disabled={!preference.quietHours.enabled} onChange={(event) => patch((current) => ({ ...current, quietHours: { ...current.quietHours, timezone: event.target.value } }))} placeholder="Asia/Kolkata" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><MessageCircle size={16} /> Chat defaults</CardTitle>
            <CardDescription>These apply to all conversations unless you change a specific chat.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SettingRow icon={<MessageCircle size={15} />} title="Chat notifications" description="Receive alerts for new messages." checked={preference.chat.notificationsEnabled} onChange={(checked) => patch((current) => ({ ...current, chat: { ...current.chat, notificationsEnabled: checked } }))} />
            <SettingRow icon={<BellRing size={15} />} title="Chat push notifications" description="Send push alerts for messages when you are away." checked={preference.chat.pushEnabled} onChange={(checked) => patch((current) => ({ ...current, chat: { ...current.chat, pushEnabled: checked } }))} />
            <SettingRow icon={<Bell size={15} />} title="Chat inbox entries" description="Add grouped chat alerts to your notification inbox." checked={preference.chat.inAppEnabled} onChange={(checked) => patch((current) => ({ ...current, chat: { ...current.chat, inAppEnabled: checked } }))} />
            <SettingRow icon={<Volume2 size={15} />} title="Notification sound" description="Play a sound for new chat alerts." checked={preference.chat.soundEnabled} onChange={(checked) => patch((current) => ({ ...current, chat: { ...current.chat, soundEnabled: checked } }))} />
            <SettingRow icon={<MessageCircle size={15} />} title="Message preview" description="Include message text in chat alerts." checked={preference.chat.previewEnabled} onChange={(checked) => patch((current) => ({ ...current, chat: { ...current.chat, previewEnabled: checked } }))} />
            <SettingRow icon={<Check size={15} />} title="Read receipts" description="Let others know when you have read their messages." checked={preference.readReceipts} onChange={(checked) => patch((current) => ({ ...current, readReceipts: checked }))} />
            <SettingRow icon={<ShieldCheck size={15} />} title="Show last seen" description="Share when you were last active in chat." checked={preference.showLastSeen} onChange={(checked) => patch((current) => ({ ...current, showLastSeen: checked }))} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Following</CardTitle>
            <CardDescription>Courses, products and categories you follow for updates.</CardDescription>
          </CardHeader>
          <CardContent>
            {follows.length ? (
              <div className="divide-y rounded-xl border">
                {follows.map((follow) => (
                  <div key={follow._id} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-muted text-[10px] font-bold uppercase text-muted-foreground">{follow.type.slice(0, 1)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{follow.label || follow.targetId}</p>
                      <p className="text-[10px] capitalize text-muted-foreground">{follow.type}</p>
                    </div>
                    <Button variant="ghost" size="sm" className="h-7 text-[11px] text-muted-foreground" onClick={() => void unfollow(follow)}>Unfollow</Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-4">
                <p className="text-xs text-muted-foreground">You are not following any course, product or category yet.</p>
                <Button asChild variant="outline" size="sm" className="shrink-0 gap-1">
                  <Link href="/courses">Browse <ChevronRight size={13} /></Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="sticky bottom-4 flex justify-end">
          <Button onClick={() => void save()} disabled={saving} className="shadow-lg">
            {saving ? <Loader2 size={15} className="mr-1.5 animate-spin" /> : <Check size={15} className="mr-1.5" />}
            Save preferences
          </Button>
        </div>
      </div>
    </div>
  );
}

function SettingRow({
  icon,
  title,
  description,
  checked,
  onChange,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 text-muted-foreground">{icon}</span>
        <div className="min-w-0">
          <p className="text-sm font-medium leading-5">{title}</p>
          <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{description}</p>
        </div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
