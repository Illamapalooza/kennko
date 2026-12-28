import { ARCADE_GAME_IDS, manilaDay, shownLook, type ArcadeGameId, type CatLook, type CatMess, type ShownLook } from '@kennko/core'
import type postgres from 'postgres'
import { careColumns, careOf, type CareRow } from '../loyalty/care.js'
import { ensureCat, NOT_JOINED, type Failure } from '../loyalty/cats.js'
import { lockCustomer } from '../loyalty/customers.js'

export const DERBY_CHANNEL = 'derby:shop'
export const DERBY_DAILY_POINT_CAP = 5
export const DERBY_PLAY_POINTS = 1
export const DERBY_WIN_BONUS_POINTS = 2
export const DERBY_MIN_TAPS_FOR_REWARD = 10
export const DERBY_SCARF_WINS_REQUIRED = 3
export const DERBY_SCARF_KEY = 'checkered-scarf'

export const SOLO_WIN_ARCADE_POINTS = 15
export const SOLO_PLAY_ARCADE_POINTS = 5
export const SOLO_DAILY_ARCADE_POINT_CAP = 60

export const ARCADE_GAMES = ARCADE_GAME_IDS
export type ArcadeGame = ArcadeGameId
export type ArcadeMode = 'solo' | 'duel' | 'party'

/** Separate Arcade Leaderboard Points awarded per game finish (distinct from cosmetic points). */
export function arcadePointsForRank(rank: number, tapCount: number, mode: ArcadeMode = 'party'): number {
  if (tapCount < 5) return 0
  if (mode === 'solo') {
    return rank === 1 ? SOLO_WIN_ARCADE_POINTS : SOLO_PLAY_ARCADE_POINTS
  }
  if (rank === 1) return 100
  if (rank === 2) return 60
  if (rank === 3) return 40
  return 20
}

type Sql = postgres.Sql | postgres.TransactionSql

export type DerbyJoinView =
  | { eligible: false; reason: 'NOT_CHECKED_IN' | 'HIDDEN' }
  | {
      eligible: true
      channel: string
      visitEndsAt: string
      cat: { customerId: string; name: string; look: ShownLook }
      todayPointsEarned: number
      dailyPointCap: number
      derbyWins: number
      scarfWinsRequired: number
      unlockedScarf: boolean
    }

export type DerbyEntryInput = {
  customerId: string
  rank: number
  finishTimeMs: number
  tapCount: number
  usedBoost: boolean
}

export type DerbyRaceInput = {
  raceId: string
  game?: ArcadeGame
  mode?: ArcadeMode
  startedAt: Date
  endedAt: Date
  totalRacers: number
  winnerName: string
  winnerTimeMs: number
  winnerCustomerId: string | null
  entries: DerbyEntryInput[]
}

export type DerbyRewardResult = {
  customerId: string
  rank: number
  arcadePointsEarned: number
  pointsAwarded: number
  todayPointsEarned: number
  soloArcadePointsToday?: number
  soloDailyArcadeCap?: number
  derbyWins: number
  unlockedScarfNow: boolean
  /** How messy the cat is after this game; absent for a customer whose cat is not made yet. */
  mess?: CatMess
}

export type DerbyLeaderboardRow = {
  catName: string
  look: CatLook
  arcadePoints: number
  wins?: number
  bestTimeMs?: number
}

export type DerbyLeaderboard = {
  day: string
  weekStart: string
  todayLeaders: DerbyLeaderboardRow[]
  todayFastest: DerbyLeaderboardRow[]
  weeklyChamps: DerbyLeaderboardRow[]
}

/** Computes the Monday (ISO week start) YYYY-MM-DD for a given YYYY-MM-DD Manila date. */
export function manilaWeekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const utc = new Date(Date.UTC(y!, m! - 1, d!))
  const dow = utc.getUTCDay() // 0 = Sun, 1 = Mon, ...
  const diff = dow === 0 ? 6 : dow - 1
  utc.setUTCDate(utc.getUTCDate() - diff)
  return utc.toISOString().slice(0, 10)
}

async function todayDerbyPoints(sql: Sql, customerId: string, day: string): Promise<number> {
  const [row] = await sql<{ total: number }[]>`
    select coalesce(sum(e.points_awarded), 0)::int as total
    from derby_entries e
    join derby_races r on r.id = e.race_id
    where e.customer_id = ${customerId}
      and r.shop_day = ${day}::date`
  return row?.total ?? 0
}

