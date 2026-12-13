# Kennko Cafe Order Activity Log & Private Barista Chat — Design

**Date:** 2026-12-12
**Status:** Draft for approval
**Builds on:** `2026-11-16-kennko-cat-cafe-wall-design.md`, `2026-11-20-kennko-backend-design.md`, `2026-11-20-kennko-accounts-loyalty-cats-design.md`

---

## Intent

Two complementary upgrades to Kennko's customer experience:

1. **Live Order Activity Log on `/cafe`:** Give website visitors a read-only, privacy-safe history of today's recent orders moving through the shop (beyond just the active queue) so `/cafe` always feels alive and shows what people are drinking right now.
2. **Private 1-on-1 Barista Chat on `/cafe` and `/order`:** Let signed-in, authenticated customers message the active baristas directly — routed straight to the **POS tablet (`apps/pos`)** and mirrored in **`/admin`** — eliminating the current bottleneck where owners have to manually forward Facebook/Instagram Messenger inquiries to whichever barista is on shift.

---

## Goals

1. **Zero middleman for bar inquiries:** Questions like *"available pa oat milk?"*, *"pwede less ice?"*, or *"status of #14?"* land directly on the counter POS tablet with a subtle chime and unread badge.
2. **Private by default:** Every chat thread is strictly 1-on-1 between one authenticated customer and Kennko staff. No customer can see another customer's messages, order details, or personal info.
3. **Barista-friendly under rush conditions:** 1-tap quick-reply chips on the POS tablet, automatic customer context (name + latest active order `#`), auto-offline when the shop is closed, and a manual **"Bar is busy"** toggle so customers get honest wait expectations.
4. **Always-alive `/cafe` page:** Today's order activity log fills `/cafe` with real shop momentum without needing customer-to-customer chatter or moderation.
5. **Strict privacy on public feeds:** The public `/cafe` order activity log never exposes customer real names, emails, phone numbers, delivery addresses, or peso totals.
6. **Zero new infrastructure:** Built entirely on the existing Hono API (`apps/api`), Supabase Postgres, Next.js proxy routes (`apps/web`), and POS till bridge (`apps/pos/till`).

## Non-goals (v1)

- Public customer-to-customer chatroom or `@mention` lounge.
- Guest / unauthenticated chat (visitors who are not signed in see a prompt to sign in).
- Mirroring chat messages onto the physical projector wall (`apps/wall-app` / `wall/`).
- Image/file uploads, voice notes, or typing indicators in chat.
- Replacing Facebook/Instagram Messenger for marketing or unauthenticated inquiries.

## Anti-goals

- **Slowing down the till.** Chat lives in its own POS tab with a non-blocking badge; it never steals focus or interrupts ringing up a sale.
- **Leaking daily sales totals.** The public order activity log is capped to today's last **20** orders (with no prices) so competitors cannot read full daily volume or revenue.
- **Unanswered messages after closing.** Chat automatically switches to read-only offline mode when `openNow === false` (`Asia/Manila` shop hours).
- **Spamming the POS chime.** Rate-limited per customer; chime only triggers on genuinely new unread customer messages, respects the existing POS `sfxMuted` toggle, and never loops.

---

## Feature 1: Live Order Activity Log (`/cafe`)

### Data & Privacy Rules

Extend `readPublicWall()` in `apps/api/src/wall/read.ts` (returned by `GET /v1/wall`) with an `activity` array representing today's recent paid/accepted orders (`Asia/Manila` business day, capped at **20** most recent, ordered newest-first):

```ts
export type PublicWallActivityItem = {
  id: number
  number: number
  series: 'C' | 'W'
  label?: string               // e.g. "W14" for online orders
  items: { name: string; qty: number }[]
  fulfilment: string           // 'dine_in' | 'takeout' | 'pickup' | 'delivery'
  prepStatus: PrepStatus       // 'placed' | 'preparing' | 'ready' | 'out_for_delivery' | 'completed'
  createdAt: number
  updatedAt: number
}
```

- **Strictly excluded fields:** customer name, cat name (optional — omit in v1 to keep log purely order-focused), phone, email, address, payment method, and all centavo amounts.
- **Visibility filter:** Same payment gate as the live wall (`payment_status = 'paid'` or online cash pickup), excluding `cancelled` orders.
- **When closed (`openNow === false`):** Returns `activity: []` and `/cafe` shows a friendly sleeping state (*"Kennko is closed — check back when we open for today's pours."*).

### UI on `/cafe` (`apps/web/components/cafe/`)

- Compact **Order Activity** card below the pixel cafe canvas (Kennko electric blue `#0055FF` header pill, crisp white card, amber `#FFB830` status accents — no dark theme).
- Shows up to **20** recent orders in a tidy scrollable list (showing ~6 rows without dominating the screen):
  - Ticket badge (`#14` or `W14`)
  - Compact drink summary (`Spanish Latte ×1, Matcha ×1`)
  - Status pill (`Queued`, `Preparing`, `Ready`, `Out for delivery`, `Completed`)
  - Relative timestamp (`just now`, `4m ago`, `22m ago`)
