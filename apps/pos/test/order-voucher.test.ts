import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { formatPublicCode, makePublicCode, type LineInput, type TillVoucher } from '@kennko/core'
import { saveDevice } from '../till/device.ts'
import { builtInMenu } from '../till/menu.ts'
import { createTill } from '../till/till.ts'
import { nodeFiles } from '../server/node-files.ts'
import { openNodeSqlite } from '../server/node-sqlite.ts'

const T = Date.UTC(2026, 11, 29, 2, 0)
const menu = builtInMenu(0)
const latte = menu.categories[0]!.items.find((i) => i.name === 'Café Latte')!
const priceOf = (size: string) => latte.prices.find((p) => p.size === size)!.priceCentavos
const M = priceOf('M')
const L = priceOf('L')
const CODE = formatPublicCode(makePublicCode((n) => 7 % n))
const upsize: TillVoucher = {
  id: '55555555-5555-4555-8555-555555555555', code: 'KV-ABCDEF', name: '5th Stamp — Free Upsize',
  discountKind: 'free_upsize', discountValue: 1, minOrderCentavos: 0, stampMilestone: 5,
}
const off: TillVoucher = { ...upsize, id: '66666666-6666-4666-8666-666666666666', code: 'KV-GHJKMN', name: '₱20 off', discountKind: 'amount', discountValue: 2000, stampMilestone: null }

const big: TillVoucher = { ...off, id: '77777777-7777-4777-8777-777777777777', code: 'KV-PQRSTU', name: 'Big order', minOrderCentavos: 9_000_000 }

const line = (size: 'M' | 'L' = 'M', quantity = 1): LineInput => ({ menuItemId: latte.id, size, modifierIds: [], quantity, iceLevel: 'regular', iceServe: 'mixed', note: '' })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const made: string[] = []
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A paired till whose website issues the upsize once the stamp has reached it. `use` answers each voucher use. */
function setup(use: () => Response | Promise<Response> = () => json({ ok: true })) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kennko-voucher-'))
  made.push(dir)
  const sql = openNodeSqlite(path.join(dir, 'pos.db'))
  const files = nodeFiles(dir)
  saveDevice(files, { deviceId: 'd-1', name: 'Counter', token: 'kd_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG', pairedAt: T, revokedAt: null })
  const calls: string[] = []
  const keys: string[] = []
  let stamped = false
  let online = true
  const till = createTill({
    sql, open: openNodeSqlite, files, baseMenu: menu, host: 'node', backup: () => 'ok', now: () => T,
    fetch: async (url: any, init: any) => {
      if (!online) throw new TypeError('fetch failed')
      const at = new URL(String(url)).pathname
      const body = init?.body ? JSON.parse(init.body) : null
      calls.push(at)
      if (at === '/v1/sync/push') {
        if (body.events.some((e: any) => e.kind === 'stamp.added')) stamped = true
        return json({ results: body.events.map((e: any) => ({ id: e.id, result: 'applied', reason: null, flags: [] })), held: 0 })
      }
      if (at.endsWith('/use')) {
        // Kennko keeps only a UUID; any other key is dropped, and a retry then costs the customer their voucher.
        expect(body.useKey).toMatch(UUID)
        keys.push(body.useKey)
        return use()
      }
      const coded = /^\/v1\/vouchers\/pos\/code\/(.+)$/.exec(at)
      if (coded) {
        const v = [upsize, off, big].find((x) => x.code === coded[1])
        return v ? json({ voucher: v }) : json({ code: 'NOT_FOUND', message: 'No voucher with that code.' }, 404)
      }
      if (at.startsWith('/v1/customers/by-code/')) {
        return json({ code: CODE, catName: null, stampMode: 'digital', stamps: stamped ? 5 : 4, fullCards: 0, vouchers: stamped ? [upsize] : [] })
      }
      return json({}, 503)
    },
    config: { staffPin: '', managerPin: '9999', shop: { name: 'K', address: '', phone: '', receiptFooter: '' }, discounts: [], apiUrl: 'https://api.kennko.test', firstRun: 'pins' },
  } as unknown as Parameters<typeof createTill>[0])
  till.store.startShift(0, T, null)
  const ask = async (method: 'GET' | 'POST', at: string, body?: unknown) =>
    (await till.request({ method, path: at, body, client: 'c' } as any)) as { status: number; body: any }
  const sell = async (over: object = {}) => (await ask('POST', '/api/orders', {
    lines: [line()], type: 'takeout', customerCode: CODE, payment: { method: 'cash', tenderedCentavos: 50000 }, ...over,
  })).body
  return { till, ask, sell, calls, keys, setOnline: (v: boolean) => { online = v }, close: () => sql.close() }
}

