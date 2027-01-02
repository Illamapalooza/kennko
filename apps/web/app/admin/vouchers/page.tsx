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
        View all stamp-card and Order Points vouchers per customer, look up a code to apply it, or manage the voucher catalogue.
      </p>
      {data === null ? (
        <p className="admin-error" role="alert">Couldn&apos;t load vouchers. Refresh to try again.</p>
      ) : (
        <VouchersManager
          vouchers={data.vouchers}
          redeemed={data.redeemed}
          isOwner={staff.role === 'owner'}
          canManage={staff.role === 'owner' || staff.role === 'manager'}
        />
      )}
    </>
  )
}
