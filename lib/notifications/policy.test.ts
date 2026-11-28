import { describe, expect, it } from "vitest";
import {
  buildChatNotification,
  chatPushBucket,
  decodeCursor,
  encodeCursor,
  evaluateDelivery,
  isQuietHours,
  relativeTime,
  safeNotificationUrl,
  type DeliveryInput,
} from "./policy";

const baseUser: DeliveryInput["user"] = {
  inApp: true,
  push: true,
  email: false,
  categories: { course: true, product: true, announcement: true, chat: true, account: true },
  quietHours: { enabled: false, start: "22:00", end: "07:00", timezone: "Asia/Kolkata" },
  chat: { inAppEnabled: true, pushEnabled: true },
};

const baseGlobal: DeliveryInput["global"] = {
  pushEnabled: true,
  chatPushEnabled: true,
  categoryEnabled: { course: true, product: true, announcement: true, chat: true, account: true },
  quietHoursDefault: { enabled: false, start: "22:00", end: "07:00", timezone: "Asia/Kolkata" },
};

const input = (overrides: Partial<DeliveryInput> = {}): DeliveryInput => ({
  category: "course",
  requested: { inApp: true, push: true, email: false },
  user: baseUser,
  global: baseGlobal,
  now: new Date("2026-01-01T12:00:00Z"),
  ...overrides,
});

describe("safeNotificationUrl", () => {
  it("allows same-site paths", () => {
    expect(safeNotificationUrl("/courses/react")).toBe("/courses/react");
    expect(safeNotificationUrl("/notifications")).toBe("/notifications");
  });

  it("blocks open redirects and dangerous protocols", () => {
    expect(safeNotificationUrl("//evil.example")).toBe("/notifications");
    expect(safeNotificationUrl("javascript:alert(1)")).toBe("/notifications");
    expect(safeNotificationUrl("data:text/html,hi")).toBe("/notifications");
    expect(safeNotificationUrl("https://evil.example/path")).toBe("/notifications");
    expect(safeNotificationUrl("/api/private")).toBe("/notifications");
    expect(safeNotificationUrl("/admin/users")).toBe("/notifications");
  });

  it("normalizes known HTTPS hosts to local paths", () => {
    expect(safeNotificationUrl("https://studic.in/courses?q=react")).toBe("/courses?q=react");
    expect(safeNotificationUrl("https://www.studic.in/blogs")).toBe("/blogs");
  });
});

describe("quiet hours", () => {
  it("handles windows that wrap midnight", () => {
    const quiet = { enabled: true, start: "22:00", end: "07:00", timezone: "Asia/Kolkata" };
    expect(isQuietHours(new Date("2026-01-01T17:00:00Z"), quiet)).toBe(true); // 22:30 IST
    expect(isQuietHours(new Date("2026-01-01T20:00:00Z"), quiet)).toBe(true); // 01:30 IST
    expect(isQuietHours(new Date("2026-01-01T04:00:00Z"), quiet)).toBe(false); // 09:30 IST
  });

  it("handles daytime windows", () => {
    const quiet = { enabled: true, start: "09:00", end: "17:00", timezone: "UTC" };
    expect(isQuietHours(new Date("2026-01-01T10:00:00Z"), quiet)).toBe(true);
    expect(isQuietHours(new Date("2026-01-01T18:00:00Z"), quiet)).toBe(false);
  });

  it("is disabled by default", () => {
    expect(isQuietHours(new Date("2026-01-01T23:00:00Z"), null)).toBe(false);
    expect(isQuietHours(new Date("2026-01-01T23:00:00Z"), { enabled: false })).toBe(false);
  });
});

