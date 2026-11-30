# Kennko Cat Derby — Wall Minigame & Leaderboard Design

**Date:** 2026-11-30  
**Status:** Draft for approval  
**Builds on:** `2026-11-16-kennko-cat-cafe-wall-design.md`, `2026-11-20-kennko-accounts-loyalty-cats-design.md`

---

## Intent

Give customers waiting at Kennko Coffee a fun, zero-install way to control their own pixel cat live on the projector wall. After scanning the rotating wall QR (`kennko.cafe/here`), signed-in customers can turn their phone into a thumb controller and race their cat against other customers (and Kennko House NPC cats) in a 20-second sprint across the cafe floor — with live leaderboards, daily capped bonus points, and an unlockable Derby cosmetic.

---

## Goals

1. **Zero-install phone controller:** Plays directly in Safari/Chrome (`apps/web`) right after scanning the existing wall check-in QR. No native mobile app required.
2. **Real cats only:** Every human racer is a signed-in Kennko customer using their own named, customised pixel cat (`packages/cats`).
3. **Responsive over PH mobile data:** Works smoothly at 100–180 ms latency using **Supabase Realtime Broadcast** (existing Supabase project — no Firebase).
4. **Never blocks the order board:** The right-hand `In line / Now preparing / Now serving` panel remains 100% readable at all times; baristas are never slowed down.
5. **Solo-friendly & social:** One customer can start a race immediately (Kennko House NPC cats fill empty lanes up to 4 racers), and up to 6 humans can race simultaneously.
6. **Fair economy:** Rewards complement the ₱10 = 1 pt purchase loop and never affect the 8-stamp free-drink card.

## Non-goals (v1)

- Guest / anonymous nicknames without a Kennko account.
- Multiple minigames (Cat Derby only in v1; architecture stays modular for Bean Catch / Perfect Pour in v2).
- Playing remotely from home (active 90-minute in-shop wall check-in is required).
- Free drinks or discount vouchers awarded automatically by minigames.
- Firebase or any second backend vendor.

## Anti-goals

- **Covering or delaying order notifications.** A ready-order banner ("Order 4 for Dana is ready!") always takes visual and audio priority.
- **Unplayable lag or auto-clicker abuse.** Tap rate is capped fairly and smoothed on the wall.
- **Database write spam.** Live controller taps travel over ephemeral Broadcast messages; Postgres is only written once per completed race.
- **Breaking offline wall operation.** If the shop loses internet, Derby hides cleanly while the till SSE feed and cat cafe keep running.

---

## Eligibility & Entry Flow

1. Customer scans the rotating bottom-right QR on the projector (`kennko.cafe/here?c=...`).
2. Signs in (if not already) and checks in → their pixel cat walks onto the wall (90-minute visit window).
3. On the `/here` confirmation view (and from their account page while checked in), a bold Kennko blue button appears: **"Race on the Wall (Cat Derby)"** → opens `/play`.
4. `/play` calls `POST /api/derby/join` to verify an active, non-hidden visit and receive a short-lived Derby session token (expires with visit or after 15 min) plus their cat snapshot (`customerId`, `catName`, `look`).
5. Customers without an active check-in see a friendly prompt: *"Scan the QR code on the Kennko Wall in the shop to join the next race."*

---

## Game Loop & Timing

| Phase | Duration | Wall Behaviour | Phone Controller Behaviour |
|---|---|---|---|
| **Idle** | — | Normal cat cafe + compact rotating Leaderboard card | Shows **"Start Cat Derby"** button (or cooldown timer) |
| **Lobby** | **15 s** | Banner: *"CAT DERBY IN 15s — SCAN QR TO JOIN!"* Joining cats trot to the starting line (up to 6 human lanes). At 0s, if `< 4` humans joined, Kennko House NPC cats (*Kopi*, *Matcha*, *Oat*) fill empty lanes up to 4 total racers. | Shows lane assignment, who joined, and countdown |
| **Countdown** | **3 s** | `3… 2… 1… GO!` with rising chirps + bell (`sfx.mjs`) | Big countdown; haptic buzz on `GO!` |
| **Race** | **20 s** (or until all finish / 25 s hard cap) | 6 horizontal track lanes overlaid on the cafe floor (left canvas); scrolling distance markers (`25m`, `50m`, `75m`, `FINISH`), dust puffs, blue/amber steam trail on Espresso Boost. | Giant **TAP!** pad + **1× ESPRESSO BOOST** button + live rank (`2nd · 64%`) |
| **Podium** | **8 s** | Winner breaks Kennko finish ribbon + confetti; Top 3 cats + finish times shown; winning cat earns a **temporary crown** in the cafe until the next race. | Shows final rank, time, points earned today (`3/5`), and cosmetic progress (`2/3 wins`) |
| **Cooldown** | **60 s** | Cafe returns to chill ambience; Leaderboard card refreshes with new results. | Shows *"Next race ready in 58s"* + Today's Top 3 |

