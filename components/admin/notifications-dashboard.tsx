"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Bell, CheckCircle2, Clock3, Copy, Eye, Loader2, Pause, Play, Plus, RefreshCw,
  Send, Settings2, Trash2, TriangleAlert, Users, XCircle,
} from "lucide-react";
import { toast } from "react-toastify";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/modals/utils";
import {
  cancelNotificationCampaign, deleteNotificationCampaign, duplicateNotificationCampaign,
  getNotificationAdminOptions, getNotificationCampaigns, getNotificationDashboard,
  getNotificationGlobalSettings, getNotificationJobHealth, pauseNotificationCampaign,
  publishNotificationCampaign, resumeNotificationCampaign, runNotificationWorkerNow,
  updateNotificationGlobalSettings,
} from "@/server-functions/notification-admin";
import type { INotificationSettings, NotificationCategory } from "@/modals/notification.model";
import NotificationCampaignForm from "./notification-campaign-form";
import type { CampaignView, NotificationAdminOptions } from "./notifications-types";

const statusTone: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  scheduled: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  queued: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  processing: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  paused: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  completed: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  cancelled: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
};

const statusFilters = ["all", "draft", "scheduled", "queued", "processing", "paused", "completed", "cancelled"];

export default function NotificationsDashboard() {
  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<CampaignView[]>([]);
  const [options, setOptions] = useState<NotificationAdminOptions | null>(null);
  const [draft, setDraft] = useState<INotificationSettings | null>(null);
  const [jobHealth, setJobHealth] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CampaignView | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [dashboardResult, campaignResult, optionResult, settingsResult, healthResult] = await Promise.all([
      getNotificationDashboard(),
      getNotificationCampaigns({ status: statusFilter, limit: 60 }),
      getNotificationAdminOptions(),
      getNotificationGlobalSettings(),
      getNotificationJobHealth(),
    ]);
    const firstError = [dashboardResult, campaignResult, optionResult, settingsResult, healthResult]
      .find((result: any) => result && "error" in result) as { error: string } | undefined;
    if (firstError) {
      setError(firstError.error);
      setLoading(false);
      return;
    }
    setError(null);
    setDashboard(dashboardResult);
    setCampaigns((campaignResult as any)?.campaigns || []);
    setOptions((optionResult as any) || null);
    const loadedSettings = (settingsResult as any)?.settings || null;
    setDraft(loadedSettings);
    setJobHealth(healthResult);
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  const refresh = async () => {
    const [dashboardResult, campaignResult, healthResult] = await Promise.all([
      getNotificationDashboard(),
      getNotificationCampaigns({ status: statusFilter, limit: 60 }),
      getNotificationJobHealth(),
    ]);
    if (dashboardResult && !("error" in dashboardResult)) setDashboard(dashboardResult);
    if (campaignResult && !("error" in campaignResult)) setCampaigns((campaignResult as any).campaigns || []);
    if (healthResult && !("error" in healthResult)) setJobHealth(healthResult);
  };

  const runAction = async (id: string, action: (id: string) => Promise<any>, success: string) => {
    setBusyId(id);
    const result = await action(id);
    setBusyId(null);
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success(success);
    await refresh();
  };

  const remove = async (campaign: CampaignView) => {
    if (!window.confirm(`Delete “${campaign.title}”? Delivered notifications stay in user inboxes.`)) return;
    await runAction(campaign._id, deleteNotificationCampaign, "Campaign deleted");
  };

  const saveSettings = async () => {
    if (!draft) return;
    setSavingSettings(true);
    const result = await updateNotificationGlobalSettings(draft);
    setSavingSettings(false);
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Global notification settings saved");
    if (result && "settings" in result) {
      setDraft(result.settings as any);
    }
    await refresh();
  };

  const runWorker = async () => {
    setSavingSettings(true);
    const result = await runNotificationWorkerNow();
    setSavingSettings(false);
    if (result && "error" in result) toast.error(result.error);
    else {
      toast.success(`Worker ran. Processed ${(result as any)?.processed ?? 0} job(s).`);
      await refresh();
    }
  };

  const stats = dashboard?.stats;
  const statCards = useMemo(
    () => [
      { label: "Campaigns", value: stats?.totalCampaigns ?? 0, icon: Bell, note: `${stats?.scheduled ?? 0} scheduled` },
      { label: "Delivered", value: stats?.delivered ?? 0, icon: Send, note: `${stats?.activeSubscriptions ?? 0} push devices` },
      { label: "Read rate", value: `${stats?.readRate ?? 0}%`, icon: Eye, note: `${stats?.read ?? 0} read` },
      { label: "Engagement", value: `${stats?.engagementRate ?? 0}%`, icon: Activity, note: `${stats?.pushFailed ?? 0} push failures` },
    ],
    [stats]
  );

  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center p-8 text-muted-foreground">
        <Loader2 className="animate-spin" size={22} />
      </main>
    );
  }

  if (error) {
    return (
      <main className="p-8">
        <h1 className="text-2xl font-semibold">Notifications</h1>
        <p className="mt-2 text-sm text-destructive">{error}</p>
        <Button className="mt-4" variant="outline" onClick={() => void load()}>Try again</Button>
      </main>
    );
  }

  return (
    <main className="min-h-screen space-y-6 p-4 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Studic control center</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Notifications</h1>
          <p className="mt-2 text-sm text-muted-foreground">Campaigns, delivery health, audience targeting and global throttling.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void load()}>
            <RefreshCw size={14} /> Refresh
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => { setEditing(null); setShowForm(true); setTab("campaigns"); }}>
            <Plus size={14} /> New campaign
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full max-w-md grid-cols-3">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-5 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {statCards.map((card) => (
              <Card key={card.label}>
                <CardContent className="flex items-start justify-between p-5">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight">{card.value}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{card.note}</p>
                  </div>
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><card.icon size={17} /></span>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Recent campaigns</CardTitle>
                <CardDescription>Latest notification batches and their delivery state.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {(dashboard?.recentCampaigns || []).length ? dashboard.recentCampaigns.map((campaign: CampaignView) => (
                  <div key={campaign._id} className="flex items-center gap-3 rounded-xl border px-3 py-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-muted-foreground"><Bell size={14} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{campaign.title}</p>
                      <p className="text-[10px] text-muted-foreground">{campaign.stats.delivered} delivered · {campaign.stats.read} read</p>
                    </div>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium capitalize", statusTone[campaign.status] || statusTone.draft)}>{campaign.status}</span>
                  </div>
                )) : <EmptyState label="No campaigns yet" />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Activity size={16} /> Delivery worker</CardTitle>
                <CardDescription>Durable jobs are claimed atomically and retried with backoff.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: "Pending", value: jobHealth?.stats?.pending ?? 0, tone: "text-amber-600 dark:text-amber-400" },
                    { label: "Processing", value: jobHealth?.stats?.processing ?? 0, tone: "text-violet-600 dark:text-violet-400" },
                    { label: "Failed", value: jobHealth?.stats?.failed ?? 0, tone: "text-rose-600 dark:text-rose-400" },
                    { label: "Done", value: jobHealth?.stats?.done ?? 0, tone: "text-emerald-600 dark:text-emerald-400" },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl border px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{item.label}</p>
                      <p className={cn("mt-0.5 text-lg font-semibold", item.tone)}>{item.value}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="gap-1.5" disabled={savingSettings} onClick={() => void runWorker()}>
                    {savingSettings ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Run worker now
                  </Button>
                </div>
                {(jobHealth?.failed || []).slice(0, 4).map((job: any) => (
                  <div key={job._id} className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px]">
                    <TriangleAlert size={13} className="mt-0.5 shrink-0 text-destructive" />
                    <div className="min-w-0">
                      <p className="font-medium">{job.type}</p>
                      <p className="truncate text-muted-foreground">{job.error || "Unknown error"}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Recent activity</CardTitle>
              <CardDescription>Latest deliveries across your audience.</CardDescription>
            </CardHeader>
            <CardContent>
              {(dashboard?.recentActivity || []).length ? (
                <div className="divide-y rounded-xl border">
                  {dashboard.recentActivity.map((row: any) => (
                    <div key={row._id} className="flex items-center gap-3 px-3 py-2.5">
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-muted text-muted-foreground"><Users size={12} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{row.title}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{row.userName} · {row.userEmail}</p>
                      </div>
                      <span className={cn("text-[10px]", row.readAt ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
                        {row.readAt ? "Read" : "Unread"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : <EmptyState label="No deliveries yet" />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="campaigns" className="mt-5 space-y-4">
          {showForm && options ? (
            <NotificationCampaignForm
              options={options}
              initial={editing}
              onSaved={() => { setShowForm(false); setEditing(null); void refresh(); }}
              onCancel={() => { setShowForm(false); setEditing(null); }}
            />
          ) : null}

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
              <div>
                <CardTitle className="text-base">All campaigns</CardTitle>
                <CardDescription>Draft, schedule, publish, pause or cancel notification batches.</CardDescription>
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {statusFilters.map((status) => <SelectItem key={status} value={status} className="capitalize">{status}</SelectItem>)}
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent>
              {campaigns.length ? (
                <div className="space-y-2">
                  {campaigns.map((campaign) => (
                    <div key={campaign._id} className="rounded-xl border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold">{campaign.title}</p>
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium capitalize", statusTone[campaign.status] || statusTone.draft)}>{campaign.status}</span>
                            {campaign.pinned ? <Badge variant="secondary" className="text-[9px]">Pinned</Badge> : null}
                            {campaign.important ? <Badge variant="destructive" className="text-[9px]">Important</Badge> : null}
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{campaign.body}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                            <span className="capitalize">{campaign.category}</span>
                            <span>{campaign.audience.type.replaceAll("_", " ")}</span>
                            <span>{campaign.stats.delivered.toLocaleString("en-IN")} delivered</span>
                            <span>{campaign.stats.read.toLocaleString("en-IN")} read</span>
                            {campaign.scheduledAt ? <span className="inline-flex items-center gap-1"><Clock3 size={10} /> {new Date(campaign.scheduledAt).toLocaleString("en-IN")}</span> : null}
                          </div>
                          {campaign.lastError ? <p className="mt-1 text-[10px] text-destructive">{campaign.lastError}</p> : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {["draft", "scheduled", "paused"].includes(campaign.status) ? (
                            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={() => { setEditing(campaign); setShowForm(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                              <Settings2 size={11} /> Edit
                            </Button>
                          ) : null}
                          {["draft", "scheduled", "paused"].includes(campaign.status) ? (
                            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" disabled={busyId === campaign._id} onClick={() => void runAction(campaign._id, publishNotificationCampaign, "Campaign published")}>
                              <Send size={11} /> Publish
                            </Button>
                          ) : null}
                          {["queued", "processing", "scheduled"].includes(campaign.status) ? (
                            <Button variant="ghost" size="sm" className="h-7 gap-1 text-[11px]" disabled={busyId === campaign._id} onClick={() => void runAction(campaign._id, pauseNotificationCampaign, "Campaign paused")}>
                              <Pause size={11} /> Pause
                            </Button>
                          ) : null}
                          {campaign.status === "paused" ? (
                            <Button variant="ghost" size="sm" className="h-7 gap-1 text-[11px]" disabled={busyId === campaign._id} onClick={() => void runAction(campaign._id, resumeNotificationCampaign, "Campaign resumed")}>
                              <Play size={11} /> Resume
                            </Button>
                          ) : null}
                          {!["completed", "cancelled"].includes(campaign.status) ? (
                            <Button variant="ghost" size="sm" className="h-7 gap-1 text-[11px] text-amber-600 dark:text-amber-400" disabled={busyId === campaign._id} onClick={() => void runAction(campaign._id, cancelNotificationCampaign, "Campaign cancelled")}>
                              <XCircle size={11} /> Cancel
                            </Button>
                          ) : null}
                          <Button variant="ghost" size="sm" className="h-7 gap-1 text-[11px]" disabled={busyId === campaign._id} onClick={() => void runAction(campaign._id, duplicateNotificationCampaign, "Campaign duplicated as draft")}>
                            <Copy size={11} /> Duplicate
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" disabled={busyId === campaign._id} onClick={() => void remove(campaign)} aria-label="Delete campaign">
                            <Trash2 size={12} />
                          </Button>
                        </div>
                      </div>
                      {busyId === campaign._id ? <div className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground"><Loader2 size={10} className="animate-spin" /> Working…</div> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 text-center">
                  <Bell size={22} className="text-muted-foreground" />
                  <p className="mt-3 text-sm font-medium">No campaigns in this view</p>
                  <p className="mt-1 text-xs text-muted-foreground">Create a campaign to reach learners with course and product updates.</p>
                  <Button size="sm" className="mt-4 gap-1.5" onClick={() => { setEditing(null); setShowForm(true); }}>
                    <Plus size={14} /> New campaign
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings" className="mt-5 space-y-5">
          {draft ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Settings2 size={16} /> Global delivery settings</CardTitle>
                <CardDescription>These limits protect learners from notification fatigue and keep delivery reliable.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <NumberField label="Cooldown (minutes)" value={draft.cooldownMinutes} min={0} max={10080} onChange={(value) => setDraft({ ...draft, cooldownMinutes: value })} />
                  <NumberField label="Max pushes / hour" value={draft.maxPerHour} min={1} max={200} onChange={(value) => setDraft({ ...draft, maxPerHour: value })} />
                  <NumberField label="Chat batch (seconds)" value={draft.chatBatchSeconds} min={30} max={3600} onChange={(value) => setDraft({ ...draft, chatBatchSeconds: value })} />
                  <NumberField label="Chat pushes / hour" value={draft.chatMaxPerHour} min={1} max={100} onChange={(value) => setDraft({ ...draft, chatMaxPerHour: value })} />
                  <NumberField label="Fanout batch size" value={draft.batchSize} min={50} max={2000} onChange={(value) => setDraft({ ...draft, batchSize: value })} />
                  <NumberField label="Max job attempts" value={draft.maxAttempts} min={1} max={10} onChange={(value) => setDraft({ ...draft, maxAttempts: value })} />
                  <NumberField label="Inbox expiry (days)" value={draft.expiryDays} min={1} max={730} onChange={(value) => setDraft({ ...draft, expiryDays: value })} />
                </div>

                <div className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4">
                  <ToggleRow label="Push enabled" checked={draft.pushEnabled} onChange={(checked) => setDraft({ ...draft, pushEnabled: checked })} />
                  <ToggleRow label="Chat push enabled" checked={draft.chatPushEnabled} onChange={(checked) => setDraft({ ...draft, chatPushEnabled: checked })} />
                  <ToggleRow label="Emergency override" checked={draft.emergencyOverride} onChange={(checked) => setDraft({ ...draft, emergencyOverride: checked })} />
                  <ToggleRow label="Default quiet hours" checked={draft.quietHoursDefault.enabled} onChange={(checked) => setDraft({ ...draft, quietHoursDefault: { ...draft.quietHoursDefault, enabled: checked } })} />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Quiet hours start</Label>
                    <Input type="time" value={draft.quietHoursDefault.start} onChange={(event) => setDraft({ ...draft, quietHoursDefault: { ...draft.quietHoursDefault, start: event.target.value } })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Quiet hours end</Label>
                    <Input type="time" value={draft.quietHoursDefault.end} onChange={(event) => setDraft({ ...draft, quietHoursDefault: { ...draft.quietHoursDefault, end: event.target.value } })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Time zone</Label>
                    <Input value={draft.quietHoursDefault.timezone} onChange={(event) => setDraft({ ...draft, quietHoursDefault: { ...draft.quietHoursDefault, timezone: event.target.value } })} />
                  </div>
                </div>

                <div>
                  <p className="text-sm font-medium">Enabled categories</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Disabling a category stops new deliveries of that type globally.</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    {(Object.keys(draft.categoryEnabled) as NotificationCategory[]).map((category) => (
                      <ToggleRow
                        key={category}
                        label={category}
                        capitalize
                        checked={draft.categoryEnabled[category]}
                        onChange={(checked) => setDraft({ ...draft, categoryEnabled: { ...draft.categoryEnabled, [category]: checked } })}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex justify-end border-t pt-4">
                  <Button className="gap-1.5" disabled={savingSettings} onClick={() => void saveSettings()}>
                    {savingSettings ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Save settings
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Delivery failures</CardTitle>
              <CardDescription>Recent push failures reported by the provider.</CardDescription>
            </CardHeader>
            <CardContent>
              {(dashboard?.recentFailures || []).length ? (
                <div className="divide-y rounded-xl border">
                  {dashboard.recentFailures.map((failure: any) => (
                    <div key={failure._id} className="flex items-start gap-2 px-3 py-2 text-xs">
                      <XCircle size={13} className="mt-0.5 shrink-0 text-destructive" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{failure.error || "Push delivery failed"}</p>
                        <p className="text-[10px] text-muted-foreground">{new Date(failure.createdAt).toLocaleString("en-IN")}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <EmptyState label="No recent push failures" />}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </main>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(event) => onChange(Math.max(min, Math.min(max, Number(event.target.value) || min)))}
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
  capitalize = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  capitalize?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs">
      <span className={cn("min-w-0 truncate", capitalize && "capitalize")}>{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </label>
  );
}

function EmptyState({ label }: { label: string }) {
  return <p className="rounded-xl border border-dashed px-4 py-6 text-center text-xs text-muted-foreground">{label}</p>;
}
