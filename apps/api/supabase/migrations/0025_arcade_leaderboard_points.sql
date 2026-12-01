-- Kennko Wall Arcade: separate Arcade Points leaderboard accumulated across all 3 minigames
-- (Cat Derby, Bean Catch, Perfect Pour), completely distinct from cosmetic shop points.
-- Safe on the live database: additive only.

alter table derby_races
  add column if not exists game text not null default 'derby'
  check (game in ('derby', 'catch', 'pour'));

alter table derby_entries
  add column if not exists arcade_points int not null default 0
  check (arcade_points >= 0);
