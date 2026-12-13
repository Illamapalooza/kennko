# Kennko Cafe Order Activity Log & Private Barista Chat — Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-12-kennko-cafe-activity-log-and-barista-chat-design.md`
**Date:** 2026-12-12
**Status:** Ready for execution (after spec approval)

---

## Execution Order

Deliver in 5 clean, independently testable phases so the **Order Activity Log** can ship first if desired, followed by **Private Barista Chat** across API → Web → POS → Admin:

1. **Phase 1 — Shared Types & Order Activity Log (API + `/cafe`)**
2. **Phase 2 — Database Migration & Chat API (`apps/api`)**
3. **Phase 3 — Customer Chat Drawer on `/cafe` & `/order` (`apps/web`)**
4. **Phase 4 — Barista Chat Tab on POS Tablet (`apps/pos`)**
5. **Phase 5 — Staff Chat Inbox in Admin (`apps/web/app/admin/chat`) & Full Verification**

---

## Phase 1: Order Activity Log (`packages/core`, `apps/api`, `apps/web`)

### 1.1 Shared types (`packages/core`)
- Export `PublicWallActivityItem` and `barBusy?: boolean` on `ShopStatus` (in `packages/core/src/shop.ts` or equivalent).
- Keep all types declared with `type` (never `interface`).

### 1.2 Wall API (`apps/api/src/wall/read.ts`)
- Add `activity: PublicWallActivityItem[]` and `barBusy: boolean` to `PublicWallSnapshot`.
- Query today's (`Asia/Manila` midnight boundary) paid / online-cash-pickup orders where `prep_status <> 'cancelled'`, `order by created_at desc limit 20`.
- Reuse `order_lines` lookup (deduplicate order IDs with active wall rows so only one `order_lines` query runs).
- Return `activity: []` when `openNow === false`.
- **Tests:** Add `apps/api/test/wall-activity.test.ts` covering:
  - Caps at 20, ordered newest-first.
  - Excludes cancelled orders and unpaid delivery orders.
  - Contains zero PII (`name`, `email`, `phone`, `address`, `total`).
  - Returns `[]` when shop is closed.

### 1.3 `/cafe` Activity Log UI (`apps/web`)
- Create `apps/web/components/cafe/OrderActivityLog.tsx` (compact white card, `#0055FF` header, `#FFB830` status accents, relative time formatter in pure helper).
- Wire into `apps/web/components/cafe/LiveCafeWall.tsx` below the pixel scene, using `snap.activity` (and derived from `simSnap.orders` in simulation mode).
- Update `apps/web/app/cafe/cafe.css` for responsive mobile + desktop layout.
- Update `apps/web/app/cafe/page.tsx` fallback `loadInitialWall()` shape to include `activity: []` and `barBusy: false`.

---

## Phase 2: Database Migration & Chat API (`apps/api`)

### 2.1 Migration (`apps/api/supabase/migrations/0036_barista_chat.sql`)
- Add `bar_busy boolean not null default false` to `shop_settings`.
- Create `chat_threads` and `chat_messages` tables with indexes and RLS enabled (matching spec).
- Update `apps/api/src/shop/status.ts` to read/update `barBusy`.

### 2.2 Chat domain module (`apps/api/src/chat/`)
- `apps/api/src/chat/types.ts` — shared request/response types (`ChatThreadSummary`, `ChatMessage`, `CustomerChatSnapshot`).
- `apps/api/src/chat/service.ts` — pure SQL functions:
  - `getCustomerChat(sql, userId, now, after?)`
  - `sendCustomerMessage(sql, userId, body, now)` (checks `openNow`, upserts thread, reopens if resolved, looks up customer display name)
  - `markCustomerRead(sql, userId, now)`
  - `listStaffThreads(sql, statusFilter, now)` (enriches each thread with customer display name + latest active order today if any + `unread` boolean)
  - `getStaffThreadMessages(sql, threadId, now)` (marks `last_staff_read_at = now`)
  - `sendStaffMessage(sql, threadId, { body, senderName, staffId? }, now)`
  - `setThreadStatus(sql, threadId, status, now)`
  - `setBarBusy(sql, barBusy, now)`

### 2.3 Chat routes (`apps/api/src/routes/chat.ts`)
- Mount in `apps/api/src/create-app.ts`:
  - Customer routes under `/v1/me/chat` with `requireUser` + per-user rate limit on `POST /messages`.
  - Staff routes under `/v1/chat` with `requireStaff`.
  - POS device routes under `/v1/sync/chat` with `requireDevice`.
- **Tests:** Add `apps/api/test/chat.test.ts` (PGlite) covering auth isolation, closed-shop `409`, rate limit `429`, reopen-on-customer-reply, unread calculation, staff/device replies, and `barBusy` toggle.

