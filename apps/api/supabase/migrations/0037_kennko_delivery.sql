-- Toggleable in-house Kennko Delivery option (controlled from POS / admin).

alter table shop_settings
  add column if not exists kennko_delivery_enabled boolean not null default false;

grant update (kennko_delivery_enabled) on shop_settings to kennko_api;
