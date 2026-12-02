-- Separate Minigame / Arcade Points (for Cat Cosmetics only) from Order Points (for Vouchers only),
-- and add the Vouchers catalogue + Customer Vouchers redemption tables.
-- Safe on the live database: additive only.

-- 1. Arcade / Minigame points ledger (earned from Wall Arcade minigames, spent ONLY on Cat Cosmetics).
create table if not exists arcade_points_ledger (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references customers(id) on delete cascade,
  delta            int not null check (delta <> 0),
  reason           text not null check (reason in ('arcade_game', 'cosmetic', 'adjustment')),
  race_id          uuid references derby_races(id) on delete set null,
  cosmetic_id      uuid references cosmetics(id),
  note             text,
  created_by_staff uuid references staff(id),
  created_at       timestamptz not null default now(),
  check (reason <> 'cosmetic' or cosmetic_id is not null)
);

create index if not exists arcade_points_ledger_customer_idx
  on arcade_points_ledger (customer_id, created_at desc);

create unique index if not exists arcade_points_once_per_cosmetic
  on arcade_points_ledger (customer_id, cosmetic_id)
  where reason = 'cosmetic';

create unique index if not exists arcade_points_once_per_race
  on arcade_points_ledger (customer_id, race_id)
  where reason = 'arcade_game' and race_id is not null;

-- Backfill existing Wall Arcade points from derby_entries so players keep what they already earned.
insert into arcade_points_ledger (customer_id, delta, reason, race_id, note, created_at)
select
  e.customer_id,
  e.arcade_points,
  'arcade_game',
  e.race_id,
  case when e.rank = 1 then 'Kennko Arcade 1st place' else 'Kennko Arcade game' end,
  r.ended_at
from derby_entries e
join derby_races r on r.id = e.race_id
where e.arcade_points > 0
on conflict do nothing;

-- 2. Vouchers catalogue (created & managed in Admin; redeemed with Order Points).
create table if not exists vouchers (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(name) between 1 and 60),
  description        text not null default '' check (char_length(description) <= 200),
  discount_kind      text not null check (discount_kind in ('amount', 'percent')),
  discount_value     int not null check (
    (discount_kind = 'amount' and discount_value > 0)
    or (discount_kind = 'percent' and discount_value between 1 and 100)
  ),
  points_cost        int not null check (points_cost > 0),
  min_order_centavos int not null default 0 check (min_order_centavos >= 0),
  is_active          boolean not null default true,
  sort_order         int not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- Balanced starter vouchers (calibrated to 1 order pt per ₱10 spent, ~5-6% return alongside the 8-stamp free drink).
insert into vouchers (name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order)
select v.name, v.description, v.discount_kind, v.discount_value, v.points_cost, v.min_order_centavos, true, v.sort_order
from (values
  ('₱20 Off Any Order',  '₱20 discount on orders of ₱100 or more',  'amount',  2000,  40, 10000, 1),
  ('10% Off Your Order', '10% off your total on orders ₱150+',      'percent',   10,  60, 15000, 2),
  ('₱50 Off Any Order',  '₱50 discount on orders of ₱150 or more',  'amount',  5000,  90, 15000, 3),
  ('₱100 Off Any Order', '₱100 discount on orders of ₱250 or more', 'amount', 10000, 170, 25000, 4)
) as v(name, description, discount_kind, discount_value, points_cost, min_order_centavos, sort_order)
where not exists (select 1 from vouchers);

-- 3. Redeemed customer vouchers (unique KV-XXXXXX code, applied by staff in Admin).
create table if not exists customer_vouchers (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique check (code ~ '^KV-[A-Z0-9]{6}$'),
  customer_id        uuid not null references customers(id) on delete cascade,
  voucher_id         uuid not null references vouchers(id),
  name               text not null,
  discount_kind      text not null check (discount_kind in ('amount', 'percent')),
  discount_value     int not null,
  min_order_centavos int not null default 0,
  points_spent       int not null check (points_spent > 0),
  status             text not null default 'active' check (status in ('active', 'used', 'voided')),
  redeemed_at        timestamptz not null default now(),
  used_at            timestamptz,
  used_by_staff      uuid references staff(id),
  used_note          text
);

create index if not exists customer_vouchers_customer_idx
  on customer_vouchers (customer_id, redeemed_at desc);

create index if not exists customer_vouchers_status_idx
  on customer_vouchers (status, redeemed_at desc);

-- 4. Allow 'voucher' redemptions in order points_ledger.
alter table points_ledger
  drop constraint if exists points_ledger_reason_check;

alter table points_ledger
  add constraint points_ledger_reason_check
  check (reason in (
    'order', 'order_reversed', 'cosmetic', 'adjustment',
    'checkin', 'card_scan', 'social_share', 'derby_reward', 'voucher'
  ));

alter table points_ledger
  add column if not exists customer_voucher_id uuid references customer_vouchers(id);

-- 5. RLS and kennko_api grants.
alter table arcade_points_ledger enable row level security;
alter table vouchers             enable row level security;
alter table customer_vouchers    enable row level security;

revoke all on arcade_points_ledger, vouchers, customer_vouchers from anon, authenticated;

grant select, insert         on arcade_points_ledger to kennko_api;
grant select, insert, update on vouchers             to kennko_api;
grant select, insert, update on customer_vouchers    to kennko_api;

create policy "api reads arcade_points_ledger"   on arcade_points_ledger for select to kennko_api using (true);
create policy "api inserts arcade_points_ledger" on arcade_points_ledger for insert to kennko_api with check (true);
create policy "api reads vouchers"               on vouchers             for select to kennko_api using (true);
create policy "api inserts vouchers"             on vouchers             for insert to kennko_api with check (true);
create policy "api updates vouchers"             on vouchers             for update to kennko_api using (true) with check (true);
create policy "api reads customer_vouchers"      on customer_vouchers    for select to kennko_api using (true);
create policy "api inserts customer_vouchers"    on customer_vouchers    for insert to kennko_api with check (true);
create policy "api updates customer_vouchers"    on customer_vouchers    for update to kennko_api using (true) with check (true);
