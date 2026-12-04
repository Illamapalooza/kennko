-- X-Men theme cosmetics for Marvel Doomsday (Wolverine, Magneto, Cyclops, Gambit).
-- Safe on the live database: additive only.

insert into cosmetics (key, slot, name, price_points, is_starter, is_active, sort_order) values
  ('wolverine-mask',  'hat',  'Wolverine cowl',   120, false, true, 34),
  ('magneto-helm',    'hat',  'Magneto helm',     120, false, true, 35),
  ('cyclops-visor',   'face', 'Ruby visor',       100, false, true, 36),
  ('x-cape',          'neck', 'Mutant cape',      110, false, true, 37),
  ('wolverine-claws', 'held', 'Adamantium claws', 120, false, true, 38),
  ('gambit-cards',    'held', 'Kinetic card',     100, false, true, 39)
on conflict (key) do nothing;
