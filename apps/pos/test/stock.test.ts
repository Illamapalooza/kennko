import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { nodeFiles } from '../server/node-files.ts'
import { saveDevice } from '../till/device.ts'
import { STOCK_OFFLINE, addStock, readStock, sendStock } from '../till/kennko-api.ts'

const API = 'https://api.kennko.test'
const TOKEN = 'kd_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG'
const ID = '0b7c1f0e-1111-4222-8333-444455556666'
const EVENT = '1b7c1f0e-1111-4222-8333-444455556666'
const STAFF = '2b7c1f0e-1111-4222-8333-444455556666'

const dirs: string[] = []
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true }) })
function filesFor(paired: boolean) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kennko-stock-'))
  dirs.push(dir)
  const files = nodeFiles(dir)
  if (paired) saveDevice(files, { deviceId: 'd-1', name: 'Counter', token: TOKEN, pairedAt: 1, revokedAt: null })
  return files
}
function answering(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchFn: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init: init! })
    return new Response(JSON.stringify(body), { status })
  }
  return { calls, fetchFn }
}
const down: typeof fetch = async () => { throw new Error('no internet') }

describe('stock on the till', () => {
  it('reads the list with the till token', async () => {
    const { calls, fetchFn } = answering(200, { ingredients: [{ id: ID }] })
    expect(await readStock(filesFor(true), API, fetchFn)).toEqual({ ingredients: [{ id: ID }], note: null })
    expect(calls[0]!.url).toBe(`${API}/v1/sync/stock`)
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('says why there is no list: offline, an older website, or not connected', async () => {
    expect(await readStock(filesFor(true), API, down)).toEqual({ ingredients: null, note: STOCK_OFFLINE })
    expect((await readStock(filesFor(true), API, answering(404, { code: 'NOT_FOUND' }).fetchFn)).ingredients).toBeNull()
    const r = await readStock(filesFor(false), API, down)
    expect(r.note).toMatch(/Connect this till/)
  })

  it('sends a tap as the person signed in, whatever the screen said', async () => {
    const { calls, fetchFn } = answering(200, { ingredient: { id: ID } })
    await sendStock(filesFor(true), API, ID, 'taps', { eventId: EVENT, kind: 'bought', packs: 12, staffId: 'someone else' } as object, STAFF, fetchFn)
    expect(calls[0]!.url).toBe(`${API}/v1/sync/stock/${ID}/taps`)
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ eventId: EVENT, kind: 'bought', packs: 12, staffId: STAFF })
  })

  it('adds a new item, and shows why when the website refuses it', async () => {
    const item = { name: 'Milk', unit: 'carton', packs: 12, itemIds: [], drinksPerPack: 10 }
    const { calls, fetchFn } = answering(201, { ingredient: { id: ID } })
    expect(await addStock(filesFor(true), API, item, fetchFn)).toEqual({ id: ID })
    expect(calls[0]!.url).toBe(`${API}/v1/sync/stock`)
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual(item)
    const taken = answering(409, { code: 'NAME_TAKEN', message: 'That is already on the stock list.' })
    await expect(addStock(filesFor(true), API, item, taken.fetchFn)).rejects.toThrow(/already on/)
    await expect(addStock(filesFor(true), API, item, down)).rejects.toThrow(STOCK_OFFLINE)
  })

  it('fails out loud: offline, refused, or a tap that makes no sense', async () => {
    const files = filesFor(true)
    await expect(sendStock(files, API, ID, 'taps', { eventId: EVENT, kind: 'low' }, null, down)).rejects.toThrow(STOCK_OFFLINE)
    const refused = answering(409, { code: 'TOO_LATE', message: 'This changed since. Set what is there instead.' })
    await expect(sendStock(files, API, ID, 'undo', { eventId: EVENT }, null, refused.fetchFn)).rejects.toThrow(/changed since/)
    const { calls, fetchFn } = answering(200, {})
    await expect(sendStock(files, API, ID, 'taps', { eventId: EVENT, kind: 'spilled' }, null, fetchFn)).rejects.toThrow(/bought, low or out/)
    await expect(sendStock(files, API, ID, 'taps', { eventId: 'x', kind: 'low' }, null, fetchFn)).rejects.toThrow()
    expect(calls).toHaveLength(0)
  })
})
