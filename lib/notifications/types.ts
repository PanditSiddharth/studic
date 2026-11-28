import type {
  NotificationCategory,
  NotificationDestination,
  NotificationPriority,
} from "@/modals/notification.model";

export type NotificationView = {
  _id: string;
  kind: "campaign" | "chat" | "system";
  category: NotificationCategory;
  title: string;
  body: string;
  thumbnail?: string;
  url?: string;
  destinationType: NotificationDestination;
  priority: NotificationPriority;
  count: number;
  lastEventAt: string;
  deliveredAt: string;
  readAt?: string | null;
  clickedAt?: string | null;
  createdAt: string;
  meta?: Record<string, unknown>;
};

export type NotificationPage = {
  items: NotificationView[];
  nextCursor: string | null;
  unreadCount: number;
};

export type NotificationPreferenceView = {
  inApp: boolean;
  push: boolean;
  email: boolean;
  categories: Record<NotificationCategory, boolean>;
  quietHours: { enabled: boolean; start: string; end: string; timezone: string };
  chat: {
    notificationsEnabled: boolean;
    pushEnabled: boolean;
    inAppEnabled: boolean;
    soundEnabled: boolean;
    previewEnabled: boolean;
  };
  readReceipts: boolean;
  showLastSeen: boolean;
};

export type PushDeviceView = {
  _id: string;
  endpoint: string;
  deviceId: string;
  platform: string;
  userAgent: string;
  enabled: boolean;
  lastSeenAt?: string;
  createdAt?: string;
};

export type ChatPreferenceView = {
  mutedUntil: string | null;
  pushEnabled: boolean | null;
  inAppEnabled: boolean;
  previewEnabled: boolean;
};

export const NOTIFICATION_CATEGORY_META: Record<
  NotificationCategory,
  { label: string; description: string; tone: string }
> = {
  course: {
    label: "Courses",
    description: "New courses, lessons, announcements and course updates.",
    tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  product: {
    label: "Products",
    description: "New notes, study material and product updates.",
    tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  announcement: {
    label: "Announcements",
    description: "Platform news, maintenance and important StudIC updates.",
    tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  chat: {
    label: "Chats",
    description: "New messages and replies from your conversations.",
    tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  account: {
    label: "Account",
    description: "Security alerts and important account activity.",
    tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
};
