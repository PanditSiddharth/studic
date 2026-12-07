import { Suspense } from "react";
import ChatWorkspace from "@/components/chat/chat-workspace";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  path: "/chat",
  title: "Chats",
  description: "Message learners, mentors and groups on Studic.",
  noindex: true,
});

export default function ChatPage() {
  return (
    <main className="fixed inset-x-0 bottom-0 top-16 z-10 overflow-hidden bg-muted/20">
      <Suspense fallback={<div className="h-full w-full animate-pulse bg-muted/20" />}>
        <ChatWorkspace />
      </Suspense>
    </main>
  );
}
