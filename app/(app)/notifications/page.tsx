import NotificationsPage from "@/components/notifications/notifications-page";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  path: "/notifications",
  title: "Notifications",
  description: "Course updates, study material, announcements and chat alerts in one inbox.",
  noindex: true,
});

export default function NotificationsRoute() {
  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background">
      <NotificationsPage />
    </main>
  );
}
