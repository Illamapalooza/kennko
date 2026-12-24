import { Hono } from 'hono'
import { z } from 'zod'
import { RACERS_MAX } from '@kennko/core'
import { requireDevice, requireUser, type AppEnv } from '../auth.js'
import type { AppDeps } from '../create-app.js'
import { apiError } from '../http.js'
import { ARCADE_GAMES, joinDerby, readDerbyLeaderboard, recordDerbyRace } from '../derby/derby.js'

const entrySchema = z.object({
  customerId: z.string().uuid(),
  rank: z.number().int().min(1).max(RACERS_MAX),
  finishTimeMs: z.number().int().min(5000).max(60_000),
  tapCount: z.number().int().min(0).max(300),
  usedBoost: z.boolean(),
})

const raceSchema = z.object({
  raceId: z.string().uuid(),
  game: z.enum(ARCADE_GAMES).optional(),
  mode: z.enum(['solo', 'duel', 'party']).optional(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  totalRacers: z.number().int().min(1).max(RACERS_MAX),
  winnerName: z.string().trim().min(1).max(16),
  winnerTimeMs: z.number().int().min(5000).max(120_000),
  winnerCustomerId: z.string().uuid().nullable(),
  entries: z.array(entrySchema).min(1).max(RACERS_MAX),
})

export function derbyRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  /** `POST /v1/derby/join`: checks active wall visit and returns cat + Derby progress. */
  app.post('/join', requireUser(deps), async (c) => {
    const userId = c.get('userId')!
    const res = await joinDerby(deps.sql, userId, deps.now())
    if (!res.ok) throw apiError(res.status, res.code, res.message)
    c.header('cache-control', 'no-store')
    return c.json(res.view)
  })

  /** `POST /v1/derby/races`: wall/shop device submits a finished Derby race idempotently. */
  app.post('/races', requireDevice(deps), async (c) => {
    const raw = await c.req.json().catch(() => null)
    const parsed = raceSchema.safeParse(raw)
    if (!parsed.success) {
      throw apiError(400, 'BAD_RACE_PAYLOAD', 'Invalid Derby race payload')
    }
    const data = parsed.data
    const startedAt = new Date(data.startedAt)
    const endedAt = new Date(data.endedAt)
    if (endedAt.getTime() < startedAt.getTime()) {
      throw apiError(400, 'BAD_RACE_TIMESTAMPS', 'endedAt must be after startedAt')
    }
    const seen = new Set<string>()
    for (const e of data.entries) {
      if (seen.has(e.customerId)) throw apiError(400, 'DUPLICATE_RACER', 'Duplicate customer in race entries')
      seen.add(e.customerId)
    }

    const out = await recordDerbyRace(
      deps.sql,
      {
        raceId: data.raceId,
        game: data.game,
        mode: data.mode,
        startedAt,
        endedAt,
        totalRacers: data.totalRacers,
        winnerName: data.winnerName,
        winnerTimeMs: data.winnerTimeMs,
        winnerCustomerId: data.winnerCustomerId,
        entries: data.entries,
      },
      deps.now(),
    )
    c.header('cache-control', 'no-store')
    return c.json(out)
  })

  /** `POST /v1/derby/races/player`: signed-in checked-in participant submits a finished game idempotently. */
  app.post('/races/player', requireUser(deps), async (c) => {
    const userId = c.get('userId')!
    const raw = await c.req.json().catch(() => null)
    const parsed = raceSchema.safeParse(raw)
    if (!parsed.success) {
      throw apiError(400, 'BAD_RACE_PAYLOAD', 'Invalid Derby race payload')
    }
    const data = parsed.data
    const startedAt = new Date(data.startedAt)
    const endedAt = new Date(data.endedAt)
    if (endedAt.getTime() < startedAt.getTime()) {
      throw apiError(400, 'BAD_RACE_TIMESTAMPS', 'endedAt must be after startedAt')
    }
    if (!data.entries.some((e) => e.customerId === userId)) {
      throw apiError(403, 'NOT_A_PARTICIPANT', 'Only a participant in this game can submit its result')
    }
    const seen = new Set<string>()
    for (const e of data.entries) {
      if (seen.has(e.customerId)) throw apiError(400, 'DUPLICATE_RACER', 'Duplicate customer in race entries')
      seen.add(e.customerId)
    }
    const now = deps.now()
    const [visit] = await deps.sql<{ ends_at: Date }[]>`
      select ends_at from visits where customer_id = ${userId} and ends_at > ${now}`
    if (!visit) {
      throw apiError(403, 'NOT_CHECKED_IN', 'Check in at the cafe wall to record arcade results')
    }
    // A phone's word is not enough for the 2-player rate: cats that are not in the shop (or left over 10 minutes ago)
    // are dropped, and a result with one person left is scored as solo, which has a daily cap.
    const present = await deps.sql<{ customer_id: string }[]>`
      select customer_id from visits
      where customer_id in ${deps.sql(data.entries.map((e) => e.customerId))}
        and ends_at > ${new Date(now.getTime() - 10 * 60_000)}`
    const here = new Set(present.map((v) => v.customer_id))
    const entries = data.entries.filter((e) => here.has(e.customerId))

    const out = await recordDerbyRace(
      deps.sql,
      {
        raceId: data.raceId,
        game: data.game,
        mode: data.mode,
        startedAt,
        endedAt,
        totalRacers: data.totalRacers,
        winnerName: data.winnerName,
        winnerTimeMs: data.winnerTimeMs,
        winnerCustomerId: data.winnerCustomerId && here.has(data.winnerCustomerId) ? data.winnerCustomerId : null,
        entries,
      },
      now,
    )
    c.header('cache-control', 'no-store')
    return c.json(out)
  })

  /** `GET /v1/derby/leaderboard`: Today's Fastest + Weekly Champs (Manila time). */
  app.get('/leaderboard', async (c) => {
    const lb = await readDerbyLeaderboard(deps.sql, deps.now())
    c.header('Access-Control-Allow-Origin', '*')
    c.header('cache-control', 'public, max-age=5')
    return c.json(lb)
  })

  return app
}