describe("evaluateDelivery", () => {
  it("delivers on both requested channels when allowed", () => {
    const decision = evaluateDelivery(input());
    expect(decision).toMatchObject({ inApp: true, push: true, reason: "ok" });
  });

  it("respects disabled categories", () => {
    const decision = evaluateDelivery(
      input({ user: { ...baseUser, categories: { ...baseUser.categories, course: false } } })
    );
    expect(decision).toMatchObject({ inApp: false, push: false, reason: "category-disabled" });
  });

  it("keeps in-app but suppresses push during quiet hours", () => {
    const decision = evaluateDelivery(
      input({
        user: { ...baseUser, quietHours: { enabled: true, start: "22:00", end: "07:00", timezone: "Asia/Kolkata" } },
        now: new Date("2026-01-01T17:00:00Z"),
      })
    );
    expect(decision).toMatchObject({ inApp: true, push: false, reason: "quiet-hours" });
  });

  it("suppresses chat push while the conversation is active", () => {
    const decision = evaluateDelivery(
      input({ category: "chat", isChat: true, activeConversation: true })
    );
    expect(decision).toMatchObject({ inApp: true, push: false, reason: "active-conversation" });
  });

  it("respects chat mutes unless an emergency override is set", () => {
    expect(evaluateDelivery(input({ category: "chat", isChat: true, muted: true }))).toMatchObject({
      inApp: false,
      push: false,
      reason: "muted",
    });
    expect(
      evaluateDelivery(input({ category: "chat", isChat: true, muted: true, isEmergency: true }))
    ).toMatchObject({ inApp: true, push: true });
  });

  it("applies per-user cooldowns to push only", () => {
    const decision = evaluateDelivery(
      input({
        lastGroupDeliveryAt: new Date("2026-01-01T11:30:00Z"),
        cooldownMinutes: 120,
      })
    );
    expect(decision).toMatchObject({ inApp: true, push: false, reason: "cooldown" });
  });

  it("rate limits push after the hourly cap", () => {
    const decision = evaluateDelivery(
      input({ deliveriesLastHour: 20, maxPerHour: 20 })
    );
    expect(decision).toMatchObject({ inApp: true, push: false, reason: "rate-limited" });
  });

  it("stops chat notifications when the user disabled them", () => {
    const decision = evaluateDelivery(
      input({
        category: "chat",
        isChat: true,
        user: { ...baseUser, chat: { inAppEnabled: false, pushEnabled: false } },
      })
    );
    expect(decision).toMatchObject({ inApp: false, push: false, reason: "chat-disabled" });
  });
});

describe("chat grouping", () => {
  it("builds grouped titles and hides previews when disabled", () => {
    expect(buildChatNotification({ senderName: "Aarav", count: 3, preview: "Hello" })).toEqual({
      title: "Aarav sent 3 new messages",
      body: "Hello",
    });
    expect(buildChatNotification({ senderName: "Aarav", count: 1, preview: "Hello" }).title).toBe(
      "Aarav sent you a message"
    );
    expect(
      buildChatNotification({ senderName: "Aarav", count: 2, preview: "Secret", previewEnabled: false }).body
    ).toBe("Open the conversation to read 2 new messages.");
  });

  it("uses stable batching buckets", () => {
    const now = new Date("2026-01-01T12:00:00Z");
    expect(chatPushBucket(now, 120)).toBe(chatPushBucket(new Date(now.getTime() + 30_000), 120));
    expect(chatPushBucket(now, 120)).not.toBe(chatPushBucket(new Date(now.getTime() + 130_000), 120));
  });
});

describe("cursor helpers", () => {
  it("round-trips ObjectId cursors", () => {
    const id = "507f1f77bcf86cd799439011";
    expect(decodeCursor(encodeCursor(id))).toBe(id);
  });

  it("rejects malformed cursors", () => {
    expect(decodeCursor("not-a-cursor")).toBeNull();
    expect(decodeCursor(encodeCursor("abc"))).toBeNull();
    expect(decodeCursor(null)).toBeNull();
  });
});

describe("relativeTime", () => {
  it("formats recent timestamps", () => {
    const now = new Date("2026-01-01T12:00:00Z");
    expect(relativeTime(new Date(now.getTime() - 20_000), now)).toBe("Just now");
    expect(relativeTime(new Date(now.getTime() - 5 * 60_000), now)).toBe("5m ago");
    expect(relativeTime(new Date(now.getTime() - 3 * 3_600_000), now)).toBe("3h ago");
    expect(relativeTime(new Date(now.getTime() - 2 * 86_400_000), now)).toBe("2d ago");
  });
});
