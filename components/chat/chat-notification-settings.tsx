"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getConversationPreference, updateConversationPreference } from "@/server-functions/chat-preferences";
import type { ChatPreferenceView } from "@/lib/notifications/types";
import { cn } from "@/modals/utils";

const muteOptions = [
  { label: "8 hours", minutes: 8 * 60 },
  { label: "1 day", minutes: 24 * 60 },
  { label: "1 week", minutes: 7 * 24 * 60 },
  { label: "Always", minutes: -1 },
];

export default function ChatNotificationSettings({
  chatId,
  chatTitle,
  open,
  onOpenChange,
}: {
  chatId: string;
  chatTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [preference, setPreference] = useState<ChatPreferenceView | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setLoading(true);
    });
    void getConversationPreference(chatId).then((result) => {
      if (cancelled) return;
      if (result && "preference" in result && result.preference) setPreference(result.preference);
      else toast.error(result && "error" in result ? result.error : "Could not load conversation settings");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [chatId, open]);

  const save = async (patch: Parameters<typeof updateConversationPreference>[0]) => {
    setSaving(true);
    const result = await updateConversationPreference(patch);
    setSaving(false);
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    if (result && "preference" in result) setPreference(result.preference);
    toast.success("Conversation settings updated");
  };

  // eslint-disable-next-line react-hooks/purity
  const muted = Boolean(preference?.mutedUntil && new Date(preference.mutedUntil).getTime() > Date.now());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {muted ? <BellOff size={17} /> : <Bell size={17} />} Notification settings
          </DialogTitle>
          <DialogDescription>
            Choose how {chatTitle} notifies you. These settings apply only to this conversation.
          </DialogDescription>
        </DialogHeader>

        {loading || !preference ? (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2 size={18} className="animate-spin" />
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="text-sm font-medium">Mute this conversation</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {muted
                  ? `Muted until ${new Date(preference.mutedUntil as string).toLocaleString("en-IN")}`
                  : "You will receive in-app alerts and pushes for new messages."}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {muteOptions.map((option) => (
                  <Button
                    key={option.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    className={cn("h-8 text-xs", muted && option.minutes === -1 && "border-primary text-primary")}
                    onClick={() => void save({ chatId, muteMinutes: option.minutes })}
                  >
                    {option.label}
                  </Button>
                ))}
                {muted ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={saving}
                    className="h-8 text-xs"
                    onClick={() => void save({ chatId, muteMinutes: 0 })}
                  >
                    Unmute
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border p-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="conversation-push" className="text-sm">Push notifications</Label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Alerts on this device when the chat is closed.</p>
                </div>
                <Switch
                  id="conversation-push"
                  checked={preference.pushEnabled !== false}
                  disabled={saving || muted}
                  onCheckedChange={(checked) => void save({ chatId, pushEnabled: checked })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="conversation-inapp" className="text-sm">In-app notifications</Label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Show this chat in your notification inbox.</p>
                </div>
                <Switch
                  id="conversation-inapp"
                  checked={preference.inAppEnabled !== false}
                  disabled={saving || muted}
                  onCheckedChange={(checked) => void save({ chatId, inAppEnabled: checked })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="conversation-preview" className="text-sm">Message preview</Label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Include the message text in alerts.</p>
                </div>
                <Switch
                  id="conversation-preview"
                  checked={preference.previewEnabled !== false}
                  disabled={saving}
                  onCheckedChange={(checked) => void save({ chatId, previewEnabled: checked })}
                />
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
