"use client";

import { useMemo, useState } from "react";
import { Eye, Loader2, Save, Send, X } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  AUDIENCE_TYPES, NOTIFICATION_CATEGORIES, NOTIFICATION_PRIORITIES, type AudienceType,
  type NotificationCategory, type NotificationPriority,
} from "@/modals/notification.model";
import {
  createNotificationCampaign, previewNotificationAudience, updateNotificationCampaign,
} from "@/server-functions/notification-admin";
import type { NotificationAdminOptions } from "./notifications-types";

const categoryLabels: Record<NotificationCategory, string> = {
  course: "Course",
  product: "Product",
  announcement: "Announcement",
  chat: "Chat",
  account: "Account",
};

const audienceLabels: Record<AudienceType, string> = {
  all_active: "All active users",
  all_registered: "All registered users",
  course_followers: "Course followers",
  course_enrolled: "Enrolled learners",
  product_buyers: "Product buyers",
  category_followers: "Category followers",
  selected_users: "Selected users",
  admins: "Administrators",
  students: "Students",
};

const toLocalInput = (value?: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
};

export default function NotificationCampaignForm({
  options,
  initial,
  onSaved,
  onCancel,
}: {
  options: NotificationAdminOptions;
  initial?: any;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(String(initial?.title || ""));
  const [body, setBody] = useState(String(initial?.body || ""));
  const [category, setCategory] = useState<NotificationCategory>(initial?.category || "announcement");
  const [priority, setPriority] = useState<NotificationPriority>(initial?.priority || "normal");
  const [thumbnail, setThumbnail] = useState(String(initial?.thumbnail || ""));
  const [destinationType, setDestinationType] = useState(String(initial?.destinationType || "none"));
  const [entityId, setEntityId] = useState(String(initial?.entityId || ""));
  const [destinationUrl, setDestinationUrl] = useState(String(initial?.destinationUrl || ""));
  const [audienceType, setAudienceType] = useState<AudienceType>(initial?.audience?.type || "all_active");
  const [courseId, setCourseId] = useState(String(initial?.audience?.courseId || ""));
  const [productId, setProductId] = useState(String(initial?.audience?.productId || ""));
  const [audienceCategory, setAudienceCategory] = useState(String(initial?.audience?.category || ""));
  const [selectedUsers, setSelectedUsers] = useState<string[]>(initial?.audience?.userIds || []);
  const [userQuery, setUserQuery] = useState("");
  const [inApp, setInApp] = useState(initial?.channels?.inApp !== false);
  const [push, setPush] = useState(initial?.channels?.push === true);
  const [scheduledAt, setScheduledAt] = useState(toLocalInput(initial?.scheduledAt));
  const [expiresAt, setExpiresAt] = useState(toLocalInput(initial?.expiresAt));
  const [pinned, setPinned] = useState(Boolean(initial?.pinned));
  const [important, setImportant] = useState(Boolean(initial?.important));
  const [publishNow] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredUsers = useMemo(() => {
    const query = userQuery.trim().toLowerCase();
    if (!query) return options.users.slice(0, 40);
    return options.users
      .filter((user) => `${user.name} ${user.email}`.toLowerCase().includes(query))
      .slice(0, 40);
  }, [options.users, userQuery]);

  const audienceSpec = () => ({
    type: audienceType,
    courseId: courseId || null,
    productId: productId || null,
    category: audienceCategory,
    userIds: selectedUsers,
  });

  const payload = () => ({
    title,
    body,
    category,
    priority,
    thumbnail,
    destinationType,
    entityId: entityId || null,
    destinationUrl,
    audience: audienceSpec(),
    channels: { inApp, push, email: false },
    scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    pinned,
    important,
    publishNow,
  });

  const preview = async () => {
    setPreviewing(true);
    const result = await previewNotificationAudience(audienceSpec());
    setPreviewing(false);
    if (result && "error" in result) toast.error(result.error);
    else if (result && "count" in result) setPreviewCount(result.count);
  };

  const save = async (publish = false) => {
    setSaving(true);
    const data = { ...payload(), publishNow: publish || publishNow };
    const result = initial?._id
      ? await updateNotificationCampaign(initial._id, data)
      : await createNotificationCampaign(data);
    setSaving(false);
    if (result && "error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success(publish || publishNow ? "Campaign queued for delivery" : initial?._id ? "Campaign updated" : "Campaign saved");
    onSaved();
  };

  return (
    <div className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{initial?._id ? "Edit campaign" : "New notification campaign"}</h3>
          <p className="mt-1 text-xs text-muted-foreground">Compose once and target the right audience with durable, batched delivery.</p>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onCancel} aria-label="Close form">
          <X size={17} />
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 lg:col-span-2">
          <div className="space-y-1.5">
            <Label htmlFor="campaign-title">Title</Label>
            <Input id="campaign-title" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="New course: Advanced React patterns" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="campaign-body">Message</Label>
            <Textarea id="campaign-body" value={body} maxLength={600} rows={3} onChange={(event) => setBody(event.target.value)} placeholder="Tell learners what is new and why it matters." />
            <p className="text-right text-[10px] text-muted-foreground">{body.length}/600</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select value={category} onValueChange={(value) => setCategory(value as NotificationCategory)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {NOTIFICATION_CATEGORIES.map((item) => <SelectItem key={item} value={item}>{categoryLabels[item]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Priority</Label>
          <Select value={priority} onValueChange={(value) => setPriority(value as NotificationPriority)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {NOTIFICATION_PRIORITIES.map((item) => <SelectItem key={item} value={item} className="capitalize">{item}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Destination</Label>
          <Select value={destinationType} onValueChange={(value) => { setDestinationType(value); setEntityId(""); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No link</SelectItem>
              <SelectItem value="course">Course page</SelectItem>
              <SelectItem value="product">Product page</SelectItem>
              <SelectItem value="announcement">Custom page</SelectItem>
              <SelectItem value="chat">Chat conversation</SelectItem>
              <SelectItem value="custom">Custom URL</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Thumbnail (Cloudinary URL)</Label>
          <Input value={thumbnail} onChange={(event) => setThumbnail(event.target.value)} placeholder="https://res.cloudinary.com/..." />
        </div>

        {destinationType === "course" ? (
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Course</Label>
            <Select value={entityId} onValueChange={setEntityId}>
              <SelectTrigger><SelectValue placeholder="Choose a course" /></SelectTrigger>
              <SelectContent>
                {options.courses.map((course) => <SelectItem key={course._id} value={course._id}>{course.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {destinationType === "product" ? (
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Product</Label>
            <Select value={entityId} onValueChange={setEntityId}>
              <SelectTrigger><SelectValue placeholder="Choose a product" /></SelectTrigger>
              <SelectContent>
                {options.products.map((product) => <SelectItem key={product._id} value={product._id}>{product.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {["announcement", "custom", "none"].includes(destinationType) ? (
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Link path</Label>
            <Input value={destinationUrl} onChange={(event) => setDestinationUrl(event.target.value)} placeholder="/courses or /blogs/study-plan" />
            <p className="text-[10px] text-muted-foreground">Only same-site paths or approved StudIC HTTPS links are accepted.</p>
          </div>
        ) : null}
      </div>

      <div className="rounded-xl border bg-muted/20 p-3">
        <p className="text-sm font-semibold">Audience</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Who should receive this?</Label>
            <Select value={audienceType} onValueChange={(value) => { setAudienceType(value as AudienceType); setPreviewCount(null); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {AUDIENCE_TYPES.map((item) => <SelectItem key={item} value={item}>{audienceLabels[item]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {audienceType === "course_followers" || audienceType === "course_enrolled" ? (
            <div className="space-y-1.5">
              <Label>Course</Label>
              <Select value={courseId} onValueChange={setCourseId}>
                <SelectTrigger><SelectValue placeholder="Choose a course" /></SelectTrigger>
                <SelectContent>
                  {options.courses.map((course) => <SelectItem key={course._id} value={course._id}>{course.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {audienceType === "product_buyers" ? (
            <div className="space-y-1.5">
              <Label>Product</Label>
              <Select value={productId} onValueChange={setProductId}>
                <SelectTrigger><SelectValue placeholder="Choose a product" /></SelectTrigger>
                <SelectContent>
                  {options.products.map((product) => <SelectItem key={product._id} value={product._id}>{product.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {audienceType === "category_followers" ? (
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={audienceCategory} onValueChange={setAudienceCategory}>
                <SelectTrigger><SelectValue placeholder="Choose a category" /></SelectTrigger>
                <SelectContent>
                  {options.categories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        {audienceType === "selected_users" ? (
          <div className="mt-3 space-y-2">
            <Input value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="Search users by name or email" className="h-9" />
            <div className="max-h-40 overflow-y-auto rounded-lg border bg-background">
              {filteredUsers.map((user) => {
                const checked = selectedUsers.includes(user._id);
                return (
                  <label key={user._id} className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-xs last:border-0 hover:bg-muted/50">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setSelectedUsers((current) => checked ? current.filter((id) => id !== user._id) : [...current, user._id])}
                      className="h-3.5 w-3.5"
                    />
                    <span className="min-w-0 flex-1 truncate">{user.name}</span>
                    <span className="truncate text-[10px] text-muted-foreground">{user.email}</span>
                  </label>
                );
              })}
              {!filteredUsers.length ? <p className="px-3 py-3 text-xs text-muted-foreground">No users match.</p> : null}
            </div>
            <p className="text-[10px] text-muted-foreground">{selectedUsers.length} selected</p>
          </div>
        ) : null}

        <div className="mt-3 flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={previewing} onClick={() => void preview()}>
            {previewing ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />} Preview audience
          </Button>
          {previewCount !== null ? (
            <span className="text-xs text-muted-foreground">≈ {previewCount.toLocaleString("en-IN")} recipients</span>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Schedule (optional)</Label>
          <Input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Expiry (optional)</Label>
          <Input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>In-app notification</span>
          <Switch checked={inApp} onCheckedChange={setInApp} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Browser push</span>
          <Switch checked={push} onCheckedChange={setPush} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Pin in inbox</span>
          <Switch checked={pinned} onCheckedChange={setPinned} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Important (bypass throttling)</span>
          <Switch checked={important} onCheckedChange={setImportant} />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="button" variant="outline" className="gap-1.5" disabled={saving} onClick={() => void save(false)}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save {scheduledAt ? "schedule" : "draft"}
        </Button>
        <Button type="button" className="gap-1.5" disabled={saving} onClick={() => void save(true)}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Publish now
        </Button>
      </div>
    </div>
  );
}
