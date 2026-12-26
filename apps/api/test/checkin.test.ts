import { randomUUID } from 'node:crypto'
import { CHECKINS_PER_MINUTE, MAX_VISITORS, staticWallCode, VISIT_OPEN_UNTIL, wallCode, wallMinute, type PullState } from '@kennko/core'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { verifierFromJwks, type AppEnv } from '../src/auth.js'
import { createApp } from '../src/create-app.js'
import { fakeAuthAdmin, fakeProofs, inlineDefer, type FakeAuthAdmin } from './fakes.js'
import { startTestDb, type TestDb } from './pg.js'
import { seedDevice } from './sync-helpers.js'

const ISSUER = 'http://supabase.test/auth/v1'
const MIN = 60_000
const M = wallMinute(Date.parse('2026-11-21T02:00:00Z'))
/** Minute `M` plus 30 seconds. */
const T = new Date(M * MIN + 30_000)
const at = (ms: number) => new Date(T.getTime() + ms)

type Json = Record<string, unknown>

describe('POST /v1/checkin and the visitors in the pull', () => {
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
    // The first pull creates the secret; the test reads it from the database.
    const first = await pull()
    const [row] = await db.sql<{ checkin_secret: string }[]>`select checkin_secret from shop_secrets where id = 1`
    secret = row!.checkin_secret
    expect(first.checkin).toEqual({ secret, url: 'https://kennkokape.com/here' })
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
    return { status: res.status, headers: res.headers, body: (text ? JSON.parse(text) : null) as Json }
  }
  async function pull(): Promise<PullState> {
    const r = await call('GET', '/v1/sync/pull', device)
    expect(r.status).toBe(200)
    return r.body as unknown as PullState
  }
  /** A signed-in person; with `join`, a Kennko card (and so a cat). */
  async function person(join = true) {
    const id = randomUUID()
    const email = `${id.slice(0, 8)}@x.test`
    await db.sql`insert into auth.users (id, email) values (${id}, ${email})`
    auth.users[id] = { email, emailConfirmed: true, createdAt: '2026-11-10T00:00:00Z', name: 'Ana' }
    const jwt = await sign(id)
    if (join) {
      const r = await call('POST', '/v1/me/join', jwt, { ageConfirmed: true, privacyVersion: '2026-11' })
      expect(r.status).toBe(200)
    }
    return { id, jwt }
  }
  /** The wall's code for the minute holding `when`. */
  const codeFor = (when: Date, s = secret) => wallCode(s, wallMinute(when.getTime()))
  const checkin = (jwt: string | undefined, code: unknown) => call('POST', '/v1/checkin', jwt, { code })
  const visitOf = async (id: string) =>
    (await db.sql<{ visit_key: string; started_at: Date; ends_at: Date; source: string }[]>`
      select visit_key, started_at, ends_at, source from visits where customer_id = ${id}`)[0]
  const catOf = async (id: string) => (await db.sql<{ name: string }[]>`select name from cats where customer_id = ${id}`)[0]!

  describe('the wall code', () => {
    it('wall code accepted for the current and previous minute only', async () => {
      now = T
      const p = await person()
      const code = await codeFor(T)

      const ok = await checkin(p.jwt, code)
      expect(ok.status).toBe(200)
      expect(ok.headers.get('cache-control')).toBe('no-store')
      // The same code a minute later (minute M + 1) is the previous minute: still accepted.
      now = at(MIN)
      expect((await checkin(p.jwt, code)).status).toBe(200)
      // Two minutes later (minute M + 2) it has changed.
      now = at(2 * MIN)
      const late = await checkin(p.jwt, code)
      expect(late.status).toBe(400)
      expect(late.body).toEqual({ code: 'BAD_WALL_CODE', message: 'That code has changed. Scan the wall again.' })

      // No future minute.
      now = T
      const q = await person()
      const future = await checkin(q.jwt, await wallCode(secret, M + 1))
      expect(future.status).toBe(400)
      expect(future.body.code).toBe('BAD_WALL_CODE')
      // Another secret's code.
      const other = await checkin(q.jwt, await codeFor(T, 'x'.repeat(43)))
      expect(other.status).toBe(400)
      expect(await visitOf(q.id)).toBeUndefined()
      // Garbage (from someone else, as each try counts towards the rate limit).
      const g = await person()
      for (const junk of ['../..', 'a'.repeat(40), '', code.toUpperCase(), 12345678, null]) {
        const r = await checkin(g.jwt, junk)
        expect(r.status, String(junk)).toBe(400)
        expect(r.body.code).toBe('BAD_WALL_CODE')
      }
      expect(await visitOf(g.id)).toBeUndefined()
    })

    it('accepts the static shop code at any time', async () => {
      const p = await person()
      const s = await staticWallCode(secret)
      now = T
      expect((await checkin(p.jwt, s)).status).toBe(200)
      now = at(6 * 60 * MIN)
      expect((await checkin(p.jwt, s)).status).toBe(200)
      now = T
    })
  })

  describe('visits', () => {
    it('a cat stays in with no time limit; scanning again keeps the visit, and only leaving ends it', async () => {
      now = T
      const p = await person()
      const first = await checkin(p.jwt, await codeFor(T))
      expect(first.body).toEqual({ endsAt: VISIT_OPEN_UNTIL, onWall: true, pointsAwarded: 15 })
      const v1 = (await visitOf(p.id))!
      expect(v1.started_at).toEqual(T)
      expect(v1.source).toBe('checkin')

      // Three days later it is still on the wall, and nobody has touched it.
      now = at(3 * 24 * 60 * MIN)
      expect((await pull()).visitors!.map((x) => x.key)).toContain(v1.visit_key)
      const second = await checkin(p.jwt, await codeFor(now))
      expect(second.body).toEqual({ endsAt: VISIT_OPEN_UNTIL, onWall: true, pointsAwarded: 15 }) // a new day's arrival points
      const v2 = (await visitOf(p.id))!
      expect(v2.visit_key).toBe(v1.visit_key)
      expect(v2.started_at).toEqual(now) // the newest arrival again, for a full wall
      expect((await checkin(p.jwt, await codeFor(now))).body.pointsAwarded).toBe(0)

      // Its owner takes it out, then walks it in again: a new visit.
      const left = await app.request('/v1/checkin', { method: 'DELETE', headers: { Authorization: `Bearer ${p.jwt}` } })
      expect(await left.json()).toEqual({ ok: true, removed: true })
      now = at(3 * 24 * 60 * MIN + 5 * MIN)
      expect((await pull()).visitors!.map((x) => x.key)).not.toContain(v1.visit_key)
      await checkin(p.jwt, await codeFor(now))
      expect((await visitOf(p.id))!.visit_key).not.toBe(v1.visit_key)
      await db.sql`delete from visits`
      now = T
    })

    it(`the ${CHECKINS_PER_MINUTE + 1}th check-in in a minute is 429, even with a valid code`, async () => {
      now = T
      const p = await person()
      const code = await codeFor(T)
      for (let i = 0; i < CHECKINS_PER_MINUTE; i++) expect((await checkin(p.jwt, code)).status).toBe(200)
      const r = await checkin(p.jwt, code)
      expect(r.status).toBe(429)
      expect(r.body.code).toBe('RATE_LIMITED')
    })

    it('no card is 404 NOT_JOINED; no token is 401', async () => {
      now = T
      const p = await person(false)
      const r = await checkin(p.jwt, await codeFor(T))
      expect(r.status).toBe(404)
      expect(r.body.code).toBe('NOT_JOINED')
      expect((await checkin(undefined, await codeFor(T))).status).toBe(401)
    })

    it('a customer from before the cats deploy (no cat) gets one at check-in', async () => {
      now = T
      const p = await person()
      await db.sql`delete from cats where customer_id = ${p.id}`
      expect((await checkin(p.jwt, await codeFor(T))).status).toBe(200)
      expect((await catOf(p.id)).name).toBeTruthy()
    })
  })

  describe('who is on the wall', () => {
    it('"Show me on the wall" off: the visit is kept but the cat is not in the pull until switched on; hidden by admin never is', async () => {
      now = T
      const p = await person()
      await db.sql`update cats set show_on_wall = false where customer_id = ${p.id}`
      const r = await checkin(p.jwt, await codeFor(T))
      expect(r.status).toBe(200)
      expect(r.body.onWall).toBe(false)
      const v = (await visitOf(p.id))!
      expect(v).toBeDefined()
      expect((await pull()).visitors!.map((x) => x.key)).not.toContain(v.visit_key)

      await db.sql`update cats set show_on_wall = true where customer_id = ${p.id}`
      const seen = (await pull()).visitors!.find((x) => x.key === v.visit_key)
      expect(seen).toMatchObject({ name: (await catOf(p.id)).name, endsAt: VISIT_OPEN_UNTIL })

      await db.sql`update cats set hidden_by_admin = true where customer_id = ${p.id}`
      expect((await pull()).visitors!.map((x) => x.key)).not.toContain(v.visit_key)
      const again = await checkin(p.jwt, await codeFor(T))
      expect(again.body.onWall).toBe(false)
    })

    it(`at most ${MAX_VISITORS}: 14 active visits give the newest ${MAX_VISITORS}; ended visits never show`, async () => {
      await db.sql`delete from visits` // the cats of the tests above are still in
      now = at(24 * 60 * MIN)
      const started: { key: string; startedAt: Date }[] = []
      for (let i = 0; i < 14; i++) {
        const p = await person()
        const key = randomUUID()
        const startedAt = new Date(now.getTime() - (i + 1) * MIN)
        await db.sql`insert into visits (customer_id, visit_key, source, started_at, ends_at)
          values (${p.id}, ${key}, 'checkin', ${startedAt}, ${new Date(now.getTime() + 60 * MIN)})`
        started.push({ key, startedAt })
      }
      // Ended a second ago, started most recently of all: still never shown.
      const gone = await person()
      await db.sql`insert into visits (customer_id, visit_key, source, started_at, ends_at)
        values (${gone.id}, ${randomUUID()}, 'checkin', ${new Date(now.getTime() - 1000 * 30)}, ${new Date(now.getTime() - 1000)})`

      const visitors = (await pull()).visitors!
      expect(visitors).toHaveLength(MAX_VISITORS)
      expect(visitors.map((v) => v.key)).toEqual(started.slice(0, MAX_VISITORS).map((s) => s.key))
      now = T
    })

    it('DELETE /v1/checkin lets a customer remove their own cat; DELETE /v1/checkin/visitors/:key lets a till remove a visitor', async () => {
      now = T
      const a = await person()
      const b = await person()
      const s = await staticWallCode(secret)
      expect((await checkin(a.jwt, s)).status).toBe(200)
      expect((await checkin(b.jwt, s)).status).toBe(200)
      const va = (await visitOf(a.id))!
      const vb = (await visitOf(b.id))!

      const resSelf = await app.request('/v1/checkin', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${a.jwt}` },
      })
      expect(resSelf.status).toBe(200)
      expect(await resSelf.json()).toEqual({ ok: true, removed: true })
      expect((await pull()).visitors!.map((x) => x.key)).not.toContain(va.visit_key)

      const resTill = await app.request(`/v1/checkin/visitors/${encodeURIComponent(vb.visit_key)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${device}` },
      })
      expect(resTill.status).toBe(200)
      expect(await resTill.json()).toEqual({ ok: true, removed: true })
      expect((await pull()).visitors!.map((x) => x.key)).not.toContain(vb.visit_key)
    })

    it("DELETE /v1/checkin/visitors: the till takes every cat out, also those past the wall's limit or set to stay home", async () => {
      now = T
      const clear = (auth: string) => app.request('/v1/checkin/visitors', { method: 'DELETE', headers: { Authorization: `Bearer ${auth}` } })
      await clear(device) // the cats of the tests above
      now = at(MIN)
      const s = await staticWallCode(secret)
      const people = []
      for (let i = 0; i < MAX_VISITORS + 2; i++) people.push(await person())
      for (const p of people) expect((await checkin(p.jwt, s)).status).toBe(200)
      await db.sql`update cats set show_on_wall = false where customer_id = ${people[0]!.id}`

      // Only a till or staff may: a customer's own sign-in is refused and nobody leaves.
      expect((await clear(people[0]!.jwt)).status).toBe(403)
      expect((await pull()).visitors!).toHaveLength(MAX_VISITORS)

      const res = await clear(device)
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, removed: MAX_VISITORS + 2 })
      expect((await pull()).visitors!).toEqual([])
      expect(await (await clear(device)).json()).toEqual({ ok: true, removed: 0 })

      // Scanning again brings a cat back.
      now = at(2 * MIN)
      await checkin(people[1]!.jwt, s)
      expect((await pull()).visitors!).toHaveLength(1)
      now = T
    })

    it('staff see every cat that is in and can take one or all out from admin; customers and guests cannot', async () => {
      now = T
      await db.sql`delete from visits`
      const s = await staticWallCode(secret)
      const a = await person()
      const b = await person()
      expect((await checkin(a.jwt, s)).status).toBe(200)
      now = at(MIN)
      expect((await checkin(b.jwt, s)).status).toBe(200)
      await db.sql`update cats set show_on_wall = false where customer_id = ${a.id}`
      const boss = await person(false)
      await db.sql`insert into staff (user_id, email, full_name, role) values (${boss.id}, 'bea@x.test', 'Bea', 'barista')`

      expect((await call('GET', '/v1/checkin/visitors')).status).toBe(401)
      expect((await call('GET', '/v1/checkin/visitors', a.jwt)).status).toBe(403)
      const list = await call('GET', '/v1/checkin/visitors', boss.jwt)
      expect(list.status).toBe(200)
      const va = (await visitOf(a.id))!
      const vb = (await visitOf(b.id))!
      // Newest first, the one set to stay off the wall included, and nothing about the person.
      expect(list.body).toEqual({ cats: [
        { key: vb.visit_key, name: (await catOf(b.id)).name, look: expect.any(Object), since: at(MIN).toISOString(), onWall: true },
        { key: va.visit_key, name: (await catOf(a.id)).name, look: expect.any(Object), since: T.toISOString(), onWall: false },
      ] })

      expect((await call('DELETE', `/v1/checkin/visitors/${vb.visit_key}`, a.jwt)).status).toBe(403)
      expect((await call('DELETE', '/v1/checkin/visitors/not-a-key', boss.jwt)).body).toEqual({ ok: true, removed: false })
      expect((await call('DELETE', `/v1/checkin/visitors/${vb.visit_key}`, boss.jwt)).body).toEqual({ ok: true, removed: true })
      expect((await pull()).visitors!).toEqual([])
      expect((await call('DELETE', '/v1/checkin/visitors', boss.jwt)).body).toEqual({ ok: true, removed: 1 })
      expect((await call('GET', '/v1/checkin/visitors', boss.jwt)).body).toEqual({ cats: [] })
      now = T
    })
  })
})