async function todaySoloArcadePoints(sql: Sql, customerId: string, day: string): Promise<number> {
  const [row] = await sql<{ total: number }[]>`
    select coalesce(sum(e.arcade_points), 0)::int as total
    from derby_entries e
    join derby_races r on r.id = e.race_id
    where e.customer_id = ${customerId}
      and r.shop_day = ${day}::date
      and r.mode = 'solo'`
  return row?.total ?? 0
}

async function totalDerbyWins(sql: Sql, customerId: string): Promise<number> {
  const [row] = await sql<{ wins: number }[]>`
    select count(*)::int as wins
    from derby_entries
    where customer_id = ${customerId} and rank = 1`
  return row?.wins ?? 0
}

async function ownsScarf(sql: Sql, customerId: string): Promise<boolean> {
  const [row] = await sql`
    select 1
    from customer_cosmetics cc
    join cosmetics c on c.id = cc.cosmetic_id
    where cc.customer_id = ${customerId} and c.key = ${DERBY_SCARF_KEY}`
  return Boolean(row)
}

export async function joinDerby(
  sql: postgres.Sql,
  userId: string,
  now: Date,
): Promise<{ ok: true; view: DerbyJoinView } | Failure> {
  const [customer] = await sql`select 1 from customers where id = ${userId}`
  if (!customer) return NOT_JOINED

  const day = manilaDay(now.getTime())
  const view = await sql.begin(async (tx): Promise<DerbyJoinView | null> => {
    if (!(await lockCustomer(tx, userId))) return null
    await ensureCat(tx, userId, now)
    type Row = { name: string; equipped: CatLook; hidden_by_admin: boolean; ends_at: Date | null } & CareRow
    const [r] = await tx<Row[]>`
      select c.name, c.equipped, c.hidden_by_admin, v.ends_at, ${careColumns(tx)}
      from cats c
      left join visits v on v.customer_id = c.customer_id
      where c.customer_id = ${userId}`
    if (!r) return null
    if (r.hidden_by_admin) return { eligible: false, reason: 'HIDDEN' }
    if (!r.ends_at || r.ends_at.getTime() <= now.getTime()) {
      return { eligible: false, reason: 'NOT_CHECKED_IN' }
    }
    const [earned, wins, scarf] = await Promise.all([
      todayDerbyPoints(tx, userId, day),
      totalDerbyWins(tx, userId),
      ownsScarf(tx, userId),
    ])
    return {
      eligible: true,
      channel: DERBY_CHANNEL,
      visitEndsAt: r.ends_at.toISOString(),
      cat: { customerId: userId, name: r.name, look: shownLook(r.equipped, careOf(r, now).mess) },
      todayPointsEarned: earned,
      dailyPointCap: DERBY_DAILY_POINT_CAP,
      derbyWins: wins,
      scarfWinsRequired: DERBY_SCARF_WINS_REQUIRED,
      unlockedScarf: scarf,
    }
  })

  if (!view) return NOT_JOINED
  return { ok: true, view }
}

/** Every phone in a game sends its result, and only the first is saved. The others still learn what their cat earned. */
async function savedRewards(tx: Sql, input: DerbyRaceInput, day: string): Promise<DerbyRewardResult[]> {
  const rows = await tx<{ customer_id: string; rank: number; points_awarded: number; arcade_points: number }[]>`
    select customer_id, rank, points_awarded, arcade_points
    from derby_entries
    where race_id = ${input.raceId} and customer_id in ${tx(input.entries.map((e) => e.customerId))}
    order by rank, customer_id`
  const rewards: DerbyRewardResult[] = []
  for (const r of rows) {
    rewards.push({
      customerId: r.customer_id,
      rank: r.rank,
      arcadePointsEarned: r.arcade_points,
      pointsAwarded: r.points_awarded,
      todayPointsEarned: await todayDerbyPoints(tx, r.customer_id, day),
      derbyWins: await totalDerbyWins(tx, r.customer_id),
      unlockedScarfNow: false,
    })
  }
  return rewards
}

