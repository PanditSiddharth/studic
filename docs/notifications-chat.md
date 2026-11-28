# Notifications & Chat

This document covers the production notification system and the upgraded chat experience in StudIC.

## Architecture

| Layer | Location | Responsibility |
| --- | --- | --- |
| Campaigns | `modals/notification.model.ts` | Admin-authored notifications, delivery rows, global settings |
| Preferences | `modals/notification-preference.model.ts` | Per-user channels/categories/quiet hours, push devices, follows |
| Durable jobs | `modals/notification-job.model.ts` | Atomic job claims, retries, TTL presence |
| Conversation overrides | `modals/chat-preference.model.ts` | Mute/notification overrides per chat |
| Policy | `lib/notifications/policy.ts` | Quiet hours, URL validation, delivery decisions, chat grouping |
| Settings | `lib/notifications/settings.ts` | Defaults and normalization for user + global settings |
| Audience | `lib/notifications/audience.ts` | Indexed audience queries with `_id` cursor batching |
| Service | `lib/notifications/service.ts` | Grouped chat notification merge logic |
| Push | `lib/notifications/push.ts` | VAPID configuration, bounded fanout, expired subscription cleanup |
| Jobs | `lib/notifications/jobs.ts` | Campaign fanout, push delivery, retries, cleanup |
| User actions | `server-functions/notifications.ts` | Inbox, read/delete/clear, preferences, follows, presence |
| Admin actions | `server-functions/notification-admin.ts` | Campaign CRUD, audience preview, settings, worker health |
| Chat actions | `server-functions/chat.ts` | Messages, replies, pagination, presence, notifications |
| Realtime | `app/api/notifications/stream/route.ts`, `app/api/chat/[chatId]/stream/route.ts` | Authenticated SSE, server-side DB polling |
| Worker | `app/api/cron/notifications/route.ts` | Durable job processing |
| Service worker | `public/sw.js` | Web Push display and click routing |

### Delivery states

Every user notification keeps separate `deliveredAt`, `readAt` and `clickedAt` timestamps. `pushStatus` tracks the push channel independently. `inAppVisible` allows a notification to be pushed without appearing in the inbox.

### Throttling and deduplication

- Campaign rows use a unique `{ user, dedupeKey }` index, so re-running a fanout never duplicates an inbox entry.
- Chat rows use `dedupeKey = chat:<chatId>` and increment `count` instead of creating one row per message.
- Push delivery is skipped during quiet hours, inside the per-user cooldown, above the hourly cap, for muted conversations and for users actively viewing the conversation.
- `important` campaigns bypass quiet hours and cooldowns; they still respect explicit channel/category preferences.

### Realtime

Both SSE endpoints authenticate with NextAuth on every connection. The server polls MongoDB with a bounded loop and sends only changed rows. Clients reconnect with exponential backoff and immediately fall back to polling, so the system works on Vercel serverless and on a VPS without Redis or a paid realtime provider.

## Environment variables

```bash
# Existing
URI=mongodb+srv://...
NEXTAUTH_SECRET=...
NEXTAUTH_URL=https://studic.in
NEXT_PUBLIC_DOMAIN=https://studic.in

# Web Push
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:support@studic.in

# Worker (recommended)
CRON_SECRET=...

# Optional tuning
REALTIME_POLL_MS=4000
CHAT_REALTIME_POLL_MS=2500
REALTIME_STREAM_SECONDS=45
```

## VAPID setup

1. Generate keys once:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Put the public key in `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and the private key in `VAPID_PRIVATE_KEY`.
3. Set `VAPID_SUBJECT` to a contact address (`mailto:` or an HTTPS URL).
4. Redeploy. `GET /api/push/public-key` exposes only the public key.
5. Open **Settings → Notifications** and click **Enable browser notifications** to register a device.

If VAPID keys are missing, the site still works. In-app notifications continue and push controls explain that browser notifications are not configured.

## Cron and background jobs

`vercel.json` schedules (Vercel Hobby plan allows only daily cron, so the
in-file schedule is daily):

```json
{ "path": "/api/cron/notifications", "schedule": "0 0 * * *" }
```

For more frequent processing on the Hobby plan, call the endpoint from an
external cron service (cron-job.org, GitHub Actions, a VPS crontab, etc.):

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://studic.in/api/cron/notifications
```

Upgrade to Vercel Pro to use `*/5 * * * *` directly.

The worker claims one job at a time with `findOneAndUpdate`, uses a 45-second time budget, retries with exponential backoff and recovers stale locks after five minutes.

On a VPS, call the endpoint from cron/systemd:

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://studic.in/api/cron/notifications
```

Admin **Notifications → Overview → Run worker now** triggers the same processor manually.

## Database indexes

The models create these indexes automatically on first use:

- `UserNotification`: `{ user, dedupeKey }` unique, `{ user, readAt, createdOn }`, `{ user, inAppVisible, readAt, createdOn }`, `{ user, groupKey, lastEventAt }`, TTL on `expiresAt`.
- `Notification`: `{ status, scheduledAt }`, `{ status, createdOn }`, sparse unique `dedupeKey`.
- `NotificationJob`: `{ status, runAt }`, sparse unique `dedupeKey`.
- `PushSubscription`: unique `endpoint`, `{ user, enabled }`.
- `NotificationFollow`: unique `{ user, type, targetId }`.
- `Presence`: TTL `lastSeenAt` (5 minutes).
- `Message`: `{ chat, createdOn }`, `{ chat, _id }`.

Existing deployments should let Mongoose build the new indexes on startup. For very large collections, build indexes during a maintenance window.

## Admin usage

1. Go to **Admin → Notifications**.
2. **New campaign**: title, message, category, priority, thumbnail, destination, audience, channels, schedule/expiry, pinned/important.
3. **Preview audience** shows the recipient count before publishing.
4. **Save draft** stores it; **Save schedule** queues it for the chosen time; **Publish now** starts fanout.
5. Campaign actions: publish, pause, resume, cancel, duplicate, delete.
6. **Settings** controls global push switches, category availability, quiet hours default, cooldown, hourly caps, batch size, retry count and inbox expiry.
7. **Delivery worker** shows pending/processing/failed/done jobs and recent provider failures.

Deleting a campaign that already delivered notifications is blocked until it is cancelled; delivered rows remain in user inboxes.

## Chat features

- Reply via right-click (desktop), swipe right (mobile) or long-press.
- Reply snapshots store sender, short preview and attachment kind, never a full message copy.
- Clicking a reply scrolls to and highlights the original; missing originals show a clear message.
- Date separators, delivery/read receipts, unread divider, scroll-to-latest, older-message pagination and optimistic send with retry.
- Per-conversation mute, push, in-app and preview controls from the bell button in the chat header.
- Global chat controls at **Settings → Chat**.
- Grouped alerts: “X sent N new messages”, suppressed while the conversation is open.
- Presence uses a TTL collection; last seen and read receipts respect user privacy settings.

## Security notes

- Every server action resolves the session and verifies ownership/participant access.
- Notification destinations are restricted to same-site paths or approved StudIC HTTPS hosts; `/api/*` and `/admin*` are rejected.
- Push endpoints and keys are validated before storage; expired endpoints are removed on 404/410.
- Campaign creation, inbox reads/writes, preferences, follows and presence are rate limited.
- The cron endpoint requires `CRON_SECRET` or a genuine Vercel cron request.

## Testing

```bash
npm run test      # policy unit tests
npm run type      # TypeScript
npm run lint      # ESLint
npm run build     # production build
```
