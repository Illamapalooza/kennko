import { randomUUID } from 'node:crypto'
import { wallCode, wallMinute } from '@kennko/core'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { verifierFromJwks, type AppEnv } from '../src/auth.js'
import { createApp } from '../src/create-app.js'
import { manilaWeekStart } from '../src/derby/derby.js'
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
})
