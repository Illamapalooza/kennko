import Link from 'next/link'
import type { CustomerCat } from '@kennko/core'
import { requireStaff } from '@/lib/auth/session'
import { staffFetch } from '@/lib/api/client'
import { AllCats } from '@/components/admin/AllCats'
import { CatsInside, type CatInside } from '@/components/admin/CatsInside'
import { manilaStamp } from '../reports/dates'

export const dynamic = 'force-dynamic'

async function loadCats<T>(path: string): Promise<T[] | null> {
  try {
    const res = await staffFetch(path)
    if (!res.ok) return null
    const body = (await res.json()) as { cats?: unknown }
    return Array.isArray(body.cats) ? (body.cats as T[]) : null
  } catch {
    return null
  }
}

const count = (cats: unknown[] | null) => (cats && cats.length > 0 ? ` (${cats.length})` : '')
const failed = <p className="admin-error" role="alert">Couldn&apos;t load the cats. Refresh to try again.</p>

async function InCafe() {
  const cats = await loadCats<CatInside>('/v1/checkin/visitors')
  return (
    <>
      <h2>Cats in the cafe{count(cats)}</h2>
      <p className="report-note">
        A cat stays in until its owner or the staff take it out. It leaves the wall within about 15 seconds, and its owner
        can&apos;t play the Arcade until they scan in again.
      </p>
      <p className="report-note">
        A cat gets messy when its owner hasn&apos;t ordered for 3 days. Each paid order makes it one step cleaner, and an
        Arcade game within 3 days after an order cleans it fully. If they ordered at the counter without showing their Kennko
        card, tap Clean this cat.
      </p>
      {cats ? <CatsInside cats={cats.map((c) => ({ ...c, since: manilaStamp(c.since) }))} /> : failed}
    </>
  )
}

async function Everyone() {
  const cats = await loadCats<CustomerCat>('/v1/customers/cats')
  return (
    <>
      <h2>All cats{count(cats)}</h2>
      <p className="report-note">Every customer&apos;s cat, in the cafe or not, the messiest first. Search, or tap an owner to open their card.</p>
      {cats ? <AllCats cats={cats} /> : failed}
    </>
  )
}

export default async function AdminCatsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const staff = await requireStaff()
  // Customers' names are for owners and managers, as on the Customers screen; the API refuses anyone else too.
  const canSeeAll = staff.role === 'owner' || staff.role === 'manager'
  const all = canSeeAll && (await searchParams).tab === 'all'
  return (
    <>
      <h1>Cats</h1>
      {canSeeAll ? (
        <nav className="order-tabs" aria-label="Cat views">
          <Link href="/admin/cats" className="order-tab" aria-current={all ? undefined : 'page'}>In the cafe</Link>
          <Link href="/admin/cats?tab=all" className="order-tab" aria-current={all ? 'page' : undefined}>All cats</Link>
        </nav>
      ) : null}
      {all ? <Everyone /> : <InCafe />}
    </>
  )
}
