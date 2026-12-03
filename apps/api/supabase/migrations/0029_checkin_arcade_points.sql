-- Move daily walk-in cat check-in bonus to arcade_points_ledger (cosmetics only, not order/voucher points).
-- Safe on the live database: additive only.

alter table arcade_points_ledger
  add column if not exists bonus_day date;

alter table arcade_points_ledger
  drop constraint if exists arcade_points_ledger_reason_check;

alter table arcade_points_ledger
  add constraint arcade_points_ledger_reason_check
  check (reason in ('arcade_game', 'checkin', 'cosmetic', 'adjustment'));

create unique index if not exists arcade_points_once_per_bonus_day
  on arcade_points_ledger (customer_id, reason, bonus_day)
  where bonus_day is not null;