---

## Phase 3: Customer Chat Drawer on `/cafe` & `/order` (`apps/web`)

### 3.1 Next.js proxy routes (`apps/web/app/api/chat/`)
- `apps/web/app/api/chat/route.ts` — `GET` proxies to `GET /v1/me/chat` via `userFetch` (returns `401` cleanly when `NotSignedInError`).
- `apps/web/app/api/chat/messages/route.ts` — `POST` proxies to `POST /v1/me/chat/messages` via `userFetch`.
- `apps/web/app/api/chat/read/route.ts` — `POST` proxies to `POST /v1/me/chat/read` via `userFetch`.

### 3.2 Reusable Chat Widget (`apps/web/components/chat/`)
- `BaristaChatWidget.tsx` + `barista-chat.css`:
  - Floating `"Ask Barista"` button (electric blue `#0055FF`, white label, amber unread dot).
  - If `signedIn === false`: opens a compact sign-in prompt linking to `/account?next=<currentPath>`.
  - If `signedIn === true`: opens slide-up/side drawer with shop status banner (`openNow`, `barBusy`), scrollable message bubbles, and plain-text composer (500 char limit, optimistic append + error rollback).
  - Polling: 3s while open, 20s while closed (paused when `document.hidden`).
- Mount `<BaristaChatWidget signedIn={...} place="cafe" />` in `apps/web/app/cafe/page.tsx`.
- Mount `<BaristaChatWidget signedIn={Boolean(customer)} place="order" />` in `apps/web/app/order/page.tsx` (positioned so it never overlaps the mobile cart bar).

---

## Phase 4: Barista Chat Tab on POS Tablet (`apps/pos`)

### 4.1 Till cloud bridge (`apps/pos/till/`)
- Extend `apps/pos/till/kennko-api.ts` with device-authenticated chat calls:
  - `listChatThreads(status)`
  - `getChatMessages(threadId)`
  - `sendChatMessage(threadId, body, senderName)`
  - `setChatThreadStatus(threadId, status)`
  - `setChatBarBusy(barBusy)`
- Wire local till endpoints in `apps/pos/till/till.ts`:
  - `GET /api/chat/threads`
  - `GET /api/chat/threads/:id/messages`
  - `POST /api/chat/threads/:id/messages`
  - `POST /api/chat/threads/:id/status`
  - `POST /api/chat/busy`
  - Return graceful `{ offline: true }` / `503` when unpaired or offline so the UI degrades cleanly.

### 4.2 POS UI (`apps/pos/src/`)
- Add chat methods to `apps/pos/src/api.ts`.
- Create `apps/pos/src/chatAlerts.ts` (tracks last-seen customer message IDs so `playChime()` fires exactly once per new incoming customer message).
- Create `apps/pos/src/screens/Chat.tsx`:
  - Split-pane thread list + active conversation.
  - **"Bar is busy"** toggle in header.
  - **Open / Resolved** filter pills.
  - Customer active-order context pill (`W14 · Preparing`).
  - **1-tap quick-reply chips** + text composer (auto-fills `senderName` from active barista session `who?.name` or `'Kennko Barista'`).
- Add `Chat` tab (with unread badge) and background 5s poll in `apps/pos/src/App.tsx`.
- **Tests:** Add `apps/pos/test/chatAlerts.test.ts` verifying chime deduplication.

---

## Phase 5: Admin Mirror & Verification

### 5.1 Admin Chat Inbox (`apps/web/app/admin/chat/`)
- Create `apps/web/app/admin/chat/page.tsx` + client inbox component reusing `staffFetch` via Server Actions or admin API routes.
- Add `Chat` item with unread badge to `apps/web/components/admin/AdminNav.tsx` and load unread count (fail-soft) in `apps/web/app/admin/layout.tsx`.

### 5.2 Final Verification
- Run `npm test` and `npm run typecheck` from repo root.
- Manual end-to-end check:
  1. Place a test order → verify it appears in `/cafe` Order Activity Log with no PII/prices.
  2. Open `/cafe` and `/order` signed-out → verify chat button prompts sign-in.
  3. Sign in → send a message → verify POS tablet badges + chimes within 5s.
  4. Toggle **"Bar is busy"** on POS → verify amber banner appears in customer drawer.
  5. Reply with 1-tap quick reply from POS → verify customer receives it within 3s and `/admin/chat` mirrors it.
  6. Mark shop closed → verify customer chat locks to read-only offline state.
- Reminder before production rollout: apply migration `0036_barista_chat.sql` to Supabase (only when Julius explicitly asks), push `main` for Vercel (`apps/api` + `apps/web`), and rebuild/install `apps/pos` APK on the Samsung tablet (`192.168.1.50`).
