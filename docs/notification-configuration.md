# Notification Configuration

Phase 4 creates notification outbox rows in `notifications`. It does not include a production Telegram retry worker.

## Environment Variables

Server-only:

- `NOTIFICATION_MAX_ATTEMPTS`
- `NOTIFICATION_RETRY_DELAY_SECONDS`
- `TELEGRAM_SALES_NOTIFICATION_CHAT_IDS`
- `TELEGRAM_TECHNICAL_NOTIFICATION_CHAT_IDS`
- `TELEGRAM_SUPPORT_NOTIFICATION_CHAT_IDS`
- `DEFAULT_NOTIFICATION_CHAT_IDS`

Do not expose these through `VITE_` variables.

## Outbox Fields

The Phase 4 migration adds:

- `status`: `pending`, `sent`, or `failed`
- `attempts`
- `next_attempt_at`
- `last_error`

Request and enquiry creation succeeds when the outbox row is created. Later delivery failure must not delete the saved request.

## Routing Intent

Sales/order requests should route to sales recipients. Quantity-help enquiries should route to technical recipients. General support can use support or default recipients when configured.

## Logging

Notification errors must not log bot tokens, bearer tokens, raw Telegram `initData`, full telephone numbers, full addresses, or customer notes.

## Deferred

A sender worker should be added after staff/operations configuration is approved. It should escape Telegram message formatting, increment attempts on failure, mark sent notifications as sent once, and skip already-sent rows.
