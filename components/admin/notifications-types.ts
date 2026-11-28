export type NotificationAdminOptions = {
  courses: Array<{ _id: string; title: string; slug: string; status?: string }>;
  products: Array<{ _id: string; title: string; slug: string; status?: string }>;
  categories: string[];
  users: Array<{ _id: string; name: string; email: string }>;
};

export type CampaignView = {
  _id: string;
  title: string;
  body: string;
  category: string;
  priority: string;
  thumbnail: string;
  destinationType: string;
  destinationUrl: string;
  entityId: string;
  audience: {
    type: string;
    courseId: string;
    productId: string;
    category: string;
    userIds: string[];
  };
  channels: { inApp: boolean; push: boolean; email: boolean };
  status: string;
  scheduledAt: string | null;
  expiresAt: string | null;
  pinned: boolean;
  important: boolean;
  enabled: boolean;
  stats: {
    targeted: number;
    delivered: number;
    read: number;
    clicked: number;
    pushSent: number;
    pushFailed: number;
  };
  publishedAt: string | null;
  completedAt: string | null;
  lastError: string;
  createdAt: string | null;
  updatedAt: string | null;
};
