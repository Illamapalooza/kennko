import { randomUUID } from 'node:crypto'
import type { MeView } from '@kennko/core'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { verifierFromJwks } from '../src/auth.js'
import { createApp } from '../src/create-app.js'
import { fakeAuthAdmin, fakeProofs, inlineDefer } from './fakes.js'
import { startTestDb, type TestDb } from './pg.js'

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
    const used = await call('POST', `/v1/vouchers/redeemed/${cvId}/use`, ownerJwt, { note: 'Counter' })
    expect(used.status).toBe(200)
    const [cardRow] = await db.sql<{ claimed_at: Date | null }[]>`select claimed_at from stamp_cards where id = ${cardId}`
    expect(cardRow?.claimed_at).not.toBeNull()

    // Second use is refused
    const again = await call('POST', `/v1/vouchers/redeemed/${cvId}/use`, ownerJwt, {})
    expect(again.status).toBe(409)
    expect(again.body.code).toBe('ALREADY_USED')
  })
})
