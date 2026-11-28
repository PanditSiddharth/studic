import type { Metadata } from "next";
import NotificationsDashboard from "@/components/admin/notifications-dashboard";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Create and manage StudIC notification campaigns, audiences and delivery settings.",
  robots: { index: false, follow: false },
};

export default function AdminNotificationsPage() {
  return <NotificationsDashboard />;
}