/** Adds how messy each cat is now, so a phone can show the clean its game just gave. */
async function withMess(tx: postgres.TransactionSql, rewards: DerbyRewardResult[], now: Date): Promise<DerbyRewardResult[]> {
  if (rewards.length === 0) return rewards
  const rows = await tx<({ customer_id: string } & CareRow)[]>`
    select c.customer_id, ${careColumns(tx)} from cats c where c.customer_id in ${tx(rewards.map((r) => r.customerId))}`
  const mess = new Map(rows.map((r) => [r.customer_id, careOf(r, now).mess]))
  return rewards.map((r) => (mess.has(r.customerId) ? { ...r, mess: mess.get(r.customerId)! } : r))
}

export async function recordDerbyRace(
  sql: postgres.Sql,
  input: DerbyRaceInput,
  now: Date,
): Promise<{ recorded: boolean; duplicate: boolean; rewards: DerbyRewardResult[]; leaderboard: DerbyLeaderboard }> {
  const day = manilaDay(now.getTime())

  const result = await sql.begin(async (tx) => {
    const [existing] = await tx`select 1 from derby_races where id = ${input.raceId}`
    if (existing) {
      return { recorded: false, duplicate: true, rewards: await withMess(tx, await savedRewards(tx, input, day), now) }
    }

    // Lock participating customers in deterministic UUID order to prevent deadlocks.
    const sortedEntries = [...input.entries].sort((a, b) => a.customerId.localeCompare(b.customerId))
    const validIds = new Set<string>()
    for (const e of sortedEntries) {
      if (await lockCustomer(tx, e.customerId)) validIds.add(e.customerId)
    }

    // Another phone may have saved this same game while this one waited for the locks.
    const [justSaved] = await tx`select 1 from derby_races where id = ${input.raceId}`
    if (justSaved) return { recorded: false, duplicate: true, rewards: await withMess(tx, await savedRewards(tx, input, day), now) }

    const validEntries = sortedEntries.filter((e) => validIds.has(e.customerId))
    if (validEntries.length === 0) {
      return { recorded: false, duplicate: false, rewards: [] as DerbyRewardResult[] }
    }

    const winnerCustomerId =
      input.winnerCustomerId && validIds.has(input.winnerCustomerId) ? input.winnerCustomerId : null

    const game: ArcadeGame = input.game && ARCADE_GAMES.includes(input.game) ? input.game : 'derby'
    // One person against computer cats is a solo game, whatever the wall calls it. There is no wait between games, so
    // the full 100 points for beating a computer cat would never run out; the solo rate has a daily cap.
    const isSoloOnlyGame = game === 'hop' || game === 'rush'
    const mode: ArcadeMode =
      isSoloOnlyGame || validEntries.length === 1
        ? 'solo'
        : input.mode === 'solo' || input.mode === 'duel'
          ? input.mode
          : 'party'

    await tx`
      insert into derby_races (
        id, game, mode, shop_day, started_at, ended_at, human_count, total_racers,
        winner_customer_id, winner_name, winner_time_ms
      )
      values (
        ${input.raceId}, ${game}, ${mode}, ${day}, ${input.startedAt}, ${input.endedAt},
        ${validEntries.length}, ${Math.max(validEntries.length, input.totalRacers)},
        ${winnerCustomerId}, ${input.winnerName.slice(0, 16)}, ${input.winnerTimeMs}
      )`

    const [scarfRow] = await tx<{ id: string }[]>`select id from cosmetics where key = ${DERBY_SCARF_KEY}`
    const rewards: DerbyRewardResult[] = []

    for (const entry of validEntries) {
      const earnedBefore = await todayDerbyPoints(tx, entry.customerId, day)
      const eligibleForPts = entry.tapCount >= DERBY_MIN_TAPS_FOR_REWARD
      const rawPoints = eligibleForPts
        ? DERBY_PLAY_POINTS + (entry.rank === 1 ? DERBY_WIN_BONUS_POINTS : 0)
        : 0
      const pointsAwarded = Math.max(0, Math.min(rawPoints, DERBY_DAILY_POINT_CAP - earnedBefore))
      const rawArcadePoints = arcadePointsForRank(entry.rank, entry.tapCount, mode)
      let arcadePointsEarned = rawArcadePoints
      let soloArcadePointsToday: number | undefined
      if (mode === 'solo') {
        const soloBefore = await todaySoloArcadePoints(tx, entry.customerId, day)
        arcadePointsEarned = Math.max(0, Math.min(rawArcadePoints, SOLO_DAILY_ARCADE_POINT_CAP - soloBefore))
        soloArcadePointsToday = soloBefore + arcadePointsEarned
      }

      await tx`
        insert into derby_entries (
          race_id, customer_id, rank, finish_time_ms, tap_count, used_boost, points_awarded, arcade_points, created_at
        )
        values (
          ${input.raceId}, ${entry.customerId}, ${entry.rank},
          ${entry.finishTimeMs}, ${entry.tapCount}, ${entry.usedBoost}, ${pointsAwarded}, ${arcadePointsEarned}, ${now}
        )`

      if (arcadePointsEarned > 0) {
        const note =
          mode === 'solo'
            ? entry.rank === 1
              ? 'Kennko Solo Arcade win'
              : 'Kennko Solo Arcade game'
            : entry.rank === 1
              ? 'Kennko Arcade 1st place'
              : 'Kennko Arcade game'
        await tx`
          insert into arcade_points_ledger (customer_id, delta, reason, race_id, note, created_at)
          values (${entry.customerId}, ${arcadePointsEarned}, 'arcade_game', ${input.raceId}, ${note}, ${now})
          on conflict do nothing`
      }

      const wins = await totalDerbyWins(tx, entry.customerId)
      let unlockedScarfNow = false
      if (wins >= DERBY_SCARF_WINS_REQUIRED && scarfRow) {
        const inserted = await tx`
          insert into customer_cosmetics (customer_id, cosmetic_id, acquired_at)
          values (${entry.customerId}, ${scarfRow.id}, ${now})
          on conflict do nothing
          returning cosmetic_id`
        unlockedScarfNow = inserted.length > 0
      }

      rewards.push({
        customerId: entry.customerId,
        rank: entry.rank,
        arcadePointsEarned,
        pointsAwarded,
        todayPointsEarned: earnedBefore + pointsAwarded,
        ...(mode === 'solo'
          ? { soloArcadePointsToday, soloDailyArcadeCap: SOLO_DAILY_ARCADE_POINT_CAP }
          : {}),
        derbyWins: wins,
        unlockedScarfNow,
      })
    }

    return { recorded: true, duplicate: false, rewards: await withMess(tx, rewards, now) }
  })

  const leaderboard = await readDerbyLeaderboard(sql, now)
  return { ...result, leaderboard }
}

