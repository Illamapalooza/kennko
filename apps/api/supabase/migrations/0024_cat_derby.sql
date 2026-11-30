-- Kennko Cat Derby: live phone-controlled wall races, leaderboards, capped daily points,
-- and the unlockable Checkered Scarf cosmetic (3 Derby wins).
-- Safe on the live database: additive only.

-- 1. Completed Derby races (idempotency keyed by wall-generated UUID).
create table if not exists derby_races (
  id                 uuid primary key,
  shop_day           date not null,
  started_at         timestamptz not null,
  ended_at           timestamptz not null,
  human_count        int not null check (human_count between 1 and 6),
  total_racers       int not null check (total_racers between 1 and 6),
  winner_customer_id uuid references customers(id) on delete set null,
  winner_name        text not null check (char_length(winner_name) between 1 and 16),
  winner_time_ms     int not null check (winner_time_ms >= 5000),
  check (ended_at >= started_at)
);

create index if not exists derby_races_shop_day_idx on derby_races (shop_day);

-- 2. Human entries per race (NPC house cats are not stored as customers).
create table if not exists derby_entries (
  race_id        uuid not null references derby_races(id) on delete cascade,
  customer_id    uuid not null references customers(id) on delete cascade,
  rank           int not null check (rank between 1 and 6),
  finish_time_ms int not null check (finish_time_ms >= 5000),
  tap_count      int not null check (tap_count >= 0),
  used_boost     boolean not null default false,
  points_awarded int not null default 0 check (points_awarded >= 0),
  primary key (race_id, customer_id)
);

create index if not exists derby_entries_customer_rank_idx on derby_entries (customer_id, rank);

-- 3. Extend points_ledger reasons to allow Derby rewards (capped at 5 pts/day in API logic).
alter table points_ledger
  drop constraint if exists points_ledger_reason_check;

alter table points_ledger
  add constraint points_ledger_reason_check
  check (reason in (
    'order', 'order_reversed', 'cosmetic', 'adjustment',
    'checkin', 'card_scan', 'social_share', 'derby_reward'
  ));

-- 4. Unlockable Derby cosmetic: not sold in the shop (is_active = false), granted on 3rd Derby win.
insert into cosmetics (key, slot, name, price_points, is_starter, is_active, sort_order) values
  ('checkered-scarf', 'neck', 'Checkered scarf', 0, false, false, 23)
on conflict (key) do nothing;

-- 5. RLS and kennko_api grants.
alter table derby_races   enable row level security;
alter table derby_entries enable row level security;

revoke all on derby_races, derby_entries from anon, authenticated;

grant select, insert on derby_races   to kennko_api;
grant select, insert on derby_entries to kennko_api;

create policy "api reads derby_races"   on derby_races   for select to kennko_api using (true);
create policy "api inserts derby_races" on derby_races   for insert to kennko_api with check (true);
create policy "api reads derby_entries"   on derby_entries for select to kennko_api using (true);
create policy "api inserts derby_entries" on derby_entries for insert to kennko_api with check (true);
