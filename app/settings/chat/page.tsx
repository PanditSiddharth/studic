import ChatSettingsPage from "@/components/settings/chat-settings-page";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  path: "/settings/chat",
  title: "Chat settings",
  description: "Control chat notifications, read receipts, last seen and muted conversations on StudIC.",
  noindex: true,
});

export default function ChatSettingsRoute() {
  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background">
      <ChatSettingsPage />
    </main>
  );
}
