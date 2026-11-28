import NotificationSettingsPage from "@/components/settings/notification-settings-page";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  path: "/settings/notifications",
  title: "Notification settings",
  description: "Manage StudIC notification channels, categories, quiet hours and browser push devices.",
  noindex: true,
});

export default function NotificationSettingsRoute() {
  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background">
      <NotificationSettingsPage />
    </main>
  );
}
