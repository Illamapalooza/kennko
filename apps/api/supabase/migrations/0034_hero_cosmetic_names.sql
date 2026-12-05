-- Rename Marvel Doomsday, Avengers & X-Men cosmetics to accurate hero item names.
-- Safe on the live database: updates display names only.

update cosmetics set name = v.name
from (values
  ('doom-hood',       'Doctor Doom Hood'),
  ('iron-helm',       'Iron Man Helmet'),
  ('cap-helm',        'Captain America Helmet'),
  ('thor-helm',       'Thor Winged Helmet'),
  ('doom-mask',       'Doctor Doom Mask'),
  ('spidey-mask',     'Spider-Man Mask'),
  ('doom-cloak',      'Doctor Doom Cloak'),
  ('strange-cloak',   'Doctor Strange Cloak'),
  ('cap-shield',      'Captain America Shield'),
  ('mjolnir',         'Thor''s Mjolnir'),
  ('wolverine-mask',  'Wolverine Mask'),
  ('magneto-helm',    'Magneto Helmet'),
  ('cyclops-visor',   'Cyclops Visor'),
  ('x-cape',          'Magneto Cape'),
  ('wolverine-claws', 'Wolverine Claws'),
  ('gambit-cards',    'Gambit Cards')
) as v(key, name)
where cosmetics.key = v.key;
