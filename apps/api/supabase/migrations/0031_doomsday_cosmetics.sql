-- Marvel Doomsday & Avengers theme cosmetics for Kennko cats.
-- Safe on the live database: additive only.

insert into cosmetics (key, slot, name, price_points, is_starter, is_active, sort_order) values
  ('doom-hood',     'hat',  'Doom hood',       120, false, true, 24),
  ('iron-helm',     'hat',  'Iron helm',       120, false, true, 25),
  ('cap-helm',      'hat',  'Captain helm',    100, false, true, 26),
  ('thor-helm',     'hat',  'Thunder helm',    110, false, true, 27),
  ('doom-mask',     'face', 'Doom iron mask',  120, false, true, 28),
  ('spidey-mask',   'face', 'Web mask',        100, false, true, 29),
  ('doom-cloak',    'neck', 'Latverian cloak', 110, false, true, 30),
  ('strange-cloak', 'neck', 'Mystic cloak',    110, false, true, 31),
  ('cap-shield',    'held', 'Hero shield',     120, false, true, 32),
  ('mjolnir',       'held', 'Thunder hammer',  120, false, true, 33)
on conflict (key) do nothing;
