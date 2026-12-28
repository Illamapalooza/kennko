# Messy cats

A customer's cat gets messy when they have not ordered for a while. A paid order makes it one stage cleaner, and playing
a game after an order cleans it fully. Decided with Julius on 2026-12-27 (dirty, never hurt) and 2026-12-28 (the cleaning).

| Stage | Begins after | What the owner reads |
|---|---|---|
| Clean | | |
| Scruffy | 3 days | Mochi could use a brush |
| Dirty | 1 week | Mochi needs a bath |
| Very messy | 2 weeks | Mochi misses you |

The days are `MESS_DAYS` in `packages/core/src/cats.ts`.

- **Counting.** `catCare` in `packages/core/src/cats.ts` replays the paid orders (online, or at the counter with the card
  linked) and finished Arcade games since `cats.cared_at`: when the cat was made, when staff last cleaned it, or, for cats
  from before this, when migration `0047_cat_care.sql` ran. A refunded order does not count. Nothing runs on a timer.
- **An order** is one stage cleaner. The cat gets messier again from that stage, not from clean.
- **A game** (solo ones too) is the full clean, but only within 3 days after a paid order (`PLAY_CLEANS_DAYS`): a cat left
  checked in can play from home, and its owner should still have to come back. A game with under 5 taps does not count.
  Games are timed by `derby_entries.created_at`, the server's clock; `ended_at` is the phone's.
- **Staff.** Admin, Cats, "Clean this cat" (`POST /v1/checkin/visitors/:key/clean`), for an order made without the card.
- **Nothing is lost.** Outfit, points and games stay the same. Baristas' cats are never messy.
- **Drawing.** `mess` (1 to 3) travels inside the look that is drawn (`ShownLook`), so the profile, the Arcade, `/cafe` and
  the wall all show it. It is never stored with the look: `parseLook` refuses it.
- **The till.** Tills from before this refuse a visitor with an unknown field, so the pull sends the stages separately as
  `visitorMess`. The projector shows messy cats once both the till and the wall app are updated.
- **Release order.** The migration first, then the API and website.
