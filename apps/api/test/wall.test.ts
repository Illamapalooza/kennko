import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/create-app.js'
import type { PublicWallSnapshot } from '../src/wall/read.js'
import { fakeAuthAdmin, fakeProofs, inlineDefer } from './fakes.js'
import { startTestDb, type TestDb } from './pg.js'
import { seedDevice, seedStaff } from './sync-helpers.js'

const NOW = new Date('2026-11-22T02:00:00Z')
const ALICE_ID = '11111111-1111-4111-8111-111111111111'
const BOB_ID = '22222222-2222-4222-8222-222222222222'
let db: TestDb
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  db = await startTestDb()
  app = createApp({
    sql: db.sql,
    verifyUser: async (token) => {
      if (token === 'alice-token') return { userId: ALICE_ID }
      if (token === 'bob-token') return { userId: BOB_ID }
      throw new Error('invalid token')
    },
    proofs: fakeProofs(),
    authAdmin: fakeAuthAdmin(),
    now: () => NOW,
    push: null,
    defer: inlineDefer,
    webKey: null,
  })
})

afterAll(async () => {
  await db.stop()
})

describe('GET /v1/wall', () => {
  it('returns baristas=0 when closed, then baristas=2 and safe order/visitor fields when open', async () => {
    const closedRes = await app.request('/v1/wall')
    expect(closedRes.status).toBe(200)
    expect(await closedRes.json()).toEqual({
      now: NOW.getTime(),
      baristas: 0,
      theme: 'classic',
      openNow: true,
      isOpen: true,
      barBusy: false,
      closingTime: '23:00',
      orders: [],
      activity: [],
      visitors: [],
    })

    const staffId = await seedStaff(db.sql, { fullName: 'Olive', role: 'owner' })
    const dev = await seedDevice(db.sql, 'Counter tablet')
    await db.sql`
      insert into shifts (id, device_id, opened_at, opened_by_staff, opening_float_centavos, received_at, updated_at)
      values (${randomUUID()}, ${dev.deviceId}, ${NOW}, ${staffId}, 0, ${NOW}, ${NOW})`

    await db.sql`insert into auth.users (id, email) values (${ALICE_ID}, 'alice@x.test') on conflict do nothing`
    const paidId = randomUUID()
    await db.sql`
      insert into orders (
        id, channel, order_code, fulfilment, fulfil_at, prep_status, payment_status, business_day, ticket_series, ticket_number,
        customer_user_id, customer_name, customer_email, customer_phone, subtotal_centavos, discount_centavos, delivery_fee_centavos, total_centavos,
        created_at, updated_at
      ) values (
        ${paidId}, 'online', 'KNK-WALL01', 'pickup', ${NOW}, 'preparing', 'paid', '2026-11-22', 'W', 7,
        ${ALICE_ID}, 'Secret Full Name', 'secret@x.test', '09171234567', 12000, 0, 0, 12000, ${NOW}, ${NOW}
      )`
    await db.sql`
      insert into order_lines (id, order_id, item_name, variant_code, variant_label, quantity, unit_price_centavos, line_total_centavos)
      values (${randomUUID()}, ${paidId}, 'Spanish Latte', 'M', 'Medium', 2, 12000, 24000)`

    const unpaidId = randomUUID()
    await db.sql`
      insert into orders (
        id, channel, order_code, fulfilment, fulfil_at, prep_status, payment_status, business_day, ticket_series, ticket_number,
        customer_name, customer_email, customer_phone, subtotal_centavos, discount_centavos, delivery_fee_centavos, total_centavos, created_at, updated_at
      ) values (
        ${unpaidId}, 'online', 'KNK-WALL02', 'pickup', ${NOW}, 'placed', 'pending_verification', '2026-11-22', 'W', 8,
        'Unpaid Person', 'unpaid@x.test', '09170000000', 12000, 0, 0, 12000, ${NOW}, ${NOW}
      )`

    // Anonymous guest sees ONLY order numbers & statuses — never other customers' drink items!
    const res = await app.request('/v1/wall')
    expect(res.status).toBe(200)
    const body = (await res.json()) as PublicWallSnapshot
    expect(body.baristas).toBe(2)
    expect(body.orders).toHaveLength(1)
    expect(body.orders[0]).toMatchObject({
      number: 7,
      series: 'W',
      label: 'W7',
      name: '',
      status: 'preparing',
      items: [],
    })
    expect('isMine' in body.orders[0]!).toBe(false)
    expect(body.activity).toHaveLength(1)
    expect(body.activity[0]).toEqual({
      id: 5007,
      number: 7,
      series: 'W',
      label: 'W7',
      prepStatus: 'preparing',
    })
    expect('name' in body.activity[0]!).toBe(false)
    expect('items' in body.activity[0]!).toBe(false)
    expect('fulfilment' in body.activity[0]!).toBe(false)
    expect('createdAt' in body.activity[0]!).toBe(false)
    expect('updatedAt' in body.activity[0]!).toBe(false)
    const text = JSON.stringify(body)
    expect(text).not.toContain('Spanish Latte')
    expect(text).not.toContain('Secret Full Name')
    expect(text).not.toContain('secret@x.test')
    expect(text).not.toContain('09171234567')
    expect(text).not.toContain('Unpaid Person')

    // Signed-in owner (Alice) sees her own order details with isMine: true
    const aliceRes = await app.request('/v1/wall', {
      headers: { Authorization: 'Bearer alice-token' },
    })
    expect(aliceRes.status).toBe(200)
    expect(aliceRes.headers.get('cache-control')).toBe('private, no-store')
    const aliceBody = (await aliceRes.json()) as PublicWallSnapshot
    expect(aliceBody.orders[0]).toMatchObject({
      number: 7,
      label: 'W7',
      isMine: true,
      items: [{ name: 'Spanish Latte', qty: 2 }],
    })
    expect(aliceBody.activity[0]).toMatchObject({
      number: 7,
      label: 'W7',
      isMine: true,
      fulfilment: 'pickup',
      items: [{ name: 'Spanish Latte', qty: 2 }],
    })

    // Another signed-in customer (Bob) does NOT see Alice's drink details — only ticket W7
    const bobRes = await app.request('/v1/wall', {
      headers: { Authorization: 'Bearer bob-token' },
    })
    expect(bobRes.status).toBe(200)
    const bobBody = (await bobRes.json()) as PublicWallSnapshot
    expect(bobBody.orders[0]!.items).toEqual([])
    expect(bobBody.activity[0]).toEqual({
      id: 5007,
      number: 7,
      series: 'W',
      label: 'W7',
      prepStatus: 'preparing',
    })
    expect(JSON.stringify(bobBody)).not.toContain('Spanish Latte')
  })

  it('a finished order keeps its cat until that cat is taken out', async () => {
    const dave = randomUUID()
    const id = randomUUID()
    const before = new Date(NOW.getTime() - 60_000)
    await db.sql`insert into auth.users (id, email) values (${dave}, 'dave@x.test')`
    await db.sql`insert into customers (id, public_code, display_name, age_confirmed_at, privacy_accepted_at, privacy_version, created_at) values (${dave}, 'ABCDEFGHJ', 'Dave', ${NOW}, ${NOW}, '2026-11', ${NOW})`
    await db.sql`
      insert into orders (
        id, channel, order_code, fulfilment, fulfil_at, prep_status, payment_status, business_day, ticket_series, ticket_number,
        customer_user_id, customer_name, customer_email, customer_phone, subtotal_centavos, discount_centavos, delivery_fee_centavos, total_centavos,
        created_at, updated_at
      ) values (
        ${id}, 'online', 'KNK-WALL09', 'pickup', ${before}, 'completed', 'paid', '2026-11-21', 'W', 9,
        ${dave}, 'Dave', 'dave@x.test', '09171234567', 12000, 0, 0, 12000, ${before}, ${before}
      )`
    const shown = async () => ((await (await app.request('/v1/wall')).json()) as PublicWallSnapshot).orders.some((o) => o.number === 9)
    const visitEnds = (endsAt: Date) => db.sql`
      insert into visits (customer_id, visit_key, source, started_at, ends_at)
      values (${dave}, ${randomUUID()}, 'checkin', ${new Date(before.getTime() - 7_200_000)}, ${endsAt})
      on conflict (customer_id) do update set ends_at = excluded.ends_at`
    expect(await shown()).toBe(true) // never scanned in
    await visitEnds(new Date(NOW.getTime() + 60_000))
    expect(await shown()).toBe(true) // still in
    await visitEnds(new Date(before.getTime() - 3_600_000))
    expect(await shown()).toBe(true) // an old visit, over before this order
    await visitEnds(NOW)
    expect(await shown()).toBe(false) // taken out after it
  })

  it('reflects cafe_theme updates on /v1/wall', async () => {
    await db.sql`update shop_settings set cafe_theme = 'doomsday' where id = 1`
    const res = await app.request('/v1/wall')
    expect(res.status).toBe(200)
    const body = (await res.json()) as PublicWallSnapshot
    expect(body.theme).toBe('doomsday')
  })

  it('caps activity to 20 newest non-cancelled orders for today and clears when closed', async () => {
    for (let i = 1; i <= 22; i++) {
      const id = randomUUID()
      const created = new Date(NOW.getTime() + i * 1000)
      await db.sql`
        insert into orders (
          id, channel, order_code, fulfilment, fulfil_at, prep_status, payment_status, business_day, ticket_series, ticket_number,
          customer_name, customer_email, customer_phone, subtotal_centavos, discount_centavos, delivery_fee_centavos, total_centavos, created_at, updated_at
        ) values (
          ${id}, 'online', ${`KNK-ACT${String(i).padStart(2, '0')}`}, 'pickup', ${created}, 'completed', 'paid', '2026-11-22', 'W', ${100 + i},
          ${`Hidden Person ${i}`}, ${`hidden${i}@x.test`}, '09179999999', 15000, 0, 0, 15000, ${created}, ${created}
        )`
      await db.sql`
        insert into order_lines (id, order_id, item_name, variant_code, variant_label, quantity, unit_price_centavos, line_total_centavos)
        values (${randomUUID()}, ${id}, 'Egg Coffee', 'L', 'Large', 1, 15000, 15000)`
    }
    const cancelledId = randomUUID()
    await db.sql`
      insert into orders (
        id, channel, order_code, fulfilment, fulfil_at, prep_status, payment_status, business_day, ticket_series, ticket_number,
        customer_name, customer_email, customer_phone, subtotal_centavos, discount_centavos, delivery_fee_centavos, total_centavos, created_at, updated_at
      ) values (
        ${cancelledId}, 'online', 'KNK-ACTCAN', 'pickup', ${NOW}, 'cancelled', 'paid', '2026-11-22', 'W', 999,
        'Cancelled Person', 'cancel@x.test', '09178888888', 15000, 0, 0, 15000, ${new Date(NOW.getTime() + 99_000)}, ${new Date(NOW.getTime() + 99_000)}
      )`

    const res = await app.request('/v1/wall')
    const body = (await res.json()) as PublicWallSnapshot
    expect(body.activity).toHaveLength(20)
    expect(body.activity[0]!.number).toBe(122)
    expect(body.activity.some((a) => a.number === 999)).toBe(false)
    expect(JSON.stringify(body.activity)).not.toContain('Hidden Person')
    expect(JSON.stringify(body.activity)).not.toContain('Egg Coffee')
    expect(JSON.stringify(body.activity)).not.toContain('09179999999')
    expect(Object.keys(body.activity[0]!).sort()).toEqual([
      'id',
      'label',
      'number',
      'prepStatus',
      'series',
    ])

    await db.sql`update shop_settings set is_open = false where id = 1`
    const closedRes = await app.request('/v1/wall')
    const closedBody = (await closedRes.json()) as PublicWallSnapshot
    expect(closedBody.openNow).toBe(false)
    expect(closedBody.activity).toEqual([])
  })
})
