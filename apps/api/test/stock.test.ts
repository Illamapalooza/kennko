import { randomUUID } from 'node:crypto'
import type { StockItem, StockSetup } from '@kennko/core'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startTestDb, type TestDb } from './pg.js'
import { orderCancelled, orderCreated, publishTwoVersions, seedDevice, seedStaff, shiftOpened, syncApp, type TwoVersions } from './sync-helpers.js'

const START = new Date('2026-11-21T00:00:00Z') // 8 AM in Butuan
const at = (iso: string) => new Date(iso)

let db: TestDb
let menu: TwoVersions
let token: string
let till: ReturnType<typeof syncApp>
let ownerId: string
let baristaId: string
let shiftId: string
let ticket = 0

beforeAll(async () => {
  db = await startTestDb()
  menu = await publishTwoVersions(db.sql)
  await db.sql`insert into menu_variants (item_id, code, label, price_centavos, temperature) values (${menu.latteId}, 'XL', 'XL', 16000, 'iced')`
  ownerId = await seedStaff(db.sql, { fullName: 'Ola', role: 'owner' })
  baristaId = await seedStaff(db.sql, { fullName: 'Bea', role: 'barista' })
  const users = await db.sql<{ id: string; user_id: string }[]>`select id, user_id from staff`
  const userOf = (id: string) => users.find((u) => u.id === id)!.user_id
  token = (await seedDevice(db.sql)).token
  till = syncApp(db.sql, START, {
    verifyUser: async (t) => {
      if (t === 'owner') return { userId: userOf(ownerId) }
      if (t === 'barista') return { userId: userOf(baristaId) }
      throw new Error('bad token')
    },
  })
  const open = shiftOpened({}, { occurredAt: START.toISOString() })
  shiftId = open.payload.shiftId
  await till.push(token, [open])
})
afterAll(() => db.stop())
beforeEach(async () => {
  await db.sql`delete from ingredients`
  await db.sql`delete from orders`
  till.setNow(START)
})