describe('a voucher on a sale already rung up', () => {
  it('the 5th drink: stamp it, and its free upsize is there at once and goes on the same order', async () => {
    const t = setup()
    const order = await t.sell()
    await t.ask('POST', `/api/orders/${order.id}/stamp`)
    expect((await t.ask('GET', `/api/orders/${order.id}/vouchers`)).body).toEqual({ vouchers: [upsize], note: null })
    const r = await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: upsize })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ subtotalCentavos: L, discountCentavos: L - M, totalCentavos: M, changeCentavos: 50000 - M, stamped: true })
    expect(r.body.lines[0]).toMatchObject({ size: 'L', basePriceCentavos: L })
    const event = t.till.store.outboxEvents().find((e) => e.kind === 'order.voucher')!
    expect(event.payload).toMatchObject({ voucherId: upsize.id, totalCentavos: M, upsize: { from: { size: 'M' }, to: { size: 'L' } }, tenderedCentavos: 50000, changeCentavos: 50000 - M })
    expect((await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: off })).body.error).toMatch(/already has a discount/)
    expect(t.keys).toHaveLength(1)
    t.close()
  })

  it('works while preparing and after it is done, and gives money back through the change and the shift', async () => {
    const t = setup()
    const order = await t.sell()
    for (let i = 0; i < 3; i++) await t.ask('POST', `/api/orders/${order.id}/advance`)
    const r = await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: off })
    expect(r.body).toMatchObject({ status: 'done', totalCentavos: M - 2000, changeCentavos: 50000 - M + 2000 })
    const { summary } = t.till.store.endShift(M - 2000, '', T, null)
    expect(summary.expectedCashCentavos).toBe(M - 2000)
    const late = await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: upsize })
    expect(late.status).toBe(400)
    expect(t.keys).toHaveLength(1)
    t.close()
  })

  it('never uses up a voucher the order cannot take', async () => {
    const t = setup()
    const order = await t.sell({ lines: [line('M'), line('L')] })
    expect((await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: upsize })).body.error).toBe('Choose the drink to upsize.')
    expect((await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: big })).status).toBe(400)
    expect((await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: { id: 'x' } })).status).toBe(400)
    expect(t.keys).toEqual([])
    t.close()
  })

  it('a lost answer keeps the voucher for this order, under the same key', async () => {
    let lose = true
    const t = setup(() => { if (lose) throw new TypeError('network'); return json({ ok: true }) })
    const order = await t.sell()
    expect((await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: off })).status).toBe(400)
    expect(t.till.store.getOrder(order.id).discountCentavos).toBe(0)
    expect((await t.ask('GET', `/api/orders/${order.id}/vouchers`)).body.vouchers).toEqual([off])
    expect((await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: upsize })).body.error).toMatch(/Finish ₱20 off/)
    lose = false
    expect((await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: off })).status).toBe(200)
    expect(new Set(t.keys).size).toBe(1)
    expect((await t.ask('GET', `/api/orders/${order.id}/vouchers`)).body.vouchers).not.toContainEqual(off)
    t.close()
  })

  it('takes what a voucher is worth from Kennko, never from the request', async () => {
    const t = setup()
    const order = await t.sell()
    const r = await t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: { ...off, discountValue: 9000, name: 'Mine' } })
    expect(r.body).toMatchObject({ discountCentavos: 2000, totalCentavos: M - 2000 })
    const other = await t.sell()
    expect((await t.ask('POST', `/api/orders/${other.id}/voucher`, { voucher: { ...off, id: upsize.id } })).status).toBe(400)
    expect((await t.ask('POST', `/api/orders/${other.id}/voucher`, { voucher: { ...off, code: 'KV-ZZZZZZ' } })).status).toBe(400)
    expect(t.keys).toHaveLength(1)
    t.close()
  })

  it('two taps at once use it once', async () => {
    const t = setup()
    const order = await t.sell()
    const both = await Promise.all([1, 2].map(() => t.ask('POST', `/api/orders/${order.id}/voucher`, { voucher: off })))
    expect(both.map((r) => r.status).sort()).toEqual([200, 400])
    expect(t.keys).toHaveLength(1)
    t.close()
  })

  it('says vouchers need the internet when offline', async () => {
    const t = setup()
    const order = await t.sell()
    t.setOnline(false)
    expect((await t.ask('GET', `/api/orders/${order.id}/vouchers`)).body).toEqual({ vouchers: [], note: 'Vouchers need the internet. Try again when online.' })
    t.close()
  })

  it('recordOnly marks a voucher used without changing the price, even on already-discounted and closed-shift orders', async () => {
    const t = setup()
    const discounted = await t.sell({
      discount: { label: 'Manual free upsize', kind: 'amount', value: L - M },
      lines: [line('L')],
      payment: { method: 'cash', tenderedCentavos: M },
    })
    expect(discounted).toMatchObject({ subtotalCentavos: L, discountCentavos: L - M, totalCentavos: M })

    // Normal voucher apply is refused because it already has a manual discount.
    expect((await t.ask('POST', `/api/orders/${discounted.id}/voucher`, { voucher: upsize })).status).toBe(400)

    // recordOnly consumes the voucher while keeping lines, discount, total, and change intact.
    const recorded = await t.ask('POST', `/api/orders/${discounted.id}/voucher`, { voucher: upsize, recordOnly: true })
    expect(recorded.status).toBe(200)
    expect(recorded.body).toMatchObject({
      subtotalCentavos: L,
      discountCentavos: L - M,
      discountLabel: 'Manual free upsize',
      totalCentavos: M,
      changeCentavos: 0,
    })
    expect(recorded.body.lines[0]).toMatchObject({ size: 'L', basePriceCentavos: L })
    const event = t.till.store.outboxEvents().find((e) => e.kind === 'order.voucher')!
    expect(event.payload).toMatchObject({ voucherId: upsize.id, upsize: null, totalCentavos: M, discountCentavos: L - M, recordOnly: true })

    // Advance to done and close the shift: recordOnly still works on past orders in History (can also record a second voucher).
    for (let i = 0; i < 3; i++) await t.ask('POST', `/api/orders/${discounted.id}/advance`)
    t.till.store.endShift(M, '', T, null)
    const closedRecord = await t.ask('POST', `/api/orders/${discounted.id}/voucher`, { voucher: off, recordOnly: true })
    expect(closedRecord.status).toBe(200)
    expect(closedRecord.body.totalCentavos).toBe(M)

    // Voided orders still cannot take a recordOnly voucher.
    t.till.store.startShift(0, T, null)
    const voided = await t.sell()
    t.till.store.voidOrder(voided.id, 'Mistake', T, null)
    expect((await t.ask('POST', `/api/orders/${voided.id}/voucher`, { voucher: upsize, recordOnly: true })).status).toBe(400)
    t.close()
  })
})

