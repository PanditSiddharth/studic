# StudIC Notifications & Chat — Technical Plan

This plan is based on the existing codebase (Next.js 16 App Router, MongoDB/Mongoose,
NextAuth v5 JWT sessions, server actions, Radix UI, existing `Chat`/`Message`/`ChatRead`
models and admin panel).

## Existing architecture we reuse

- Authentication: `auth()` / `getSessionUser()` from `server-functions/user.ts`.
- Database: `connectDB()` with a cached Mongoose connection.
- Models: `User`, `Course`, `Product`, `Enrollment`, `Order`, `Chat`, `Message`, `ChatRead`.
- UI: Tailwind tokens, Radix primitives, `components/ui/*`, `react-toastify`.
- Admin auth: `proxy.ts` route guard + server-side role checks in every action.
- Background precedent: Vercel cron (`/api/cron/cleanup-chat-media`) and durable
  `RateLimit` documents. No in-memory queues.

## Delivery model (serverless-safe)

1. **Durable state** lives in MongoDB: campaigns (`Notification`), per-user deliveries
   (`UserNotification`), push subscriptions, preferences, jobs and presence.
2. **Fanout** is a database-backed job (`NotificationJob`) claimed atomically with
   `findOneAndUpdate`. Jobs are idempotent (unique `dedupeKey`, unique
   `{user,dedupeKey}` index, cursor-based recipient batches).
3. **Realtime** uses authenticated Server-Sent Events (`/api/notifications/stream`,
   `/api/chat/[chatId]/stream`) that poll the durable store server-side. SSE is
   provider-independent, works on Vercel Fluid Compute and a VPS, and the client
   falls back to adaptive polling with exponential backoff.
4. **Push** uses standards-based Web Push (VAPID + `web-push`). Subscriptions are
   per-device rows. The client only asks for permission after an explicit click.
5. **Chat notifications** are grouped per conversation (`dedupeKey = chat:<id>`),
   suppressed for muted conversations and for recipients actively viewing the
   conversation (shared `Presence` document, TTL-expired). Large community groups
   do not fan out per-message push notifications.

## Data model additions

- `Notification` — campaign content, targeting, status, channels, stats.
- `UserNotification` — per-user delivery/read/click state; unique per user+dedupe key.
- `NotificationPreference` — global per-user category/channel/quiet-hour/chat prefs.
- `PushSubscription` — one row per browser/device endpoint.
- `NotificationDelivery` — bounded delivery-attempt log.
- `NotificationSettings` — admin-controlled global policy (cooldowns, batch size…).
- `NotificationFollow` — course/category/product following (unique records).
- `NotificationJob` — durable outbox/queue.
- `Presence` — TTL presence + active conversation marker.
- `ConversationPreference` — per-conversation mute/push/preview overrides.

`Message` gains a small `replyTo` snapshot (id, sender, short preview) — a reference,
not a duplicate of the original message.

## Phases

1. Foundation: models, policy helpers, notification service, user APIs, bell + page,
   preferences UI.
2. Delivery: SSE, Web Push, service worker, jobs, cooldown/dedupe, cron.
3. Admin: dashboard, campaign create/edit/preview, targeting, scheduling, global settings.
4. Chat: reply/swipe, reply previews, pagination, read receipts, unread divider,
   optimistic sending, context menu, chat settings, grouped notifications.
5. Hardening: tests for policy/URL/grouping, typecheck, lint, production build.

## Non-goals / documented limits

- No third-party realtime provider; SSE frequency is configurable and can be disabled.
- Email notification delivery is exposed as a preference but no new email pipeline is
  added; existing transactional email remains untouched.
- Community-wide chat (`all-site-users`) intentionally avoids per-user fanout.
