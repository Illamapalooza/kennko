import { requireStaff } from '@/lib/auth/session'
import { getServerClient } from '@/lib/supabase/server'
import { OrderCard, type AdminOrder } from '@/components/admin/OrderCard'
import type { OrderStage } from '@kennko/core'
import { duplicateReferences } from './status'
import { ORDER_SELECT, toAdminOrder, type OrderRow } from './rows'
import { buildOrderSearchOrFilter, parseOrderSearch } from './search'
import Link from 'next/link'
import { ordersForTab, tabCounts, orderQueries, parseTab, type OrderTab } from './tabs'

export const dynamic = 'force-dynamic'

// Unverified first, then oldest first -- a queue, not a feed.
const RANK: Record<OrderStage, number> = {
  awaiting_verification: 0, confirmed: 1, preparing: 2,
  ready: 3, out_for_delivery: 3, completed: 4, rejected: 5, cancelled: 5,
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>
}) {
  const { tab: tabParam, q: rawQuery } = await searchParams
  const staff = await requireStaff()
  const db = await getServerClient()

  const now = new Date()
  const q = orderQueries(now)
  const select = ORDER_SELECT
  const parsedSearch = parseOrderSearch(rawQuery)

  // Open orders are never limited: an old unverified payment must not vanish. The website
  // tabs only deal with online orders; search covers both online and counter orders across all dates.
  const [checkRes, progressRes, doneRes] = await Promise.all([
    db.from('orders').select(select).eq('channel', 'online')
      .eq('payment_status', q.check.paymentStatus)
      .not('prep_status', 'in', `(${q.check.excludePrep.join(',')})`)
      .order('created_at', { ascending: false }),
    db.from('orders').select(select).eq('channel', 'online')
      .in('payment_status', q.progress.paymentStatuses)
      .in('prep_status', q.progress.prepStatuses)
      .order('created_at', { ascending: false }),
    db.from('orders').select(select).eq('channel', 'online')
      .in('prep_status', q.done.prepStatuses)
      .gte('created_at', q.done.since)
      .order('created_at', { ascending: false }).limit(100),
  ])

  let searchFailed = false
  let searchResults: AdminOrder[] | null = null
  if (parsedSearch) {
    const orFilter = buildOrderSearchOrFilter(parsedSearch)
    const pat = parsedSearch.safeText.length >= 2 ? `%${parsedSearch.safeText}%` : null
    const [directRes, payRes, lineRes] = await Promise.all([
      orFilter
        ? db.from('orders').select(select).or(orFilter).order('created_at', { ascending: false }).limit(50)
        : Promise.resolve({ data: [] as unknown[], error: null }),
      pat
        ? db.from('payments').select('order_id').ilike('reference', pat).limit(30)
        : Promise.resolve({ data: [] as { order_id: string }[], error: null }),
      pat
        ? db.from('order_lines').select('order_id').ilike('item_name', pat).limit(30)
        : Promise.resolve({ data: [] as { order_id: string }[], error: null }),
    ])
    if (directRes.error || payRes.error || lineRes.error) {
      searchFailed = true
      console.error('Admin orders: search failed', directRes.error ?? payRes.error ?? lineRes.error)
    }
    const directRows = (directRes.data ?? []) as unknown as OrderRow[]
    const seen = new Set(directRows.map((r) => r.id))
    const extraIds = [...new Set([
      ...((payRes.data ?? []) as { order_id: string }[]).map((r) => r.order_id),
      ...((lineRes.data ?? []) as { order_id: string }[]).map((r) => r.order_id),
    ])].filter((id) => !seen.has(id)).slice(0, 40)

    let extraRows: OrderRow[] = []
    if (extraIds.length > 0) {
      const extraRes = await db.from('orders').select(select).in('id', extraIds).order('created_at', { ascending: false })
      if (extraRes.error) {
        searchFailed = true
        console.error('Admin orders: search extra rows failed', extraRes.error)
      } else {
        extraRows = (extraRes.data ?? []) as unknown as OrderRow[]
      }
    }

    searchResults = [...directRows, ...extraRows]
      .map(toAdminOrder)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50)
  }

  const results = [
    ['check', checkRes], ['progress', progressRes], ['done', doneRes],
  ] as const
  const loadFailed = results.some(([, r]) => r.error) || searchFailed
  for (const [name, r] of results) {
    if (r.error) console.error(`Admin orders: ${name} query failed`, r.error)
  }
  const rows = [
    ...(checkRes.data ?? []), ...(progressRes.data ?? []), ...(doneRes.data ?? []),
  ] as unknown as OrderRow[]

  const orders: AdminOrder[] = rows
    .map(toAdminOrder)
    .sort((a, b) => RANK[a.stage] - RANK[b.stage])

  const counts = tabCounts(orders, now)
  const tab: OrderTab =
    parseTab(tabParam) ?? (counts.check > 0 ? 'check' : 'progress')
  const visible = searchResults ?? ordersForTab(orders, tab, now)

  const uniqueForDupes = [...new Map([...orders, ...(searchResults ?? [])].map((o) => [o.id, o])).values()]
  const dupes = duplicateReferences(
    uniqueForDupes
      .filter((o) => o.channel === 'online')
      .map((o) => ({ gcashReference: o.gcashReference, paymentStatus: o.paymentStatus })),
  )
  const tabs: { id: OrderTab; label: string }[] = [
    { id: 'check', label: `Needs checking (${counts.check})` },
    { id: 'progress', label: `In progress (${counts.progress})` },
    { id: 'done', label: 'Done' },
  ]

  return (
    <>
      <title>{counts.check > 0 ? `(${counts.check}) Kennko Admin` : 'Kennko Admin'}</title>
      <h1>Orders</h1>

      {loadFailed ? (
        <p className="admin-error" role="alert">
          Couldn&apos;t load all orders. Refresh the page; if it keeps happening, check the internet connection.
        </p>
      ) : null}

      <form className="attention-form" action="/admin/orders" method="get" style={{ marginBottom: 14 }}>
        <label className="admin-field" style={{ flex: 1, minWidth: 220 }}>
          Search orders
          <input
            type="search"
            name="q"
            defaultValue={parsedSearch?.query ?? ''}
            maxLength={60}
            placeholder="Ticket (W12, C5), KNK-…, name, phone, ref, or drink"
          />
        </label>
        <button type="submit" className="btn btn-primary">
          Search
        </button>
        {parsedSearch ? (
          <Link href={`/admin/orders?tab=${tab}`} className="btn btn-secondary">
            Clear
          </Link>
        ) : null}
      </form>

      <nav className="order-tabs" aria-label="Order views">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`/admin/orders?tab=${t.id}`}
            className="order-tab"
            aria-current={!parsedSearch && t.id === tab ? 'page' : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {parsedSearch ? (
        <p className="admin-notice" role="status">
          {visible.length === 0
            ? `No orders found matching “${parsedSearch.query}”.`
            : `Showing ${visible.length}${visible.length === 50 ? '+' : ''} order${visible.length === 1 ? '' : 's'} matching “${parsedSearch.query}” (online & counter, newest first).`}
        </p>
      ) : counts.check > 0 && tab === 'check' ? (
        <p className="admin-notice">
          {counts.check} order(s) awaiting a payment check. Verify the GCash
          reference before anyone starts making drinks.
        </p>
      ) : null}

      {visible.length === 0 ? (
        parsedSearch ? null : <p className="admin-notice">No orders here.</p>
      ) : (
        <div className="admin-order-list">
          {visible.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              isDuplicateReference={
                order.channel === 'online' &&
                order.gcashReference !== null &&
                dupes.has(order.gcashReference.toUpperCase())
              }
              isOwner={staff.role === 'owner'}
            />
          ))}
        </div>
      )}
    </>
  )
}
