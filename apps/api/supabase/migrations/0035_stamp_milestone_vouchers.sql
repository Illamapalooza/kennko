-- Allow stamp-earned milestone vouchers (5th stamp = Free Upsize, 10th stamp = Free Drink)
-- and applying customer vouchers to online orders & POS orders.
-- Safe on the live database: additive / relaxing constraints only.

-- 1. Allow voucher_id to be null (for auto-granted stamp milestone vouchers) and points_spent >= 0.
alter table customer_vouchers
  alter column voucher_id drop not null;

alter table customer_vouchers
  drop constraint if exists customer_vouchers_points_spent_check;

alter table customer_vouchers
  add constraint customer_vouchers_points_spent_check check (points_spent >= 0);

-- 2. Support 'free_upsize' and 'free_drink' discount kinds alongside 'amount' and 'percent'.
alter table customer_vouchers
  drop constraint if exists customer_vouchers_discount_kind_check;

alter table customer_vouchers
  add constraint customer_vouchers_discount_kind_check
  check (discount_kind in ('amount', 'percent', 'free_upsize', 'free_drink'));

alter table vouchers
  drop constraint if exists vouchers_discount_kind_check;

alter table vouchers
  add constraint vouchers_discount_kind_check
  check (discount_kind in ('amount', 'percent', 'free_upsize', 'free_drink'));

alter table vouchers
  drop constraint if exists vouchers_check;

alter table vouchers
  add constraint vouchers_check check (
    (discount_kind = 'amount' and discount_value > 0)
    or (discount_kind = 'percent' and discount_value between 1 and 100)
    or (discount_kind in ('free_upsize', 'free_drink') and discount_value >= 1)
  );

-- 3. Link milestone vouchers to their stamp card & milestone (5 or 10), and track which order used a voucher.
alter table customer_vouchers
  add column if not exists stamp_card_id uuid references stamp_cards(id) on delete set null,
  add column if not exists stamp_milestone int check (stamp_milestone in (5, 10)),
  add column if not exists used_order_id uuid references orders(id) on delete set null;

create unique index if not exists customer_vouchers_stamp_milestone_idx
  on customer_vouchers (stamp_card_id, stamp_milestone)
  where stamp_card_id is not null and status <> 'voided';

create index if not exists customer_vouchers_used_order_idx
  on customer_vouchers (used_order_id)
  where used_order_id is not null;
