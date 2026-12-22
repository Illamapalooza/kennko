import { describe, expect, it } from 'vitest'
import { applyStockTap, daysText, estimatePacks, packsText, sizeWeight, stockDaysLeft, stockStatus, stockText, toBuy, type StockItem } from './stock.ts'

const milk = { packs: 12, drinksPerPack: 6 }

describe('the estimate', () => {
  it('falls with sales and may go below zero', () => {
    expect(estimatePacks(milk, 0)).toBe(12)
    expect(estimatePacks(milk, 30)).toBe(7)
    expect(estimatePacks(milk, 78)).toBe(-1)
  })

  it('counts bigger sizes for more, and anything unknown as one', () => {
    expect([sizeWeight('M'), sizeWeight('L'), sizeWeight('XL'), sizeWeight('HOT'), sizeWeight('REG')]).toEqual([1, 1.25, 1.5, 1, 1])
  })
})

describe('applyStockTap', () => {
  it('bought adds packs without forgetting what was used', () => {
    const s = applyStockTap(milk, 30, { kind: 'bought', packs: 12 })
    expect(s).toEqual({ packs: 24, drinksPerPack: 6, restart: false })
    expect(estimatePacks(s, 30)).toBe(19)
  })

  it('bought after the estimate went below zero starts from what was bought', () => {
    expect(applyStockTap(milk, 100, { kind: 'bought', packs: 10 })).toEqual({ packs: 10, drinksPerPack: 6, restart: true })
  })

  it('low and out correct the estimate and teach drinks per pack, gradually', () => {
    // 11 cartons made 88 drinks: 8 each, not 6.
    const low = applyStockTap(milk, 88, { kind: 'low', lowPacks: 1 })
    expect(low).toMatchObject({ packs: 1, restart: true })
    expect(low.drinksPerPack).toBeCloseTo(6.6)
    const out = applyStockTap(milk, 48, { kind: 'out' })
    expect(out.packs).toBe(0)
    expect(out.drinksPerPack).toBeCloseTo(5.4)
  })

  it('comes close to the truth after a few batches', () => {
    let s = { packs: 12, drinksPerPack: 6 }
    for (let i = 0; i < 8; i++) s = { packs: 12, drinksPerPack: applyStockTap(s, 120, { kind: 'out' }).drinksPerPack }
    expect(s.drinksPerPack).toBeGreaterThan(9.5)
    expect(s.drinksPerPack).toBeLessThan(10.01)
  })

  it('one wild week moves it by at most -15% or +30%', () => {
    expect(applyStockTap(milk, 5000, { kind: 'out' }).drinksPerPack).toBeCloseTo(7.8)
    expect(applyStockTap(milk, 20, { kind: 'out' }).drinksPerPack).toBeCloseTo(5.1)
  })

  it('learns nothing from too little, or from hardly any sales', () => {
    expect(applyStockTap({ packs: 0.5, drinksPerPack: 6 }, 20, { kind: 'out' }).drinksPerPack).toBe(6)
    expect(applyStockTap(milk, 0, { kind: 'out' }).drinksPerPack).toBe(6)
    expect(applyStockTap(milk, 2, { kind: 'count', packs: 6 }).drinksPerPack).toBe(6)
  })

  it('corrects a guess that is too high for something bought one at a time', () => {
    let s = { packs: 1, drinksPerPack: 60 }
    for (let i = 0; i < 10; i++) s = { packs: 1, drinksPerPack: applyStockTap(s, 40, { kind: 'out' }).drinksPerPack }
    expect(s.drinksPerPack).toBeGreaterThan(39.9)
    expect(s.drinksPerPack).toBeLessThan(41)
  })

  it('finding more than expected is a forgotten delivery, not a lesson', () => {
    expect(applyStockTap(milk, 60, { kind: 'count', packs: 10 })).toEqual({ packs: 10, drinksPerPack: 6, restart: true })
    expect(applyStockTap(milk, 48, { kind: 'count', packs: 2 }).drinksPerPack).toBeCloseTo(5.64)
  })

  it('saying low twice does not raise the estimate, but low after "probably out" does', () => {
    expect(applyStockTap({ packs: 1, drinksPerPack: 6 }, 3, { kind: 'low', lowPacks: 1 })).toEqual({ packs: 1, drinksPerPack: 6, restart: false })
    expect(applyStockTap({ packs: 1, drinksPerPack: 6 }, 9, { kind: 'low', lowPacks: 1 })).toMatchObject({ packs: 1, restart: true })
  })

  it('a count sets what is there', () => {
    expect(applyStockTap(milk, 0, { kind: 'count', packs: 20 })).toEqual({ packs: 20, drinksPerPack: 6, restart: true })
  })
})

describe('warnings', () => {
  it('days left needs recent sales', () => {
    expect(stockDaysLeft(2, 6, 0)).toBeNull()
    expect(stockDaysLeft(2, 6, 12)).toBe(1)
    expect(stockDaysLeft(-1, 6, 12)).toBe(0)
  })

  it('warns by days even when the count looks fine', () => {
    expect(stockStatus(0, 1, 0)).toBe('out')
    expect(stockStatus(1, 1, 9)).toBe('low')
    expect(stockStatus(6, 1, 1.5)).toBe('soon')
    expect(stockStatus(6, 1, 5)).toBe('ok')
    expect(stockStatus(6, 1, null)).toBe('ok')
  })

  it('orders the buying list by urgency', () => {
    const item = (name: string, status: StockItem['status'], daysLeft: number | null) => ({ name, status, daysLeft }) as StockItem
    const list = [item('Beans', 'soon', 2), item('Cups', 'ok', 9), item('Oat', 'low', null), item('Milk', 'low', 0.5), item('Ice', 'out', 0)]
    expect(toBuy(list).map((i) => i.name)).toEqual(['Ice', 'Milk', 'Oat', 'Beans'])
  })
})

describe('words', () => {
  const text = (packs: number, saidOut = false, unit = 'carton') => stockText({ packs, unit, saidOut })
  it('never sounds more exact than it is', () => {
    expect(text(7.73)).toBe('About 8 cartons left')
    expect(text(1.73)).toBe('About 1½ cartons left')
    expect(text(1.1)).toBe('About 1 carton left')
    expect(text(0.4)).toBe('About ½ carton left')
    expect(text(0.1)).toBe('Almost out')
    expect(text(-3)).toBe('Probably out')
    expect(text(0, true)).toBe('Out')
    expect(packsText(2, 'box')).toBe('2 boxes')
  })
  it('days', () => {
    expect(daysText(0.4, 'low')).toBe('less than a day')
    expect(daysText(1.2, 'low')).toBe('about 1 day')
    expect(daysText(4, 'ok')).toBe('about 4 days')
    expect(daysText(40, 'ok')).toBe('over 2 weeks')
    expect(daysText(null, 'ok')).toBeNull()
    expect(daysText(0, 'out')).toBeNull()
  })
})
