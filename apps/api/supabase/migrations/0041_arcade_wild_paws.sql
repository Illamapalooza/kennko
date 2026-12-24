-- Wild Paws (turn-based throwing) and Paw Pickleball can be recorded like the other Arcade games.
-- Safe on the live database: only widens the allowed list. Must match ARCADE_GAME_IDS in packages/core/src/arcade.ts.

alter table derby_races
  drop constraint if exists derby_races_game_check;

alter table derby_races
  add constraint derby_races_game_check
  check (game in (
    'derby', 'catch', 'pour', 'hop', 'rush', 'tug', 'hockey', 'twin', 'tanks', 'wild',
    'shootout', 'toss', 'planes', 'football', 'rockets', 'snatch', 'plank', 'longcats', 'zoomies', 'sumo', 'quickpaw', 'pickleball'
  ));