---

## Phone Controller Design (`apps/web/app/play`)

Full-viewport (`100dvh`), `touch-action: manipulation`, no pinch-zoom or text selection, Kennko sticker theme (bright electric blue `#0055FF`, white, amber `#FFB830`):

- **Top bar:** Customer's pixel cat avatar, cat name, live rank badge (`1st`, `2nd`…), and horizontal progress bar.
- **Primary control:** Giant tactile **TAP!** pad covering the middle 55% of the screen. Visual paw-print pop + light `navigator.vibrate(10)` (where supported) on each tap.
- **Secondary control:** **⚡ ESPRESSO BOOST (1/1)** button along the bottom. Single use per race — triggers a **2.5-second speed surge** with steam particles on the wall. Grayed out once spent.
- **Input batching:** Phone accumulates local taps and emits a Broadcast payload every **100 ms** (`{ type: "input", raceId, customerId, taps, boost }`). Zero message emitted if `taps === 0 && !boost`.

---

## Race Physics & Anti-Cheat (Authoritative Wall Host)

The **projector wall** (`wall/public/scene/derby.mjs`) is the single authoritative simulation for each race, keeping logic pure and unit-testable:

- **Track length:** `100.0` units (rendered as 100m sprint).
- **Base speed + tap impulse:**
  - Each accepted tap adds a fixed velocity impulse; velocity smoothly decays with friction so holding pace requires rhythmic tapping.
  - **Fair tap cap:** Wall accepts at most **10 taps/sec** per player (rolling 1-second window). Excess taps from auto-clickers are silently ignored.
  - **Espresso Boost:** Accepted at most **once** per player per race; multiplies speed by `1.45×` for `2.5s`.
  - **NPC House Cats:** Run at a fun, beatable target pace (~15–18s finish time with gentle random bursts) so a solo human who taps actively can win, while still feeling like a real race.
- **State broadcast back to phones:** Every **250 ms**, the wall broadcasts `{ type: "state", raceId, phase, remainingMs, racers: [{ id, progress, rank, finishedMs }] }`.

---

## Realtime Transport & Auth

Uses **Supabase Realtime Broadcast** on channel `derby:shop` (already available via `@supabase/supabase-js` in `apps/web` and a lightweight WebSocket client in `wall/`):

```
Phone (apps/web/app/play)
  │  1. POST /api/derby/join  ──▶ validates active visit, issues signed derbyToken
  │  2. WebSocket (Supabase Realtime Broadcast: derby:shop)
  ▼
Wanbo Projector (wall/)
  │  3. Verifies player joined, runs 60fps race simulation
  │  4. On finish: POST /api/derby/races (authenticated with wall/shop device token)
  ▼
API (apps/api) + Supabase Postgres
     5. Saves race + entries, credits daily-capped points, unlocks cosmetic, updates leaderboard
```

- **Why wall-hosted instead of serverless-hosted:** Vercel serverless functions cannot hold a 20-second stateful game loop. The projector is already running continuously at 60fps in the shop, making it a zero-cost, ultra-responsive authoritative host.
- **Wall device auth:** Reuses the existing shop device token pattern (`apps/api/supabase/migrations/0016_staff_pins_and_devices.sql`) or a dedicated wall token configured in `wall/config.json` / Android app settings.
- **Offline fallback:** If the wall cannot connect to Supabase Realtime, it stays in normal cafe mode and never shows a broken lobby banner.

---

## Wall Display & Leaderboard Placement

- **Order board protected:** The Derby track renders strictly inside the cafe floor region (left scene canvas). Order numbers, prep states, and ready banners remain untouched.
- **Leaderboard Card:** A compact sticker card in the bottom-left corner of the cafe scene (hidden during an active race) alternating every 10 seconds between:
  1. **Today's Fastest** — Top 3 fastest human finish times today (resets midnight `Asia/Manila`).
  2. **Weekly Champs** — Top 3 customers by total Derby wins this week (Monday–Sunday `Asia/Manila`).
- **Privacy & moderation:** Displays only `cat_name` + pixel cat sprite. Customers flagged hidden by admin (`hidden_from_wall`) cannot join or appear on leaderboards.

---

## Rewards & Economy

