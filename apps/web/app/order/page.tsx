import { notFound } from 'next/navigation'
import Link from 'next/link'
import { liveTillMenu, type MenuSnapshot, type TillVoucher } from '@kennko/core'
import { fetchMenuSnapshot } from '@/lib/menu/api'
import { apiBase } from '@/lib/api/client'
import { orderMenuFromSnapshot } from '@/lib/menu/queries'
import { getPublicClient } from '@/lib/supabase/public'
import { getCurrentCustomer } from '@/lib/auth/customer'
import { loadMe } from '@/app/account/me'
import { ridingDistanceKm, deliveryFeeCentavos } from '@kennko/core'
import { OrderClient, type ModifierGroup, type Zone } from './OrderClient'
import { BaristaChatWidget } from '@/components/chat/BaristaChatWidget'
import './order.css'

export const dynamic = 'force-dynamic'

function MenuUnavailable() {
  return (
    <div className="order-shell">
      <div className="order-card">
        <h1>The menu can&rsquo;t load right now</h1>
        <p>Please try again in a minute, or message us on Facebook.</p>
        <p>
          <Link href="/">Back to the home page</Link>
        </p>
      </div>
    </div>
  )
}

export default async function OrderPage() {
  if (process.env.NEXT_PUBLIC_ORDERING_ENABLED !== 'true') notFound()

  const db = getPublicClient()
  // The mapping sits inside the try too, so a malformed 200 shows the same "menu can't load" card.
  let categories: ReturnType<typeof orderMenuFromSnapshot>
  let modifierGroups: ModifierGroup[]
  try {
    const snapshot: MenuSnapshot | null = await fetchMenuSnapshot()
    if (!snapshot) return <MenuUnavailable />
    categories = orderMenuFromSnapshot(snapshot)
    // An unavailable modifier is never offered.
    modifierGroups = liveTillMenu(snapshot, Date.now()).modifierGroups.map((g) => ({
      id: g.id,
      name: g.name,
      isMultiSelect: g.isMultiSelect,
      ...(g.minSelect ? { minSelect: g.minSelect } : {}),
      modifiers: g.modifiers
        .filter((m) => m.isAvailable)
        .map((m) => ({ id: m.id, name: m.name, priceCentavos: m.priceCentavos })),
    }))
  } catch (err) {
    console.error('Could not load the menu for /order', err)
    return <MenuUnavailable />
  }
  const customer = await getCurrentCustomer()
  let customerVouchers: TillVoucher[] = []
  if (customer) {
    try {
      const me = await loadMe()
      customerVouchers = (me.customer?.vouchers ?? [])
        .filter((v) => v.status === 'active')
        .map((v) => ({
          id: v.id,
          code: v.code,
          name: v.name,
          discountKind: v.discountKind,
          discountValue: v.discountValue,
          minOrderCentavos: v.minOrderCentavos,
          ...(v.stampMilestone ? { stampMilestone: v.stampMilestone } : {}),
        }))
    } catch {
      // Never block /order if /v1/me is temporarily unavailable.
    }
  }

  const { data: zones } = await db
    .from('delivery_zones')
    .select('barangay, latitude, longitude, fee_override_centavos')
    .eq('is_active', true)
    .order('sort_order')

  // Quoted with the same function the server charges with, so the price shown
  // before payment is the price recomputed after it.
  const deliveryZones: Zone[] = (zones ?? []).map(
    (z: {
      barangay: string
      latitude: string | null; longitude: string | null
      fee_override_centavos: number | null
    }) => {
      const km =
        z.latitude !== null && z.longitude !== null
          ? ridingDistanceKm({ lat: Number(z.latitude), lng: Number(z.longitude) })
          : 0
      return {
        barangay: z.barangay,
        distanceKm: km,
        feeCentavos:
          z.fee_override_centavos ?? deliveryFeeCentavos(km),
      }
    },
  )

  let kennkoDeliveryEnabled = false
  const base = apiBase()
  if (base) {
    try {
      const shopRes = await fetch(`${base}/v1/shop`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
      if (shopRes.ok) {
        const shopBody = (await shopRes.json()) as { kennkoDeliveryEnabled?: boolean }
        kennkoDeliveryEnabled = Boolean(shopBody.kennkoDeliveryEnabled)
      }
    } catch {
      kennkoDeliveryEnabled = false
    }
  }

  return (
    <div className="order-shell">
      <OrderClient
        categories={categories}
        modifierGroups={modifierGroups}
        zones={deliveryZones}
        customer={
          customer ? { name: customer.name, email: customer.email } : null
        }
        customerVouchers={customerVouchers}
        kennkoDeliveryEnabled={kennkoDeliveryEnabled}
      />
      <BaristaChatWidget signedIn={Boolean(customer)} place="order" />
    </div>
  )
}
