import type { ChatMessage, ChatReplyRef, ChatUser } from "@/modals/chat.model";

export const idOf = (value: any) => String(value?._id ?? value ?? "");

export const toChatUserPayload = (user: any): ChatUser => ({
  _id: idOf(user),
  name: user?.name || "Member",
  username: user?.username || undefined,
  image: user?.image || "",
  role: user?.role || "student",
});

export const toChatReplyPayload = (reply: any): ChatReplyRef | undefined => {
  if (!reply?.messageId) return undefined;
  return {
    messageId: idOf(reply.messageId),
    senderId: idOf(reply.senderId),
    senderName: String(reply.senderName || "Member"),
    preview: String(reply.preview || ""),
    attachmentKind: reply.attachmentKind || undefined,
  };
};

export const toChatMessagePayload = (message: any): ChatMessage => ({
  _id: idOf(message?._id),
  text: String(message?.text || ""),
  sender: toChatUserPayload(message?.sender),
  createdAt: message?.createdOn || message?.createdAt || new Date().toISOString(),
  attachment: message?.attachment
    ? {
        url: String(message.attachment.url),
        name: String(message.attachment.name),
        mimeType: String(message.attachment.mimeType),
        kind: message.attachment.kind,
        expiresAt: message.attachment.expiresAt || null,
      }
    : undefined,
  replyTo: toChatReplyPayload(message?.replyTo),
});