export async function readDerbyLeaderboard(sql: postgres.Sql, now: Date): Promise<DerbyLeaderboard> {
  const day = manilaDay(now.getTime())
  const weekStart = manilaWeekStart(day)

  type LeaderRow = { cat_name: string; equipped: CatLook; arcade_points: number; wins: number; best_time_ms: number }
  const todayRows = await sql<LeaderRow[]>`
    select
      c.name as cat_name,
      c.equipped,
      coalesce(sum(e.arcade_points), 0)::int as arcade_points,
      count(*) filter (where e.rank = 1)::int as wins,
      min(e.finish_time_ms)::int as best_time_ms
    from derby_entries e
    join derby_races r on r.id = e.race_id
    join cats c on c.customer_id = e.customer_id
    where r.shop_day = ${day}::date
      and not c.hidden_by_admin
    group by c.customer_id, c.name, c.equipped
    order by arcade_points desc, wins desc, best_time_ms asc, c.name asc
    limit 3`

  const weeklyRows = await sql<LeaderRow[]>`
    select
      c.name as cat_name,
      c.equipped,
      coalesce(sum(e.arcade_points), 0)::int as arcade_points,
      count(*) filter (where e.rank = 1)::int as wins,
      min(e.finish_time_ms)::int as best_time_ms
    from derby_entries e
    join derby_races r on r.id = e.race_id
    join cats c on c.customer_id = e.customer_id
    where r.shop_day >= ${weekStart}::date
      and not c.hidden_by_admin
    group by c.customer_id, c.name, c.equipped
    order by arcade_points desc, wins desc, best_time_ms asc, c.name asc
    limit 3`

  const mapRow = (r: LeaderRow): DerbyLeaderboardRow => ({
    catName: r.cat_name,
    look: r.equipped,
    arcadePoints: r.arcade_points,
    wins: r.wins,
    bestTimeMs: r.best_time_ms,
  })

  const todayLeaders = todayRows.map(mapRow)
  const weeklyChamps = weeklyRows.map(mapRow)

  return {
    day,
    weekStart,
    todayLeaders,
    todayFastest: todayLeaders,
    weeklyChamps,
  }
}