| Reward | Rule | Cap / Anti-abuse |
|---|---|---|
| **Wall Crown** | Current race winner wears a temporary floating crown above their cat on the wall until the next race ends. | Visual only |
| **Participation Bonus** | **+1 point** per completed race (must record `>= 10` taps so AFK joining doesn't farm points). | Combined Derby cap: **max 5 pts per Manila day** per customer |
| **Winner Bonus** | **+2 additional points** for placing 1st among humans & bots (so a win = +3 pts total, subject to the 5 pt/day cap). | Enforced server-side inside the customer row lock |
| **Exclusive Cosmetic** | **"Checkered Scarf"** (`checkered-scarf`, `neck` slot in `packages/cats`) — automatically granted for free on a customer's **3rd Derby win**. | One-time permanent unlock; never sold for points or money |

---

## Data Model (`apps/api/supabase/migrations/0024_cat_derby.sql`)

```sql
-- 1. Completed races
create table derby_races (
  id uuid primary key,                       -- generated by wall host for idempotency
  shop_day date not null,                    -- Asia/Manila date
  started_at timestamptz not null,
  ended_at timestamptz not null,
  human_count integer not null check (human_count >= 1 and human_count <= 6),
  total_racers integer not null check (total_racers >= 1 and total_racers <= 6),
  winner_customer_id uuid references customers(id) on delete set null,
  winner_name text not null,
  winner_time_ms integer not null check (winner_time_ms >= 5000)
);

create index derby_races_shop_day_idx on derby_races (shop_day);

-- 2. Per-racer results (human racers only; bots are not persisted as customers)
create table derby_entries (
  race_id uuid not null references derby_races(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  rank integer not null check (rank >= 1 and rank <= 6),
  finish_time_ms integer not null check (finish_time_ms >= 5000),
  tap_count integer not null check (tap_count >= 0),
  used_boost boolean not null default false,
  points_awarded integer not null default 0,
  primary key (race_id, customer_id)
);

create index derby_entries_customer_idx on derby_entries (customer_id, rank);

-- 3. Extend points_ledger reasons for Derby rewards
alter table points_ledger
  drop constraint if exists points_ledger_reason_check;

alter table points_ledger
  add constraint points_ledger_reason_check
  check (reason in (
    'order', 'order_reversed', 'cosmetic', 'adjustment',
    'checkin', 'card_scan', 'social_share', 'derby_reward'
  ));
```

*(Note: Daily 5-point cap is enforced inside the transaction locking the `customers` row by summing `points_ledger` where `customer_id = $1 and reason = 'derby_reward' and created_at >= manila_day_start` and crediting `min(earned, 5 - today_total)`. Because `derby_races.id` is primary key, re-submitting the same race is safely idempotent.)*

---

## API Endpoints (`apps/api`)

| Method & Path | Auth | Purpose |
|---|---|---|
| `POST /api/derby/join` | Signed-in customer | Verifies active non-expired wall visit (`wall_visits`) & not hidden; returns `{ eligible, cat, todayPointsEarned, derbyWins, unlockedScarf, realtimeChannel }`. |
| `POST /api/derby/races` | Wall device token | Idempotently persists a finished race + entries, enforces plausibility (`finish_time_ms >= 5000`, `tap_count <= 300`), awards capped daily points (`<= 5/day`), auto-grants `checkered-scarf` at 3 wins, returns updated leaderboard. |
| `GET /api/derby/leaderboard` | Public (safe cat names + looks only) | Returns `{ todayFastest: Top 3, weeklyChamps: Top 3 }` in `Asia/Manila` timezone. |

---

## Cosmetics Update (`packages/cats`)

- Add `"checkered-scarf"` to `COSMETICS` (or an `UNLOCKABLE_COSMETICS` map) in `packages/cats/src/pixel-cats.js` (`neck` slot, blue/white/amber checkered racing scarf).
- Run `npm run export-wall -w @kennko/cats` so `wall/public/scene/cats.mjs` stays byte-identical.
- Show locked/unlocked badge in the website cat customiser (`"Win 3 Cat Derby races on the Kennko Wall"`).

---

## Verification & Rollout Plan

1. **Pure unit tests (`wall/test/derby.test.mjs`):** Lobby bot-filling, 10 taps/sec cap, single-use boost, finish-time ordering, cooldown enforcement.
2. **API + DB tests (`apps/api` on PGlite):** Active-visit gating, idempotent race submission, 5 pts/day cap across multiple races, Manila midnight reset, 3-win `checkered-scarf` auto-unlock, account deletion cascade.
3. **Device verification:**
   - Test phone controller on iOS Safari + Android Chrome over cellular data.
   - Test projector scene on Wanbo WPD24 (`192.168.1.51:5555`) while simultaneously running real till orders to confirm 60fps + zero order-board interference.
   - Verify offline resilience by disconnecting internet and confirming the cafe + order board continue uninterrupted.
