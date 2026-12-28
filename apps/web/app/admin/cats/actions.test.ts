import { beforeEach, describe, expect, it, vi } from 'vitest'

const staffFetch = vi.fn()
const revalidatePath = vi.fn()
const requireStaff = vi.fn(async () => ({ id: 's1', role: 'barista' }))

vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }))
vi.mock('@/lib/auth/session', () => ({ requireStaff: () => requireStaff() }))
vi.mock('@/lib/api/client', () => ({ staffFetch: (...a: unknown[]) => staffFetch(...a) }))

import { cleanCat, takeAllCatsOut, takeCatOut } from './actions'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

beforeEach(() => vi.clearAllMocks())

describe('taking cats out in admin', () => {
  it('one: asks the API for that cat and refreshes the list', async () => {
    staffFetch.mockResolvedValue(json(200, { ok: true, removed: true }))
    expect(await takeCatOut('a/b')).toEqual({ ok: true, removed: 1 })
    expect(staffFetch).toHaveBeenCalledWith('/v1/checkin/visitors/a%2Fb', { method: 'DELETE' })
    expect(revalidatePath).toHaveBeenCalledWith('/admin/cats')
  })
  it('all: answers how many went home', async () => {
    staffFetch.mockResolvedValue(json(200, { ok: true, removed: 7 }))
    expect(await takeAllCatsOut()).toEqual({ ok: true, removed: 7 })
    expect(staffFetch).toHaveBeenCalledWith('/v1/checkin/visitors', { method: 'DELETE' })
  })
  it('clean: asks the API to clean that cat, and says so when it has gone home', async () => {
    staffFetch.mockResolvedValueOnce(json(200, { ok: true, cleaned: true }))
    expect(await cleanCat('a/b')).toEqual({ ok: true, removed: 0 })
    expect(staffFetch).toHaveBeenCalledWith('/v1/checkin/visitors/a%2Fb/clean', { method: 'POST' })
    staffFetch.mockResolvedValueOnce(json(200, { ok: true, cleaned: false }))
    expect(await cleanCat('k')).toEqual({ ok: false, message: 'That cat has gone home. Refresh the page.' })
  })
  it('a failure is told and nothing is refreshed', async () => {
    staffFetch.mockRejectedValue(new Error('offline'))
    expect(await takeCatOut('k')).toEqual({ ok: false, message: "Couldn't reach the server. Try again." })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
  it('needs a staff sign-in before any call', async () => {
    requireStaff.mockRejectedValueOnce(new Error('NEXT_REDIRECT'))
    await expect(takeAllCatsOut()).rejects.toThrow('NEXT_REDIRECT')
    expect(staffFetch).not.toHaveBeenCalled()
  })
})