const call = async (method: string, path: string, auth: string, body?: unknown) => {
  const res = await till.app.request(path, {
    method,
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${auth}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: res.status, body: (await res.json()) as any }
}
const form = (over: object = {}) => ({
  name: 'Milk', unit: 'carton', drinksPerPack: 6, usualPacks: 12, lowPacks: 1, onHandPacks: 12,
  itemIds: [menu.latteId], useOptionIds: [], skipOptionIds: [], ...over,
})
const add = async (over: object = {}): Promise<StockItem> => {
  const r = await call('POST', '/v1/stock', 'owner', form(over))
  expect(r.status, JSON.stringify(r.body)).toBe(201)
  return r.body.ingredient
}
const tap = (id: string, kind: string, packs: number | null = null, eventId = randomUUID(), extra: object = {}) =>
  call('POST', `/v1/sync/stock/${id}/taps`, token, { eventId, kind, packs, ...extra })
const read = async (id: string): Promise<StockItem> =>
  (await call('GET', '/v1/sync/stock', token)).body.ingredients.find((i: StockItem) => i.id === id)

/** Sells lattes at `when`, on the till, and syncs them now. */
async function sell(quantity: number, when: string, opts: { size?: 'M' | 'XL'; oat?: boolean } = {}): Promise<string> {
  // One line holds at most 20.
  if (quantity > 20) {
    await sell(20, when, opts)
    return sell(quantity - 20, when, opts)
  }
  const day = new Date(Date.parse(when) + 8 * 3_600_000).toISOString().slice(0, 10)
  const base = 12000
  const oat = opts.oat ? [{ id: menu.oatId, name: 'Oat milk', priceCentavos: 2000 }] : []
  const total = (base + (opts.oat ? 2000 : 0)) * quantity
  const o = orderCreated(
    {
      shiftId, businessDay: day, ticketNumber: ++ticket,
      lines: [{ menuItemId: menu.latteId, name: 'Latte', size: opts.size ?? 'M', basePriceCentavos: base, modifiers: oat, quantity, iceLevel: null, iceServe: null, note: '', lineTotalCentavos: total }],
      subtotalCentavos: total, totalCentavos: total,
      payment: { id: randomUUID(), method: 'cash', tenderedCentavos: total, changeCentavos: 0, reference: null },
    },
    { occurredAt: when },
  )
  const res = await till.push(token, [o])
  expect(['applied', 'flagged']).toContain(res.results[0]!.result)
  return o.payload.orderId
}

describe('the estimate', () => {
  it('falls with sales by size, and a cancelled order gives it back', async () => {
    const milk = await add()
    expect(milk).toMatchObject({ packs: 12, status: 'ok', daysLeft: null, lastTap: null })
    await sell(6, '2026-11-21T01:00:00Z')
    const id = await sell(4, '2026-11-21T01:10:00Z', { size: 'XL' })
    expect((await read(milk.id)).packs).toBe(10)
    await till.push(token, [orderCancelled({ orderId: id }, { occurredAt: '2026-11-21T01:20:00Z' })])
    expect((await read(milk.id)).packs).toBe(11)
  })

  it('oat milk takes from oat, not from milk', async () => {
    const milk = await add({ skipOptionIds: [menu.oatId] })
    const oat = await add({ name: 'Oat milk', itemIds: [], useOptionIds: [menu.oatId] })
    await sell(6, '2026-11-21T01:00:00Z', { oat: true })
    await sell(12, '2026-11-21T01:05:00Z')
    expect((await read(milk.id)).packs).toBe(10)
    expect((await read(oat.id)).packs).toBe(11)
  })

  it('an online order counts once it is paid or being made, not while its payment is checked', async () => {
    const milk = await add()
    const [o] = await db.sql`
      insert into orders (channel, order_code, fulfilment, prep_status, payment_status, business_day, ticket_series, ticket_number,
        customer_name, customer_phone, customer_email, fulfil_at, subtotal_centavos, total_centavos, created_at, updated_at)
      values ('online', 'KNK-STOCK1', 'pickup', 'placed', 'pending_verification', '2026-11-21', 'W', 1, 'Ana', '09170000000', 'a@x.test',
        '2026-11-21T03:00:00Z', 72000, 72000, '2026-11-21T01:00:00Z', now()) returning id`
    await db.sql`insert into order_lines (order_id, item_id, item_name, variant_code, variant_label, unit_price_centavos, quantity, line_total_centavos)
      values (${o!.id}, ${menu.latteId}, 'Latte', 'M', 'Medium', 12000, 6, 72000)`
    expect((await read(milk.id)).packs).toBe(12)
    await db.sql`update orders set payment_status = 'paid' where id = ${o!.id}`
    expect((await read(milk.id)).packs).toBe(11)
  })

  it('an online order paid for before a tap but made after it still counts', async () => {
    const milk = await add()
    const [o] = await db.sql`
      insert into orders (channel, order_code, fulfilment, prep_status, payment_status, business_day, ticket_series, ticket_number,
        customer_name, customer_phone, customer_email, fulfil_at, subtotal_centavos, total_centavos, created_at, updated_at)
      values ('online', 'KNK-STOCK2', 'pickup', 'placed', 'paid', '2026-11-21', 'W', 2, 'Ana', '09170000000', 'a@x.test',
        '2026-11-21T03:00:00Z', 72000, 72000, '2026-11-21T01:00:00Z', now()) returning id`
    await db.sql`insert into order_lines (order_id, item_id, item_name, variant_code, variant_label, unit_price_centavos, quantity, line_total_centavos)
      values (${o!.id}, ${menu.latteId}, 'Latte', 'M', 'Medium', 12000, 6, 72000)`
    till.setNow(at('2026-11-21T02:00:00Z'))
    expect((await tap(milk.id, 'count', 5)).body.ingredient.packs).toBe(4)
    till.setNow(at('2026-11-21T04:00:00Z'))
    expect((await tap(milk.id, 'count', 5)).body.ingredient.packs).toBe(5)
  })

  it('a sale made offline before a tap but synced after it is not taken off again', async () => {
    const milk = await add()
    till.setNow(at('2026-11-21T05:00:00Z'))
    expect((await tap(milk.id, 'count', 5)).body.ingredient.packs).toBe(5)
    await sell(6, '2026-11-21T03:00:00Z')
    expect((await read(milk.id)).packs).toBe(5)
    await sell(6, '2026-11-21T06:00:00Z')
    expect((await read(milk.id)).packs).toBe(4)
  })

  it('days left goes by the days the shop was open, and warns before it is low', async () => {
    const milk = await add()
    await sell(24, '2026-11-18T02:00:00Z')
    await sell(24, '2026-11-20T02:00:00Z')
    await sell(2, '2026-11-21T00:30:00Z') // today is not over, so it does not drag the average down
    till.setNow(at('2026-11-21T01:00:00Z'))
    await tap(milk.id, 'count', 6)
    // 6 cartons make 36; about 24 a day.
    expect(await read(milk.id)).toMatchObject({ daysLeft: 1.5, status: 'soon' })
  })
})

describe('taps', () => {
  it('bought, low and out move the estimate and learn drinks per pack', async () => {
    const milk = await add()
    await sell(88, '2026-11-21T01:00:00Z')
    till.setNow(at('2026-11-21T02:00:00Z'))
    expect(await read(milk.id)).toMatchObject({ status: 'out', saidOut: false })
    const low = await tap(milk.id, 'low', null, randomUUID(), { staffId: baristaId })
    expect(low.body.ingredient).toMatchObject({ packs: 1, status: 'low', drinksPerPack: 6.6, lastTap: { kind: 'low', byName: 'Bea' } })
    expect((await tap(milk.id, 'bought', 12)).body.ingredient).toMatchObject({ packs: 13, status: 'ok' })
    expect((await tap(milk.id, 'out')).body.ingredient).toMatchObject({ packs: 0, status: 'out', saidOut: true })
  })

  it('the same tap sent twice counts once', async () => {
    const milk = await add()
    const eventId = randomUUID()
    await tap(milk.id, 'bought', 12, eventId)
    expect((await tap(milk.id, 'bought', 12, eventId)).body.ingredient.packs).toBe(24)
  })

  it('a tap that was undone is not quietly accepted again', async () => {
    const milk = await add()
    const eventId = randomUUID()
    await tap(milk.id, 'bought', 12, eventId)
    await call('POST', `/v1/sync/stock/${milk.id}/undo`, token, { eventId })
    expect(await tap(milk.id, 'bought', 12, eventId)).toMatchObject({ status: 409, body: { code: 'UNDONE' } })
    expect((await tap(milk.id, 'bought', 12)).body.ingredient.packs).toBe(24)
  })

  it('undo puts back exactly what was there, once, and only for the last tap', async () => {
    const milk = await add()
    await sell(30, '2026-11-21T01:00:00Z')
    till.setNow(at('2026-11-21T02:00:00Z'))
    const first = randomUUID()
    const wrong = randomUUID()
    await tap(milk.id, 'bought', 1, first)
    await tap(milk.id, 'out', null, wrong)
    const undo = (eventId: string) => call('POST', `/v1/sync/stock/${milk.id}/undo`, token, { eventId })
    expect((await undo(first)).status).toBe(409)
    expect((await undo(wrong)).body.ingredient).toMatchObject({ packs: 8, drinksPerPack: 6, lastTap: null })
    expect((await undo(wrong)).body.ingredient.packs).toBe(8)
    expect((await undo(first)).status).toBe(409)
  })

  it('someone no longer on staff does not lose the tap', async () => {
    const milk = await add()
    const r = await tap(milk.id, 'low', null, randomUUID(), { staffId: randomUUID() })
    expect(r.body.ingredient).toMatchObject({ status: 'low', lastTap: { byName: null } })
  })

  it('refuses a bad tap', async () => {
    const milk = await add()
    expect((await tap(milk.id, 'bought')).status).toBe(400)
    expect((await tap(milk.id, 'bought', 0)).status).toBe(400)
    expect((await tap(milk.id, 'bought', 1.3)).status).toBe(400)
    expect((await tap(milk.id, 'count')).status).toBe(400)
    expect((await tap(milk.id, 'spilled')).status).toBe(400)
    expect((await tap(randomUUID(), 'low')).status).toBe(404)
    expect((await tap('nope', 'low')).status).toBe(404)
  })
})

describe('setup', () => {
  it('only the owner sets up; any staff see the list and tap', async () => {
    const milk = await add()
    expect((await call('GET', '/v1/stock/setup', 'barista')).status).toBe(403)
    expect((await call('POST', '/v1/stock', 'barista', form({ name: 'X' }))).status).toBe(403)
    expect((await call('PATCH', `/v1/stock/${milk.id}`, 'barista', form())).status).toBe(403)
    expect((await call('DELETE', `/v1/stock/${milk.id}`, 'barista')).status).toBe(403)
    expect((await call('GET', '/v1/stock', 'barista')).status).toBe(200)
    const r = await call('POST', `/v1/stock/${milk.id}/taps`, 'barista', { eventId: randomUUID(), kind: 'low', staffId: ownerId })
    // The website goes by who is signed in, not by what the page says.
    expect(r.body.ingredient.lastTap.byName).toBe('Bea')
    expect((await till.app.request('/v1/stock')).status).toBe(401)
    expect((await till.app.request('/v1/sync/stock')).status).toBe(401)
    expect((await call('POST', `/v1/stock/${milk.id}/taps`, token, { eventId: randomUUID(), kind: 'low' })).status).not.toBe(200)
  })

  it('staff add something at the till, with or without the drinks that use it', async () => {
    const post = (over: object = {}) => call('POST', '/v1/sync/stock', token, { name: 'Milk', unit: 'Carton', packs: 12, itemIds: [], drinksPerPack: 10, ...over })
    const plain = await post({ name: 'Cups', unit: 'pack', packs: 0 })
    expect(plain.status, JSON.stringify(plain.body)).toBe(201)
    expect(plain.body.ingredient).toMatchObject({ packs: 0, usualPacks: 1, linked: false, status: 'out' })
    const milk = (await post({ itemIds: [menu.latteId], drinksPerPack: 6 })).body.ingredient
    expect(milk).toMatchObject({ unit: 'carton', packs: 12, usualPacks: 12, linked: true })
    await sell(6, '2026-11-21T01:00:00Z')
    expect((await read(milk.id)).packs).toBe(11)
    expect((await post()).body.code).toBe('NAME_TAKEN')
    expect((await post({ name: ' ' })).status).toBe(400)
    expect((await post({ name: 'Ice', packs: 1.3 })).status).toBe(400)
    expect((await call('POST', '/v1/sync/stock', 'barista', {})).status).toBe(401)
  })

  it('lists the menu and the links', async () => {
    const milk = await add({ skipOptionIds: [menu.oatId] })
    const setup = (await call('GET', '/v1/stock/setup', 'owner')).body as StockSetup
    expect(setup.ingredients).toMatchObject([{ id: milk.id, itemIds: [menu.latteId], useOptionIds: [], skipOptionIds: [menu.oatId] }])
    expect(setup.items).toContainEqual({ id: menu.latteId, name: 'Latte', category: 'Coffee' })
    expect(setup.options).toContainEqual({ id: menu.oatId, name: 'Oat milk', group: 'Milk of Choice' })
  })

  it('changing drinks per pack applies from now on and keeps the estimate', async () => {
    const milk = await add()
    await sell(36, '2026-11-21T01:00:00Z')
    till.setNow(at('2026-11-21T02:00:00Z'))
    const r = await call('PATCH', `/v1/stock/${milk.id}`, 'owner', form({ drinksPerPack: 12, onHandPacks: null }))
    expect(r.body.ingredient).toMatchObject({ packs: 6, drinksPerPack: 12 })
    await sell(12, '2026-11-21T03:00:00Z')
    expect((await read(milk.id)).packs).toBe(5)
  })

  it('renaming leaves the learned value, the estimate and undo alone', async () => {
    const milk = await add()
    await sell(88, '2026-11-21T01:00:00Z')
    till.setNow(at('2026-11-21T02:00:00Z'))
    await tap(milk.id, 'low')
    await db.sql`update ingredients set drinks_per_pack = 6.6123 where id = ${milk.id}`
    const r = await call('PATCH', `/v1/stock/${milk.id}`, 'owner', form({ name: 'Fresh milk', drinksPerPack: 6.6, onHandPacks: null }))
    expect(r.body.ingredient).toMatchObject({ name: 'Fresh milk', packs: 1, lastTap: { kind: 'low' } })
    expect((await db.sql`select drinks_per_pack from ingredients where id = ${milk.id}`)[0]!.drinks_per_pack).toBe(6.6123)
  })

  it('a page opened before the taps does not overwrite what they taught', async () => {
    const milk = await add()
    await sell(88, '2026-11-21T01:00:00Z')
    till.setNow(at('2026-11-21T02:00:00Z'))
    await tap(milk.id, 'low')
    const r = await call('PATCH', `/v1/stock/${milk.id}`, 'owner', form({ name: 'Fresh milk', drinksPerPack: null, onHandPacks: null }))
    expect(r.body.ingredient).toMatchObject({ name: 'Fresh milk', drinksPerPack: 6.6, packs: 1, lastTap: { kind: 'low' } })
    expect((await call('POST', '/v1/stock', 'owner', form({ name: 'Ice', drinksPerPack: null }))).status).toBe(400)
  })

  it('refuses a taken name, a drink that is gone and an add-on on both sides', async () => {
    await add()
    expect((await call('POST', '/v1/stock', 'owner', form({ name: 'milk' }))).body.code).toBe('NAME_TAKEN')
    expect((await call('POST', '/v1/stock', 'owner', form({ name: 'Ice', itemIds: [randomUUID()] }))).body.code).toBe('MENU_CHANGED')
    expect((await call('POST', '/v1/stock', 'owner', form({ name: 'Ice', useOptionIds: [menu.oatId], skipOptionIds: [menu.oatId] }))).status).toBe(400)
    expect((await call('POST', '/v1/stock', 'owner', form({ name: 'Ice', onHandPacks: null }))).status).toBe(400)
    expect((await call('GET', '/v1/stock', 'owner')).body.ingredients).toHaveLength(1)
  })

  it('removing one takes it off the list and frees its name', async () => {
    const milk = await add()
    expect((await call('DELETE', `/v1/stock/${milk.id}`, 'owner')).status).toBe(200)
    expect((await tap(milk.id, 'low')).status).toBe(404)
    await add()
  })
})
