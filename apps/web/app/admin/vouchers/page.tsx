import type { CustomerVoucherView, VoucherView } from '@kennko/core'
import { requireStaff } from '@/lib/auth/session'
import { staffFetch } from '@/lib/api/client'
import { VouchersManager } from '@/components/admin/VouchersManager'

export const dynamic = 'force-dynamic'

async function load(): Promise<{ vouchers: VoucherView[]; redeemed: CustomerVoucherView[] } | null> {
  try {
    const res = await staffFetch('/v1/vouchers/all')
    if (!res.ok) return null
    return (await res.json()) as { vouchers: VoucherView[]; redeemed: CustomerVoucherView[] }
  } catch {
    return null
  }
}

export default async function AdminVouchersPage() {
  const staff = await requireStaff()
  const data = await load()

  return (
    <>
      <h1>Vouchers</h1>
      <p className="report-note">
        Customers redeem <strong>Order Points</strong> (earned from orders, separate from Arcade Points for cat cosmetics) into single-use voucher codes.
        Staff verify and apply voucher codes here in Admin.
      </p>
      {data === null ? (
        <p className="admin-error" role="alert">Couldn&apos;t load vouchers. Refresh to try again.</p>
      ) : (
        <VouchersManager
          vouchers={data.vouchers}
          redeemed={data.redeemed}
          isOwner={staff.role === 'owner'}
        />
      )}
    </>
  )
}
