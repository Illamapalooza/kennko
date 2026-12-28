import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Menu } from '@kennko/core'
import { formatPublicCode, makePublicCode } from '@kennko/core'
import { nodeFiles } from '../server/node-files.ts'
import { openNodeSqlite } from '../server/node-sqlite.ts'
import { saveDevice } from '../till/device.ts'
import { chargeWithFreeDrink } from '../till/kennko-api.ts'
import { builtInMenu } from '../till/menu.ts'
import { createStore, PriceDriftError, type NewOrder } from '../till/store.ts'
import { createTill } from '../till/till.ts'

const T = Date.UTC(2026, 11, 22, 2, 0)
const dirs: string[] = []
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true }) })
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kennko-drift-'))
  dirs.push(dir)
  return dir
}

const menu = builtInMenu(0)
const latte = menu.categories[0]!.items.find((i) => i.name === 'Café Latte')! // M is ₱100
const OLD = 10000
const NEW = 11500
const dearer: Menu = structuredClone(menu)
dearer.categories[0]!.items.find((i) => i.id === latte.id)!.prices.find((p) => p.size === 'M')!.priceCentavos = NEW

const sale = (over: Partial<NewOrder> = {}): NewOrder => ({
  lines: [{ menuItemId: latte.id, size: 'M', modifierIds: [], quantity: 1, iceLevel: 'regular', iceServe: 'mixed', note: '' }],
  type: 'takeout',
  payment: { method: 'cash', tenderedCentavos: 20000 },
  expectedTotalCentavos: OLD,
  checkoutKey: 'pay-1',
  ...over,
})
const openStore = () => {
  const store = createStore(':memory:', openNodeSqlite)
  store.startShift(0, T, null)
  return store
}
const drift = (work: () => unknown): PriceDriftError => {
  try { work() } catch (err) {
    expect(err).toBeInstanceOf(PriceDriftError)
    return err as PriceDriftError
  }
  throw new Error('the sale was not refused')
}

describe('price changes during payment', () => {
  it('refuses the old total, saves nothing, then takes the accepted one', () => {
    const store = openStore()
    expect(drift(() => store.createOrder(dearer, sale(), T, null))).toMatchObject({ previousTotalCentavos: OLD, newTotalCentavos: NEW })
    expect(store.activeOrders()).toHaveLength(0)
    expect(store.outboxEvents().filter((e) => e.kind === 'order.created')).toHaveLength(0)
    expect(store.createOrder(dearer, sale({ expectedTotalCentavos: NEW }), T, null).totalCentavos).toBe(NEW)
  })

  it('asks about the new price even when exact cash for the old one was typed', () => {
    const store = openStore()
    drift(() => store.createOrder(dearer, sale({ payment: { method: 'cash', tenderedCentavos: OLD } }), T, null))
  })

  it('asks when the price went down too', () => {
    const store = openStore()
    expect(drift(() => store.createOrder(menu, sale({ expectedTotalCentavos: NEW }), T, null)).newTotalCentavos).toBe(OLD)
  })

  it('still takes a sale from a screen that sends no expected total', () => {
    const store = openStore()
    expect(store.createOrder(dearer, sale({ expectedTotalCentavos: undefined, checkoutKey: undefined }), T, null).totalCentavos).toBe(NEW)
  })
})

describe('one payment screen, one sale', () => {
  it('answers a repeated payment with the saved sale, even after the price moved', () => {
    const store = openStore()
    const first = store.createOrder(menu, sale(), T, null)
    expect(store.createOrder(dearer, sale(), T + 1, null).id).toBe(first.id)
    expect(store.activeOrders()).toHaveLength(1)
    expect(store.outboxEvents().filter((e) => e.kind === 'order.created')).toHaveLength(1)
    expect(store.createOrder(menu, sale({ checkoutKey: 'pay-2' }), T + 2, null).id).not.toBe(first.id)
  })
})

