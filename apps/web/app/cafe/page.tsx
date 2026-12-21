import { isCafeTheme, parseCafeTheme, type CafeThemeId } from '@kennko/core'
import { apiBase } from '@/lib/api/client'
import { getServerClient } from '@/lib/supabase/server'
import { OrderNav } from '@/components/order/OrderNav'
import { LiveCafeWall } from '@/components/cafe/LiveCafeWall'
import { BaristaChatWidget } from '@/components/chat/BaristaChatWidget'
import '../order/order.css'
import './cafe.css'

export const dynamic = 'force-dynamic'

async function loadInitialWall(accessToken?: string | null) {
  const base = apiBase()
  const fallback = {
    now: Date.now(),
    baristas: 0,
    theme: 'classic' as CafeThemeId,
    openNow: false,
    isOpen: false,
    barBusy: false,
    closingTime: '23:00',
    orders: [],
    activity: [],
    visitors: [],
    offline: true,
  }
  if (!base) return fallback
  try {
    const headers: Record<string, string> = {}
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`
    const res = await fetch(`${base}/v1/wall`, {
      cache: 'no-store',
      headers,
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } catch {
    return fallback
  }
}

export default async function CafePage({ searchParams }: { searchParams?: Promise<{ theme?: string; sim?: string }> }) {
  const [supabase, params] = await Promise.all([
    getServerClient(),
    searchParams ?? Promise.resolve({} as { theme?: string; sim?: string }),
  ])
  const [{ data }, sessionRes] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getSession(),
  ])
  const initial = await loadInitialWall(sessionRes.data.session?.access_token ?? null)
  let isAdmin = false
  if (data.user) {
    try {
      const { data: staffRow } = await supabase
        .from('staff')
        .select('id, is_active')
        .eq('user_id', data.user.id)
        .maybeSingle()
      isAdmin = Boolean(staffRow?.is_active)
    } catch {
      isAdmin = false
    }
  }
  const previewTheme: CafeThemeId | null = params?.theme && isCafeTheme(params.theme) ? params.theme : null
  const initialSim = isAdmin && (params?.sim === '1' || params?.sim === 'true')
  const activeTheme = previewTheme ?? parseCafeTheme(initial.theme)

  return (
    <div className="cafe-page" data-theme={activeTheme}>
      <div className="order-main order-main-nav">
        <OrderNav place="cafe" signedIn={Boolean(data.user)} />
      </div>
      <LiveCafeWall initial={initial} previewTheme={previewTheme} initialSim={initialSim} canSimulate={isAdmin} />
      <BaristaChatWidget signedIn={Boolean(data.user)} place="cafe" />
    </div>
  )
}
