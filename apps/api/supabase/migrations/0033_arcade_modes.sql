-- Extend Kennko Wall Arcade with Single-Player (1P) and Double-Player (2P) games & modes.
-- Safe on the live database: additive only.

alter table derby_races
  drop constraint if exists derby_races_game_check;

alter table derby_races
  add constraint derby_races_game_check
  check (game in ('derby', 'catch', 'pour', 'hop', 'rush', 'tug', 'hockey', 'twin'));

alter table derby_races
  add column if not exists mode text not null default 'party'
  check (mode in ('solo', 'duel', 'party'));