- Rides on the existing 10-second `/api/wall` poll in `LiveCafeWall.tsx` — zero extra network calls.
- When `simulating === true`, derives synthetic activity rows from `simSnap.orders` so Simulation mode still previews the component cleanly.

---

## Feature 2: Private Barista Chat (`/cafe`, `/order`, POS Tablet, `/admin`)

### Customer Entry Points & Auth

- A floating **"Ask Barista"** button (electric blue `#0055FF`, white text, subtle unread amber dot when staff replied) renders on **both `/cafe` and `/order`**.
- **Signed-out visitors:** Clicking the button opens a clean prompt card:
  - *"Sign in to chat with our baristas"* + 1-click link to `/account?next=/cafe` (or `/account?next=/order`).
  - No message input is rendered; API strictly rejects unauthenticated calls with `401 UNAUTHENTICATED`.
- **Signed-in & authenticated customers:** Clicking opens a compact slide-up / side chat drawer showing:
  - **Shop status banner:**
    - Open & normal: *"Baristas are on shift · Ask us anything about the menu or your order"*
    - Open & busy (`barBusy === true`): Amber notice — *"Bar is busy right now · Replies may take 5–10 mins"*
    - Closed (`openNow === false`): *"Kennko is closed · Chat opens when we're back"* (message input disabled; past messages remain readable).
  - **1-on-1 message thread:** Customer's own conversation with Kennko staff for the current day (or last 7 days of history visible in scrollback).
  - **Plain-text input:** Max 500 characters, Enter/Send button, rate-limited (max 1 message per 3 seconds, burst of 5 per minute).

### Staff Experience: POS Tablet (`apps/pos`)

- New **`Chat`** tab in `apps/pos/src/App.tsx` (alongside `Sell`, `Orders`, `History`, `Till`, `Menu`) with an amber unread count badge when any thread has unread customer messages.
- **Split-pane layout** (tablet landscape; stacked list → thread on narrow screens):
  - **Left column (Thread List):**
    - Active threads sorted by most recent message, unread threads bolded with amber dot.
    - Each row shows: customer display name (or email prefix fallback), active order pill if they have an open order today (e.g. `Order W14 · Preparing`), last message preview, and relative time.
    - Filter pills: **Open** (default) · **Resolved**.
    - Header toggle: **"Bar is busy"** switch (updates `shop_settings.bar_busy` via API so website customers immediately see the 5–10 min notice).
  - **Right column (Active Thread):**
    - Header with customer name, active order status chip (if any), and **"Mark resolved"** button.
    - Scrollable message history (customer bubbles on left, staff bubbles in Kennko blue on right with barista name + timestamp).
    - **1-tap quick-reply chips** above the text box:
      - `Yes, available!`
      - `Sorry, sold out today!`
      - `Preparing your order now ☕`
      - `Busy at the bar — give us 5–10 mins!`
      - `Ready for pickup!`
    - Text input + Send button. Sender name defaults to the currently clocked-in / unlocked barista name (or `"Kennko Barista"` if PIN mode is off).
- **Audio & Offline Behaviour:**
  - Polls `/api/chat/summary` (backed by `GET /v1/sync/chat/threads` on `apps/api`) every **5 seconds** while unlocked and paired.
  - Plays `playChime()` once whenever a new customer message arrives (tracked by last seen `messageId` in memory; respects `sfxMuted`).
  - If the till is offline or unpaired, shows a calm status pill (*"Chat needs internet — will reconnect automatically"*) and never blocks sales.

### Owner / Manager Visibility: Admin (`/admin/chat`)

- Mirrors the exact same thread list, reply box, quick replies, resolve toggle, and **"Bar is busy"** switch inside `apps/web/app/admin/chat/page.tsx`, authenticated via `staffFetch` (`requireStaff`).
- Adds a `Chat` link with unread count badge to `AdminNav` so Kenn/Julius can monitor or step in from phone/laptop anytime.

---

## Data Model (Migration `0036_barista_chat.sql`)

```sql
-- 1. Shop-wide "Bar is busy" toggle on existing singleton shop_settings
alter table shop_settings
  add column if not exists bar_busy boolean not null default false;

-- 2. One persistent 1-on-1 thread per authenticated customer
create table if not exists chat_threads (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid not null unique,
  status text not null default 'open' check (status in ('open', 'resolved')),
  last_message_at timestamptz not null default now(),
  last_customer_message_at timestamptz,
  last_staff_read_at timestamptz,
  last_customer_read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_threads_status_last
  on chat_threads (status, last_message_at desc);

-- 3. Individual chat messages
create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references chat_threads(id) on delete cascade,
  sender_role text not null check (sender_role in ('customer', 'staff')),
  sender_name text not null,
  sender_staff_id uuid references staff(id) on delete set null,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_thread_created
  on chat_messages (thread_id, created_at asc);
```