describe('standby orders', () => {
  it('ask before charging more than the parked total, and are paid once', () => {
    const store = openStore()
    const { payment: _p, expectedTotalCentavos: _e, checkoutKey: _k, ...parked } = sale()
    const standby = store.createStandby(menu, parked, T)
    const pay = { method: 'cash' as const, tenderedCentavos: 20000 }
    drift(() => store.settleStandby(dearer, standby.id, pay, T, null, standby.totalCentavos))
    expect(store.standbyOrders()).toHaveLength(1)
    const paid = store.settleStandby(dearer, standby.id, pay, T, null, NEW)
    expect(paid.totalCentavos).toBe(NEW)
    expect(store.standbyOrders()).toHaveLength(0)
    expect(store.settleStandby(dearer, standby.id, pay, T, null, NEW).id).toBe(paid.id)
    expect(() => store.settleStandby(dearer, standby.id, { method: 'gcash' }, T, null, NEW)).toThrow(/already saved as #1.*cash ₱200/)
  })
})

describe('free drinks', () => {
  const code = formatPublicCode(makePublicCode((n) => 7 % n))
  const oat = menu.modifierGroups.find((g) => g.name === 'Milk of Choice')!.modifiers[0]!
  const free = (key: string) => sale({
    lines: [
      { menuItemId: latte.id, size: 'M', modifierIds: [oat.id], quantity: 1, iceLevel: 'regular', iceServe: 'mixed', note: '' },
      ...sale().lines,
    ],
    expectedTotalCentavos: oat.priceCentavos + OLD,
    checkoutKey: key,
  })

  it('are not claimed for a sale whose price changed, nor twice for a repeated tap', async () => {
    const store = openStore()
    const files = nodeFiles(tempDir())
    saveDevice(files, { deviceId: 'd-1', name: 'Counter', token: 'kd_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG', pairedAt: T, revokedAt: null })
    let claims = 0
    const fetchFn: typeof fetch = async (url) => {
      if (String(url).endsWith('/claim')) claims += 1
      return new Response(JSON.stringify({ customer: { code, catName: null, stampMode: 'digital', stamps: 0, fullCards: 0 } }), {
        status: 200, headers: { 'content-type': 'application/json' },
      })
    }
    const charge = (m: Menu) => chargeWithFreeDrink({
      store, menu: m, files, apiUrl: 'https://api.kennko.test', fetchFn, input: free('free-1'), reward: { lineIndex: 0, code }, now: T, by: null, managerStaffId: null,
    })
    await expect(charge(dearer)).rejects.toBeInstanceOf(PriceDriftError)
    expect(claims).toBe(0)
    const paid = await charge(menu)
    expect((await charge(menu)).id).toBe(paid.id)
    expect(claims).toBe(1)
  })
})

describe('a cart changed after its sale was saved', () => {
  it('is told what was saved instead of quietly losing the change', () => {
    const store = openStore()
    store.createOrder(menu, sale(), T, null)
    const line = sale().lines[0]!
    for (const over of [
      { lines: [{ ...line, quantity: 2 }], expectedTotalCentavos: 2 * OLD },
      { payment: { method: 'gcash' as const } },
      { lines: [{ ...line, iceLevel: 'less' as const }] },
      { lines: [{ ...line, note: 'no sugar' }] },
      { type: 'dine_in' as const },
      { customerName: 'Ana' },
      { payment: { method: 'cash' as const, tenderedCentavos: 50000 } },
    ]) expect(() => store.createOrder(menu, sale(over), T, null)).toThrow(/already saved as #1: ₱100.*change ₱100/)
    expect(store.activeOrders()).toHaveLength(1)
  })

  it('can be charged again once the saved sale is voided', () => {
    const store = openStore()
    const first = store.createOrder(menu, sale(), T, null)
    store.voidOrder(first.id, 'Wrong drink', T + 1, null)
    const second = store.createOrder(menu, sale(), T + 2, null)
    expect(second).toMatchObject({ status: 'queued', number: 2 })
  })
})

describe('the till router', () => {
  /** A paired till whose website is `answer`. */
  const setup = (answer: (path: string, body: any) => Response | Promise<Response>, baseMenu = menu) => {
    const dir = tempDir()
    const sql = openNodeSqlite(path.join(dir, 'pos.db'))
    const files = nodeFiles(dir)
    saveDevice(files, { deviceId: 'd-1', name: 'Counter', token: 'kd_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG', pairedAt: T, revokedAt: null })
    const till = createTill({
      sql, open: openNodeSqlite, files, baseMenu, host: 'node', backup: () => 'ok', now: () => T,
      fetch: async (url: any, init: any) => answer(new URL(String(url)).pathname, init?.body ? JSON.parse(init.body) : null),
      config: { staffPin: '', managerPin: '9999', shop: { name: 'K', address: '', phone: '', receiptFooter: '' }, discounts: [], apiUrl: 'https://api.kennko.test', firstRun: 'pins' },
    } as unknown as Parameters<typeof createTill>[0])
    till.store.startShift(0, T, null)
    const pay = (body: unknown) => till.request({ method: 'POST', path: '/api/orders', body, client: 'c' } as any)
    return { till, pay, close: () => sql.close() }
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

  it('answers 409 with both totals and saves nothing', async () => {
    const t = setup(() => json({}, 503), dearer)
    expect(await t.pay(sale())).toMatchObject({ status: 409, body: { code: 'PRICE_DRIFT', previousTotalCentavos: OLD, newTotalCentavos: NEW } })
    expect(t.till.store.activeOrders()).toHaveLength(0)
    expect((await t.pay(sale({ expectedTotalCentavos: NEW }))).status).toBe(200)
    t.close()
  })

  it('does not park a cart whose sale was saved', async () => {
    const t = setup(() => json({}, 503))
    await t.pay(sale())
    const { payment: _p, expectedTotalCentavos: _e, ...cart } = sale()
    const park = (body: unknown) => t.till.request({ method: 'POST', path: '/api/standby', body, client: 'c' } as any)
    expect(await park(cart)).toMatchObject({ status: 400, body: { error: expect.stringMatching(/already saved as #1/) } })
    expect((await park({ ...cart, checkoutKey: undefined })).status).toBe(200)
    t.close()
  })

  it('spends no voucher on a sale it would refuse', async () => {
    let used = 0
    const t = setup((p) => { if (p.endsWith('/use')) used += 1; return json({}) }, dearer)
    expect((await t.pay({ ...sale(), voucherId: 'v-1' })).status).toBe(409)
    expect(used).toBe(0)
    t.close()
  })

  it('a voucher whose answer was lost goes through on the next try, under the same key', async () => {
    const keys: string[] = []
    const t = setup((p, body) => {
      if (!p.endsWith('/use')) return json({}, 503)
      keys.push(body.useKey)
      if (keys.length === 1) throw new TypeError('network')
      return json({ ok: true })
    })
    expect((await t.pay({ ...sale(), voucherId: 'v-1' })).status).toBe(400)
    expect(t.till.store.activeOrders()).toHaveLength(0)
    expect((await t.pay({ ...sale(), voucherId: 'v-1' })).status).toBe(200)
    expect((await t.pay({ ...sale(), voucherId: 'v-1' })).status).toBe(200)
    expect(keys).toEqual(['pay-1', 'pay-1'])
    expect(t.till.store.activeOrders()).toHaveLength(1)
    t.close()
  })

  it('a refused free drink leaves the voucher unspent, and two tries at once claim one card', async () => {
    const calls: string[] = []
    let refuse = true
    const code = formatPublicCode(makePublicCode((n) => 7 % n))
    const oat = menu.modifierGroups.find((g) => g.name === 'Milk of Choice')!.modifiers[0]!
    const line = sale().lines[0]!
    const body = {
      ...sale({ lines: [{ ...line, modifierIds: [oat.id] }, line], expectedTotalCentavos: oat.priceCentavos + OLD }),
      reward: { lineIndex: 0, code }, voucherId: 'v-1', managerPin: '9999',
    }
    const t = setup(async (p) => {
      calls.push(p.split('/').pop()!)
      if (p.endsWith('/claim')) {
        await new Promise((r) => setTimeout(r, 5))
        return refuse ? json({ code: 'NO_FULL_CARD', message: 'No free drink waiting.' }, 409) : json({ customer: { code, catName: null, stampMode: 'digital', stamps: 0, fullCards: 0 } })
      }
      return json({ ok: true })
    })
    expect((await t.pay(body)).status).toBe(400)
    expect(calls).not.toContain('use')
    refuse = false
    calls.length = 0
    const [a, b] = await Promise.all([t.pay(body), t.pay(body)])
    expect([a.status, b.status]).toEqual([200, 200])
    expect((a.body as any).id).toBe((b.body as any).id)
    expect(calls.filter((c) => c === 'claim')).toHaveLength(1)
    expect(calls.filter((c) => c === 'use')).toHaveLength(1)
    t.close()
  })

  it('a stamp voucher is sent with its sale, and the full card is no longer offered as a free drink', async () => {
    const code = formatPublicCode(makePublicCode((n) => 7 % n))
    const id = '55555555-5555-4555-8555-555555555555'
    const voucher = (over: object) => ({ id, code: 'KV-ABCDEF', name: '10th Stamp', discountKind: 'free_drink' as const, discountValue: 1, minOrderCentavos: 0, stampMilestone: 10 as const, ...over })
    const other = voucher({ id: '66666666-6666-4666-8666-666666666666', code: 'KV-GHJKMN', name: '5th Stamp', discountKind: 'free_upsize', stampMilestone: 5 })
    const t = setup(() => json({ ok: true }))
    const cached = () => JSON.parse((t.till.store.db.prepare('select data from customer_cache').get() as any).data)
    t.till.store.cacheCustomer({ code, catName: null, stampMode: 'digital', stamps: 2, fullCards: 1, vouchers: [voucher({}), other] } as any, T)
    expect((await t.pay({ ...sale(), customerCode: code, voucherId: id })).status).toBe(200)
    expect(cached()).toMatchObject({ stamps: 2, fullCards: 0, vouchers: [{ id: other.id }] })
    const created = t.till.store.outboxEvents().find((e) => e.kind === 'order.created')!
    expect(created.payload).toMatchObject({ voucherId: id })

    // An upsize voucher leaves the card alone.
    t.till.store.cacheCustomer({ code, catName: null, stampMode: 'digital', stamps: 5, fullCards: 1, vouchers: [other] } as any, T)
    t.till.store.removeCachedVoucher(other.id)
    expect(cached()).toMatchObject({ stamps: 5, fullCards: 1 })
    t.close()
  })
})
