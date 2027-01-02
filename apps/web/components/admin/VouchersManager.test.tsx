import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CustomerVoucherView } from '@kennko/core'

const mocks = vi.hoisted(() => ({
  applyVoucherAction: vi.fn(async () => ({ ok: true as const })),
  createVoucherAction: vi.fn(async () => ({ ok: true as const })),
  deleteCustomerVoucherAction: vi.fn(async () => ({ ok: true as const })),
  deleteVoucherAction: vi.fn(async () => ({ ok: true as const })),
  disableCustomerVoucherAction: vi.fn(async () => ({ ok: true as const })),
  lookupVoucherAction: vi.fn(async () => ({ ok: false as const, message: 'Not found' })),
  restoreCustomerVoucherAction: vi.fn(async () => ({ ok: true as const })),
  saveVoucherAction: vi.fn(async () => ({ ok: true as const })),
}))

vi.mock('@/app/admin/vouchers/actions', () => mocks)

import { VouchersManager, groupVouchersByUser } from './VouchersManager'

const voucher = (over: Partial<CustomerVoucherView>): CustomerVoucherView => ({
  id: 'v1',
  code: 'KV-AAA111',
  voucherId: null,
  name: '5th Drink — Free Upsize',
  discountKind: 'free_upsize',
  discountValue: 1,
  minOrderCentavos: 0,
  pointsSpent: 0,
  status: 'active',
  redeemedAt: '2026-12-29T04:00:00.000Z',
  usedAt: null,
  stampMilestone: 5,
  customerId: 'c1',
  customerName: 'Ana',
  customerCode: 'KC-AAA-AAA-AAA',
  ...over,
})

describe('groupVouchersByUser', () => {
  const list = [
    voucher({ id: 'v1', code: 'KV-AAA111', customerId: 'c1', customerName: 'Ana', status: 'used', usedAt: '2026-12-29T05:00:00.000Z' }),
    voucher({ id: 'v2', code: 'KV-BBB222', customerId: 'c2', customerName: 'Ben', customerCode: 'KC-BBB-BBB-BBB', status: 'active' }),
    voucher({ id: 'v3', code: 'KV-BBB333', customerId: 'c2', customerName: 'Ben', customerCode: 'KC-BBB-BBB-BBB', name: '10th Drink — Free Drink', discountKind: 'free_drink', stampMilestone: 10, status: 'active' }),
  ]

  it('groups vouchers by customer and orders users with the most active vouchers first', () => {
    const groups = groupVouchersByUser(list)
    expect(groups.map((g) => [g.customerName, g.activeCount, g.usedCount, g.vouchers.length])).toEqual([
      ['Ben', 2, 0, 2],
      ['Ana', 0, 1, 1],
    ])
  })

  it('filters by status and search query across customer name, card code, and voucher code', () => {
    expect(groupVouchersByUser(list, 'used').map((g) => g.customerName)).toEqual(['Ana'])
    expect(groupVouchersByUser(list, 'all', 'KV-BBB333')[0]!.vouchers.map((v) => v.code)).toEqual(['KV-BBB333'])
    expect(groupVouchersByUser(list, 'all', 'kc-aaa')[0]!.customerName).toEqual('Ana')
  })
})

describe('VouchersManager per-user list', () => {
  it('renders grouped per-user tables with customer links and status filters', () => {
    render(
      <VouchersManager
        vouchers={[]}
        isOwner={false}
        redeemed={[
          voucher({ id: 'v1', code: 'KV-AAA111', customerId: 'c1', customerName: 'Ana', status: 'used', usedAt: '2026-12-29T05:00:00.000Z', usedTicket: 'C12' }),
          voucher({ id: 'v2', code: 'KV-BBB222', customerId: 'c2', customerName: 'Ben', customerCode: 'KC-BBB-BBB-BBB', status: 'active' }),
        ]}
      />,
    )

    expect(screen.getByRole('link', { name: 'Ben' }).getAttribute('href')).toBe('/admin/customers/c2')
    expect(screen.getByRole('link', { name: 'Ana' }).getAttribute('href')).toBe('/admin/customers/c1')
    expect(within(screen.getByRole('table', { name: 'Vouchers for Ana' })).getByText('C12')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Active (1)' }))
    expect(screen.queryByRole('table', { name: 'Vouchers for Ana' })).toBeNull()
    expect(screen.getByRole('table', { name: 'Vouchers for Ben' })).toBeTruthy()
  })

  it('supports disable, restore, and confirmed delete actions for owner', async () => {
    render(
      <VouchersManager
        vouchers={[]}
        isOwner
        canManage
        redeemed={[
          voucher({ id: 'v1', code: 'KV-AAA111', customerId: 'c1', customerName: 'Ana', status: 'active' }),
        ]}
      />,
    )
    const table = screen.getByRole('table', { name: 'Vouchers for Ana' })
    fireEvent.click(within(table).getByRole('button', { name: 'Disable' }))
    await screen.findByText('Disabled voucher KV-AAA111.')
    expect(mocks.disableCustomerVoucherAction).toHaveBeenCalledWith('v1', '')

    const restoreBtn = within(table).getByRole('button', { name: 'Restore' })
    await waitFor(() => expect(restoreBtn.hasAttribute('disabled')).toBe(false))
    fireEvent.click(restoreBtn)
    await screen.findByText('Restored voucher KV-AAA111 to active.')
    expect(mocks.restoreCustomerVoucherAction).toHaveBeenCalledWith('v1')

    const deleteBtn = within(table).getByRole('button', { name: 'Delete' })
    await waitFor(() => expect(deleteBtn.hasAttribute('disabled')).toBe(false))
    fireEvent.click(deleteBtn)
    fireEvent.click(within(table).getByRole('button', { name: 'Confirm delete' }))
    await screen.findByText('Deleted voucher KV-AAA111.')
    expect(mocks.deleteCustomerVoucherAction).toHaveBeenCalledWith('v1')
  })
})
