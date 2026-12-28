import { requireStaff } from '@/lib/auth/session'
import { staffFetch } from '@/lib/api/client'
import { CatsInside, type CatInside } from '@/components/admin/CatsInside'
import { manilaStamp } from '../reports/dates'

export const dynamic = 'force-dynamic'

async function loadCats(): Promise<CatInside[] | null> {
  try {
    const res = await staffFetch('/v1/checkin/visitors')
    if (!res.ok) return null
    const body = (await res.json()) as { cats?: unknown }
    return Array.isArray(body.cats) ? (body.cats as CatInside[]) : null
  } catch {
    return null
  }
}

export default async function AdminCatsPage() {
  await requireStaff()
  const cats = await loadCats()
  return (
    <>
      <h1>Cats in the cafe{cats && cats.length > 0 ? ` (${cats.length})` : ''}</h1>
      <p className="report-note">
        A cat stays in until its owner or the staff take it out. It leaves the wall within about 15 seconds, and its owner
        can&apos;t play the Arcade until they scan in again.
      </p>
      <p className="report-note">
        A cat gets messy when its owner hasn&apos;t ordered for 3 days. Each paid order makes it one step cleaner, and an
        Arcade game within 3 days after an order cleans it fully. If they ordered at the counter without showing their Kennko
        card, tap Clean this cat.
      </p>
      {cats ? (
        <CatsInside cats={cats.map((c) => ({ ...c, since: manilaStamp(c.since) }))} />
      ) : (
        <p className="admin-error" role="alert">Couldn&apos;t load the cats. Refresh to try again.</p>
      )}
    </>
  )
}
