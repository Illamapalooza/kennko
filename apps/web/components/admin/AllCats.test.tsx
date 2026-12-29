import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { CustomerCat } from '@kennko/core'

vi.mock('@/components/account/CatCanvas', () => ({ CatCanvas: () => null }))

import { AllCats } from './AllCats'

const cat = (o: Partial<CustomerCat>): CustomerCat => ({
  customerId: 'c1', publicCode: 'KC-AAA-AAA-AAA', displayName: 'Ana', name: 'Mochi', look: { coat: 'ginger' }, mess: 0, inCafe: false, ...o,
})

describe('AllCats', () => {
  it('shows each cat with its owner and how clean it is', () => {
    render(<AllCats cats={[cat({ customerId: 'c2', displayName: 'Ben', name: 'Kape', look: null, mess: 2 }), cat({ inCafe: true })]} />)
    const [kape, mochi] = screen.getAllByRole('listitem')
    expect(within(kape!).getByText('Dirty')).toBeTruthy()
    expect(within(kape!).queryByText('In the cafe')).toBeNull()
    expect(within(kape!).getByRole('link', { name: 'Ben' }).getAttribute('href')).toBe('/admin/customers/c2')
    expect(within(mochi!).getByText('Clean')).toBeTruthy()
    expect(within(mochi!).getByText('In the cafe')).toBeTruthy()
  })
  it('counts the cats in each state, leaving out the empty ones', () => {
    render(<AllCats cats={[cat({ mess: 3 }), cat({ customerId: 'c2', mess: 3 }), cat({ customerId: 'c3' })]} />)
    expect(screen.getByText('1 clean, 2 very messy')).toBeTruthy()
  })
  it('finds cats by name, owner, card code without dashes, or state', () => {
    render(<AllCats cats={[
      cat({ mess: 3 }),
      cat({ customerId: 'c2', publicCode: 'KC-BBB-CCC-DDD', displayName: 'Ben', name: 'Kape' }),
    ]} />)
    const names = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent)
    const type = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search cats' }), { target: { value } })
    expect(names()).toEqual(['Mochi', 'Kape'])
    for (const [typed, found] of [['moc', 'Mochi'], ['BEN', 'Kape'], ['kcbbbccc', 'Kape'], ['very messy', 'Mochi'], ['clean', 'Kape']]) {
      type(typed!)
      expect(names(), typed).toEqual([found])
    }
    expect(screen.getByRole('status').textContent).toBe('1 clean')
    type('zzz')
    expect(names()).toEqual([])
    expect(screen.getByRole('status').textContent).toBe('No cat matches “zzz”.')
    type(' ')
    expect(names()).toEqual(['Mochi', 'Kape'])
  })
  it('says so when there are none', () => {
    render(<AllCats cats={[]} />)
    expect(screen.getByText('No customer has a cat yet.')).toBeTruthy()
  })
})
