import { beforeEach, describe, expect, it, vi } from 'vitest'

const staffFetch = vi.fn()
const revalidatePath = vi.fn()
const requireOwner = vi.fn(async () => ({ id: 's1', role: 'owner' }))
const requireStaff = vi.fn(async () => ({ id: 's2', role: 'barista' }))

vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }))
vi.mock('@/lib/auth/session', () => ({ requireOwner: () => requireOwner(), requireStaff: () => requireStaff() }))
vi.mock('@/lib/api/client', () => ({ staffFetch: (...a: unknown[]) => staffFetch(...a) }))

import { removeIngredient, saveIngredient, tapStock } from './actions'
import { parseStockForm, type StockFormFields } from './form'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const ID = '0b7c1f0e-1111-4222-8333-444455556666'
const form = (over: Partial<StockFormFields> = {}): StockFormFields => ({
  name: ' Milk ', unit: 'Carton', drinksPerPack: '6', usualPacks: '12', lowPacks: '1.5', onHandPacks: '3',
  itemIds: [ID], useOptionIds: [], skipOptionIds: [], ...over,
})

beforeEach(() => vi.clearAllMocks())

describe('stock form', () => {
  it('turns what was typed into numbers', () => {
    expect(parseStockForm(form(), true)).toEqual({
      ok: true,
      body: { name: 'Milk', unit: 'carton', drinksPerPack: 6, usualPacks: 12, lowPacks: 1.5, onHandPacks: 3, itemIds: [ID], useOptionIds: [], skipOptionIds: [] },
    })
  })

  it('needs what is there now for a new one; blank leaves an old one alone', () => {
    expect(parseStockForm(form({ onHandPacks: '' }), true).ok).toBe(false)
    expect(parseStockForm(form({ onHandPacks: ' ' }), false)).toMatchObject({ ok: true, body: { onHandPacks: null } })
    expect(parseStockForm(form({ onHandPacks: 'some' }), false).ok).toBe(false)
  })

  it('refuses what cannot work', () => {
    const bad: Partial<StockFormFields>[] = [{ name: ' ' }, { unit: '' }, { drinksPerPack: '0' }, { drinksPerPack: 'six' }, { usualPacks: '0' }, { lowPacks: '1.3' }, { itemIds: [] }]
    for (const over of bad) expect(parseStockForm(form(over), true).ok, JSON.stringify(over)).toBe(false)
  })
})

describe('stock actions', () => {
  it('creates, edits and removes through the API as the owner', async () => {
    staffFetch.mockImplementation(async () => json(200, {}))
    // An edit that left the drinks alone does not send them, so newer learning is kept.
    expect(parseStockForm(form({ drinksPerPackWas: '6' }), false)).toMatchObject({ body: { drinksPerPack: null } })
    expect(parseStockForm(form({ drinksPerPackWas: '5' }), false)).toMatchObject({ body: { drinksPerPack: 6 } })
    await saveIngredient(null, form())
    await saveIngredient(ID, form())
    await removeIngredient(ID)
    expect(staffFetch.mock.calls.map((c) => [c[0], c[1].method])).toEqual([['/v1/stock', 'POST'], [`/v1/stock/${ID}`, 'PATCH'], [`/v1/stock/${ID}`, 'DELETE']])
    expect(requireOwner).toHaveBeenCalledTimes(3)
    expect(revalidatePath).toHaveBeenCalledWith('/admin/stock')
  })

  it('a tap needs only a staff sign-in, and shows the reason when it is refused', async () => {
    staffFetch.mockResolvedValue(json(400, { code: 'INVALID', message: 'Say how many.' }))
    expect(await tapStock(ID, ID, 'bought', null)).toMatchObject({ ok: false, message: 'Say how many.' })
    expect(requireOwner).not.toHaveBeenCalled()
    // Refreshed even so: a lost answer may have been saved.
    expect(revalidatePath).toHaveBeenCalledWith('/admin/stock')
  })
})
