import type { StockItem, StockSetup as Setup } from '@kennko/core'
import { requireStaff } from '@/lib/auth/session'
import { staffFetch } from '@/lib/api/client'
import { StockBoard } from '@/components/admin/StockBoard'
import { StockSetup } from '@/components/admin/StockSetup'
import './stock.css'

export const dynamic = 'force-dynamic'

async function load<T>(path: string): Promise<T | null> {
  try {
    const res = await staffFetch(path)
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

export default async function AdminStockPage() {
  const staff = await requireStaff()
  const setup = staff.role === 'owner' ? await load<Setup>('/v1/stock/setup') : null
  const stock = setup ? setup.ingredients : staff.role === 'owner' ? null : ((await load<{ ingredients: StockItem[] }>('/v1/stock'))?.ingredients ?? null)

  return (
    <>
      <div className="admin-page-head">
        <div>
          <h1>Stock</h1>
          <p className="admin-page-sub">
            Estimates, not exact counts. Sales lower them; tapping Low or Out corrects them.
          </p>
        </div>
      </div>
      {stock === null ? (
        <p className="admin-error" role="alert">Couldn&apos;t load stock. Refresh to try again.</p>
      ) : (
        <>
          <StockBoard stock={stock} isOwner={staff.role === 'owner'} />
          {setup ? <StockSetup setup={setup} /> : null}
        </>
      )}
    </>
  )
}