### Why one thread per customer (with `open` / `resolved` status)?
- Keeps the model dead-simple and guarantees zero duplicate threads per customer.
- When a customer sends a new message to a `resolved` thread, it automatically reopens (`status = 'open'`) and pops to the top of the POS inbox.
- Unread state is computed cleanly from timestamps:
  - **Staff unread:** `last_customer_message_at is not null and (last_staff_read_at is null or last_customer_message_at > last_staff_read_at)`
  - **Customer unread:** latest staff message `created_at > last_customer_read_at`

### RLS & Security
- Enable RLS on `chat_threads` and `chat_messages` with no public/anon policies (all access flows through `apps/api`, matching Kennko's backend architecture).
- Customer endpoints (`/v1/me/chat/*`) always derive `customer_user_id` strictly from `c.get('userId')` (verified Supabase ES256 JWT via `requireUser`). Never accept `customerUserId` from request bodies.
- Staff endpoints (`/v1/chat/*`) require active staff via `requireStaff`.
- POS device endpoints (`/v1/sync/chat/*`) require paired, non-revoked till token via `requireDevice`.

---

## API Contract (`apps/api`)

### Public Wall (extended)
- `GET /v1/wall` — adds `barBusy: boolean` and `activity: PublicWallActivityItem[]` (today's last 20 orders, privacy-stripped).

### Customer Chat (`requireUser` — proxied via `apps/web/app/api/chat/*` using `userFetch`)
- `GET /v1/me/chat` — returns `{ openNow, barBusy, closingTime, thread, messages, hasUnread }` (last 50 messages; supports optional `?after=<iso>` cursor).
- `POST /v1/me/chat/messages` — body `{ body: string }`. Rejects if shop is closed (`409 SHOP_CLOSED`), rate-limited (`429`), or empty/too long (`400`). Upserts `chat_threads`, sets `status = 'open'`, inserts message with customer's display name from `customers` / auth profile, returns `{ message, thread }`.
- `POST /v1/me/chat/read` — marks `last_customer_read_at = now()`.

### Staff Chat (`requireStaff` — used by `/admin/chat`)
- `GET /v1/chat/threads?status=open|resolved|all` — returns `{ barBusy, unreadCount, threads }` (each thread enriched with customer name, active order summary today if any, last message preview, and `unread: boolean`).
- `GET /v1/chat/threads/:id/messages` — returns `{ thread, messages }` and marks `last_staff_read_at = now()`.
- `POST /v1/chat/threads/:id/messages` — body `{ body: string, senderName?: string }`. Inserts staff message, updates `last_staff_read_at` and `last_message_at`.
- `POST /v1/chat/threads/:id/status` — body `{ status: 'open' | 'resolved' }`.
- `POST /v1/chat/busy` — body `{ barBusy: boolean }`. Updates `shop_settings.bar_busy`.

### POS Device Chat (`requireDevice` — called by `apps/pos/till/kennko-api.ts`)
- Same handlers mounted under `/v1/sync/chat/*`:
  - `GET /v1/sync/chat/threads`
  - `GET /v1/sync/chat/threads/:id/messages`
  - `POST /v1/sync/chat/threads/:id/messages`
  - `POST /v1/sync/chat/threads/:id/status`
  - `POST /v1/sync/chat/busy`

---

## Realtime & Polling Strategy (v1)

- **Order Activity Log (`/cafe`):** Piggybacks on the existing 10s `/api/wall` poll — zero additional requests.
- **Customer Chat Drawer (`/cafe` & `/order`):**
  - When drawer is **closed** (and user is signed in): lightweight poll every **20s** (only while tab is visible) to show unread amber dot.
  - When drawer is **open**: polls `GET /api/chat?after=...` every **3s** for snappy real-time feel without needing extra Realtime RLS rules.
- **POS Tablet (`apps/pos`):**
  - Polls thread list every **5s** while unlocked and paired; triggers `playChime()` on new unread customer message.
  - Polls open thread every **3s** while viewing it.
- **Future v2 option:** Can layer Supabase Realtime Broadcast as a push hint to trigger immediate refetch if sub-second delivery is ever wanted.

---

## Testing & Verification Plan

1. **API / PGlite tests (`apps/api/test/`):**
   - `wall-activity.test.ts`: verifies `activity` caps at 20, excludes cancelled/unpaid-delivery orders, strips all PII and prices, and returns empty when shop is closed.
   - `chat.test.ts`: verifies `requireUser` rejects guests (`401`), customer cannot read/write another customer's thread, closed shop rejects customer messages (`409`), rate limit enforces `429`, staff/device replies set `sender_role = 'staff'`, resolving and reopening works, and `barBusy` toggle persists.
2. **Web unit tests (`apps/web`):**
   - Relative time & activity formatting tests.
   - Chat drawer state tests (signed-out prompt, closed state, busy banner, optimistic send).
3. **POS tests (`apps/pos/test/`):**
   - Unread chime deduplication test (chimes once per new customer message, never on staff replies, respects mute).
4. **Root checks:** `npm test` and `npm run typecheck` from repo root.
