import { randomUUID } from 'node:crypto'
import type { MeView } from '@kennko/core'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { verifierFromJwks } from '../src/auth.js'
import { createApp } from '../src/create-app.js'
import { fakeAuthAdmin, fakeProofs, inlineDefer } from './fakes.js'
import { startTestDb, type TestDb } from './pg.js'
import { seedDevice } from './sync-helpers.js'

const ISSUER = 'https://kennko.test/auth/v1'
const NOW = new Date('2026-12-02T12:00:00Z')
const OWNER = '00000000-0000-4000-8000-0000000000b1'

describe('points separation (arcade vs order) and vouchers system', () => {
  let db: TestDb
  let app: ReturnType<typeof createApp>
  let sign: (sub: string) => Promise<string>
  let auth: ReturnType<typeof fakeAuthAdmin>
  let ownerJwt: string

  beforeAll(async () => {
    db = await startTestDb()
    await db.sql`insert into auth.users (id, email) values (${OWNER}, 'owner@kennko.test')`
    await db.sql`insert into staff (id, user_id, email, full_name, role, is_active)
      values (${OWNER}, ${OWNER}, 'owner@kennko.test', 'Owner', 'owner', true)`

    const pair = await generateKeyPair('ES256')
    const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'v1', use: 'sig', alg: 'ES256' }
    sign = (sub) =>
      new SignJWT({})
        .setProtectedHeader({ alg: 'ES256', kid: 'v1' })
        .setSubject(sub)
        .setIssuer(ISSUER)
        .setAudience('authenticated')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(pair.privateKey)
    ownerJwt = await sign(OWNER)
    auth = fakeAuthAdmin()
    app = createApp({
      sql: db.sql,
      verifyUser: verifierFromJwks(createLocalJWKSet({ keys: [jwk] }), ISSUER),
      proofs: fakeProofs(),
      authAdmin: auth,
      push: null,
      defer: inlineDefer,
      now: () => NOW,
      webKey: null,
    })
  })

  afterAll(async () => {
    await db.stop()
  })

  const call = async (method: string, path: string, jwt?: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }

  async function member() {
    const id = randomUUID()
    const email = `${id.slice(0, 8)}@v.test`
    await db.sql`insert into auth.users (id, email) values (${id}, ${email})`
    auth.users[id] = { email, emailConfirmed: true, createdAt: '2026-11-10T00:00:00Z', name: 'Mina' }
    const jwt = await sign(id)
    expect((await call('POST', '/v1/me/join', jwt, { ageConfirmed: true, privacyVersion: '2026-11' })).status).toBe(200)
    return { id, jwt }
  }

  it('a till that lost the answer can ask again for the same checkout, and only that one', async () => {
    const m = await member()
    await db.sql`insert into points_ledger (customer_id, delta, reason, note, created_by_staff, created_at)
      values (${m.id}, 100, 'adjustment', 'orders', ${OWNER}, ${NOW})`
    const made = await call('POST', '/v1/vouchers', ownerJwt, {
      name: 'Till voucher', description: '', discountKind: 'amount', discountValue: 1000, pointsCost: 10, minOrderCentavos: 0,
    })
    const mine = await call('POST', `/v1/me/vouchers/${made.body.voucher.id}/redeem`, m.jwt)
    const { token } = await seedDevice(db.sql)
    const use = (useKey?: string) => call('POST', `/v1/vouchers/pos/${mine.body.redeemed.id}/use`, token, { useKey })
    const key = randomUUID()
    expect((await use(key)).status).toBe(200)
    expect((await use(key)).status).toBe(200)
    expect((await use(randomUUID())).status).toBe(409)
    expect((await use()).status).toBe(409)
  })

  it('keeps order points and arcade points strictly separate: order points buy vouchers only, arcade points buy cosmetics only', async () => {
    const m = await member()
    // Give 100 ORDER points (0 arcade points).
    await db.sql`insert into points_ledger (customer_id, delta, reason, note, created_by_staff, created_at)
      values (${m.id}, 100, 'adjustment', 'orders', ${OWNER}, ${NOW})`

    const [beanie] = await db.sql<{ id: string }[]>`select id from cosmetics where key = 'beanie'`
    // Cannot buy cosmetic with order points!
    const buyFail = await call('POST', `/v1/me/cosmetics/${beanie!.id}/buy`, m.jwt)
    expect(buyFail.status).toBe(409)
    expect(buyFail.body.code).toBe('NOT_ENOUGH_POINTS')

    // Give 50 ARCADE points -> now cosmetic succeeds and order points stay 100!
    await db.sql`insert into arcade_points_ledger (customer_id, delta, reason, note, created_at)
      values (${m.id}, 50, 'arcade_game', 'Cat Derby', ${NOW})`
    const buyOk = await call('POST', `/v1/me/cosmetics/${beanie!.id}/buy`, m.jwt)
    expect(buyOk.status).toBe(200)
    expect((buyOk.body as MeView).customer).toMatchObject({ points: 100, arcadePoints: 10 })

    // Owner creates a new voucher (35 order pts -> ₱25 off)
    const created = await call('POST', '/v1/vouchers', ownerJwt, {
      name: '₱25 Off Latte',
      description: 'Valid on orders ₱120+',
      discountKind: 'amount',
      discountValue: 2500,
      pointsCost: 35,
      minOrderCentavos: 12000,
    })
    expect(created.status).toBe(201)
    const voucherId = created.body.voucher.id as string

    // Customer redeems with ORDER points (100 -> 65; arcadePoints unchanged at 10)
    const redeemed = await call('POST', `/v1/me/vouchers/${voucherId}/redeem`, m.jwt)
    expect(redeemed.status).toBe(200)
    expect(redeemed.body.customer).toMatchObject({ points: 65, arcadePoints: 10 })
    const code = redeemed.body.redeemed.code as string
    const cvId = redeemed.body.redeemed.id as string
    expect(code).toMatch(/^KV-[A-Z0-9]{6}$/)

    // Customer CANNOT claim the same voucher a second time while active
    const dupActive = await call('POST', `/v1/me/vouchers/${voucherId}/redeem`, m.jwt)
    expect(dupActive.status).toBe(409)
    expect(dupActive.body.code).toBe('ALREADY_CLAIMED')

    // Staff looks up by code and applies it once
    const lookup = await call('GET', `/v1/vouchers/code/${code}`, ownerJwt)
    expect(lookup.status).toBe(200)
    expect(lookup.body.voucher).toMatchObject({ code, status: 'active', name: '₱25 Off Latte' })

    const applied = await call('POST', `/v1/vouchers/redeemed/${cvId}/use`, ownerJwt, { note: 'Order #7' })
    expect(applied.status).toBe(200)
    expect(applied.body.voucher.status).toBe('used')

    // Double-apply is refused
    const again = await call('POST', `/v1/vouchers/redeemed/${cvId}/use`, ownerJwt, {})
    expect(again.status).toBe(409)
    expect(again.body.code).toBe('ALREADY_USED')

    // Public checkout validate endpoint also refuses the used code
    const valUsed = await call('GET', `/v1/vouchers/validate/${code}`)
    expect(valUsed.status).toBe(409)
    expect(valUsed.body.code).toBe('ALREADY_USED')

    // Customer CANNOT claim the same voucher again even after using it (points stay 65)
    const dupUsed = await call('POST', `/v1/me/vouchers/${voucherId}/redeem`, m.jwt)
    expect(dupUsed.status).toBe(409)
    expect(dupUsed.body.code).toBe('ALREADY_CLAIMED')
  })

  it('prevents double-claiming a 10th-stamp Free Drink reward across both voucher code and stamp card', async () => {
    const m = await member()
    const cardId = randomUUID()
    await db.sql`
      insert into stamp_cards (id, customer_id, started_at, filled_at)
      values (${cardId}, ${m.id}, ${NOW}, ${NOW})`
    const cvId = randomUUID()
    await db.sql`
      insert into customer_vouchers (
        id, code, customer_id, voucher_id, name, discount_kind, discount_value,
        min_order_centavos, points_spent, status, redeemed_at, stamp_card_id, stamp_milestone
      ) values (
        ${cvId}, 'KV-FREE10', ${m.id}, null, '10th Stamp — Free Drink', 'free_drink', 1,
        0, 0, 'active', ${NOW}, ${cardId}, 10
      )`

    // Using the 10th-stamp voucher also marks the underlying stamp card claimed so it cannot be claimed twice
    const meBefore = await call('GET', '/v1/me', m.jwt)
    expect(meBefore.body.customer.card).toMatchObject({ fullCards: 1, stamps: [] })

    const used = await call('POST', `/v1/vouchers/redeemed/${cvId}/use`, ownerJwt, { note: 'Counter' })
    expect(used.status).toBe(200)
    const [cardRow] = await db.sql<{ claimed_at: Date | null }[]>`select claimed_at from stamp_cards where id = ${cardId}`
    expect(cardRow?.claimed_at).not.toBeNull()

    // Stamp card resets immediately to 0 of 10 (fullCards: 0, stamps: []) after the free drink is used
    const meAfter = await call('GET', '/v1/me', m.jwt)
    expect(meAfter.body.customer.card).toMatchObject({ fullCards: 0, stamps: [] })

    // Second use is refused
    const again = await call('POST', `/v1/vouchers/redeemed/${cvId}/use`, ownerJwt, {})
    expect(again.status).toBe(409)
    expect(again.body.code).toBe('ALREADY_USED')

    // Legacy card whose 10th-stamp voucher was already marked used before claimed_at existed also auto-resets on read
    const legacyCardId = randomUUID()
    await db.sql`
      insert into stamp_cards (id, customer_id, started_at, filled_at)
      values (${legacyCardId}, ${m.id}, ${NOW}, ${NOW})`
    await db.sql`
      insert into customer_vouchers (
        code, customer_id, voucher_id, name, discount_kind, discount_value,
        min_order_centavos, points_spent, status, redeemed_at, used_at, stamp_card_id, stamp_milestone
      ) values (
        'KV-LEGC10', ${m.id}, null, '10th Stamp — Free Drink', 'free_drink', 1,
        0, 0, 'used', ${NOW}, ${NOW}, ${legacyCardId}, 10
      )`
    const meLegacy = await call('GET', '/v1/me', m.jwt)
    expect(meLegacy.body.customer.card).toMatchObject({ fullCards: 0, stamps: [] })
    const [healed] = await db.sql<{ claimed_at: Date | null }[]>`select claimed_at from stamp_cards where id = ${legacyCardId}`
    expect(healed?.claimed_at).not.toBeNull()
  })

  it('grants a single-use Free XL Drink voucher when 5 loyalty cards are completed', async () => {
    const m = await member()
    const { repackCards } = await import('../src/loyalty/cards.js')

    // Seed 4 completed + claimed stamp cards -> no Free XL Drink voucher yet
    for (let i = 0; i < 4; i++) {
      await db.sql`
        insert into stamp_cards (customer_id, started_at, filled_at, claimed_at, claim_id)
        values (${m.id}, ${NOW}, ${new Date(NOW.getTime() + i * 1000)}, ${NOW}, ${randomUUID()})`
    }
    await db.sql.begin((tx) => repackCards(tx, m.id, NOW))
    const before5 = await db.sql<{ id: string }[]>`
      select id from customer_vouchers where customer_id = ${m.id} and discount_kind = 'free_drink' and discount_value = 2`
    expect(before5).toHaveLength(0)

    // Complete the 5th loyalty card -> triggers 1 Free XL Drink voucher (idempotent across repacks)
    const fifthCardId = randomUUID()
    await db.sql`
      insert into stamp_cards (id, customer_id, started_at, filled_at, claimed_at, claim_id)
      values (${fifthCardId}, ${m.id}, ${NOW}, ${new Date(NOW.getTime() + 5000)}, ${NOW}, ${randomUUID()})`
    await db.sql.begin((tx) => repackCards(tx, m.id, NOW))
    await db.sql.begin((tx) => repackCards(tx, m.id, NOW))

    const xlVouchers = await db.sql<{ id: string; name: string; status: string; discount_value: number }[]>`
      select id, name, status, discount_value from customer_vouchers
      where customer_id = ${m.id} and discount_kind = 'free_drink' and discount_value = 2`
    expect(xlVouchers).toHaveLength(1)
    expect(xlVouchers[0]).toMatchObject({
      name: '5 Completed Cards — Free XL Drink',
      status: 'active',
      discount_value: 2,
    })

    // /v1/me reports completedCards: 5 and includes the active Free XL Drink voucher
    const me = await call('GET', '/v1/me', m.jwt)
    expect(me.body.customer.card).toMatchObject({ fullCards: 0, completedCards: 5 })
    expect(me.body.customer.vouchers.some((v: { id: string }) => v.id === xlVouchers[0]!.id)).toBe(true)

    // Single-use: applying once succeeds, second time returns 409 ALREADY_USED
    const used = await call('POST', `/v1/vouchers/redeemed/${xlVouchers[0]!.id}/use`, ownerJwt, { note: 'XL Latte' })
    expect(used.status).toBe(200)
    const again = await call('POST', `/v1/vouchers/redeemed/${xlVouchers[0]!.id}/use`, ownerJwt, {})
    expect(again.status).toBe(409)
    expect(again.body.code).toBe('ALREADY_USED')
  })
})
