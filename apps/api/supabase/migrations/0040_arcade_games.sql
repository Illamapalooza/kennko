-- The Arcade's new games (Cat Tanks and the eleven one-button duels) can be recorded like the others.
-- 'catch' and 'pour' left the Arcade but stay allowed, so old results are kept.
-- Safe on the live database: only widens the allowed list. Must match ARCADE_GAME_IDS in packages/core/src/arcade.ts.

alter table derby_races
  drop constraint if exists derby_races_game_check;

alter table derby_races
  add constraint derby_races_game_check
  check (game in (
    'derby', 'catch', 'pour', 'hop', 'rush', 'tug', 'hockey', 'twin', 'tanks',
    'shootout', 'toss', 'planes', 'football', 'rockets', 'snatch', 'plank', 'longcats', 'zoomies', 'sumo', 'quickpaw'
  ));