describe('a voucher on an unpaid standby order', () => {
  const park = (over: object = {}) => ({ lines: [line('M', 2)], type: 'dine_in', customerCode: CODE, ...over })
  const pay = (total: number) => ({ payment: { method: 'cash', tenderedCentavos: total }, expectedTotalCentavos: total })

  it('goes on while it waits, and is used up only when it is paid', async () => {
    const t = setup()
    const { body: s } = await t.ask('POST', '/api/standby', park())
    const r = await t.ask('POST', `/api/standby/${s.id}/voucher`, { voucher: upsize })
    expect(r.body).toMatchObject({ voucherId: upsize.id, totalCentavos: 2 * M, discountCentavos: L - M })
    expect(r.body.rawLines.map((l: LineInput) => [l.size, l.quantity])).toEqual([['M', 1], ['L', 1]])
    expect(t.keys).toEqual([])
    expect((await t.ask('POST', `/api/standby/${s.id}/pay`, pay(2 * M - 1))).status).toBe(409)
    expect(t.keys).toEqual([])
    const paid = await t.ask('POST', `/api/standby/${s.id}/pay`, pay(2 * M))
    expect(paid.body).toMatchObject({ totalCentavos: 2 * M })
    expect(t.keys).toHaveLength(1)
    expect(t.till.store.outboxEvents().find((e) => e.kind === 'order.created')!.payload).toMatchObject({ voucherId: upsize.id })
    t.close()
  })

  it('one applied in the cart before parking is used up too, and can be taken off when Kennko refuses it', async () => {
    const t = setup(() => json({ code: 'ALREADY_USED', message: 'This voucher has already been applied.' }, 409))
    const { body: s } = await t.ask('POST', '/api/standby', park({ discount: { label: '₱20 off (KV-GHJKMN)', kind: 'amount', value: 2000 }, voucherId: off.id }))
    expect(s).toMatchObject({ voucherId: off.id, totalCentavos: 2 * M - 2000 })
    expect((await t.ask('POST', `/api/standby/${s.id}/pay`, pay(2 * M - 2000))).body.error).toMatch(/already been applied/)
    expect(t.till.store.activeOrders()).toHaveLength(0)
    expect((await t.ask('POST', `/api/standby/${s.id}/voucher`, { voucher: null })).body).toMatchObject({ voucherId: null, totalCentavos: 2 * M })
    expect((await t.ask('POST', `/api/standby/${s.id}/pay`, pay(2 * M))).status).toBe(200)
    expect(t.keys).toHaveLength(1)
    t.close()
  })

  it('a lost answer keeps the voucher on until the payment is tried again, under the same key', async () => {
    let lose = true
    const t = setup(() => { if (lose) throw new TypeError('network'); return json({ ok: true }) })
    const { body: s } = await t.ask('POST', '/api/standby', park())
    await t.ask('POST', `/api/standby/${s.id}/voucher`, { voucher: off })
    expect((await t.ask('POST', `/api/standby/${s.id}/pay`, pay(2 * M - 2000))).body.error).toMatch(/No answer/)
    expect((await t.ask('POST', `/api/standby/${s.id}/voucher`, { voucher: null })).body.error).toMatch(/Try the payment again/)
    lose = false
    expect((await t.ask('POST', `/api/standby/${s.id}/pay`, pay(2 * M - 2000))).status).toBe(200)
    expect(t.keys).toHaveLength(2)
    expect(new Set(t.keys).size).toBe(1)
    t.close()
  })

  it('cannot be cancelled or changed while its payment waits for the voucher', async () => {
    let answer = (_: Response) => {}
    const t = setup(() => new Promise<Response>((resolve) => { answer = resolve }))
    const { body: s } = await t.ask('POST', '/api/standby', park())
    await t.ask('POST', `/api/standby/${s.id}/voucher`, { voucher: off })
    const paying = t.ask('POST', `/api/standby/${s.id}/pay`, pay(2 * M - 2000))
    while (t.keys.length === 0) await new Promise((r) => setTimeout(r, 1))
    const cancel = t.ask('POST', `/api/standby/${s.id}/cancel`)
    const add = t.ask('POST', `/api/standby/${s.id}/items`, { lines: [line()], checkoutKey: '88888888-8888-4888-8888-888888888888' })
    answer(json({ ok: true }))
    expect((await paying).body).toMatchObject({ totalCentavos: 2 * M - 2000 })
    expect((await cancel).status).toBe(400)
    expect((await add).status).toBe(400)
    t.close()
  })
})
