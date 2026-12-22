-- Ingredient stock as an estimate (see packages/core/src/stock.ts). Nothing here blocks or changes a sale: the
-- estimate is worked out from orders when it is read.

create table ingredients (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 1 and 40),
  unit            text not null check (char_length(unit) between 1 and 20),
  drinks_per_pack double precision not null check (drinks_per_pack > 0),
  usual_packs     double precision not null check (usual_packs > 0),
  low_packs       double precision not null check (low_packs > 0),
  -- What was there at anchor_at, plus packs bought since. Sales after anchor_at are taken off when read.
  anchor_at       timestamptz not null,
  anchor_packs    double precision not null,
  -- The tap that can still be undone; cleared by an undo or an owner's edit.
  last_event_id   uuid,
  is_archived     boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index ingredients_active_name on ingredients (lower(name)) where not is_archived;

create table ingredient_items (
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  item_id       uuid not null references menu_items(id) on delete cascade,
  primary key (ingredient_id, item_id)
);

-- 'uses': the add-on takes some (an extra shot). 'skips': choosing it means the drink takes none (oat instead of milk).
create table ingredient_options (
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  option_id     uuid not null references options(id) on delete cascade,
  effect        text not null check (effect in ('uses', 'skips')),
  primary key (ingredient_id, option_id)
);

create table ingredient_events (
  id                   uuid primary key,
  ingredient_id        uuid not null references ingredients(id) on delete cascade,
  kind                 text not null check (kind in ('bought', 'low', 'out', 'count')),
  packs                double precision check (packs >= 0),
  check ((kind in ('bought', 'count')) = (packs is not null)),
  at                   timestamptz not null,
  staff_id             uuid references staff(id),
  device_id            uuid references devices(id),
  estimate_packs       double precision not null,
  prev_anchor_at       timestamptz not null,
  prev_anchor_packs    double precision not null,
  prev_drinks_per_pack double precision not null,
  undone_at            timestamptz
);
create index ingredient_events_ingredient_idx on ingredient_events (ingredient_id, at desc);

create index orders_created_idx on orders (created_at);

alter table ingredients        enable row level security;
alter table ingredient_items   enable row level security;
alter table ingredient_options enable row level security;
alter table ingredient_events  enable row level security;

revoke all on ingredients, ingredient_items, ingredient_options, ingredient_events from anon, authenticated;

grant select, insert, update on ingredients, ingredient_events to kennko_api;
grant select, insert, delete on ingredient_items, ingredient_options to kennko_api;

create policy "api reads ingredients"   on ingredients for select to kennko_api using (true);
create policy "api inserts ingredients" on ingredients for insert to kennko_api with check (true);
create policy "api updates ingredients" on ingredients for update to kennko_api using (true) with check (true);

create policy "api reads ingredient_items"   on ingredient_items for select to kennko_api using (true);
create policy "api inserts ingredient_items" on ingredient_items for insert to kennko_api with check (true);
create policy "api deletes ingredient_items" on ingredient_items for delete to kennko_api using (true);

create policy "api reads ingredient_options"   on ingredient_options for select to kennko_api using (true);
create policy "api inserts ingredient_options" on ingredient_options for insert to kennko_api with check (true);
create policy "api deletes ingredient_options" on ingredient_options for delete to kennko_api using (true);

create policy "api reads ingredient_events"   on ingredient_events for select to kennko_api using (true);
create policy "api inserts ingredient_events" on ingredient_events for insert to kennko_api with check (true);
create policy "api updates ingredient_events" on ingredient_events for update to kennko_api using (true) with check (true);
