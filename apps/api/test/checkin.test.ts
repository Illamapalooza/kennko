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
        { key: vb.visit_key, name: (await catOf(b.id)).name, look: expect.any(Object), since: at(MIN).toISOString(), onWall: true, mess: 0 },
        { key: va.visit_key, name: (await catOf(a.id)).name, look: expect.any(Object), since: T.toISOString(), onWall: false, mess: 0 },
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

  describe('cats get messy without an order', () => {
    const DAY = 24 * 60 * MIN
    /** A paid counter sale, unless told otherwise, made at `when`. */
    let ticket = 500
    const order = async (owner: { customer_id?: string; customer_user_id?: string }, when: Date, status = 'paid') => {
      const [row] = await db.sql<{ id: string }[]>`
        insert into orders (channel, fulfilment, business_day, ticket_series, ticket_number, customer_name, prep_status, payment_status,
          subtotal_centavos, discount_centavos, delivery_fee_centavos, total_centavos, device_id, customer_id, customer_user_id, created_at)
        select 'counter', 'dine_in', '2026-11-21', 'C', ${ticket++}, 'Ana', 'completed', ${status}, 12000, 0, 0, 12000, id,
          ${owner.customer_id ?? null}, ${owner.customer_user_id ?? null}, ${when} from devices limit 1
        returning id`
      return row!.id
    }
    const messOf = async (jwt: string) => ((await call('GET', '/v1/me', jwt)).body.customer as { cat: { mess: number } }).cat.mess

    it('clean at first, then scruffy at 3 days, dirty at 7 and very messy at 14, for the owner, the Arcade and the pull', async () => {
      now = T
      await db.sql`delete from visits`
      const p = await person()
      expect((await checkin(p.jwt, await staticWallCode(secret))).status).toBe(200)
      const key = (await visitOf(p.id))!.visit_key
      for (const [days, mess] of [[0, 0], [2.9, 0], [3, 1], [7, 2], [14, 3]] as const) {
        now = at(days * DAY)
        expect(await messOf(await sign(p.id))).toBe(mess)
        const join = await call('POST', '/v1/derby/join', await sign(p.id))
        expect((join.body.cat as { look: { mess?: number } }).look.mess).toBe(mess || undefined)
        const state = await pull()
        // Tills from before messy cats refuse a visitor with a fifth key or a look with an unknown one.
        expect(Object.keys(state.visitors![0]!).sort()).toEqual(['endsAt', 'key', 'look', 'name'])
        expect(state.visitors![0]!.look).not.toHaveProperty('mess')
        expect(state.visitorMess).toEqual(mess ? { [key]: mess } : {})
        const cafe = (await call('GET', '/v1/wall')).body as { visitors: { look: { mess?: number } }[] }
        expect(cafe.visitors[0]!.look.mess).toBe(mess || undefined)
      }
      now = T
    })

    /** Finishes a solo Arcade game now, on the customer's own phone. Its reward says how messy the cat is after it. */
    const play = async (id: string, taps = 20) => {
      const r = await call('POST', '/v1/derby/races/player', await sign(id), {
        // The phone's clock is an hour slow: the server's own time is what counts.
        raceId: randomUUID(), game: 'hop', mode: 'solo', startedAt: new Date(now.getTime() - 61 * MIN).toISOString(), endedAt: new Date(now.getTime() - 60 * MIN).toISOString(),
        totalRacers: 1, winnerName: 'Mochi', winnerTimeMs: 20_000, winnerCustomerId: null,
        entries: [{ customerId: id, rank: 2, finishTimeMs: 20_000, tapCount: taps, usedBoost: false }],
      })
      expect(r.status).toBe(200)
      return (r.body.rewards as { mess: number }[])[0]!.mess
    }

    it('a paid order is one step cleaner, at the counter or online; an unpaid or refunded one does nothing', async () => {
      now = T
      const p = await person()
      const other = await person()
      now = at(20 * DAY)
      const jwt = await sign(p.id)
      expect(await messOf(jwt)).toBe(3)
      await order({ customer_id: p.id }, now, 'refunded')
      await order({ customer_id: p.id }, now, 'unpaid')
      await order({ customer_id: other.id }, now)
      expect(await messOf(jwt)).toBe(3)
      await order({ customer_id: p.id }, now)
      expect(await messOf(jwt)).toBe(2)
      const paid = await order({ customer_user_id: p.id }, now)
      expect(await messOf(jwt)).toBe(1)
      await db.sql`update orders set payment_status = 'refunded' where id = ${paid}`
      expect(await messOf(jwt)).toBe(2)
      now = T
    })

    it('a game after a paid order is the full clean; a game without one, or one nobody really played, is not', async () => {
      now = T
      const p = await person()
      expect((await checkin(p.jwt, await staticWallCode(secret))).status).toBe(200)
      now = at(20 * DAY)
      const jwt = await sign(p.id)
      const cat = async () => ((await call('GET', '/v1/me', jwt)).body.customer as { cat: { mess: number; playToClean: boolean } }).cat
      expect(await play(p.id)).toBe(3)
      now = at(20 * DAY + 5 * MIN)
      await order({ customer_id: p.id }, now)
      now = at(20 * DAY + 10 * MIN)
      expect(await cat()).toMatchObject({ mess: 2, playToClean: true })
      expect(await play(p.id, 0)).toBe(2)
      expect(await play(p.id)).toBe(0)
      expect(await cat()).toMatchObject({ mess: 0, playToClean: false })
      now = T
    })

    it('staff can clean a cat that is in; customers, guests and tills cannot, and a cat that left is not found', async () => {
      now = T
      await db.sql`delete from visits`
      const p = await person()
      expect((await checkin(p.jwt, await staticWallCode(secret))).status).toBe(200)
      const path = `/v1/checkin/visitors/${(await visitOf(p.id))!.visit_key}/clean`
      const boss = await person(false)
      await db.sql`insert into staff (user_id, email, full_name, role) values (${boss.id}, 'cy@x.test', 'Cy', 'barista')`
      now = at(8 * DAY)
      const staff = await sign(boss.id)
      expect(((await call('GET', '/v1/checkin/visitors', staff)).body.cats as { mess: number }[])[0]!.mess).toBe(2)
      expect((await call('POST', path)).status).toBe(401)
      expect((await call('POST', path, await sign(p.id))).status).toBe(403)
      expect((await call('POST', path, device)).status).toBe(401)
      expect((await call('POST', '/v1/checkin/visitors/not-a-key/clean', staff)).body).toEqual({ ok: true, cleaned: false })
      expect((await call('POST', path, staff)).body).toEqual({ ok: true, cleaned: true })
      expect(await messOf(await sign(p.id))).toBe(0)
      await call('DELETE', '/v1/checkin/visitors', staff)
      expect((await call('POST', path, staff)).body).toEqual({ ok: true, cleaned: false })
      now = T
    })

    it("a manager sees every customer's cat, in the cafe or not, the messiest first; baristas and customers cannot", async () => {
      now = T
      await db.sql`delete from visits`
      const messy = await person()
      const clean = await person()
      const noCat = await person()
      await db.sql`delete from cats where customer_id = ${noCat.id}`
      now = at(8 * DAY)
      await order({ customer_id: clean.id }, now)
      await order({ customer_user_id: clean.id }, now)
      expect((await checkin(await sign(clean.id), await staticWallCode(secret))).status).toBe(200)
      const mia = await person(false)
      const bo = await person(false)
      await db.sql`insert into staff (user_id, email, full_name, role) values
        (${mia.id}, 'mia@x.test', 'Mia', 'manager'), (${bo.id}, 'bo@x.test', 'Bo', 'barista')`

      expect((await call('GET', '/v1/customers/cats')).status).toBe(401)
      expect((await call('GET', '/v1/customers/cats', await sign(messy.id))).status).toBe(403)
      expect((await call('GET', '/v1/customers/cats', await sign(bo.id))).status).toBe(403)
      const r = await call('GET', '/v1/customers/cats', await sign(mia.id))
      expect(r.status).toBe(200)
      expect(r.headers.get('cache-control')).toBe('no-store')
      const cats = r.body.cats as { customerId: string; mess: number }[]
      expect(cats).toHaveLength((await db.sql`select 1 from cats`).length)
      expect(cats.map((c) => c.mess)).toEqual(cats.map((c) => c.mess).sort((a, b) => b - a))
      const row = (id: string) => cats.find((c) => c.customerId === id)
      expect(row(messy.id)).toEqual({
        customerId: messy.id, publicCode: expect.stringMatching(/^KC-/), displayName: 'Ana', name: (await catOf(messy.id)).name,
        look: expect.any(Object), mess: 2, inCafe: false,
      })
      expect(row(clean.id)).toMatchObject({ mess: 0, inCafe: true })
      expect(row(noCat.id)).toBeUndefined()
      now = T
    })
  })
})
