# Till: price protection, menu editor, ingredient stock

Ideas brought over from PocketShop (`~/Projects/pocketshop`), rebuilt for Kennko where the two apps differ.
Branch `feat/till-pocketshop-port`.

## Decided by Julius (2026-12-22)
- The till's menu editor needs the internet. No offline queue.
- Only the owner can publish the menu, same as web admin.
- Stock tracks ingredients as a good estimate, not an exact count. It must suit buying in batches with little typing.
- At zero, warn only. Selling is never blocked and counts can go below zero.

## Risks found in the code
- **Unknown event kinds block sales sync.** `envelopeSchema` refuses the whole push. The API must be live with a new
  kind before any till sends it. Deploy order for every phase: migration, API, web, then the till update.
- **PocketShop's menu publish writes only `menu_snapshots`.** Kennko's admin publishes from `menu_items` and the other
  menu tables, so till edits would be lost at the next admin publish. Till edits must write those tables.
- PocketShop's migrations 0030 and 0031 clash with Kennko's numbers. New ones start at 0038.

Build order: phase 4 (stock), then phase 2 (menu editor).

## Phase 1: price protection (built, migration 0039)
- [x] A sale that prices differently from the total on screen is refused (409 `PRICE_DRIFT`) and nothing is saved.
- [x] The check runs before the cash check, the voucher use and the free-drink claim.
- [x] One key per cart; standby orders use `standby:<id>`. A repeat returns the saved sale.
- [x] Pay and standby payment ask the cashier to accept the new total.
- [x] The till checks the sale, claims any free drink, uses the voucher and saves, in one request. Migration 0039 lets the
      same checkout use its voucher again after a lost answer.

## Phase 2: menu editor on the till
Risk: auth/permissions, external API contract.
- [ ] Device-authenticated API routes that check the staff member is an active owner, then write the menu tables. Reuse
      `publishMenu`. Grant `kennko_api` only the writes needed (migration 0040).
- [ ] Send the version the editor loaded; answer 409 when admin changed the menu since.
- [ ] Verify the owner's PIN on the server; a paired till alone must not be able to publish.
- [ ] Editor screen: prices, name, category, sizes, add-ons, bestseller, archive and restore. Photos stay in web admin.
- [ ] Tests: till edit then admin publish keeps both; manager refused; offline shows a clear message.

## Phase 3: split payments and refunds (skipped)
Julius, 2026-12-22: not needed, since the app records payments but never processes money. Undoing a whole sale is
already covered by Void (manager PIN and a reason). Revisit if part refunds or mixed cash and GCash become common.

## Phase 4: ingredient estimates
Risk: schema. New work; PocketShop has nothing for this.

How the shop works (Julius, 2026-12-22): someone says "we are low on milk" and a batch is bought. So the goal is a
trustworthy **estimate** with almost no typing, not an exact count.

- [x] Migration 0038: ingredients counted in the pack they are bought in (carton, bag, bottle), rough usage, and a short
      log of bought / low / out / corrected.
- [x] Rough usage is "one pack makes about N drinks" per ingredient, with the drinks or add-ons that use it ticked once.
      Larger sizes count for more by one shared size factor. No per-drink recipes.
- [x] The API works out the estimate from sales, so counter and online orders both count and nobody records usage.
- [x] Till, three taps at most: **Bought** (+ packs), **Low** and **Out**. No PIN and no required count.
- [x] Low and Out correct the estimate. Between a purchase and the next Low or Out, the drinks actually sold per pack
      adjust N gradually, so one odd week cannot swing it. Waste and spills are absorbed the same way.
- [x] Show "about 2 cartons, about 1 day left" from recent sales, never false precision such as "1.73 L".
- [x] A **To buy** list, soonest to run out first, with the usual batch size. The till warns before staff notice.
- [x] Voided drinks are ignored: too small to matter to an estimate.
- [x] Tests: the estimate falls with sales, learns from Low and Out, resists one outlier, and handles late offline sales.

Needed from Julius: the 10 to 15 things worth tracking, how each is bought, and a guess at drinks per pack.

As built:
- The till calls the API directly for stock, never through the outbox, so stock cannot hold up sales sync.
- An add-on can use an ingredient or replace it (oat instead of milk). Every tap can be undone while it is the latest.
- Staff add items to the list on the till; only the owner changes or removes them, on the website.
- Staff can also correct the count. A count well above the estimate is read as a forgotten delivery and teaches nothing.
- Run migration 0038 outside opening hours: it adds an index on `orders`.

## Done means
`npm test` and `npm run typecheck` pass from the root, each flow is checked in a browser on a throwaway till, and money
and permission changes get a separate review. No push, deploy or production migration without Julius's OK.

## Known gap
If the answer about a voucher is lost and staff then take the voucher off (or clear the cart) instead of trying again,
it stays used with no sale. The till tells them to keep it on and retry. A full fix is a release call, like free drinks have.
