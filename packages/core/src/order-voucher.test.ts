import { describe, expect, it } from 'vitest'
import { totals, type PricedLine } from './cart.ts'
import type { Menu } from './menu.ts'
import { makeOneLarge, planOrderVoucher, upsizableLines } from './order-voucher.ts'
import type { TillVoucher } from './sync.ts'

const drink = (id: string, prices: [('M' | 'L' | 'XL' | 'HOT'), number][]) => ({
  id, name: id, isBestseller: false, isAvailable: true, prices: prices.map(([size, priceCentavos]) => ({ size, priceCentavos })),
})
const menu: Menu = {
  categories: [
    { id: 'c', name: 'Coffee', items: [drink('latte', [['M', 12000], ['L', 14000], ['XL', 16000]]), drink('mocha', [['M', 13000], ['L', 16000]]), drink('brew', [['HOT', 9000]])] },
    { id: 'f', name: 'Food', kind: 'food', items: [{ ...drink('cookie', []), prices: [{ size: 'REG', priceCentavos: 5000 }] }] },
  ],
  modifierGroups: [], source: 'built-in', updatedAt: 0,
}
const line = (menuItemId: string, size: PricedLine['size'], base: number, quantity = 1, addon = 0): PricedLine => ({
  menuItemId, name: menuItemId, size, basePriceCentavos: base, quantity, iceLevel: null, iceServe: null, note: '',
  modifiers: addon ? [{ id: 'oat', name: 'Oat', priceCentavos: addon }] : [],
  lineTotalCentavos: (base + addon) * quantity,
})
const order = (...lines: PricedLine[]) => ({ lines, ...totals(lines, null) })
const voucher = (over: Partial<TillVoucher> = {}): TillVoucher => ({
  id: 'v', code: 'KV-ABCDEF', name: 'Free Upsize', discountKind: 'free_upsize', discountValue: 1, minOrderCentavos: 0, ...over,
})
const plan = (o: ReturnType<typeof order>, v = voucher(), at: number | null = null) => {
  const r = planOrderVoucher(menu, o, v, at)
  if (!r.ok) throw new Error(r.message)
  return r.plan
}

describe('a voucher on an order already rung up', () => {
  it('makes a Medium Large for the same total, add-ons kept', () => {
    const p = plan(order(line('latte', 'M', 12000, 1, 2000)))
    expect(p).toMatchObject({ subtotalCentavos: 16000, discountCentavos: 2000, totalCentavos: 14000, giveBackCentavos: 0 })
    expect(p.lines).toEqual([line('latte', 'L', 14000, 1, 2000)])
    expect(p.discount).toEqual({ label: 'Free Upsize (KV-ABCDEF)', kind: 'amount', value: 2000 })
  })

  it('upsizes one drink of a line of three', () => {
    const p = plan(order(line('latte', 'M', 12000, 3)))
    expect(p.lines).toEqual([line('latte', 'M', 12000, 2), line('latte', 'L', 14000)])
    expect(p).toMatchObject({ totalCentavos: 36000, giveBackCentavos: 0 })
    expect(p.upsize).toEqual({ index: 0, from: line('latte', 'M', 12000, 3), to: line('latte', 'L', 14000) })
    expect(makeOneLarge([{ size: 'M', quantity: 3 }], 0)).toEqual([{ size: 'M', quantity: 2 }, { size: 'L', quantity: 1 }])
  })

  it('gives the difference back on a drink already Large', () => {
    const p = plan(order(line('latte', 'L', 14000)))
    expect(p).toMatchObject({ upsize: null, totalCentavos: 12000, giveBackCentavos: 2000 })
  })

  it('keeps the total when the Medium was sold at an older price', () => {
    expect(plan(order(line('latte', 'M', 11000)))).toMatchObject({ subtotalCentavos: 14000, discountCentavos: 3000, giveBackCentavos: 0 })
  })

  it('asks which drink when more than one fits, and refuses the ones that do not', () => {
    const o = order(line('latte', 'M', 12000), line('mocha', 'M', 13000), line('brew', 'HOT', 9000), line('cookie', 'REG', 5000), line('latte', 'XL', 16000))
    expect(upsizableLines(menu, o.lines)).toEqual([0, 1])
    expect(planOrderVoucher(menu, o, voucher())).toEqual({ ok: false, message: 'Choose the drink to upsize.' })
    expect(planOrderVoucher(menu, o, voucher(), 3)).toEqual({ ok: false, message: 'Choose the drink to upsize.' })
    expect(plan(o, voucher(), 1).lines[1]).toEqual(line('mocha', 'L', 16000))
    expect(planOrderVoucher(menu, order(line('brew', 'HOT', 9000)), voucher())).toEqual({ ok: false, message: 'No drink on this order can be upsized.' })
  })

  it('gives money back for the other vouchers', () => {
    const o = order(line('latte', 'M', 12000), line('cookie', 'REG', 5000))
    expect(plan(o, voucher({ discountKind: 'amount', discountValue: 2000 })).giveBackCentavos).toBe(2000)
    expect(plan(o, voucher({ discountKind: 'percent', discountValue: 10 })).giveBackCentavos).toBe(1700)
    expect(plan(o, voucher({ discountKind: 'free_drink' })).giveBackCentavos).toBe(12000)
  })

  it('refuses a second discount and an order under the minimum', () => {
    const o = order(line('latte', 'M', 12000))
    expect(planOrderVoucher(menu, { ...o, discountCentavos: 500 }, voucher())).toMatchObject({ ok: false, message: 'This order already has a discount.' })
    expect(planOrderVoucher(menu, o, voucher({ minOrderCentavos: 20000 }))).toMatchObject({ ok: false, message: 'This voucher needs a minimum order of ₱200.' })
  })
})
