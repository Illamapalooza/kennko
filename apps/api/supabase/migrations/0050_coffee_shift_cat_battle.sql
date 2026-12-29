-- Allow Coffee Shift ('shift') and Cat Battle ('catbattle') in derby_races.
-- Safe on the live database: only widens what is allowed. The list must match ARCADE_GAME_IDS in packages/core/src/arcade.ts.

alter table derby_races
  drop constraint if exists derby_races_game_check;

alter table derby_races
  add constraint derby_races_game_check
  check (game in (
    'derby', 'catch', 'pour', 'hop', 'rush', 'tug', 'hockey', 'twin', 'tanks', 'wild', 'smash',
    'shootout', 'toss', 'planes', 'football', 'rockets', 'snatch', 'plank', 'longcats', 'zoomies', 'sumo', 'quickpaw', 'pickleball',
    'dama', 'chess', 'sea', 'memory', 'werewolf', 'impostor', 'bomb', 'charades', 'taboo', 'dream',
    'catpoly', 'shift', 'catbattle'
  ));
