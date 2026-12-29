import { randomUUID } from 'node:crypto'
import { wallCode, wallMinute } from '@kennko/core'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { verifierFromJwks, type AppEnv } from '../src/auth.js'
import { createApp } from '../src/create-app.js'
import {
  ARCADE_GAMES,
  arcadePointsForRank,
  manilaWeekStart,
  SOLO_DAILY_ARCADE_POINT_CAP,
  SOLO_PLAY_ARCADE_POINTS,
  SOLO_WIN_ARCADE_POINTS,
} from '../src/derby/derby.js'
import { fakeAuthAdmin, fakeProofs, inlineDefer, type FakeAuthAdmin } from './fakes.js'
import { startTestDb, type TestDb } from './pg.js'
import { seedDevice } from './sync-helpers.js'

const ISSUER = 'http://supabase.test/auth/v1'
const MIN = 60_000
const M = wallMinute(Date.parse('2026-11-30T02:00:00Z')) // 2026-11-30 10:00 AM Manila (Monday)
const T = new Date(M * MIN + 30_000)

type Json = Record<string, unknown>

describe('Cat Derby API (/v1/derby)', () => {
  let db: TestDb
  let app: Hono<AppEnv>
  let auth: FakeAuthAdmin
  let sign: (sub: string) => Promise<string>
  let device: string
  let secret: string
  let now = T

  beforeAll(async () => {
    db = await startTestDb()
    const pair = await generateKeyPair('ES256')
    const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' }
    sign = (sub) =>
      new SignJWT({})
        .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
        .setSubject(sub)
        .setIssuer(ISSUER)
        .setAudience('authenticated')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(pair.privateKey)
    auth = fakeAuthAdmin()
    app = createApp({
      sql: db.sql,
      verifyUser: verifierFromJwks(createLocalJWKSet({ keys: [jwk] }), ISSUER),
      proofs: fakeProofs(),
      authAdmin: auth,
      push: null,
      defer: inlineDefer,
      now: () => now,
      webKey: null,
    })
    device = (await seedDevice(db.sql)).token
    await call('GET', '/v1/sync/pull', device)
    const [row] = await db.sql<{ checkin_secret: string }[]>`select checkin_secret from shop_secrets where id = 1`
    secret = row!.checkin_secret
  })

  afterAll(async () => {
    await db.stop()
  })

  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Json }
  }

  async function createCustomer(catName: string) {
    const id = randomUUID()
    const email = `${id.slice(0, 8)}@test.local`
    await db.sql`insert into auth.users (id, email) values (${id}, ${email})`
    auth.users[id] = { email, emailConfirmed: true, createdAt: '2026-11-10T00:00:00Z', name: catName }
    const token = await sign(id)
    const joined = await call('POST', '/v1/me/join', token, { ageConfirmed: true, privacyVersion: '2026-11' })
    expect(joined.status).toBe(200)
    await db.sql`update cats set name = ${catName} where customer_id = ${id}`
    return { id, token }
  }

  async function checkinCustomer(token: string) {
    const code = await wallCode(secret, wallMinute(now.getTime()))
    const res = await call('POST', '/v1/checkin', token, { code })
    expect(res.status).toBe(200)
  }

  it('computes Manila Monday week start across Sunday and mid-week dates', () => {
    expect(manilaWeekStart('2026-11-30')).toBe('2026-11-30') // Monday
    expect(manilaWeekStart('2026-12-03')).toBe('2026-11-30') // Thursday
    expect(manilaWeekStart('2026-12-06')).toBe('2026-11-30') // Sunday
  })

  it('requires active wall check-in to join Derby and exposes cat + progress once checked in', async () => {
    now = T
    const alice = await createCustomer('Mochi')

    const before = await call('POST', '/v1/derby/join', alice.token)
    expect(before.status).toBe(200)
    expect(before.body).toEqual({ eligible: false, reason: 'NOT_CHECKED_IN' })

    await checkinCustomer(alice.token)

    const after = await call('POST', '/v1/derby/join', alice.token)
    expect(after.status).toBe(200)
    expect(after.body.eligible).toBe(true)
    expect(after.body.channel).toBe('derby:shop')
    expect((after.body.cat as Json).name).toBe('Mochi')
    expect(after.body.todayPointsEarned).toBe(0)
    expect(after.body.dailyPointCap).toBe(5)
    expect(after.body.derbyWins).toBe(0)
    expect(after.body.unlockedScarf).toBe(false)
  })

  it('records a party game of eight, and tells every phone that sends it what its cat earned', async () => {
    now = T
    const cats: Awaited<ReturnType<typeof createCustomer>>[] = []
    for (let i = 0; i < 8; i++) {
      const c = await createCustomer(`Party${i}`)
      await checkinCustomer(c.token)
      cats.push(c)
    }
    const result = {
      raceId: randomUUID(),
      game: 'werewolf',
      mode: 'party',
      startedAt: new Date(now.getTime() - 600_000).toISOString(),
      endedAt: now.toISOString(),
      totalRacers: 8,
      winnerName: 'Party0',
      winnerTimeMs: 120_000,
      winnerCustomerId: cats[0]!.id,
      entries: cats.map((c, i) => ({ customerId: c.id, rank: i < 6 ? 1 : i + 1, finishTimeMs: 60_000, tapCount: 10, usedBoost: false })),
    }
    const all = await Promise.all(cats.map((c) => call('POST', '/v1/derby/races/player', c.token, result)))
    expect(all.map((r) => r.status)).toEqual(Array(8).fill(200))
    expect(all.filter((r) => r.body.recorded)).toHaveLength(1)
    all.forEach((r, i) => {
      const mine = (r.body.rewards as Array<{ customerId: string; arcadePointsEarned: number }>).find((x) => x.customerId === cats[i]!.id)
      expect(mine?.arcadePointsEarned).toBe(i < 6 ? 100 : 20)
    })
  })

  it.each(['catbattle', 'shift', 'dama', 'chess', 'sea', 'memory', 'impostor', 'bomb', 'charades', 'taboo', 'dream'])('saves %s and refuses a ninth cat', async (game) => {
    now = T
    const c = await createCustomer('Solo')
    await checkinCustomer(c.token)
    const entry = { customerId: c.id, rank: 1, finishTimeMs: 60_000, tapCount: 10, usedBoost: false }
    const body = { raceId: randomUUID(), game, mode: 'solo', startedAt: now.toISOString(), endedAt: now.toISOString(), totalRacers: 2, winnerName: 'Solo', winnerTimeMs: 60_000, winnerCustomerId: c.id, entries: [entry] }
    const ok = await call('POST', '/v1/derby/races/player', c.token, body)
    expect(ok.body.recorded).toBe(true)
    expect((ok.body.rewards as Array<{ arcadePointsEarned: number }>)[0]?.arcadePointsEarned).toBe(15)
    expect((await call('POST', '/v1/derby/races/player', c.token, { ...body, raceId: randomUUID(), totalRacers: 9 })).status).toBe(400)
  })

  it('records races idempotently, caps daily points at 5, unlocks checkered-scarf at 3 wins, and updates leaderboard', async () => {
    now = T
    const winner = await createCustomer('Turbo')
    const runner = await createCustomer('Kape')
    await checkinCustomer(winner.token)
    await checkinCustomer(runner.token)

    const submitRace = async (raceId: string, wTime: number, rTime: number, wTaps = 80, rTaps = 65) =>
      call('POST', '/v1/derby/races', device, {
        raceId,
        startedAt: new Date(now.getTime() - 20_000).toISOString(),
        endedAt: now.toISOString(),
        totalRacers: 4,
        winnerName: 'Turbo',
        winnerTimeMs: wTime,
        winnerCustomerId: winner.id,
        entries: [
          { customerId: winner.id, rank: 1, finishTimeMs: wTime, tapCount: wTaps, usedBoost: true },
          { customerId: runner.id, rank: 2, finishTimeMs: rTime, tapCount: rTaps, usedBoost: false },
        ],
      })

    // Race 1: Winner gets +3 (1 play + 2 win), runner gets +1.
    const race1Id = randomUUID()
    const r1 = await submitRace(race1Id, 14_200, 15_900)
    expect(r1.status).toBe(200)
    expect(r1.body.recorded).toBe(true)
    expect(r1.body.duplicate).toBe(false)
    const rewards1 = r1.body.rewards as Array<{ customerId: string; pointsAwarded: number; unlockedScarfNow: boolean }>
    expect(rewards1.find((x) => x.customerId === winner.id)?.pointsAwarded).toBe(3)
    expect(rewards1.find((x) => x.customerId === runner.id)?.pointsAwarded).toBe(1)

    // Duplicate submission is a safe no-op.
    const dup = await submitRace(race1Id, 14_200, 15_900)
    expect(dup.status).toBe(200)
    expect(dup.body.recorded).toBe(false)
    expect(dup.body.duplicate).toBe(true)

    // Race 2: Winner earns only +2 (capped at 5/day: 3 + 2 = 5). Runner with < 10 taps earns 0.
    const r2 = await submitRace(randomUUID(), 13_800, 18_000, 90, 5)
    expect(r2.status).toBe(200)
    const rewards2 = r2.body.rewards as Array<{ customerId: string; pointsAwarded: number; derbyWins: number }>
    expect(rewards2.find((x) => x.customerId === winner.id)?.pointsAwarded).toBe(2)
    expect(rewards2.find((x) => x.customerId === runner.id)?.pointsAwarded).toBe(0)

    // Race 3: Winner earns +0 (already at 5/day cap), reaches 3 wins, unlocks checkered-scarf!
    const r3 = await submitRace(randomUUID(), 13_500, 15_500)
    expect(r3.status).toBe(200)
    const rewards3 = r3.body.rewards as Array<{ customerId: string; pointsAwarded: number; derbyWins: number; unlockedScarfNow: boolean }>
    const w3 = rewards3.find((x) => x.customerId === winner.id)!
    expect(w3.pointsAwarded).toBe(0)
    expect(w3.derbyWins).toBe(3)
    expect(w3.unlockedScarfNow).toBe(true)

    // Winner can now see unlockedScarf: true on /join and equip checkered-scarf!
    const joinAfter = await call('POST', '/v1/derby/join', winner.token)
    expect(joinAfter.body.unlockedScarf).toBe(true)
    expect(joinAfter.body.todayPointsEarned).toBe(5)

    const equip = await call('PUT', '/v1/me/cat', winner.token, {
      name: 'Turbo',
      look: { coat: 'ginger', neck: 'checkered-scarf' },
      showOnWall: true,
    })
    expect(equip.status).toBe(200)

    // Leaderboard shows Turbo #1 (best time 13_500, 3 wins) and Kape #2.
    const lb = await call('GET', '/v1/derby/leaderboard')
    expect(lb.status).toBe(200)
    const fastest = lb.body.todayFastest as Array<{ catName: string; bestTimeMs: number }>
    const champs = lb.body.weeklyChamps as Array<{ catName: string; wins: number }>
    expect(fastest[0]?.catName).toBe('Turbo')
    expect(fastest[0]?.bestTimeMs).toBe(13_500)
    expect(fastest[1]?.catName).toBe('Kape')
    expect(champs[0]?.catName).toBe('Turbo')
    expect(champs[0]?.wins).toBe(3)
  })

  it('scales down solo arcade points (15 win / 5 play) and enforces the 60/day solo arcade cap without capping multiplayer', async () => {
    now = new Date(T.getTime() + 24 * 60 * 60_000) // Next Manila day so prior test points do not mix
    const soloPlayer = await createCustomer('Lungo')
    const rival = await createCustomer('Cortado')
    await checkinCustomer(soloPlayer.token)
    await checkinCustomer(rival.token)

    expect(arcadePointsForRank(1, 10, 'solo')).toBe(SOLO_WIN_ARCADE_POINTS)
    expect(arcadePointsForRank(2, 10, 'solo')).toBe(SOLO_PLAY_ARCADE_POINTS)
    expect(arcadePointsForRank(1, 4, 'solo')).toBe(0)
    expect(arcadePointsForRank(1, 10, 'party')).toBe(100)

    const submitSolo = async (opts: { game?: 'hop' | 'rush' | 'pour'; mode?: 'solo' | 'party'; rank: number; taps: number }) =>
      call('POST', '/v1/derby/races/player', soloPlayer.token, {
        raceId: randomUUID(),
        game: opts.game ?? 'hop',
        mode: opts.mode ?? 'solo',
        startedAt: new Date(now.getTime() - 25_000).toISOString(),
        endedAt: now.toISOString(),
        totalRacers: 1,
        winnerName: 'Lungo',
        winnerTimeMs: 25_000,
        winnerCustomerId: opts.rank === 1 ? soloPlayer.id : null,
        entries: [
          {
            customerId: soloPlayer.id,
            rank: opts.rank,
            finishTimeMs: 25_000,
            tapCount: opts.taps,
            usedBoost: false,
          },
        ],
      })

    type SoloRewardRow = {
      customerId: string
      arcadePointsEarned: number
      soloArcadePointsToday?: number
      soloDailyArcadeCap?: number
    }

    // 1) Low-effort AFK solo run (< 5 taps) earns 0 arcade points.
    const afk = await submitSolo({ game: 'hop', rank: 2, taps: 2 })
    expect(afk.status).toBe(200)
    expect((afk.body.rewards as SoloRewardRow[])[0]?.arcadePointsEarned).toBe(0)

    // 2) Solo loss (>= 5 taps) earns 5 arcade points (down from 60).
    const loss = await submitSolo({ game: 'pour', rank: 2, taps: 9 })
    expect(loss.status).toBe(200)
    const lossReward = (loss.body.rewards as SoloRewardRow[])[0]!
    expect(lossReward.arcadePointsEarned).toBe(5)
    expect(lossReward.soloArcadePointsToday).toBe(5)
    expect(lossReward.soloDailyArcadeCap).toBe(SOLO_DAILY_ARCADE_POINT_CAP)

    // 3) Solo wins earn 15 each even if a caller tries to spoof mode='party' on a solo-only game ('rush').
    const win1 = await submitSolo({ game: 'rush', mode: 'party', rank: 1, taps: 24 })
    expect((win1.body.rewards as SoloRewardRow[])[0]?.arcadePointsEarned).toBe(15) // total 20
    const win2 = await submitSolo({ game: 'hop', rank: 1, taps: 20 })
    expect((win2.body.rewards as SoloRewardRow[])[0]?.arcadePointsEarned).toBe(15) // total 35
    const win3 = await submitSolo({ game: 'pour', rank: 1, taps: 9 })
    expect((win3.body.rewards as SoloRewardRow[])[0]?.arcadePointsEarned).toBe(15) // total 50

    // 4) Next solo win is clamped to the remaining 10 pts of the 60/day solo cap!
    const win4 = await submitSolo({ game: 'hop', rank: 1, taps: 22 })
    const win4Reward = (win4.body.rewards as SoloRewardRow[])[0]!
    expect(win4Reward.arcadePointsEarned).toBe(10)
    expect(win4Reward.soloArcadePointsToday).toBe(60)

    // 5) Further solo wins the same day earn 0 arcade points.
    const win5 = await submitSolo({ game: 'rush', rank: 1, taps: 30 })
    const win5Reward = (win5.body.rewards as SoloRewardRow[])[0]!
    expect(win5Reward.arcadePointsEarned).toBe(0)
    expect(win5Reward.soloArcadePointsToday).toBe(60)

    // 6) Playing a real multiplayer 2P Duel still earns full multiplayer arcade points!
    const duel = await call('POST', '/v1/derby/races', device, {
      raceId: randomUUID(),
      game: 'tug',
      mode: 'duel',
      startedAt: new Date(now.getTime() - 20_000).toISOString(),
      endedAt: now.toISOString(),
      totalRacers: 2,
      winnerName: 'Lungo',
      winnerTimeMs: 20_000,
      winnerCustomerId: soloPlayer.id,
      entries: [
        { customerId: soloPlayer.id, rank: 1, finishTimeMs: 20_000, tapCount: 40, usedBoost: false },
        { customerId: rival.id, rank: 2, finishTimeMs: 20_000, tapCount: 35, usedBoost: false },
      ],
    })
    expect(duel.status).toBe(200)
    const duelRewards = duel.body.rewards as SoloRewardRow[]
    expect(duelRewards.find((r) => r.customerId === soloPlayer.id)?.arcadePointsEarned).toBe(100)
    expect(duelRewards.find((r) => r.customerId === rival.id)?.arcadePointsEarned).toBe(60)

    // Total ledger balance for Lungo = 60 (capped solo) + 100 (duel win) = 160 (+ 10 check-in bonus if credited).
    const [ledger] = await db.sql<{ total: number }[]>`
      select coalesce(sum(delta), 0)::int as total
      from arcade_points_ledger
      where customer_id = ${soloPlayer.id} and reason = 'arcade_game'`
    expect(ledger?.total).toBe(160)

    // 7) A 4P Cat Tanks match is stored under its own name and pays every place.
    const tanksId = randomUUID()
    const tanks = await call('POST', '/v1/derby/races', device, {
      raceId: tanksId,
      game: 'tanks',
      mode: 'party',
      startedAt: new Date(now.getTime() - 90_000).toISOString(),
      endedAt: now.toISOString(),
      totalRacers: 2,
      winnerName: 'Lungo',
      winnerTimeMs: 90_000,
      winnerCustomerId: soloPlayer.id,
      entries: [
        { customerId: soloPlayer.id, rank: 1, finishTimeMs: 60_000, tapCount: 40, usedBoost: false },
        { customerId: rival.id, rank: 2, finishTimeMs: 60_000, tapCount: 35, usedBoost: false },
      ],
    })
    expect(tanks.status).toBe(200)
    expect((tanks.body.rewards as SoloRewardRow[]).find((r) => r.customerId === soloPlayer.id)?.arcadePointsEarned).toBe(100)
    const [saved] = await db.sql<{ game: string; mode: string }[]>`select game, mode from derby_races where id = ${tanksId}`
    expect(saved).toEqual({ game: 'tanks', mode: 'party' })
  })

  it('accepts every Arcade game, and pays the solo rate when only one person played', async () => {
    now = new Date(T.getTime() + 2 * 24 * 60 * 60_000)
    const me = await createCustomer('Ristretto')
    const rival = await createCustomer('Affogato')
    const loner = await createCustomer('Lungo')
    await checkinCustomer(me.token)
    await checkinCustomer(rival.token)
    await checkinCustomer(loner.token)
    const play = (game: string, people: string[]) =>
      call('POST', '/v1/derby/races', device, {
        raceId: randomUUID(), game, mode: 'duel',
        startedAt: new Date(now.getTime() - 60_000).toISOString(), endedAt: now.toISOString(),
        totalRacers: 2, winnerName: 'Ristretto', winnerTimeMs: 60_000, winnerCustomerId: people[0],
        entries: people.map((customerId, i) => ({ customerId, rank: i + 1, finishTimeMs: 60_000, tapCount: 12, usedBoost: false })),
      })
    const earned = (r: { body: Json }, id: string) =>
      (r.body.rewards as Array<{ customerId: string; arcadePointsEarned: number }>).find((x) => x.customerId === id)?.arcadePointsEarned

    for (const game of ARCADE_GAMES) expect((await play(game, [me.id, rival.id])).status, game).toBe(200)
    expect(earned(await play('sumo', [me.id, rival.id]), me.id)).toBe(100)

    const alone: (number | undefined)[] = []
    for (let i = 0; i < 5; i++) alone.push(earned(await play('sumo', [loner.id]), loner.id))
    expect(alone).toEqual([15, 15, 15, 15, 0]) // 60 a day against computer cats
  })

  it('scores a phone-sent duel as solo when the other cat is not in the shop', async () => {
    now = new Date(T.getTime() + 3 * 24 * 60 * 60_000)
    const me = await createCustomer('Doppio')
    const friend = await createCustomer('Breve')
    await checkinCustomer(me.token)
    const send = () =>
      call('POST', '/v1/derby/races/player', me.token, {
        raceId: randomUUID(), game: 'sumo', mode: 'duel',
        startedAt: new Date(now.getTime() - 60_000).toISOString(), endedAt: now.toISOString(),
        totalRacers: 2, winnerName: 'Doppio', winnerTimeMs: 60_000, winnerCustomerId: me.id,
        entries: [me.id, friend.id].map((customerId, i) => ({ customerId, rank: i + 1, finishTimeMs: 60_000, tapCount: 12, usedBoost: false })),
      })
    const points = (r: { body: Json }) => (r.body.rewards as Array<{ arcadePointsEarned: number }>).map((x) => x.arcadePointsEarned)
    expect(points(await send())).toEqual([15])
    await checkinCustomer(friend.token)
    expect(points(await send()).sort((a, b) => b - a)[0]).toBe(100)
  })
})
