import type { NotificationView } from "./types";

export const mapNotification = (row: any): NotificationView => ({
  _id: String(row._id),
  kind: row.kind || "campaign",
  category: row.category,
  title: String(row.title || ""),
  body: String(row.body || ""),
  thumbnail: row.thumbnail || "",
  url: row.url || "",
  destinationType: row.destinationType || "none",
  priority: row.priority || "normal",
  count: Number(row.count || 1),
  lastEventAt: new Date(row.lastEventAt || row.createdOn || Date.now()).toISOString(),
  deliveredAt: new Date(row.deliveredAt || row.createdOn || Date.now()).toISOString(),
  readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
  clickedAt: row.clickedAt ? new Date(row.clickedAt).toISOString() : null,
  createdAt: new Date(row.createdOn || row.deliveredAt || Date.now()).toISOString(),
  meta: row.meta || {},
});
