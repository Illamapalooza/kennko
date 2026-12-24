-- Board games and party games can be recorded like the other Arcade games, with up to eight cats instead of six.
-- Safe on the live database: only widens what is allowed. The list must match ARCADE_GAME_IDS, and the 8 must match
-- RACERS_MAX, in packages/core/src/arcade.ts.

alter table derby_races
  drop constraint if exists derby_races_game_check,
  drop constraint if exists derby_races_human_count_check,
  drop constraint if exists derby_races_total_racers_check;

alter table derby_races
  add constraint derby_races_game_check
  check (game in (
    'derby', 'catch', 'pour', 'hop', 'rush', 'tug', 'hockey', 'twin', 'tanks', 'wild',
    'shootout', 'toss', 'planes', 'football', 'rockets', 'snatch', 'plank', 'longcats', 'zoomies', 'sumo', 'quickpaw', 'pickleball',
    'dama', 'chess', 'sea', 'memory', 'werewolf', 'impostor', 'bomb', 'charades', 'taboo', 'dream'
  )),
  add constraint derby_races_human_count_check check (human_count between 1 and 8),
  add constraint derby_races_total_racers_check check (total_racers between 1 and 8);

alter table derby_entries
  drop constraint if exists derby_entries_rank_check;

alter table derby_entries
  add constraint derby_entries_rank_check check (rank between 1 and 8);
