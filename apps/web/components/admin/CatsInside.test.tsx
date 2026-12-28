import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const takeCatOut = vi.fn()
const takeAllCatsOut = vi.fn()
const cleanCat = vi.fn()
vi.mock('@/app/admin/cats/actions', () => ({ cleanCat: (k: string) => cleanCat(k), takeCatOut: (k: string) => takeCatOut(k), takeAllCatsOut: () => takeAllCatsOut() }))
vi.mock('@/components/account/CatCanvas', () => ({ CatCanvas: () => null }))

import { CatsInside } from './CatsInside'

const cats = [
  { key: 'k1', name: 'Mochi', look: { coat: 'ginger' }, since: '26 Dec, 3:00 PM', onWall: true },
  { key: 'k2', name: 'Kape', look: null, since: '26 Dec, 2:00 PM', onWall: false },
]
beforeEach(() => vi.clearAllMocks())

describe('CatsInside', () => {
  it('takes out the cat that was tapped', async () => {
    takeCatOut.mockResolvedValue({ ok: true, removed: 1 })
    render(<CatsInside cats={cats} />)
    expect(screen.getByText('Not shown on the wall')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Take Kape out' }))
    expect((await screen.findByRole('status')).textContent).toBe('Kape went home.')
    expect(takeCatOut).toHaveBeenCalledWith('k2')
  })
  it('offers a clean only for a messy cat', async () => {
    cleanCat.mockResolvedValue({ ok: true, removed: 0 })
    render(<CatsInside cats={[{ ...cats[0]!, mess: 2 }, { ...cats[1]!, mess: 0 }]} />)
    expect(screen.getByText('Dirty')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Clean Kape' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clean Mochi' }))
    expect((await screen.findByRole('status')).textContent).toBe('Mochi is clean.')
    expect(cleanCat).toHaveBeenCalledWith('k1')
  })
  it('asks before taking everyone out', async () => {
    takeAllCatsOut.mockResolvedValue({ ok: true, removed: 2 })
    render(<CatsInside cats={cats} />)
    fireEvent.click(screen.getByRole('button', { name: 'Take all cats out' }))
    expect(takeAllCatsOut).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Take all out' }))
    expect((await screen.findByRole('status')).textContent).toBe('2 cats went home.')
  })
  it('shows why it failed', async () => {
    takeCatOut.mockResolvedValue({ ok: false, message: "Couldn't reach the server. Try again." })
    render(<CatsInside cats={cats} />)
    fireEvent.click(screen.getByRole('button', { name: 'Take Mochi out' }))
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't reach")
  })
  it('says so when nobody is in', () => {
    render(<CatsInside cats={[]} />)
    expect(screen.getByText('No cats are in right now.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
