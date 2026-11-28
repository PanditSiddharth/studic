"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Bell, BellOff, Check, Loader2, MessageCircle, Settings2, Volume2 } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { getChatUserSettings, updateChatUserSettings, getMutedConversations, updateConversationPreference } from "@/server-functions/chat-preferences";
import type { NotificationPreferenceView } from "@/lib/notifications/types";

type MutedChat = { chatId: string; title: string; kind: string; mutedUntil: string };

export default function ChatSettingsPage() {
  const { status } = useSession();
  const router = useRouter();
  const [preference, setPreference] = useState<NotificationPreferenceView | null>(null);
  const [muted, setMuted] = useState<MutedChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/auth?callbackUrl=/settings/chat");
  }, [router, status]);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setLoading(true);
    });
    void Promise.all([getChatUserSettings(), getMutedConversations()]).then(([settings, mutedResult]) => {
      if (cancelled) return;
      if (settings && "preference" in settings && settings.preference) setPreference(settings.preference);
      else toast.error(settings && "error" in settings ? settings.error : "Could not load chat settings");
      if (mutedResult && "muted" in mutedResult) setMuted(mutedResult.muted);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [status]);

  const save = async (patch: Parameters<typeof updateChatUserSettings>[0]) => {
    if (!preference) return;
    const previous = preference;
    const nextChat = { ...preference.chat };
    if (typeof patch.notificationsEnabled === "boolean") nextChat.notificationsEnabled = patch.notificationsEnabled;
    if (typeof patch.pushEnabled === "boolean") nextChat.pushEnabled = patch.pushEnabled;
    if (typeof patch.inAppEnabled === "boolean") nextChat.inAppEnabled = patch.inAppEnabled;
    if (typeof patch.soundEnabled === "boolean") nextChat.soundEnabled = patch.soundEnabled;
    if (typeof patch.previewEnabled === "boolean") nextChat.previewEnabled = patch.previewEnabled;
    setPreference({
      ...preference,
      chat: nextChat,
      readReceipts: patch.readReceipts ?? preference.readReceipts,
      showLastSeen: patch.showLastSeen ?? preference.showLastSeen,
    });
    setSaving(true);
    const result = await updateChatUserSettings(patch);
    setSaving(false);
    if (result && "error" in result) {
      setPreference(previous);
      toast.error(result.error);
      return;
    }
    if (result && "preference" in result) setPreference(result.preference);
    toast.success("Chat settings saved");
  };

  const unmute = async (chatId: string) => {
    const result = await updateConversationPreference({ chatId, muteMinutes: 0 });
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    setMuted((current) => current.filter((item) => item.chatId !== chatId));
    toast.success("Conversation unmuted");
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
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Conversations</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Chat settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Control message alerts, read receipts and muted conversations.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/notifications"><Bell size={14} /> Inbox</Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/settings/notifications"><Settings2 size={14} /> All settings</Link>
          </Button>
        </div>
      </div>

      <div className="mt-6 space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><MessageCircle size={17} /> Message notifications</CardTitle>
            <CardDescription>Applies to every chat unless you override it inside a conversation.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SettingRow title="Chat notifications" description="Receive alerts for new messages." checked={preference.chat.notificationsEnabled} onChange={(checked) => void save({ notificationsEnabled: checked })} />
            <SettingRow title="Push notifications" description="Send alerts to your enabled browsers and devices." checked={preference.chat.pushEnabled} onChange={(checked) => void save({ pushEnabled: checked })} />
            <SettingRow title="In-app inbox entries" description="Group chat alerts into your StudIC inbox." checked={preference.chat.inAppEnabled} onChange={(checked) => void save({ inAppEnabled: checked })} />
            <SettingRow icon={<Volume2 size={14} />} title="Notification sound" description="Play a sound for new message alerts." checked={preference.chat.soundEnabled} onChange={(checked) => void save({ soundEnabled: checked })} />
            <SettingRow title="Message preview" description="Include message text in alerts." checked={preference.chat.previewEnabled} onChange={(checked) => void save({ previewEnabled: checked })} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Privacy</CardTitle>
            <CardDescription>Choose what other members can see.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SettingRow title="Read receipts" description="Show others when you have read their messages." checked={preference.readReceipts} onChange={(checked) => void save({ readReceipts: checked })} />
            <SettingRow title="Last seen" description="Let others see when you were last active." checked={preference.showLastSeen} onChange={(checked) => void save({ showLastSeen: checked })} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><BellOff size={16} /> Muted conversations</CardTitle>
            <CardDescription>Conversations that will not send alerts until their mute expires.</CardDescription>
          </CardHeader>
          <CardContent>
            {muted.length ? (
              <div className="divide-y rounded-xl border">
                {muted.map((item) => (
                  <div key={item.chatId} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-muted-foreground">
                      <BellOff size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{item.title}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {new Date(item.mutedUntil).getFullYear() > 2100
                          ? "Muted until you unmute"
                          : `Muted until ${new Date(item.mutedUntil).toLocaleString("en-IN")}`}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void unmute(item.chatId)}>Unmute</Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed px-4 py-5 text-center">
                <p className="text-xs text-muted-foreground">No muted conversations. You can mute any chat from its notification settings.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} className="text-emerald-500" />}
          {saving ? "Saving changes…" : "Changes are saved automatically"}
        </p>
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
  icon?: ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-2.5">
        {icon ? <span className="mt-0.5 text-muted-foreground">{icon}</span> : null}
        <div className="min-w-0">
          <p className="text-sm font-medium leading-5">{title}</p>
          <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{description}</p>
        </div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
